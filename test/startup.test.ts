import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settleStartup } from '../src/startup.ts'

function fakeState(init: Record<string, unknown>) {
  const data = new Map(Object.entries(init))
  return { data, get: (k: string) => data.get(k), set: (k: string, v: unknown) => { data.set(k, v) } }
}
const run = { paths: ['wp/dev', 'wp/6.9.x'], bust: ['wp/dev'] }

test('normal start: resumes the saved run once and keeps the night run time', () => {
  const s = fakeState({ 'refresh:pending': run, 'nightly:lastRun': 123 })
  assert.deepEqual(settleStartup(s, false), run)
  assert.deepEqual(s.get('refresh:pending'), { paths: [], bust: [] }, 'used once')
  assert.equal(s.get('nightly:lastRun'), 123)
})

test('normal start: a broken saved run is ignored', () => {
  assert.equal(settleStartup(fakeState({ 'refresh:pending': { paths: 'x' } }), false), null)
  assert.equal(settleStartup(fakeState({}), false), null)
})

test('read-only start: drops the saved run and forgets the night run time, so the next normal start sends nothing at once', () => {
  const s = fakeState({ 'refresh:pending': run, 'nightly:lastRun': 123 })
  assert.equal(settleStartup(s, true), null)
  assert.deepEqual(s.get('refresh:pending'), { paths: [], bust: [] })
  assert.equal(s.get('nightly:lastRun'), null, 'a null time makes the scheduler wait for the next slot')
})
