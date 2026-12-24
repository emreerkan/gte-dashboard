import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildStatus, listLocales } from '../src/view.ts'
import { createStore } from '../src/store.ts'
import { parseAnswer } from '../src/sets.ts'

const NOW = 1_800_000_000_000
const projects = [
  { path: 'wp/dev', label: 'WordPress (dev)' },
  { path: 'meta/forums', label: 'Meta: Forums' },
  { path: 'wp/7.1.x', label: 'WordPress 7.1.x' },
]
const idle = { running: false, queued: 0, pausedUntil: null, progress: null }

function seeded() {
  const store = createStore(join(mkdtempSync(join(tmpdir(), 'gte-view-')), 'store.json'))
  store.saveOk('wp/dev', parseAnswer(readFileSync('test/fixtures/wp-dev.json', 'utf8')), NOW - 60_000)
  store.saveOk('meta/forums', parseAnswer(readFileSync('test/fixtures/meta-forums.json', 'utf8')), NOW - 120_000)
  return store
}
const row = (s: ReturnType<typeof buildStatus>, path: string) => s!.rows.find((r) => r.path === path)!

test('missing set is no-set, not zero', () => {
  const s = buildStatus('de/formal', projects, seeded(), idle, NOW)!
  const r = row(s, 'meta/forums')
  assert.equal(r.state, 'no-set')
  assert.equal(r.percent, null)
  assert.equal(r.links, null)
  assert.equal(r.needsTranslation, false)
  assert.equal(r.needsReview, false)
  assert.equal(r.fetchedAt, NOW - 120_000)
  assert.deepEqual(s.locale, { key: 'de/formal', name: 'German (Formal)', wpLocale: 'de_DE_formal' })
})

test('needs-work flags for it', () => {
  const s = buildStatus('it', projects, seeded(), idle, NOW)!
  const dev = row(s, 'wp/dev')
  assert.equal(dev.state, 'ok')
  assert.equal(dev.needsReview, true)
  assert.equal(dev.needsTranslation, true, 'fuzzy 4 counts as translation work')
  assert.deepEqual([dev.percent, dev.waiting, dev.untranslated, dev.fuzzy], [98, 103, 0, 4])
  assert.equal(dev.links!.waiting, 'https://translate.wordpress.org/projects/wp/dev/it/default/?filters%5Bstatus%5D=waiting')
  const forums = row(s, 'meta/forums')
  assert.equal(forums.needsReview, false)
  assert.equal(forums.needsTranslation, false)
  assert.equal(dev.label, 'WordPress (dev)')
  assert.equal(s.rows.length, 3)
  assert.equal(s.now, NOW)
})

test('left is every string without an approved translation', () => {
  const s = buildStatus('it', projects, seeded(), idle, NOW)!
  assert.equal(row(s, 'wp/dev').left, 4)
  assert.equal(row(s, 'meta/forums').left, 0)
  assert.equal(row(buildStatus('de/formal', projects, seeded(), idle, NOW)!, 'meta/forums').left, null, 'no set')
})

test('strings in no other count still need work', () => {
  const store = createStore(join(mkdtempSync(join(tmpdir(), 'gte-view-')), 'store.json'))
  const set = (over: object) => ({ locale: 'mai', slug: 'default', name: 'Maithili', wp_locale: 'mai', current_count: 90, all_count: 100, untranslated_count: 0, waiting_count: 0, fuzzy_count: 0, percent_translated: 90, last_modified: null, ...over })
  const save = (path: string, over: object) => store.saveOk(path, parseAnswer(JSON.stringify({ translation_sets: [set(over)] })), NOW)
  save('wp/dev', {})
  save('meta/forums', { waiting_count: 25 })
  save('wp/7.1.x', { waiting_count: 6, fuzzy_count: 1 })
  const s = buildStatus('mai', projects, store, idle, NOW)!
  const flags = (path: string) => { const r = row(s, path); return [r.left, r.needsReview, r.needsTranslation, r.links!.changesRequested !== null] }
  assert.deepEqual(flags('wp/dev'), [10, false, true, true], 'only changes requested')
  assert.deepEqual(flags('meta/forums'), [10, true, false, false], 'several suggestions for one string: nothing to conclude')
  assert.deepEqual(flags('wp/7.1.x'), [10, true, true, true])
  assert.equal(row(s, 'wp/dev').links!.changesRequested, 'https://translate.wordpress.org/projects/wp/dev/mai/default/?filters%5Bstatus%5D=changesrequested')
})

test('never fetched is loading', () => {
  const s = buildStatus('it', projects, seeded(), idle, NOW)!
  assert.equal(row(s, 'wp/7.1.x').state, 'loading')
})

test('failed first fetch is error', () => {
  const store = seeded()
  store.saveError('wp/7.1.x', 'HTTP 404', NOW)
  const r = row(buildStatus('it', projects, store, idle, NOW), 'wp/7.1.x')
  assert.equal(r.state, 'error')
  assert.equal(r.error, 'HTTP 404')
})

test('failed refetch keeps data and marks stale', () => {
  const store = seeded()
  store.saveError('wp/dev', 'HTTP 503', NOW)
  const r = row(buildStatus('it', projects, store, idle, NOW), 'wp/dev')
  assert.equal(r.state, 'ok')
  assert.equal(r.stale, true)
  assert.equal(r.waiting, 103)
  assert.equal(r.error, 'HTTP 503')
})

test('refresher state is passed through', () => {
  const s = buildStatus('it', projects, seeded(), { running: true, queued: 2, pausedUntil: NOW + 5, progress: null }, NOW)!
  assert.equal(s.refreshing, true)
  assert.equal(s.pausedUntil, NOW + 5)
})

test('unknown locale is null', () => {
  assert.equal(buildStatus('xx', projects, seeded(), idle, NOW), null)
  assert.equal(buildStatus('<script>', projects, seeded(), idle, NOW), null)
})

test('empty store: all rows loading', () => {
  const store = createStore(join(mkdtempSync(join(tmpdir(), 'gte-view-')), 'store.json'))
  const s = buildStatus('tr', projects, store, idle, NOW)!
  assert.deepEqual(s.rows.map((r) => r.state), ['loading', 'loading', 'loading'])
  assert.deepEqual(s.locale, { key: 'tr', name: 'tr', wpLocale: null })
})

test('listLocales', () => {
  const ls = listLocales(projects, seeded())
  const keys = ls.map((l) => l.key)
  for (const k of ['ca-val', 'ca/valencia', 'de/formal', 'la', 'it', 'tr', 'de']) assert.ok(keys.includes(k), k)
  assert.equal(new Set(keys).size, keys.length)
  assert.equal(ls.find((l) => l.key === 'la')!.wpLocale, null)
  const names = ls.map((l) => l.name)
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')))
})

test('rows show their place in a running refresh; progress has counts and ETA only', () => {
  const rs = { running: true, queued: 1, pausedUntil: null, progress: { done: 4, total: 6, current: 'wp/dev', queue: ['wp/7.1.x'], etaMs: 21_000 } }
  const s = buildStatus('it', projects, seeded(), rs, NOW)!
  assert.equal(row(s, 'wp/dev').refresh, 'current')
  assert.equal(row(s, 'wp/7.1.x').refresh, 'queued')
  assert.equal(row(s, 'meta/forums').refresh, null)
  assert.deepEqual(s.progress, { done: 4, total: 6, etaMs: 21_000 })
  assert.equal(buildStatus('it', projects, seeded(), idle, NOW)!.progress, null)
})
