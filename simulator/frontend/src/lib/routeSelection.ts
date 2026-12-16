import type { Meta, SimRequest } from './api'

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
  return { preset, vehicle, hospital, dest, panel, controls: { rain, duration, surge, clog } } as const
}

/** Storm changes can stream; a result for another route selection cannot. */
export function sameRouteSelection(a: SimRequest, b: SimRequest): boolean {
  return a.event === b.event && a.vehicle === b.vehicle && a.hospital === b.hospital &&
    a.dest === b.dest && a.dest_lonlat?.[0] === b.dest_lonlat?.[0] &&
    a.dest_lonlat?.[1] === b.dest_lonlat?.[1] &&
    a.trip?.start[0] === b.trip?.start[0] && a.trip?.start[1] === b.trip?.start[1] &&
    a.trip?.end[0] === b.trip?.end[0] && a.trip?.end[1] === b.trip?.end[1]
}
