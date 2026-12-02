import { test } from 'node:test'
import assert from 'node:assert/strict'
import { env } from '../src/config.ts'

test('env defaults', () => {
  assert.deepEqual(env({}), { port: 3030, host: '127.0.0.1', dataDir: './data', basePath: '/gte-dashboard', gapMs: 3000, autoRefresh: false, nightly: { h: 23, m: 18 } })
})

test('GAP_MS can slow the pace but never go below 3 s', () => {
  assert.equal(env({ GAP_MS: '10000' }).gapMs, 10_000)
  assert.equal(env({ GAP_MS: '500' }).gapMs, 3000)
  assert.equal(env({ GAP_MS: 'abc' }).gapMs, 3000)
})

test('AUTO_REFRESH=1 turns on the refresh on interaction; anything else leaves it off', () => {
  assert.equal(env({ AUTO_REFRESH: '1' }).autoRefresh, true)
  for (const v of ['0', '', 'yes', 'true ']) assert.equal(env({ AUTO_REFRESH: v }).autoRefresh, false, v)
})

test('NIGHTLY_UTC sets the night run time; off or a bad value turns it off', () => {
  assert.deepEqual(env({ NIGHTLY_UTC: '02:30' }).nightly, { h: 2, m: 30 })
  for (const v of ['off', '', '25:00']) assert.equal(env({ NIGHTLY_UTC: v }).nightly, null, v)
})
