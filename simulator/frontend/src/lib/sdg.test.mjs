import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sdgFigures } from './sdg.ts'

test('per 100k, vulnerable shares, and null SVI tracts skipped from shares only', () => {
  const tracts = [{ population: 1000, svi: 0.9 }, { population: 3000, svi: 0.2 }, { population: 1000, svi: null }]
  const r = sdgFigures(tracts, [{ flooded: 30 }, { flooded: 10 }, { flooded: 10 }])
  assert.equal(r.affected, 50)
  assert.equal(r.per100k, 1000)
  assert.equal(r.vulnFloodShare, 0.75)
  assert.equal(r.vulnPopShare, 0.25)
})

test('no flooding and no population', () => {
  assert.equal(sdgFigures([{ population: 10, svi: 0.5 }], [{ flooded: 0 }]).vulnFloodShare, null)
  assert.equal(sdgFigures([], []).per100k, null)
})
