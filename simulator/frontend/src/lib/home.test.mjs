import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildingCentroids, buildingRing, cmToInches, nearestBuilding, riskLevel } from './home.ts'

test('riskLevel bands at their boundaries', () => {
  assert.equal(riskLevel(0), 'dry')
  assert.equal(riskLevel(4.99), 'dry')
  assert.equal(riskLevel(5), 'minor')
  assert.equal(riskLevel(15), 'minor')
  assert.equal(riskLevel(15.01), 'flooded')
  assert.equal(riskLevel(50), 'flooded')
  assert.equal(riskLevel(50.01), 'deep')
  assert.equal(riskLevel(300), 'deep')
})

test('riskLevel treats missing or negative depth as dry', () => {
  assert.equal(riskLevel(NaN), 'dry')
  assert.equal(riskLevel(-3), 'dry')
})

test('cmToInches', () => {
  assert.equal(cmToInches(2.54), 1)
})

// Two closed unit squares: [0,0]-[1,1] and [10,0]-[11,1].
const sq = (x) => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]
const positions = [...sq(0), ...sq(10)].flatMap(([x, y]) => [x, y, 0])
const starts = [0, 5, 10]

test('centroids ignore the closing vertex', () => {
  assert.deepEqual([...buildingCentroids(positions, starts, 2)], [0.5, 0.5, 10.5, 0.5])
})

test('nearestBuilding picks the closest centroid', () => {
  const c = buildingCentroids(positions, starts, 2)
  assert.equal(nearestBuilding(c, [2, 0.5]), 0)
  assert.equal(nearestBuilding(c, [9, 0.5]), 1)
  assert.equal(nearestBuilding(new Float64Array(0), [0, 0]), -1)
})

test('buildingRing returns the footprint', () => {
  assert.equal(buildingRing(positions, starts, 1)[0][0], 10)
  assert.equal(buildingRing(positions, starts, 1).length, 5)
})
