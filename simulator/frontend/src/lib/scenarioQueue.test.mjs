import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScenarioQueue } from './scenarioQueue.ts'

const original = { rain: 75, duration: 4, surge: 0, clog: .45, hospital: 'h1', dest: 'museum', vehicle: 'ambulance' }
const clear = { ...original, clog: 0 }
const flush = () => new Promise(resolve => setImmediate(resolve))

function setup() {
  const calls = [], frames = [], errors = []
  const queue = createScenarioQueue((region, request, signal) => {
    const { promise, resolve, reject } = Promise.withResolvers()
    calls.push({ region, request, signal, resolve, reject })
    return promise
  }, frame => frames.push(frame), error => errors.push(error))
  const send = (request, region = 'brays') => queue.send(region, request)
  const finish = async (index, result = { id: index }) => {
    calls[index].resolve(result)
    await flush()
  }
  return { calls, frames, errors, queue, send, finish }
}

test('returning to a completed edit cancels late results and clears queued work', async () => {
  const { send, finish, calls, frames, errors } = setup()
  send(original)
  await finish(0)
  send(clear)
  send({ ...clear, rain: 25 })
  send({ ...original })
  assert.equal(calls[1].signal.aborted, true)
  assert.equal(frames.length, 2)
  assert.equal(frames[1].result, frames[0].result)
  await finish(1) // simulate an API that finished decoding just after cancellation
  assert.equal(calls.length, 2)
  assert.equal(frames.length, 2)
  send(clear)
  assert.equal(calls.length, 3)
  assert.deepEqual(errors, [])
})

test('rapid edits coalesce, identical requests share one response, changed routes suppress old results', async () => {
  const { send, finish, calls, frames } = setup()
  send(original)
  send(clear)
  send({ ...original })
  await finish(0)
  assert.equal(calls.length, 1)
  send({ ...original, rain: 50 })
  send({ ...original, rain: 51 })
  send({ ...original, rain: 52 })
  await finish(1)
  assert.equal(frames.at(-1).request.rain, 50)
  assert.equal(calls.at(-1).request.rain, 52)
  send({ ...original, hospital: 'h2' })
  await finish(2)
  assert.equal(frames.at(-1).request.rain, 50)
  await finish(3)
  assert.equal(frames.at(-1).request.hospital, 'h2')
})

test('exact request keys distinguish vehicles, pins, tracks, drainage and region', async () => {
  const { send, finish, calls } = setup()
  const event = { kind: 'flood', radius_km: 2, track: [[-95.4, 29.75]] }
  const start = [-95.42, 29.76]
  const edits = [original, clear, { ...clear, vehicle: 'sedan' },
    { ...clear, dest_lonlat: start },
    { ...clear, trip: { start, end: [-95.37, 29.76] } },
    { ...clear, trip: { start, end: [-95.36, 29.76] } },
    { ...clear, event }, { ...clear, event: { ...event, track: [start] } }]
  for (const [i, edit] of edits.entries()) {
    send(edit)
    assert.equal(calls.length, i + 1)
    await finish(i)
    send(structuredClone(edit))
    assert.equal(calls.length, i + 1)
  }
  send(edits.at(-1), 'another-region')
  assert.equal(calls.length, edits.length + 1)
})

test('touching a result keeps it in the three-entry cache and reset discards all region data', async () => {
  const { send, finish, calls, queue } = setup()
  for (const rain of [0, 1, 2]) {
    send({ ...original, rain })
    await finish(rain)
  }
  send({ ...original, rain: 0 })
  send({ ...original, rain: 3 })
  await finish(3)
  send({ ...original, rain: 0 })
  assert.equal(calls.length, 4)
  send({ ...original, rain: 1 })
  assert.equal(calls.length, 5)
  queue.reset()
  assert.equal(calls[4].signal.aborted, true)
  send({ ...original, rain: 0 })
  assert.equal(calls.length, 6)
})

test('failures are retryable and cancelled work cannot overwrite a later successful edit', async () => {
  const { send, finish, calls, queue, errors, frames } = setup()
  send(original)
  calls[0].reject(new Error('offline'))
  await flush()
  assert.equal(errors.length, 1)
  send(original)
  queue.cancel()
  send(clear)
  calls[1].reject(new Error('cancelled'))
  await finish(2)
  assert.equal(errors.length, 1)
  assert.equal(frames.length, 1)
  assert.deepEqual(frames[0].request, clear)
})
