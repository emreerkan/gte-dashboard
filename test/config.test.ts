import { test } from 'node:test'
import assert from 'node:assert/strict'
import { env } from '../src/config.ts'

test('env defaults', () => {
  assert.deepEqual(env({}), { port: 3030, host: '127.0.0.1', dataDir: './data', basePath: '/gte-dashboard', gapMs: 3000 })
})

test('GAP_MS can slow the pace but never go below 3 s', () => {
  assert.equal(env({ GAP_MS: '10000' }).gapMs, 10_000)
  assert.equal(env({ GAP_MS: '500' }).gapMs, 3000)
  assert.equal(env({ GAP_MS: 'abc' }).gapMs, 3000)
})
