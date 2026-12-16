import type { SimRequest, SimResult } from './api'

type Task = { region: string; request: SimRequest; key: string }
type Frame = { result: SimResult; request: SimRequest }
type Simulate = (region: string, request: SimRequest, signal: AbortSignal) => Promise<SimResult>

/** Storm changes can stream; a result for another route selection cannot. */
export function sameRouteSelection(a: SimRequest, b: SimRequest): boolean {
  return a.event === b.event && a.vehicle === b.vehicle && a.hospital === b.hospital &&
    a.dest === b.dest && a.dest_lonlat?.[0] === b.dest_lonlat?.[0] &&
    a.dest_lonlat?.[1] === b.dest_lonlat?.[1] &&
    a.trip?.start[0] === b.trip?.start[0] && a.trip?.start[1] === b.trip?.start[1] &&
    a.trip?.end[0] === b.trip?.end[0] && a.trip?.end[1] === b.trip?.end[1]
}

/** One running edit and at most one queued edit. Animation frames bypass this queue.
 *  Keep the last three completed edits in memory for the current map only. */
export function createScenarioQueue(simulate: Simulate, publish: (frame: Frame) => void, onError: (error: unknown) => void) {
  const recent = new Map<string, SimResult>()
  let running: (Task & { controller: AbortController }) | null = null
  let pending: Task | null = null

  function cancel() {
    pending = null
    running?.controller.abort()
    running = null
  }

  function reset() {
    cancel()
    recent.clear()
  }

  async function run(task: Task) {
    const { region, request, key } = task
    const controller = new AbortController()
    running = { ...task, controller }
    try {
      const result = await simulate(region, request, controller.signal)
      // An abort can race JSON decoding. Neither publish nor cache superseded data.
      if (controller.signal.aborted) return
      recent.set(key, result)
      if (recent.size > 3) recent.delete(recent.keys().next().value!)
      if (!pending || sameRouteSelection(request, pending.request)) publish({ request, result })
    } catch (error) {
      if (!controller.signal.aborted && !pending) onError(error)
    } finally {
      if (!controller.signal.aborted) {
        running = null
        const next = pending
        pending = null
        if (next) void run(next)
      }
    }
  }

  function send(region: string, request: SimRequest) {
    // Use the entire wire request, including optional coordinates and storm tracks.
    const key = JSON.stringify([region, request])
    const cached = recent.get(key)
    if (cached) {
      cancel()
      recent.delete(key)
      recent.set(key, cached)
      publish({ request, result: cached })
      return
    }
    if (running && running.region !== region) reset()
    const task = { region, request, key }
    if (running) pending = running.key === key ? null : task
    else void run(task)
  }

  return { send, cancel, reset }
}
