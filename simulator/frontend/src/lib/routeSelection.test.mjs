import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTrip, tripTime } from './routeSelection.ts'
import { sameRouteSelection } from './scenarioQueue.ts'

const request = { rain: 25, duration: 1, surge: 0, clog: .1,
  vehicle: 'ambulance', hospital: 'hospital-a', dest_lonlat: [-95.38, 29.76] }

const controls = { rain: 75, duration: 4, surge: 0, clog: 0.45 }
const meta = {
  region: { id: 'area' },
  presets: { taxday: { ...controls, label: 'Extreme rainfall' } },
  hospitals: [{ id: 'hospital-a' }],
  neighborhoods: [{ id: 'neighborhood' }],
  vehicles: { ambulance: { clearance_m: 0.3 } },
}
const link = { preset: 'taxday', vehicle: 'ambulance', hospital: 'hospital-a', dest: 'neighborhood' }

test('round travel times before splitting them into minutes and seconds', () => {
  assert.equal(tripTime(0), '0 s')
  assert.equal(tripTime(59.6), '1 min')
  assert.equal(tripTime(110.8), '1 min 51 s')
  assert.equal(tripTime(405.1), '6 min 45 s')
})

test('a trip opens the requested panel with values from the catalog', () => {
  for (const panel of ['storm', 'impact', 'relief']) {
    const query = new URLSearchParams({ ...link, zone: 'area', panel, rain: '500' })
    assert.deepEqual(readTrip(meta, query), { ...link, controls, panel })
  }
})

test('ordinary zone links and incomplete, unsupported or mismatched trips do not open a preset', () => {
  assert.equal(readTrip(meta, new URLSearchParams({ zone: 'area' })), null)
  const valid = { ...link, zone: 'area', panel: 'storm' }
  for (const key of Object.keys(valid)) {
    for (const bad of ['', 'unknown', 'constructor', '__proto__']) {
      assert.equal(readTrip(meta, new URLSearchParams({ ...valid, [key]: bad })), null)
    }
  }
})

test('the clear-drains comparison keeps the catalog storm without labeling it an unmodified preset', () => {
  const original = { ...link, zone: 'area', panel: 'impact' }
  const query = new URLSearchParams({ ...original, drains: 'clear', clog: '1', rain: '99' })
  assert.deepEqual(readTrip(meta, query), {
    ...link, preset: null, panel: 'impact', restoreClog: .45, controls: { ...controls, clog: 0 },
  })
  query.set('drains', '40')
  assert.deepEqual(readTrip(meta, query).controls, controls)
  assert.equal(meta.presets.taxday.clog, .45)
})

test('continuous storm edits permit intermediate results while newer inputs are queued', () => {
  for (let rain = 26; rain < 150; rain++) {
    assert.equal(sameRouteSelection(request, { ...request, rain, duration: 3, surge: 1, clog: .5 }), true)
  }
})

test('new endpoints or vehicle reject an obsolete route result', () => {
  for (const change of [
    { hospital: 'hospital-b' }, { vehicle: 'sedan' },
    { event: { kind: 'flood', radius_km: 2, track: [[-95.38, 29.76]] } },
    { dest_lonlat: [-95.39, 29.76] }, { dest_lonlat: [-95.38, 29.77] },
    { dest_lonlat: undefined, dest: 'houston-heights' },
  ]) assert.equal(sameRouteSelection(request, { ...request, ...change }), false)
})

test('changing either trip endpoint invalidates the pending comparison', () => {
  const trip = { start: [-95.38, 29.76], end: [-95.36, 29.75] }
  const first = { ...request, trip }
  assert.equal(sameRouteSelection(first, { ...request, trip: structuredClone(trip) }), true)
  assert.equal(sameRouteSelection(first, { ...request, trip: { ...trip, start: [-95.37, 29.76] } }), false)
  assert.equal(sameRouteSelection(first, { ...request, trip: { ...trip, end: [-95.36, 29.74] } }), false)
})
