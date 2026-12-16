import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmCount, tmNote, tmSelectable, tmShown } from '../web/src/lib/tm.ts'
import { autoPanels } from '../web/src/lib/logic.ts'

const r = (slug, states, type = 'plugins') => ({
  type, slug, name: slug, installs: 1, percent: 90,
  paths: (type === 'plugins' ? ['dev', 'dev-readme'].map((s) => `wp-plugins/${slug}/${s}`) : [`wp-themes/${slug}`]).map((path, i) => ({ path, state: states[i] })),
})

test('tmSelectable: a row with at least one new path', () => {
  assert.equal(tmSelectable(r('a', ['new', 'new'])), true)
  assert.equal(tmSelectable(r('a', ['in-tm', 'new'])), true)
  assert.equal(tmSelectable(r('a', ['in-tm', 'excluded'])), false)
})

test('tmNote: what a row adds, or why it cannot be picked', () => {
  assert.equal(tmNote(r('a', ['new', 'new'])), 'adds dev + dev-readme')
  assert.equal(tmNote(r('a', ['in-tm', 'new'])), 'adds dev-readme (dev is in the TM)')
  assert.equal(tmNote(r('a', ['excluded', 'new'])), 'adds dev-readme (dev is excluded by your locale)')
  assert.equal(tmNote(r('a', ['in-tm', 'in-tm'])), 'already in the TM')
  assert.equal(tmNote(r('a', ['excluded', 'in-tm'])), 'excluded by your locale')
  assert.equal(tmNote(r('t', ['new'], 'themes')), 'wp-themes/t')
  assert.equal(tmNote(r('t', ['in-tm'], 'themes')), 'already in the TM')
})

test('tmShown: rows that cannot be picked are hidden unless asked for', () => {
  const rows = [r('a', ['new', 'new']), r('b', ['in-tm', 'in-tm'])]
  assert.deepEqual(tmShown(rows, false).map((x) => x.slug), ['a'])
  assert.deepEqual(tmShown(rows, true).map((x) => x.slug), ['a', 'b'])
})

test('tmCount: plugins, themes and the new paths they add', () => {
  const plugins = [r('a', ['new', 'new']), r('b', ['in-tm', 'new']), r('c', ['new', 'new'])]
  const themes = [r('t', ['new'], 'themes')]
  assert.deepEqual(tmCount(plugins, themes, new Set(['plugins:a', 'plugins:b', 'themes:t', 'plugins:gone'])), { plugins: 2, themes: 1, paths: 4 })
})

test('autoPanels: the TM view refreshes old Top 500 lists like the Top 500 view', () => {
  const p = (fetchedAt) => ({ fetchedAt, pending: false, maxAge: 1000 })
  const x = { pausedUntil: null, minAgeMs: 1000, waiting: {}, requests: null, top: { plugins: p(null), themes: p(5000) } }
  assert.deepEqual(autoPanels('tm', 'most', x, 5500, new Map()), ['stats:plugins'])
})
