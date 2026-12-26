import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blendDepths, createStormPreview, previewValues } from './stormPreview.ts'

const storm = { rain: 75, duration: 4, surge: 0, clog: .45 }
const RAIN = { min: 0, max: 200 }
const flush = () => new Promise(resolve => setImmediate(resolve))
// Two buildings: one gains 10 cm per step along the slider, the other stays dry.
const rows = () => Uint8Array.from({ length: 18 }, (_, i) => i % 2 ? 0 : i * 5)

function setup() {
  const calls = [], seen = []
  const preview = createStormPreview((region, request, signal) => {
    const { promise, resolve, reject } = Promise.withResolvers()
    calls.push({ region, request, signal, resolve, reject })
    return promise
  })
  preview.subscribe(() => seen.push(preview.depths && [...preview.depths]))
  const finish = async (index, depths = rows()) => { calls[index].resolve(depths); await flush() }
  const prepare = (axis = 'rain', changes = {}, region = 'brays') => preview.prepare(region, { ...storm, ...changes }, axis, RAIN)
  return { preview, calls, seen, finish, prepare }
}

test('depths match the model at each row, blend between rows and stay inside the slider range', () => {
  const values = previewValues(RAIN)
  assert.deepEqual(values, [0, 25, 50, 75, 100, 125, 150, 175, 200])
  const at = value => [...blendDepths({ values, depths: rows() }, value)]
  assert.deepEqual(at(0), [0, 0])
  assert.deepEqual(at(25), [10, 0])
  assert.deepEqual(at(62.5), [25, 0])
  assert.deepEqual(at(200), [80, 0])
  assert.deepEqual(at(250), [80, 0])
  assert.deepEqual(previewValues({ min: .25, max: 24 }).at(-1), 24)
})

test('one request covers a whole drag and later drags of the same slider', async () => {
  const { preview, calls, seen, finish, prepare } = setup()
  prepare()
  prepare()
  await finish(0)
  assert.deepEqual(seen, [], 'pointing at a slider must not change the map')
  for (const rain of [80, 90, 100]) preview.move(rain)
  assert.deepEqual(seen.at(-1), [40, 0])
  preview.release(true)
  assert.deepEqual([...preview.depths], [40, 0], 'the preview waits for the simulation of the chosen storm')
  preview.settle()
  assert.equal(preview.depths, null)
  prepare('rain', { rain: 100 })
  preview.move(50)
  assert.deepEqual(seen.at(-1), [20, 0])
  assert.equal(calls.length, 1)
})

test('a drag that starts before the depths arrive is drawn at its latest position', async () => {
  const { preview, seen, finish, prepare } = setup()
  prepare()
  preview.move(80)
  preview.move(125)
  assert.deepEqual(seen, [])
  await finish(0)
  assert.deepEqual(seen, [[50, 0]])
})

test('crossing several sliders queues only the latest one', async () => {
  const { preview, calls, finish, prepare } = setup()
  for (const axis of ['rain', 'duration', 'surge', 'clog']) prepare(axis)
  await finish(0)
  assert.deepEqual(calls.map(call => call.request.axis), ['rain', 'clog'])
  preview.move(100)
  assert.equal(preview.depths, null, 'depths for another slider were shown')
  await finish(1)
  assert.deepEqual([...preview.depths], [40, 0])
})

test('pointing at another slider while a simulation runs keeps the released preview', async () => {
  const { preview, seen, finish, prepare } = setup()
  prepare()
  await finish(0)
  preview.move(100)
  preview.release(true)
  prepare('duration', { rain: 100 })
  await finish(1, new Uint8Array(18).fill(200))
  assert.deepEqual([...preview.depths], [40, 0])
  assert.equal(seen.length, 1)
})

test('an older simulation cannot replace the preview during a new drag', async () => {
  const { preview, finish, prepare } = setup()
  prepare()
  await finish(0)
  preview.move(100)
  preview.release(true)
  preview.move(150)
  preview.settle()
  assert.deepEqual([...preview.depths], [60, 0])
  preview.release(false)
  assert.equal(preview.depths, null)
})

test('a failed request leaves the map alone and can be retried; a new region drops late depths', async () => {
  const { preview, calls, seen, finish, prepare } = setup()
  prepare()
  preview.move(100)
  calls[0].reject(new Error('busy'))
  await flush()
  assert.deepEqual(seen, [])
  prepare()
  assert.equal(calls.length, 2)
  preview.reset()
  assert.equal(calls[1].signal.aborted, true)
  await finish(1)
  assert.deepEqual(seen, [])
  prepare('rain', {}, 'meyerland')
  await finish(2)
  assert.equal(calls[2].region, 'meyerland')
})
