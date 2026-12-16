import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient, type HttpResult } from '../src/client.ts'
import { createExtras, nextUp, type ExtrasEntry } from '../src/extras.ts'
import { createGate } from '../src/gate.ts'
import { createJsonMap } from '../src/store.ts'

const fx = (f: string) => readFileSync(`test/fixtures/${f}`, 'utf8')
const HOUR = 3_600_000
const DAY = 24 * HOUR
const T0 = Date.UTC(2026, 11, 2, 9)
const TR = { key: 'tr', name: 'Turkish', wpLocale: 'tr_TR' }
const DE = { key: 'de', name: 'German', wpLocale: 'de_DE' }

type Respond = (url: string) => HttpResult
const ok = (body: string): HttpResult => ({ ok: true, status: 200, body })

function defaultRespond(url: string): HttpResult {
  if (url.includes('make.wordpress.org')) return ok(fx('requests-tr.xml'))
  if (url.includes('/api/projects/')) return ok(fx('wp-dev.json'))
  if (url.includes('/stats/')) return ok(fx('stats-plugins-tr.html'))
  if (url.includes('wp-themes/?filter')) return ok(fx('cards-empty.html'))
  if (/\/locale\/[^?]*\/wp-plugins\/[^/?]+\/$/.test(url)) return ok(fx('locale-project-akismet-nl.html'))
  return ok(fx('cards-plugins-tr.html'))
}

function setup(respond: Respond = defaultRespond, extra: { maxQueue?: number; hold?: Promise<void>; requestCounts?: 'api' | 'page' } = {}) {
  let t = T0
  const urls: string[] = []
  const raw: string[] = []
  const times: number[] = []
  // `urls` without the cache-busting `_=<time>` of the locale pages; `raw` as sent.
  const get = async (sent: string) => { const url = sent.replace(/[?&]_=\d+$/, ''); raw.push(sent); urls.push(url); times.push(t); await (extra.hold ?? new Promise((r) => setImmediate(r))); return respond(url) }
  const opts = { now: () => t, log: () => {}, sleep: async (ms: number) => { t += ms }, gapMs: 10_000, maxQueue: extra.maxQueue }
  const tGate = createGate({ name: 'translate', ...opts })
  const mGate = createGate({ name: 'make', ...opts })
  const map = createJsonMap<ExtrasEntry>(join(mkdtempSync(join(tmpdir(), 'gte-ext-')), 'extras.json'), 'entries', () => {})
  const x = createExtras({ translate: { get, gate: tGate }, make: { get, gate: mGate }, map, locale: (k) => (k === 'tr' ? TR : k === 'de' ? DE : null), requestCounts: extra.requestCounts, ...opts })
  return { x, urls, raw, times, tGate, mGate, map, clock: { get: () => t, set: (v: number) => { t = v } } }
}

const ALL = ['requests', 'waiting:plugins:most', 'waiting:plugins:oldest', 'waiting:themes:most', 'waiting:themes:oldest', 'stats:plugins', 'stats:themes'] as const
async function loadAll(h: ReturnType<typeof setup>) {
  for (const s of ALL) h.x.refresh('tr', s)
  await h.x.idle()
}

test('unknown locale or source queues nothing', async () => {
  const h = setup()
  assert.equal(h.x.refresh('xx', 'requests'), 'unknown')
  assert.equal(h.x.refresh('tr', 'nope' as never), 'unknown')
  await h.x.idle()
  assert.deepEqual(h.urls, [])
  assert.equal(h.x.view('xx'), null)
})

test('nothing is fetched until a panel is refreshed; then only that panel', async () => {
  const h = setup()
  const v = h.x.view('tr')!
  assert.equal(v.waiting.plugins.most.data, null)
  assert.equal(v.waiting.plugins.most.maxAge, 3_600_000)
  assert.equal(h.urls.length, 0)
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most'), 'queued')
  assert.equal(h.x.view('tr')!.waiting.plugins.most.pending, true)
  await h.x.idle()
  assert.deepEqual(h.urls, ['https://translate.wordpress.org/locale/tr/default/wp-plugins/?filter=strings-waiting-and-fuzzy'])
  assert.equal(h.x.view('tr')!.waiting.plugins.most.pending, false)
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most'), 'fresh', 'a second press within 2 min does nothing')
  h.clock.set(T0 + 3 * 60_000)
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most'), 'queued')
})

test('every source has its URL; requests also refresh the counts of their plugins', async () => {
  const h = setup()
  await loadAll(h)
  const u = new Set(h.urls)
  for (const want of [
    'https://make.wordpress.org/polyglots/tag/tr_TR/feed/?resolved=unresolved',
    'https://translate.wordpress.org/locale/tr/default/wp-plugins/?filter=strings-waiting-and-fuzzy',
    'https://translate.wordpress.org/locale/tr/default/wp-plugins/?filter=strings-waiting-and-fuzzy-by-modified-date-asc',
    'https://translate.wordpress.org/locale/tr/default/wp-themes/?filter=strings-waiting-and-fuzzy',
    'https://translate.wordpress.org/locale/tr/default/wp-themes/?filter=strings-waiting-and-fuzzy-by-modified-date-asc',
    'https://translate.wordpress.org/locale/tr/default/stats/plugins/',
    'https://translate.wordpress.org/locale/tr/default/stats/themes/',
    'https://translate.wordpress.org/api/projects/wp-plugins/taxten-fatura-entegratoru/stable/',
    'https://translate.wordpress.org/api/projects/wp-plugins/taxten-fatura-entegratoru/dev/',
    'https://translate.wordpress.org/api/projects/wp-plugins/taxten-fatura-entegratoru/stable-readme/',
    'https://translate.wordpress.org/api/projects/wp-plugins/taxten-fatura-entegratoru/dev-readme/',
  ]) assert.ok(u.has(want), `missing ${want}\n${h.urls.join('\n')}`)
  assert.equal(h.urls.length, u.size, 'no URL twice')
})

test('view joins open requests with the project counts for the locale', async () => {
  const h = setup()
  await loadAll(h)
  const v = h.x.view('tr')!
  assert.equal(v.requests!.data!.length, 4)
  const first = v.requests!.data![0]
  assert.equal(first.title, 'PTE Request for Taxten Fatura Entegratörü')
  assert.deepEqual(first.counts, [
    { label: 'Stable', percent: 100, waiting: 0, fuzzy: 0, untranslated: 0, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/stable/tr/default/' },
    { label: 'Dev', percent: 100, waiting: 0, fuzzy: 0, untranslated: 0, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/dev/tr/default/' },
    { label: 'Stable readme', percent: 100, waiting: 0, fuzzy: 0, untranslated: 0, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/stable-readme/tr/default/' },
    { label: 'Dev readme', percent: 100, waiting: 0, fuzzy: 0, untranslated: 0, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/dev-readme/tr/default/' },
  ])
  assert.equal(v.waiting.plugins.most.data![0].slug, 'learnpress')
  assert.deepEqual(v.waiting.themes.oldest.data, [])
})

test('top 500 summary: language pack counts, near list, waiting list', async () => {
  const h = setup()
  await loadAll(h)
  const top = h.x.view('tr')!.top.plugins.data!
  assert.equal(top.total, 40)
  assert.ok(top.at90 >= top.at100)
  assert.ok(top.near.every((r) => r.percent >= 80 && r.percent < 90))
  assert.ok(top.near.some((r) => r.slug === 'elementor'))
  for (let i = 1; i < top.near.length; i++) assert.ok(top.near[i - 1].untranslated <= top.near[i].untranslated, 'fewest strings to go first')
  assert.ok(top.waiting.every((r) => r.waiting > 0))
  assert.equal(top.change, null, 'no snapshot 7 days ago yet')
})

test('top 500 change against the snapshot of 7 or more days ago', async () => {
  const h = setup()
  h.map.set('history:tr:plugins', { data: [{ day: '2026-11-24', at90: 3, at100: 1, total: 40 }], fetchedAt: T0 - 8 * DAY, error: null, errorAt: null })
  h.x.refresh('tr', 'stats:plugins')
  await h.x.idle()
  const top = h.x.view('tr')!.top.plugins.data!
  assert.deepEqual(top.change, { since: '2026-11-24', at90: top.at90 - 3 })
  const hist = h.map.data.get('history:tr:plugins')!.data as { day: string }[]
  assert.deepEqual(hist.map((x) => x.day), ['2026-11-24', '2026-12-02'])
})

test('a 429 from translate.wordpress.org pauses that host only', async () => {
  const h = setup((url) => (url.includes('translate.wordpress.org') ? { ok: false, status: 429, error: 'HTTP 429' } : defaultRespond(url)))
  await loadAll(h)
  assert.equal(h.urls.filter((u) => u.includes('translate.wordpress.org')).length, 1, 'queue dropped after the 429')
  assert.ok(h.tGate.paused())
  assert.ok(!h.mGate.paused())
  assert.equal(h.x.view('tr')!.requests!.data!.length, 4)
  assert.equal(h.x.refresh('tr', 'stats:plugins'), 'paused')
})

test('markup the parser does not know is recorded as "source changed"; old data stays', async () => {
  let broken = false
  const h = setup((url) => (broken && url.includes('/stats/') ? ok('<html>new design</html>') : defaultRespond(url)))
  h.x.refresh('tr', 'stats:plugins')
  await h.x.idle()
  broken = true
  h.clock.set(T0 + 7 * HOUR)
  h.x.refresh('tr', 'stats:plugins')
  await h.x.idle()
  const p = h.x.view('tr')!.top.plugins
  assert.equal(p.error, 'source changed')
  assert.equal(p.data!.total, 40)
  assert.ok(!h.tGate.paused(), 'a changed page is not a block')
})

test('budget: at most 120 fetches per host per rolling hour; work over the budget waits, nothing is dropped', async () => {
  const g = setup()
  for (let i = 0; i < 200; i++) {
    g.map.data.clear() // every source is old again
    g.x.refresh('tr', 'stats:plugins')
    await g.x.idle()
  }
  const tr = g.times.filter((_, i) => g.urls[i].includes('translate.wordpress.org'))
  assert.equal(tr.length, 200, 'every refresh ran')
  for (const start of tr) assert.ok(tr.filter((x) => x >= start && x < start + HOUR).length <= 120, 'never more than 120 in an hour')
  assert.ok(tr[120] >= T0 + HOUR, 'the 121st waited for room')
})

test('budget survives a restart: spends saved in the gate count', async () => {
  let t = T0
  const sent: number[] = []
  const get = async (url: string) => { sent.push(t); return defaultRespond(url) }
  const opts = { now: () => t, log: () => {}, sleep: async (ms: number) => { t += ms } }
  const full = { pausedUntil: null, lastRequestAt: null, spent: Array.from({ length: 120 }, (_, i) => T0 - i * 1000) }
  const tGate = createGate({ name: 'translate', ...opts, saved: full })
  const mGate = createGate({ name: 'make', ...opts, saved: full })
  const map = createJsonMap<ExtrasEntry>(join(mkdtempSync(join(tmpdir(), 'gte-ext-')), 'extras.json'), 'entries', () => {})
  const x = createExtras({ translate: { get, gate: tGate }, make: { get, gate: mGate }, map, locale: () => TR, ...opts })
  x.refresh('tr', 'requests')
  x.refresh('tr', 'stats:plugins')
  await x.idle()
  assert.ok(sent.length >= 2, 'both ran in the end')
  assert.ok(sent.every((at) => at >= T0 - 119_000 + HOUR), 'nothing was sent before the saved spends left the window')
})

test('refreshLocale (night run) queues every panel of the locale', async () => {
  const h = setup()
  h.x.refreshLocale('tr')
  await h.x.idle()
  for (const id of ['requests:tr_TR', 'waiting:tr:plugins:most', 'waiting:tr:plugins:oldest', 'waiting:tr:themes:most', 'waiting:tr:themes:oldest', 'stats:tr:plugins', 'stats:tr:themes']) {
    assert.equal(h.map.data.get(id)?.fetchedAt, T0, id)
  }
})

test('nightRoom: no pause, and room for one locale plus a reserve for people', () => {
  const h = setup()
  assert.equal(h.x.nightRoom(), true)
  for (let i = 0; i < 32; i++) h.tGate.spend()
  assert.equal(h.x.nightRoom(), true)
  h.tGate.spend()
  assert.equal(h.x.nightRoom(), false, '33 spent + 48 for a locale + 40 reserve > 120')
  h.clock.set(T0 + HOUR + 1)
  assert.equal(h.x.nightRoom(), true, 'spends older than 1 h do not count')
  h.mGate.pause(undefined)
  assert.equal(h.x.nightRoom(), false)
})

test('refreshLocale returns queued, then fresh within MIN_AGE, paused while paused, unknown for an unknown locale', async () => {
  const h = setup()
  assert.equal(h.x.refreshLocale('tr'), 'queued')
  await h.x.idle()
  assert.equal(h.x.refreshLocale('tr'), 'fresh')
  assert.equal(h.x.refreshLocale('xx'), 'unknown')
  h.clock.set(T0 + HOUR)
  h.tGate.pause(undefined)
  h.mGate.pause(undefined)
  assert.equal(h.x.refreshLocale('tr'), 'paused')
})

test('the queue has a size limit: a press over it is answered busy', async () => {
  const h = setup(defaultRespond, { maxQueue: 3 })
  assert.equal(h.x.refresh('tr', 'stats:plugins'), 'queued')
  assert.equal(h.x.refresh('tr', 'stats:themes'), 'queued')
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most'), 'queued')
  assert.equal(h.x.refresh('tr', 'waiting:plugins:oldest'), 'busy')
  await h.x.idle()
})

test('view: the queue position of a locale (requests ahead, time estimate)', async () => {
  let release!: () => void
  const hold = new Promise<void>((r) => { release = r })
  const h = setup(defaultRespond, { hold })
  h.x.refreshLocale('tr')
  h.x.refreshLocale('de')
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(h.x.view('tr')!.queue, { ahead: 0, etaMs: 60_000 }, 'tr: 6 pages, the first one is running')
  assert.deepEqual(h.x.view('de')!.queue, { ahead: 6, etaMs: 120_000 }, 'de: behind the 6 pages of tr')
  release()
  await h.x.idle()
  assert.equal(h.x.view('de')!.queue, null)
})

/** Extras on the real client (gap 10 s, page ceiling `pages` in 5 min) with a virtual clock; fetch number `held` waits for `release`. */
function onClient(pages: number, held = 1) {
  let t = T0
  let release!: () => void
  const hold = new Promise<void>((r) => { release = r })
  const starts: number[] = []
  const fetch = (async (url: string) => {
    starts.push(t)
    if (starts.length === held) await hold
    return new Response(fx(url.includes('/stats/') ? 'stats-plugins-tr.html' : 'cards-empty.html'))
  }) as typeof globalThis.fetch
  const opts = { now: () => t, log: () => {}, sleep: async (ms: number) => { t += ms } }
  const client = createClient({ fetch, ...opts }, { gapMs: 10_000, ceiling: { api: 20, page: pages, windowMs: 5 * 60_000 }, log: () => {} })
  const gate = createGate({ name: 'translate', ...opts })
  const map = createJsonMap<ExtrasEntry>(join(mkdtempSync(join(tmpdir(), 'gte-ext-')), 'extras.json'), 'entries', () => {})
  const host = { get: client.get, startAt: client.startAt, gate }
  const x = createExtras({ translate: host, make: host, map, locale: (key) => ({ key, name: key, wpLocale: null }), gapMs: 10_000, ...opts })
  return { x, starts, release }
}

test('view: the time estimate follows the page ceiling (5 pages in 5 min)', async () => {
  const h = onClient(5)
  h.x.refreshLocale('tr')
  h.x.refreshLocale('de')
  await new Promise((r) => setImmediate(r))
  // 6 pages each: tr's 6th page waits until its 1st leaves the window; de's 5th waits again.
  assert.deepEqual(h.x.view('tr')!.queue, { ahead: 0, etaMs: 310_000 })
  assert.deepEqual(h.x.view('de')!.queue, { ahead: 6, etaMs: 620_000 })
  h.release()
  await h.x.idle()
  assert.deepEqual(h.starts.map((s) => (s - T0) / 1000), [0, 10, 20, 30, 40, 300, 310, 320, 330, 340, 600, 610], 'the client sent them at those times')
})

test('view: the time estimate counts the pages already sent in the window', async () => {
  const h = onClient(5, 2)
  h.x.refresh('tr', 'stats:plugins')
  await h.x.idle()
  h.x.refreshLocale('de')
  await new Promise((r) => setImmediate(r))
  // At 10 s, de's 1st page runs; tr's page from 0 s still counts, so de's 5th waits until 300 s and its 6th starts at 310 s.
  assert.deepEqual(h.x.view('de')!.queue, { ahead: 0, etaMs: 310_000 })
  h.release()
  await h.x.idle()
  assert.deepEqual(h.starts.map((s) => (s - T0) / 1000), [0, 10, 20, 30, 40, 300, 310])
})

test('view: the time estimate is unchanged while the ceiling has room', async () => {
  const h = onClient(20)
  h.x.refreshLocale('tr')
  h.x.refreshLocale('de')
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(h.x.view('tr')!.queue, { ahead: 0, etaMs: 60_000 }, 'one gap per page')
  assert.deepEqual(h.x.view('de')!.queue, { ahead: 6, etaMs: 120_000 })
  h.release()
  await h.x.idle()
})

test('minAgeMs: a panel button does nothing for data younger than it; the view reports it', async () => {
  let t = T0
  const urls: string[] = []
  const opts = { now: () => t, log: () => {}, sleep: async (ms: number) => { t += ms } }
  const gate = createGate({ name: 'translate', ...opts })
  const get = async (url: string) => { urls.push(url); return defaultRespond(url) }
  const map = createJsonMap<ExtrasEntry>(join(mkdtempSync(join(tmpdir(), 'gte-ext-')), 'extras.json'), 'entries', () => {})
  const x = createExtras({ translate: { get, gate }, make: { get, gate: createGate({ name: 'make', ...opts }) }, map, locale: (k) => (k === 'tr' ? TR : null), minAgeMs: HOUR, ...opts })
  assert.equal(x.refresh('tr', 'stats:plugins'), 'queued')
  await x.idle()
  t = T0 + 59 * 60_000
  assert.equal(x.refresh('tr', 'stats:plugins'), 'fresh')
  assert.equal(x.refreshLocale('tr'), 'queued', 'the other panels have no data yet')
  await x.idle()
  assert.equal(x.view('tr')!.minAgeMs, HOUR)
  t = T0 + HOUR + 1
  assert.equal(x.refresh('tr', 'stats:plugins'), 'queued')
  await x.idle()
})

test('requests:feed refreshes the request list only: no API calls for the plugin counts', async () => {
  const h = setup()
  assert.equal(h.x.refresh('tr', 'requests:feed'), 'queued')
  assert.equal(h.x.view('tr')!.requests!.pending, true)
  assert.equal(h.x.view('tr')!.requests!.listPending, true, 'the list itself is loading')
  await h.x.idle()
  assert.equal(h.x.view('tr')!.requests!.listPending, false)
  assert.ok(h.urls.length >= 1)
  assert.ok(h.urls.every((u) => u.includes('make.wordpress.org')), 'feed pages only')
  assert.ok((h.x.view('tr')!.requests!.data?.length ?? 0) > 0)
  assert.equal(h.x.refresh('tr', 'requests:feed'), 'fresh')
})

// A synthetic unresolved-requests feed of `total` posts, 10 per page; past the last page, 404 (as WordPress answers).
const feedOf = (total: number) => (url: string): HttpResult => {
  if (!url.includes('make.wordpress.org')) return defaultRespond(url)
  const page = Number(/[?&]paged=(\d+)/.exec(url)?.[1] ?? 1)
  const ids = Array.from({ length: total }, (_, i) => i + 1).slice((page - 1) * 10, page * 10)
  if (ids.length === 0) return { ok: false, status: 404, error: 'HTTP 404' }
  return ok(`<rss><channel>${ids.map((i) => `<item><title>R${i}</title><link>https://make.wordpress.org/polyglots/r${i}/</link><pubDate>Mon, 01 Dec 2026 00:00:00 GMT</pubDate><slash:comments>0</slash:comments></item>`).join('')}</channel></rss>`)
}

test('requests: 10 full feed pages mark the list as cut (more posts than shown)', async () => {
  const h = setup(feedOf(104))
  h.x.refresh('tr', 'requests:feed')
  await h.x.idle()
  assert.equal(h.urls.length, 10, 'at most 10 feed pages')
  const p = h.x.view('tr')!.requests!
  assert.equal(p.data!.length, 100)
  assert.equal(p.more, true)
})

test('requests: a list past 3 pages is read to its end and is not cut', async () => {
  const h = setup(feedOf(34))
  h.x.refresh('tr', 'requests:feed')
  await h.x.idle()
  assert.equal(h.urls.length, 4)
  const p = h.x.view('tr')!.requests!
  assert.deepEqual([p.data!.length, p.more], [34, false])
})

test('requestCounts page: one locale page per plugin instead of 4 API calls', async () => {
  const h = setup(defaultRespond, { requestCounts: 'page' })
  assert.equal(h.x.refresh('tr', 'requests'), 'queued')
  await h.x.idle()
  const tr = h.urls.filter((u) => u.includes('translate.wordpress.org'))
  assert.ok(tr.includes('https://translate.wordpress.org/locale/tr/default/wp-plugins/taxten-fatura-entegratoru/'), tr.join('\n'))
  assert.ok(!tr.some((u) => u.includes('/api/projects/wp-plugins/')), 'no API call for a plugin')
  assert.equal(tr.filter((u) => u.includes('taxten-fatura-entegratoru')).length, 1)
  const first = h.x.view('tr')!.requests!.data![0]
  assert.deepEqual(first.counts, [
    { label: 'Stable', percent: 100, waiting: 0, fuzzy: 0, untranslated: 0, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/stable/tr/default/' },
    { label: 'Dev', percent: 99, waiting: 0, fuzzy: 0, untranslated: 2, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/dev/tr/default/' },
    { label: 'Stable readme', percent: 100, waiting: 0, fuzzy: 0, untranslated: 0, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/stable-readme/tr/default/' },
    { label: 'Dev readme', percent: 98, waiting: 0, fuzzy: 0, untranslated: 1, link: 'https://translate.wordpress.org/projects/wp-plugins/taxten-fatura-entegratoru/dev-readme/tr/default/' },
  ])
  assert.equal(h.x.refresh('tr', 'requests'), 'fresh')
})

test('requestCounts page: a changed locale page is an error on that plugin, the host goes on', async () => {
  const h = setup((url) => (/\/locale\/[^?]*\/wp-plugins\/[^/?]+\/$/.test(url) ? ok('<html></html>') : defaultRespond(url)), { requestCounts: 'page' })
  h.x.refresh('tr', 'requests')
  await h.x.idle()
  assert.equal(h.tGate.paused(), false)
  assert.ok(h.x.view('tr')!.requests!.data!.every((r) => r.counts.length === 0 || r.projects[0]?.type === 'themes'))
  assert.ok(h.urls.filter((u) => /\/locale\/[^?]*\/wp-plugins\/[^/?]+\/$/.test(u)).length > 1, 'every plugin is tried')
})

test('a queue panel carries its page count', async () => {
  const h = setup((url) => (url.includes('wp-plugins/?filter') ? ok(fx('cards-plugins-tr.html') + fx('paging-hi.html')) : defaultRespond(url)))
  assert.equal(h.x.view('tr')!.waiting.plugins.most.pages, null)
  h.x.refresh('tr', 'waiting:plugins:most')
  await h.x.idle()
  assert.equal(h.x.view('tr')!.waiting.plugins.most.pages, 48)
})

test('nextUp: below 90 % by fewest strings to reach 90 %, then 90-99 % by fewest untranslated, at most n', () => {
  const row = (slug: string, translated: number, untranslated: number, installs = 1) => ({ type: 'plugins' as const, slug, name: slug, installs, percent: Math.floor((100 * translated) / (translated + untranslated)), translated, untranslated, fuzzy: 0, waiting: 0 })
  const rows = [
    row('done', 100, 0),
    row('big-gap', 10, 990), // 890 to 90 %
    row('small-gap', 50, 50), // 40 to 90 %
    row('pack-has', 95, 5),
    row('pack-close', 99, 1),
    row('mid-gap', 700, 300), // 200 to 90 %
  ]
  assert.deepEqual(nextUp(rows, 10).map((r) => r.slug), ['small-gap', 'mid-gap', 'big-gap', 'pack-close', 'pack-has'])
  assert.deepEqual(nextUp(rows, 2).map((r) => r.slug), ['small-gap', 'mid-gap'])
})

test('force (owner): a panel younger than the minimum age is queued again', async () => {
  const h = setup()
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most'), 'queued')
  await h.x.idle()
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most'), 'fresh')
  assert.equal(h.x.refresh('tr', 'waiting:plugins:most', { force: true }), 'queued')
  await h.x.idle()
  assert.equal(h.urls.length, 2)
  assert.equal(h.x.refreshLocale('tr', { force: true }), 'queued')
  await h.x.idle()
})

test('only the plugin pages of the Requests panel bypass the edge cache (a _=<time> parameter); queue and Top 500 pages do not', async () => {
  const h = setup((url) => (url.includes('wp-plugins/?filter') ? ok(cardsPage([`p${pageOf(url)}`], 2)) : defaultRespond(url)), { requestCounts: 'page' })
  h.x.refresh('tr', 'waiting:plugins:most')
  h.x.refresh('tr', 'stats:plugins')
  h.x.refresh('tr', 'stats:themes')
  h.x.refresh('tr', 'requests')
  await h.x.idle()
  const pages = h.raw.filter((u) => u.startsWith('https://translate.wordpress.org/locale/'))
  const cached = pages.filter((u) => u.includes('/stats/') || u.includes('?filter='))
  const fresh = pages.filter((u) => !cached.includes(u))
  assert.ok(cached.some((u) => u.endsWith('?filter=strings-waiting-and-fuzzy')), cached.join('\n'))
  assert.ok(cached.some((u) => u.endsWith('&page=2')), 'a later page of a Most first list: ' + cached.join('\n'))
  assert.ok(cached.some((u) => u.endsWith('/stats/plugins/')) && cached.some((u) => u.endsWith('/stats/themes/')))
  for (const u of cached) assert.doesNotMatch(u, /[?&]_=/, u)
  assert.ok(fresh.length >= 1, 'the Requests plugin pages: ' + pages.join('\n'))
  for (const u of fresh) assert.match(u, /\/wp-plugins\/[^/]+\/\?_=\d+$/, u)
})

// A synthetic queue page: one card per slug, and a paging block when there is more than one page.
const cardsPage = (slugs: string[], pages = 1, type = 'plugins') =>
  `<html><body>${slugs.map((s) => `<div class="project project-wp-${type} x"><div class="project-name"><h4><a href="/locale/tr/default/wp-${type}/${s}/">${s}</a></h4></div><div class="project-status-waiting"><span class="project-status-value">3</span></div><div class="project-status-remaining"><span class="project-status-value">10</span></div><div class="project-status-progress"><span class="project-status-value">50%</span></div></div>`).join('')}` +
  (pages > 1 ? `<div class="paging">${Array.from({ length: pages - 1 }, (_, i) => `<a href="/locale/tr/default/wp-${type}/?filter=x&#38;page=${i + 2}">${i + 2}</a>`).join(' ')}</div>` : '') + '</body></html>'
const pageOf = (url: string) => Number(/[?&]page=(\d+)/.exec(url)?.[1] ?? 1)
const MOST = 'https://translate.wordpress.org/locale/tr/default/wp-plugins/?filter=strings-waiting-and-fuzzy'

test('Most first follows the pages up to 5: all cards, in order, duplicates dropped', async () => {
  // Page 3 repeats p2b: the list moved between two requests.
  const pages: Record<number, string[]> = { 1: ['p1a', 'p1b'], 2: ['p2a', 'p2b'], 3: ['p2b', 'p3a'] }
  const h = setup((url) => (url.includes('wp-plugins/?filter') ? ok(cardsPage(pages[pageOf(url)], 3)) : defaultRespond(url)))
  h.x.refresh('tr', 'waiting:plugins:most')
  assert.equal(h.x.view('tr')!.waiting.plugins.most.listPending, true)
  await h.x.idle()
  assert.deepEqual(h.urls, [MOST, `${MOST}&page=2`, `${MOST}&page=3`])
  const p = h.x.view('tr')!.waiting.plugins.most
  assert.deepEqual(p.data!.map((c) => c.slug), ['p1a', 'p1b', 'p2a', 'p2b', 'p3a'])
  assert.deepEqual([p.pages, p.loaded, p.pending, p.listPending], [3, 3, false, false])
})

test('Most first: more than 5 pages reads page 1 only; Oldest first always reads page 1 only', async () => {
  const h = setup((url) => (url.includes('/?filter') ? ok(cardsPage(['a'], url.includes('modified') ? 3 : 6)) : defaultRespond(url)))
  h.x.refresh('tr', 'waiting:plugins:most')
  h.x.refresh('tr', 'waiting:plugins:oldest')
  await h.x.idle()
  assert.equal(h.urls.filter((u) => u.includes('page=')).length, 0)
  const v = h.x.view('tr')!.waiting.plugins
  assert.deepEqual([v.most.pages, v.most.loaded, v.oldest.pages, v.oldest.loaded], [6, 1, 3, 1])
})

test('Most first: a failed page stops the chain; the loaded pages stay', async () => {
  const h = setup((url) => (url.includes('wp-plugins/?filter') ? (pageOf(url) === 2 ? { ok: false, status: 500, error: 'HTTP 500' } as HttpResult : ok(cardsPage([`s${pageOf(url)}`], 3))) : defaultRespond(url)))
  h.x.refresh('tr', 'waiting:plugins:most')
  await h.x.idle()
  assert.deepEqual(h.urls, [MOST, `${MOST}&page=2`])
  const p = h.x.view('tr')!.waiting.plugins.most
  assert.deepEqual([p.data!.map((c) => c.slug), p.pages, p.loaded], [['s1'], 3, 1])
})

test('topRows: the stored Top 500 list in full (for TM proposals), with its time; nothing is fetched', async () => {
  const h = setup(defaultRespond)
  assert.deepEqual(h.x.topRows('tr', 'plugins'), { rows: null, fetchedAt: null, pending: false })
  h.x.refresh('tr', 'stats:plugins')
  assert.equal(h.x.topRows('tr', 'plugins').pending, true)
  await h.x.idle()
  const n = h.urls.length
  const t = h.x.topRows('tr', 'plugins')
  assert.ok(t.rows && t.rows.length > 0)
  assert.ok(t.fetchedAt !== null)
  assert.equal(h.urls.length, n)
})
