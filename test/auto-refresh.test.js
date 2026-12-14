import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseAutoRefresh, storeAutoRefresh } from '../web/src/lib/auto-refresh.ts'

test('parseAutoRefresh: on unless the stored value is "off"', () => {
  assert.equal(parseAutoRefresh('off'), false)
  for (const v of [null, undefined, '', 'on', 'OFF', '0']) assert.equal(parseAutoRefresh(v), true, String(v))
})

test('storeAutoRefresh: off is stored as "off"; on removes the key (the default)', () => {
  assert.equal(storeAutoRefresh(false), 'off')
  assert.equal(storeAutoRefresh(true), null)
})
