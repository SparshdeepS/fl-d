import type { Meta } from './api'

/** Keep the map comparison and route panel at the same precision. */
export function tripTime(seconds: number): string {
  const rounded = Math.round(seconds)
  if (rounded < 60) return `${rounded} s`
  const remainder = rounded % 60
  return `${Math.floor(rounded / 60)} min${remainder ? ` ${remainder} s` : ''}`
}

/** Accept a complete, catalog-backed trip only in the requested study area. */
export function readTrip(meta: Meta, query: URLSearchParams) {
  const preset = query.get('preset')
  const hospital = query.get('hospital')
  const dest = query.get('dest')
  const vehicle = query.get('vehicle')
  const panel = query.get('panel')
  if (query.get('zone') !== meta.region.id ||
      !preset || !Object.hasOwn(meta.presets, preset) ||
      !vehicle || !Object.hasOwn(meta.vehicles, vehicle) ||
      !hospital || !meta.hospitals.some(point => point.id === hospital) ||
      !dest || !meta.neighborhoods.some(point => point.id === dest) ||
      (panel !== 'storm' && panel !== 'impact' && panel !== 'relief')) return null
  const { rain, duration, surge, clog } = meta.presets[preset]
  // Only the bundled clear-drain intervention may override a catalog value.
  if (query.get('drains') === 'clear') {
    return { preset: null, vehicle, hospital, dest, panel, restoreClog: clog || null, controls: { rain, duration, surge, clog: 0 } } as const
  }
  return { preset, vehicle, hospital, dest, panel, controls: { rain, duration, surge, clog } } as const
}
