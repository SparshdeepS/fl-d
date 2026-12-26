import type { Scenario, StormEvent } from './api'

export type StormAxis = keyof Scenario
export type PreviewRequest = Scenario & { event?: StormEvent; axis: StormAxis; values: number[] }
type Load = (region: string, request: PreviewRequest, signal: AbortSignal) => Promise<Uint8Array>
type Task = { key: string; region: string; request: PreviewRequest }
/** Building depths in cm, one row for each of `values`. */
type Rows = { values: number[]; depths: Uint8Array }

// Nine model runs keep the blend within about 1 cm of a full simulation, on average, for every slider.
const POINTS = 9

export function previewValues({ min, max }: { min: number; max: number }) {
  return Array.from({ length: POINTS }, (_, i) => Math.round((min + (max - min) * i / (POINTS - 1)) * 1000) / 1000)
}

/** Depth of every building at `value`, between its two nearest rows. */
export function blendDepths({ values, depths }: Rows, value: number): Float32Array {
  const count = depths.length / values.length
  let row = 0
  while (row < values.length - 2 && value > values[row + 1]) row++
  const mix = Math.min(1, Math.max(0, (value - values[row]) / (values[row + 1] - values[row])))
  const a = row * count, b = a + count
  const out = new Float32Array(count)
  for (let i = 0; i < count; i++) out[i] = depths[a + i] + (depths[b + i] - depths[a + i]) * mix
  return out
}

/**
 * Colors buildings while a storm slider moves. One request fetches depths along the whole slider,
 * then every position is blended here, so a drag never waits for the model. The full simulation
 * still runs on release and replaces the preview.
 */
export function createStormPreview(load: Load) {
  const recent = new Map<string, Rows>()
  const listeners = new Set<() => void>()
  let running: (Task & { controller: AbortController }) | null = null
  let next: Task | null = null
  let selected = '' // slider under the pointer
  let moving = '' // slider that `position` belongs to
  let position: number | null = null
  let held = false
  let depths: Float32Array | null = null

  function update() {
    const rows = position === null ? undefined : recent.get(moving)
    // Without rows yet, keep what is on screen. They are drawn as soon as they arrive.
    if (position !== null && !rows) return
    if (!rows && !depths) return
    depths = rows ? blendDepths(rows, position!) : null
    listeners.forEach(listener => listener())
  }

  async function run(task: Task) {
    const controller = new AbortController()
    running = { ...task, controller }
    try {
      const depths = await load(task.region, task.request, controller.signal)
      if (controller.signal.aborted) return
      recent.set(task.key, { values: task.request.values, depths })
      if (recent.size > 4) recent.delete(recent.keys().next().value!)
      if (task.key === moving) update()
    } catch {
      // The preview is optional: the buildings still update when the slider is released.
    } finally {
      if (!controller.signal.aborted) {
        running = null
        const task = next
        next = null
        if (task) void run(task)
      }
    }
  }

  function clear() {
    position = null
    held = false
    update()
  }

  return {
    get depths() { return depths },
    /** Fetch ahead for the slider under the pointer. Every other setting stays as it is. */
    prepare(region: string, storm: Scenario & { event?: StormEvent }, axis: StormAxis, range: { min: number; max: number }) {
      const request = { ...storm, [axis]: range.min, axis, values: previewValues(range) }
      const key = JSON.stringify([region, request])
      selected = key
      const rows = recent.get(key)
      if (rows) {
        recent.delete(key)
        recent.set(key, rows)
        next = null
        return
      }
      const task = { key, region, request }
      if (running) next = running.key === key ? null : task
      else void run(task)
    },
    move(value: number) {
      held = true
      moving = selected
      position = value
      update()
    },
    /** The slider was let go. Hold the preview until its simulation arrives, unless nothing changed. */
    release(changed: boolean) {
      held = false
      if (!changed) clear()
    },
    /** A finished simulation is on the map. */
    settle() { if (!held) clear() },
    clear,
    reset() {
      running?.controller.abort()
      running = next = null
      recent.clear()
      selected = moving = ''
      clear()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export type StormPreview = ReturnType<typeof createStormPreview>
