import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDark, parseTheme } from '../web/src/lib/theme.ts'

test('parseTheme: light, dark or system; anything else is system', () => {
  assert.equal(parseTheme('light'), 'light')
  assert.equal(parseTheme('dark'), 'dark')
  assert.equal(parseTheme('system'), 'system')
  for (const v of [null, '', 'Dark', 'blue']) assert.equal(parseTheme(v), 'system', String(v))
})

test('isDark: a fixed choice wins; system follows the OS', () => {
  assert.equal(isDark('dark', false), true)
  assert.equal(isDark('light', true), false)
  assert.equal(isDark('system', true), true)
  assert.equal(isDark('system', false), false)
})
