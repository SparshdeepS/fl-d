import assert from 'node:assert/strict'
import { test } from 'node:test'
import { forecastScenario, formatRate, parseDuration, sumNext72h } from './forecast.ts'

const now = Date.parse('2026-12-01T00:00:00Z')
const at = (h) => new Date(now + h * 3_600_000).toISOString()
const v = (startH, dur, value) => ({ validTime: `${at(startH)}/${dur}`, value })
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`)

test('parseDuration reads NWS durations', () => {
  assert.equal(parseDuration('PT6H'), 6 * 3_600_000)
  assert.equal(parseDuration('P1DT3H'), 27 * 3_600_000)
  assert.equal(parseDuration('PT30M'), 1_800_000)
  assert.ok(Number.isNaN(parseDuration('6H')))
  assert.ok(Number.isNaN(parseDuration('P')))
})

test('intervals fully inside the window count in full', () => {
  const r = sumNext72h([v(0, 'PT6H', 4), v(6, 'PT6H', 2), v(12, 'PT6H', 0)], now)
  close(r.totalMm, 6)
  close(r.wetHours, 12)
})

test('partial overlaps are prorated at both ends of the window', () => {
  // Starts 2 h before now: 4 of 6 h inside → 4 mm of 6.
  // Starts at 70 h: 2 of 6 h inside → 1 mm of 3.
  const r = sumNext72h([v(-2, 'PT6H', 6), v(70, 'PT6H', 3)], new Date(now))
  close(r.totalMm, 4 + 1)
  close(r.wetHours, 4 + 2)
})

test('intervals outside the window are ignored', () => {
  const r = sumNext72h([v(-12, 'PT6H', 10), v(-6, 'PT6H', 10), v(72, 'PT6H', 10), v(100, 'P1D', 5)], now)
  assert.equal(r.totalMm, 0)
  assert.equal(r.wetHours, 0)
})

test('unreadable entries are skipped', () => {
  const r = sumNext72h([{ validTime: 'nonsense', value: 5 }, v(0, 'PT1H', null), v(0, 'PT1H', 2)], now)
  close(r.totalMm, 2)
  close(r.wetHours, 1)
})

test('forecastScenario maps onto slider limits', () => {
  assert.deepEqual(forecastScenario({ totalMm: 60, wetHours: 12 }), { duration: 12, rain: 5 })
  assert.deepEqual(forecastScenario({ totalMm: 0, wetHours: 0 }), { duration: 1, rain: 0 })
  assert.deepEqual(forecastScenario({ totalMm: 120, wetHours: 48 }), { duration: 24, rain: 5 })
  assert.deepEqual(forecastScenario({ totalMm: 100, wetHours: 0.1 }), { duration: 0.25, rain: 200 })
})

test('forecastScenario snaps duration to the slider step and keeps the total', () => {
  const r = forecastScenario({ totalMm: 8.8, wetHours: 15.35 })
  assert.equal(r.duration, 15.25)
  close(r.rain * r.duration, 8.8)
  assert.equal(forecastScenario({ totalMm: 3, wetHours: 0.6 }).duration, 0.5)
})

test('formatRate keeps one decimal for light rain only', () => {
  assert.equal(formatRate(0.58), '0.6')
  assert.equal(formatRate(0), '0')
  assert.equal(formatRate(65), '65')
  assert.equal(formatRate(12.4), '12')
})
