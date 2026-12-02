import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRefresher } from '../src/refresher.ts'
import { createStore } from '../src/store.ts'
import type { HttpResult } from '../src/client.ts'

const answer = readFileSync('test/fixtures/meta-forums.json', 'utf8')
const MIN = 60_000
const T0 = 1_800_000_000_000

/** Fake upstream: `respond(path)` decides the answer; each call takes 3.5 s of fake time. */
function setup(paths: string[], respond: (path: string) => HttpResult = () => ({ ok: true, status: 200, body: answer })) {
  let t = T0
  const urls: string[] = []
  let inFlight = 0
  let maxInFlight = 0
  const get = async (url: string): Promise<HttpResult> => {
    urls.push(url)
    inFlight++
    maxInFlight = Math.max(maxInFlight, inFlight)
    await new Promise((r) => setImmediate(r))
    t += 3500
    inFlight--
    return respond(url.replace('https://translate.wordpress.org/api/projects/', '').replace(/\/\?_=\d+$/, ''))
  }
  const store = createStore(join(mkdtempSync(join(tmpdir(), 'gte-ref-')), 'store.json'))
  const r = createRefresher({ get, store, projects: () => paths.map((path) => ({ path, label: path })), now: () => t, log: () => {} })
  const fetched = () => urls.map((u) => u.replace('https://translate.wordpress.org/api/projects/', '').replace(/\/\?_=\d+$/, ''))
  return { r, store, urls, fetched, clock: { get: () => t, set: (v: number) => { t = v } }, maxInFlight: () => maxInFlight }
}

test('page view fetches only stale projects, stalest first', async () => {
  const h = setup(['a', 'b', 'c'])
  h.store.saveOk('a', [], T0 - 1 * MIN)
  h.store.saveOk('c', [], T0 - 20 * MIN)
  h.r.onPageView()
  await h.r.idle()
  assert.deepEqual(h.fetched(), ['b', 'c'])
})

test('burst of page views fetches each stale project once, serially', async () => {
  const h = setup(['a', 'b', 'c', 'd'])
  for (let i = 0; i < 50; i++) h.r.onPageView()
  for (let i = 0; i < 10; i++) h.r.refreshAll()
  await new Promise((r) => setImmediate(r))
  for (let i = 0; i < 50; i++) h.r.onPageView()
  await h.r.idle()
  assert.deepEqual([...h.fetched()].sort(), ['a', 'b', 'c', 'd'])
  assert.equal(h.maxInFlight(), 1)
})

test('refreshOne jumps the queue and respects MIN_AGE', async () => {
  const h = setup(['a', 'b', 'c'])
  h.store.saveOk('a', [], T0 - 1 * MIN)
  h.store.saveOk('b', [], T0 - 3 * MIN)
  h.store.saveOk('c', [], T0 - 3 * MIN)
  assert.equal(h.r.refreshOne('a'), false, 'too fresh')
  assert.equal(h.r.refreshOne('nope'), false, 'unknown path')
  assert.equal(h.r.refreshOne('c'), true)
  await h.r.idle()
  assert.deepEqual(h.fetched(), ['c'])
  // queue b behind a fresh run, then let c... jump: page view queues nothing (all < 15 min), refreshAll queues b only
  h.clock.set(T0 + 2 * MIN)
  h.store.saveOk('a', [], T0 - 30 * MIN)
  h.r.onPageView() // queues a (30 min old)
  assert.equal(h.r.refreshOne('b'), true) // b goes to the front
  await h.r.idle()
  assert.deepEqual(h.fetched(), ['c', 'b', 'a'])
})

test('URL has trailing slash and cache-bust query', async () => {
  const h = setup(['wp/dev'])
  h.r.onPageView()
  await h.r.idle()
  assert.match(h.urls[0], /^https:\/\/translate\.wordpress\.org\/api\/projects\/wp\/dev\/\?_=\d+$/)
})

test('429 pauses all fetches for max(15 min, Retry-After)', async () => {
  const h = setup(['a', 'b', 'c'], (p) => (p === 'b' ? { ok: false, status: 429, error: 'HTTP 429', retryAfterMs: 1_800_000 } : { ok: true, status: 200, body: answer }))
  h.r.onPageView()
  await h.r.idle()
  assert.deepEqual(h.fetched(), ['a', 'b'], 'queue dropped after the 429')
  const pausedAt = h.clock.get()
  assert.equal(h.r.state().pausedUntil, pausedAt + 1_800_000)
  assert.equal(h.store.get('a')!.sets!.length, 3, 'data of a kept')
  assert.equal(h.store.get('b')!.error, 'HTTP 429')
  h.clock.set(pausedAt + 20 * MIN)
  h.r.onPageView()
  h.r.refreshAll()
  assert.equal(h.r.refreshOne('c'), false)
  await h.r.idle()
  assert.equal(h.fetched().length, 2, 'no fetch while paused')
  h.clock.set(pausedAt + 31 * MIN)
  assert.equal(h.r.state().pausedUntil, null)
  h.r.onPageView()
  await h.r.idle()
  assert.ok(h.fetched().length > 2, 'fetches resume after the pause')
})

test('short Retry-After still pauses 15 min', async () => {
  const h = setup(['a'], () => ({ ok: false, status: 503, error: 'HTTP 503' }))
  h.r.onPageView()
  await h.r.idle()
  assert.equal(h.r.state().pausedUntil, h.clock.get() + 15 * MIN)
})

test('404 marks the row and continues', async () => {
  const h = setup(['a', 'b'], (p) => (p === 'a' ? { ok: false, status: 404, error: 'HTTP 404' } : { ok: true, status: 200, body: answer }))
  h.r.onPageView()
  await h.r.idle()
  assert.deepEqual(h.fetched(), ['a', 'b'])
  assert.equal(h.store.get('a')!.error, 'HTTP 404')
  assert.equal(h.r.state().pausedUntil, null)
})

test('bad answer marks the row and continues', async () => {
  const h = setup(['a', 'b'], (p) => ({ ok: true, status: 200, body: p === 'a' ? '<html>' : answer }))
  h.r.onPageView()
  await h.r.idle()
  assert.equal(h.store.get('a')!.error, 'bad answer')
  assert.equal(h.store.get('b')!.sets!.length, 3)
})

test('state reports running and queue length', async () => {
  const h = setup(['a', 'b'])
  assert.deepEqual(h.r.state(), { running: false, queued: 0, pausedUntil: null })
  h.r.onPageView()
  assert.equal(h.r.state().running, true)
  await h.r.idle()
  assert.deepEqual(h.r.state(), { running: false, queued: 0, pausedUntil: null })
})
