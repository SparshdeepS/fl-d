import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WebMercatorViewport } from '@math.gl/web-mercator'
import { fitEventTrack, fitTrip } from './trackCamera.ts'

test('both trip paths fit at once on desktop, phones and short landscape maps', () => {
  const view = { longitude: -95.405, latitude: 29.70, zoom: 13.82, pitch: 52, bearing: -18 }
  const dry = [[-95.398, 29.716], [-95.391, 29.72], [-95.385, 29.725]]
  const detour = [dry[0], [-95.402, 29.718], [-95.383, 29.725], dry.at(-1)]
  const paths = [...dry, ...detour]
  for (const [width, height] of [[320, 410], [390, 650], [720, 207], [1094, 704], [1440, 740]]) {
    const next = fitTrip(view, paths, width, height, true)
    const camera = new WebMercatorViewport({ width, height, ...next })
    for (const p of paths) {
      const [x, y] = camera.project(p)
      assert.ok(x >= 60 && x <= width - 60)
      assert.ok(y >= Math.min(136, height * 0.36) && y <= height - Math.min(176, height * 0.36))
    }
    assert.deepEqual(fitTrip(next, [...detour, ...dry], width, height, true), next)
  }
})

test('fitting a committed track keeps all points in the accessible map area on touch and desktop', () => {
  const view = { longitude: -95.37, latitude: 29.76, zoom: 14, pitch: 55, bearing: -28 }
  const points = [[-95.39845, 29.79769], [-95.43194, 29.73121]]
  for (const [width, height, rail] of [[390, 650, 0], [1440, 740, 332]]) {
    const next = fitEventTrack(view, points, width, height, rail, 100)
    assert.equal(next.pitch, view.pitch)
    assert.equal(next.bearing, view.bearing)
    const camera = new WebMercatorViewport({ width, height, ...next })
    for (const p of points) {
      const [x, y] = camera.project(p)
      assert.ok(x >= 24 && x <= width - rail - 44)
      assert.ok(y >= 100 && y <= height - 60)
    }
    assert.equal(fitEventTrack(next, points, width, height, rail, 100), next)
  }
})
