import type { Scenario, StormEvent } from './api'

export type StormAxis = keyof Scenario
type Range = { min: number; max: number }
type Storm = Scenario & { event?: StormEvent }
export type PreviewRequest = Storm & { axis: StormAxis; values: number[] }
type Load = (region: string, request: PreviewRequest, signal: AbortSignal) => Promise<Uint8Array>
/** Building depths in cm at one slider value. */
type Row = { value: number; depths: ArrayLike<number> }
/** What is known along one slider, in slider order, and the values still to fetch. */
type Track = { region: string; request: Omit<PreviewRequest, 'values'>; rows: Row[]; waiting: number[] }

// Nine model runs keep the blend within about 1 cm of a full simulation, on average, for every slider.
// A hosted model needs about half a second for each. Start with the ends, then fill in between.
const ORDER = [8, 0, 4, 2, 6, 1, 3, 5, 7]
const DEEPEST = 255 // the preview's limit, beyond the map's color scale

/** Values to request, in order. The end farther from the current value comes first. */
export function previewValues({ min, max }: Range, current: number): number[] {
  const flip = current - min > max - current
  const last = ORDER.length - 1
  return ORDER.map(i => Math.round((min + (max - min) * (flip ? last - i : i) / last) * 1000) / 1000)
}

/** Depth of every building at `value`, between its two nearest rows. */
export function blendDepths(rows: Row[], value: number): Float32Array {
  let next = 1
  while (next < rows.length - 1 && value > rows[next].value) next++
  const { value: from, depths: a } = rows[next - 1]
  const { value: to, depths: b } = rows[next]
  const mix = Math.min(1, Math.max(0, (value - from) / (to - from)))
  const out = new Float32Array(a.length)
  for (let i = 0; i < out.length; i++) {
    const start = Math.min(a[i], DEEPEST)
    out[i] = start + (Math.min(b[i], DEEPEST) - start) * mix
  }
  return out
}

function addRow(rows: Row[], row: Row) {
  const at = rows.findIndex(({ value }) => value >= row.value)
  if (at < 0) rows.push(row)
  else rows.splice(at, rows[at].value === row.value ? 1 : 0, row)
}

/**
 * Colors buildings while a storm slider moves. Depths along the slider are fetched once, coarse
 * values first, and every position is blended here, so a drag never waits for the model. The full
 * simulation still runs on release and replaces the preview.
 */
export function createStormPreview(load: Load) {
  const tracks = new Map<string, Track>()
  const listeners = new Set<() => void>()
  let running: AbortController | null = null
  let selected = '' // slider under the pointer
  let moving = '' // slider that `position` belongs to
  let position: number | null = null
  let held = false
  let depths: Float32Array | null = null

  function update() {
    const rows = position === null ? undefined : tracks.get(moving)?.rows
    // Without two rows yet, keep what is on screen. It moves as soon as they arrive.
    if (position !== null && (!rows || rows.length < 2)) return
    if (!rows && !depths) return
    depths = rows ? blendDepths(rows, position!) : null
    listeners.forEach(listener => listener())
  }

  /** A drag beyond the known rows needs the end it is heading for. Otherwise keep to the order. */
  function nextValue(track: Track) {
    const { rows, waiting } = track
    if (position !== null && rows.length && tracks.get(moving) === track) {
      if (position < rows[0].value) return Math.min(...waiting)
      if (position > rows[rows.length - 1].value) return Math.max(...waiting)
    }
    return waiting[0]
  }

  /** One value at a time, always for the slider under the pointer, so nothing waits long for the model. */
  async function fetchRows() {
    if (running) return
    const controller = running = new AbortController()
    for (;;) {
      const track = tracks.get(selected)
      if (!track?.waiting.length) break
      const value = nextValue(track)
      try {
        const depths = await load(track.region, { ...track.request, values: [value] }, controller.signal)
        if (controller.signal.aborted) return
        addRow(track.rows, { value, depths })
        track.waiting = track.waiting.filter(other => other !== value)
        if (tracks.get(moving) === track) update()
      } catch {
        if (controller.signal.aborted) return
        // The preview is optional: the buildings still update when the slider is released.
        if (tracks.get(selected) === track) break
      }
    }
    running = null
  }

  function clear() {
    position = null
    held = false
    update()
  }

  return {
    get depths() { return depths },
    /**
     * Fetch ahead for the slider under the pointer. Every other setting stays as it is.
     * `current` holds the building depths of this storm, when its simulation is on the map.
     */
    prepare(region: string, storm: Storm, axis: StormAxis, range: Range, current?: ArrayLike<number>) {
      const request = { ...storm, [axis]: range.min, axis }
      const key = JSON.stringify([region, request])
      const track = tracks.get(key) ?? { region, request, rows: [], waiting: previewValues(range, storm[axis]) }
      if (current) addRow(track.rows, { value: storm[axis], depths: current })
      tracks.delete(key)
      tracks.set(key, track)
      if (tracks.size > 4) tracks.delete(tracks.keys().next().value!)
      selected = key
      void fetchRows()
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
    /** Leave the model free for a full simulation. Pointing at a slider resumes. */
    pause() { if (!held) selected = '' },
    /** A finished simulation is on the map. */
    settle() { if (!held) clear() },
    clear,
    reset() {
      running?.abort()
      running = null
      tracks.clear()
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
