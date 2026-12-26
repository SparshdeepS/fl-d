/**
 * NWS quantitative precipitation forecast (QPF) → a flŭd storm.
 * api.weather.gov: /points/{lat},{lon} gives the forecast grid; its gridData carries
 * quantitativePrecipitation as [{ validTime: "start/ISO8601-duration", value: mm }].
 */

export type QpfValue = { validTime: string; value: number | null }
export type ForecastRain = { totalMm: number; wetHours: number; updateTime: string | null }
export type Range = { min: number; max: number }

/** Slider limits shared with ControlPanel. */
export const RAIN_RANGE: Range = { min: 0, max: 200 }
export const DURATION_RANGE: Range = { min: 0.25, max: 24 }
export const SURGE_RANGE: Range = { min: 0, max: 3 }
export const CLOG_RANGE: Range = { min: 0, max: 1 }
/** Duration slider step (h). */
export const DURATION_STEP = 0.25

const HOUR = 3_600_000
const WINDOW_H = 72

/** ISO 8601 duration (PnDTnHnMnS; weeks too) in milliseconds, or NaN if it can't be read. */
export function parseDuration(text: string): number {
  const m = /^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(text)
  if (!m || text === 'P' || text.endsWith('T')) return NaN
  const [w, d, h, min, s] = m.slice(1).map((v) => (v ? Number(v) : 0))
  return (((w * 7 + d) * 24 + h) * 60 + min) * 60_000 + s * 1000
}

/**
 * Rain forecast over [now, now + 72 h]. Each interval's mm are prorated by the share of it
 * inside the window; wetHours counts the in-window hours of intervals with rain (> 0).
 * Unreadable entries are skipped.
 */
export function sumNext72h(values: QpfValue[], now: Date | number): { totalMm: number; wetHours: number } {
  const from = typeof now === 'number' ? now : now.getTime()
  const to = from + WINDOW_H * HOUR
  let totalMm = 0
  let wetMs = 0
  for (const { validTime, value } of values) {
    const [startText, durationText] = validTime.split('/')
    const start = Date.parse(startText)
    const length = parseDuration(durationText ?? '')
    if (!Number.isFinite(start) || !(length > 0) || typeof value !== 'number' || !Number.isFinite(value)) continue
    const overlap = Math.min(to, start + length) - Math.max(from, start)
    if (overlap <= 0) continue
    totalMm += (value * overlap) / length
    if (value > 0) wetMs += overlap
  }
  return { totalMm, wetHours: wetMs / HOUR }
}

/** Rain rate for display: one decimal below 10 mm/h so light forecast rain doesn't read as 0 or 1. */
export const formatRate = (mmPerHour: number) => (mmPerHour < 10 && !Number.isInteger(mmPerHour) ? mmPerHour.toFixed(1) : mmPerHour.toFixed(0))

const clamp = (v: number, { min, max }: Range) => Math.min(max, Math.max(min, v))

/**
 * Map a forecast onto the scenario sliders: duration = wet hours (1 h if dry), snapped to the
 * slider step and clamped; rain = total ÷ duration (mm/h), clamped. The rain rate is not rounded,
 * so rain × duration keeps the forecast total unless a clamp applies.
 */
export function forecastScenario({ totalMm, wetHours }: { totalMm: number; wetHours: number },
  rainRange: Range = RAIN_RANGE, durationRange: Range = DURATION_RANGE) {
  const hours = wetHours > 0 ? wetHours : 1
  const duration = clamp(Math.round(hours / DURATION_STEP) * DURATION_STEP, durationRange)
  const rain = clamp(totalMm / duration, rainRange)
  return { duration, rain }
}

export type ForecastFailure = 'outside' | 'unavailable' | 'invalid'
export type ForecastState =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'done'; data: ForecastRain; applied: { rain: number; duration: number } }
  | { state: 'error'; reason: ForecastFailure }
export class ForecastError extends Error {
  reason: ForecastFailure
  constructor(reason: ForecastFailure) {
    super(reason)
    this.reason = reason
  }
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) }, { once: true })
})

/** GET JSON from api.weather.gov. Its grid endpoints fail intermittently, so a 5xx or network error is retried once. */
async function getJson(url: string, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    let response: Response
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/geo+json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
      })
    } catch (error) {
      if (signal.aborted || attempt > 0) throw signal.aborted ? error : new ForecastError('unavailable')
      await wait(800, signal)
      continue
    }
    if (response.status === 404) throw new ForecastError('outside')
    if (response.status >= 500 && attempt === 0) { await wait(800, signal); continue }
    if (!response.ok) throw new ForecastError('unavailable')
    try { return await response.json() } catch { throw new ForecastError('invalid') }
  }
}

/** Rainfall forecast for the next 72 h at a point (NWS covers the US only). */
export async function fetchForecastRain(lat: number, lon: number, signal: AbortSignal, now = Date.now()): Promise<ForecastRain> {
  const point = await getJson(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, signal)
  const gridUrl = point?.properties?.forecastGridData
  if (typeof gridUrl !== 'string' || !gridUrl.startsWith('https://api.weather.gov/')) throw new ForecastError('invalid')
  const grid = await getJson(gridUrl, signal)
  const values = grid?.properties?.quantitativePrecipitation?.values
  if (!Array.isArray(values)) throw new ForecastError('invalid')
  const updateTime = typeof grid.properties.updateTime === 'string' ? grid.properties.updateTime : null
  return { ...sumNext72h(values, now), updateTime }
}
