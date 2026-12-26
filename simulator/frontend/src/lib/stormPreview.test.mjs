import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blendDepths, createStormPreview, previewValues } from './stormPreview.ts'

const storm = { rain: 75, duration: 4, surge: 0, clog: .45 }
const RAIN = { min: 0, max: 200 }
const flush = () => new Promise(resolve => setImmediate(resolve))
// Two buildings: one deepens by 0.4 cm per unit of the slider, the other stays dry.
const depthsAt = values => Uint8Array.from(values.flatMap(value => [value * .4, 0]))

function setup() {
  const calls = [], seen = []
  const preview = createStormPreview((region, request, signal) => {
    const { promise, resolve, reject } = Promise.withResolvers()
    calls.push({ region, request, signal, resolve, reject })
    return promise
  })
  preview.subscribe(() => seen.push(preview.depths && [...preview.depths].map(Math.round)))
  const finish = async (index, depths = depthsAt(calls[index].request.values)) => { calls[index].resolve(depths); await flush() }
  const finishAll = async () => { for (let i = 0; i < calls.length; i++) await finish(i) }
  const prepare = (axis = 'rain', changes = {}, region = 'brays', current) =>
    preview.prepare(region, { ...storm, ...changes }, axis, RAIN, current)
  return { preview, calls, seen, finish, finishAll, prepare }
}

test('nine values cover the slider, starting with the end farther from the current storm', () => {
  const values = previewValues(RAIN, 75)
  assert.deepEqual(values.slice(0, 3), [200, 0, 100])
  assert.deepEqual([...values].sort((a, b) => a - b), [0, 25, 50, 75, 100, 125, 150, 175, 200])
  assert.deepEqual(previewValues(RAIN, 150).slice(0, 3), [0, 200, 100])
  assert.equal(new Set(previewValues(RAIN, 150)).size, 9)
})

test('depths match the model at each row, blend between rows and stay inside the known range', () => {
  const rows = [[0, 0], [50, 10], [200, 80]].map(([value, depth]) => ({ value, depths: [depth, 0] }))
  const at = value => [...blendDepths(rows, value)]
  assert.deepEqual(at(0), [0, 0])
  assert.deepEqual(at(25), [5, 0])
  assert.deepEqual(at(50), [10, 0])
  assert.deepEqual(at(125), [45, 0])
  assert.deepEqual(at(250), [80, 0])
  assert.deepEqual([...blendDepths([{ value: 0, depths: [0] }, { value: 1, depths: [400] }], 1)], [255])
})

test('one distant value is enough to start moving from the storm on the map', async () => {
  const { preview, calls, seen, finish, prepare } = setup()
  prepare('rain', {}, 'brays', [30, 0])
  preview.move(100)
  assert.deepEqual(seen, [], 'nothing to blend with yet')
  await finish(0)
  assert.deepEqual(calls[0].request.values, [200])
  assert.deepEqual(seen, [[40, 0]])
})

test('a drag past the known depths fetches the end it is heading for', async () => {
  const { preview, calls, seen, finish, prepare } = setup()
  prepare('rain', { rain: 60 }, 'brays', [24, 0])
  await finish(0)
  await finish(1)
  assert.deepEqual(calls.map(call => call.request.values[0]), [200, 0, 100])
  prepare('duration', { duration: 60 }, 'brays', [24, 0])
  preview.move(20)
  await finish(2)
  assert.deepEqual(calls[3].request.values, [0], 'the drag went down but the far end loaded first')
  await finish(3)
  assert.deepEqual(seen.at(-1), [8, 0])
})

test('each value is requested once for a whole drag and later drags of the same slider', async () => {
  const { preview, calls, seen, finishAll, prepare } = setup()
  prepare()
  prepare()
  await finishAll()
  assert.equal(calls.flatMap(call => call.request.values).length, 9)
  assert.deepEqual(seen, [], 'pointing at a slider must not change the map')
  for (const rain of [80, 90, 100]) preview.move(rain)
  assert.deepEqual(seen.at(-1), [40, 0])
  preview.release(true)
  assert.deepEqual([...preview.depths], [40, 0], 'the preview waits for the simulation of the chosen storm')
  preview.settle()
  assert.equal(preview.depths, null)
  const before = calls.length
  prepare('rain', { rain: 100 })
  preview.move(50)
  assert.deepEqual(seen.at(-1), [20, 0])
  assert.equal(calls.length, before)
})

test('a full simulation stops further requests; the next drag resumes them', async () => {
  const { preview, calls, finish, prepare } = setup()
  prepare('rain', {}, 'brays', [30, 0])
  await finish(0)
  preview.move(100)
  preview.pause()
  await finish(1)
  assert.equal(calls.length, 3, 'another simulation stopped the slider being dragged')
  preview.release(true)
  preview.pause()
  await finish(2)
  assert.equal(calls.length, 3, 'the preview kept the model busy after release')
  assert.deepEqual([...preview.depths], [40, 0])
  prepare('rain', { rain: 100 })
  assert.deepEqual(calls[3].request.values, [50])
})

test('crossing several sliders continues only with the latest one', async () => {
  const { preview, calls, finish, prepare } = setup()
  for (const axis of ['rain', 'duration', 'surge', 'clog']) prepare(axis, {}, 'brays', [1, 1])
  await finish(0)
  assert.deepEqual(calls.map(call => call.request.axis), ['rain', 'clog'])
  preview.move(100)
  assert.equal(preview.depths, null, 'depths for another slider were shown')
  await finish(1, Uint8Array.of(9, 9))
  assert.ok(preview.depths[0] > 1)
})

test('pointing at another slider while a simulation runs keeps the released preview', async () => {
  const { preview, seen, finishAll, prepare } = setup()
  prepare()
  await finishAll()
  preview.move(100)
  preview.release(true)
  prepare('duration', { rain: 100 }, 'brays', [90, 90])
  await finishAll()
  assert.deepEqual([...preview.depths], [40, 0])
  assert.equal(seen.length, 1)
})

test('an older simulation cannot replace the preview during a new drag', async () => {
  const { preview, finishAll, prepare } = setup()
  prepare()
  await finishAll()
  preview.move(100)
  preview.release(true)
  prepare()
  preview.move(150)
  preview.settle()
  assert.deepEqual([...preview.depths], [60, 0])
  preview.release(false)
  assert.equal(preview.depths, null)
})

test('a failed request leaves the map alone and can be retried; a new region drops late depths', async () => {
  const { preview, calls, seen, finish, prepare } = setup()
  prepare('rain', {}, 'brays', [30, 0])
  preview.move(100)
  calls[0].reject(new Error('busy'))
  await flush()
  assert.deepEqual(seen, [])
  assert.equal(calls.length, 1, 'a failing server was asked again without a new gesture')
  prepare('rain', {}, 'brays', [30, 0])
  assert.equal(calls.length, 2)
  prepare('clog')
  calls[1].reject(new Error('busy'))
  await flush()
  assert.equal(calls[2].request.axis, 'clog', 'a failure on one slider blocked the next')
  preview.reset()
  assert.equal(calls[2].signal.aborted, true)
  await finish(2)
  assert.deepEqual(seen, [])
  prepare('rain', {}, 'meyerland')
  assert.equal(calls[3].region, 'meyerland')
})
