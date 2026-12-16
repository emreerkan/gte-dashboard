import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSubmission, createSendLimiter, createTmData, createTmSender, parseTmYaml, tmCustomRows, tmRows, validateTmRequest, type TmFiles } from '../src/tm.ts'
import type { StatRow } from '../src/wporg-pages.ts'

const row = (slug: string, percent: number, type: 'plugins' | 'themes' = 'plugins', installs = 1000): StatRow =>
  ({ type, slug, name: slug.toUpperCase(), installs, percent, translated: 0, untranslated: 0, fuzzy: 0, waiting: 0 }) as StatRow
const files = (paths: string[], exclude: string[] = []): TmFiles => ({ paths: new Set(paths), exclude: new Set(exclude) })

const body = (over: Record<string, unknown> = {}) => ({
  locale: 'tr', plugins: ['contact-form-7'], themes: [], reviewed: 'Translated and reviewed by the tr_TR team.',
  wporg: 'someuser', slack: 'Some User', github: '', consent: true, website: '', ...over,
})

test('parseTmYaml reads project paths and exclude lines, and ignores the other fields', () => {
  const text = [
    '# Projects added to the tr_TR TM, on top of core/tm.yaml.',
    'projects:',
    '  - path: wp-plugins/loco-translate/dev',
    '    added: 2026-10-16',
    '    by: emre',
    '    reviewed: Reviewed by the tr_TR team.',
    '  - path: wp-themes/astra',
    'exclude:',
    '  - wp/dev/cc',
    '',
  ].join('\n')
  assert.deepEqual(parseTmYaml(text), { paths: ['wp-plugins/loco-translate/dev', 'wp-themes/astra'], exclude: ['wp/dev/cc'] })
  assert.deepEqual(parseTmYaml('projects:\n  - path: wp/dev\n'), { paths: ['wp/dev'], exclude: [] })
})

test('tmRows: a plugin adds dev and dev-readme, a theme its one path; each path is new, in the TM or excluded', () => {
  const core = files(['wp-plugins/woocommerce/dev', 'wp-plugins/woocommerce/dev-readme', 'wp-plugins/gutenberg/dev'])
  const locale = files(['wp-plugins/akismet/dev', 'wp-themes/astra'], ['wp-plugins/gutenberg/dev'])
  const plugins = tmRows('plugins', [row('contact-form-7', 95), row('akismet', 80), row('woocommerce', 99), row('gutenberg', 91)], core, locale)
  assert.deepEqual(plugins.map((r) => [r.slug, r.paths.map((p) => `${p.path}=${p.state}`)]), [
    ['contact-form-7', ['wp-plugins/contact-form-7/dev=new', 'wp-plugins/contact-form-7/dev-readme=new']],
    ['akismet', ['wp-plugins/akismet/dev=in-tm', 'wp-plugins/akismet/dev-readme=new']],
    ['woocommerce', ['wp-plugins/woocommerce/dev=in-tm', 'wp-plugins/woocommerce/dev-readme=in-tm']],
    ['gutenberg', ['wp-plugins/gutenberg/dev=excluded', 'wp-plugins/gutenberg/dev-readme=new']],
  ])
  assert.deepEqual(plugins[0], { type: 'plugins', slug: 'contact-form-7', name: 'CONTACT-FORM-7', installs: 1000, percent: 95, paths: plugins[0].paths })
  const themes = tmRows('themes', [row('astra', 92, 'themes'), row('neve', 70, 'themes')], core, locale)
  assert.deepEqual(themes.map((r) => r.paths), [[{ path: 'wp-themes/astra', state: 'in-tm' }], [{ path: 'wp-themes/neve', state: 'new' }]])
})

test('validateTmRequest: accepts a complete request, trims names, drops a leading @', () => {
  const r = validateTmRequest(body({ wporg: ' @someuser ', github: '@some-user', themes: ['astra'] }))
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.trapped, false)
  assert.deepEqual(r.value, { locale: 'tr', plugins: ['contact-form-7'], themes: ['astra'], customPlugins: [], customThemes: [], reviewed: 'Translated and reviewed by the tr_TR team.', wporg: 'someuser', slack: 'Some User', github: 'some-user' })
})

test('validateTmRequest: the honeypot is not an error, only trapped', () => {
  const r = validateTmRequest(body({ website: 'http://spam' }))
  assert.equal(r.ok && r.trapped, true)
})

test('validateTmRequest: one-line errors for what the person can fix', () => {
  const cases: [Record<string, unknown>, RegExp][] = [
    [{ extra: 1 }, /unknown field extra/],
    [{ locale: '../x' }, /locale/],
    [{ plugins: [], themes: [] }, /select at least one/],
    [{ plugins: ['Bad Slug'] }, /not a plugin or theme slug/],
    [{ plugins: Array.from({ length: 1001 }, (_, i) => `p${i}`) }, /at most 1000/],
    [{ reviewed: 'short' }, /reviewed/],
    [{ reviewed: 'Two\nlines are not one line at all' }, /reviewed/],
    [{ wporg: '' }, /WordPress\.org/],
    [{ wporg: 'a<b>' }, /WordPress\.org/],
    [{ slack: '' }, /Slack/],
    [{ github: 'bad--name-' }, /GitHub/],
    [{ consent: false }, /consent/],
  ]
  for (const [over, re] of cases) {
    const r = validateTmRequest(body(over))
    assert.equal(r.ok, false, JSON.stringify(over))
    if (!r.ok) assert.match(r.error, re, JSON.stringify(over))
  }
  assert.equal(validateTmRequest(null).ok, false)
})

test('buildSubmission: expands slugs from the stored Top 500, drops paths already in the TM, and attaches the estimates', () => {
  const plugins = tmRows('plugins', [row('contact-form-7', 95, 'plugins', 5_000_000), row('akismet', 80)], files([]), files(['wp-plugins/akismet/dev']))
  const themes = tmRows('themes', [row('astra', 92, 'themes', 1_000_000)], files([]), files([]))
  const req = { locale: 'tr', plugins: ['contact-form-7', 'akismet'], themes: ['astra'], customPlugins: [], customThemes: [], reviewed: 'Reviewed by the tr_TR team.', wporg: 'someuser', slack: 'Some User', github: '' }
  const r = buildSubmission(req, { wpLocale: 'tr_TR', set: 'default', plugins, themes, customPlugins: [], customThemes: [], pluginsAt: 1000, themesAt: 2000, version: '0.17.0' })
  assert.ok('payload' in r)
  if (!('payload' in r)) return
  const p = r.payload
  assert.deepEqual(p.rows.map((x) => x.path), ['wp-plugins/contact-form-7/dev', 'wp-plugins/contact-form-7/dev-readme', 'wp-plugins/akismet/dev-readme', 'wp-themes/astra'])
  assert.deepEqual(p.rows[0], { path: 'wp-plugins/contact-form-7/dev', kind: 'plugin', slug: 'contact-form-7', name: 'CONTACT-FORM-7', pct: 95, installs: 5_000_000, dataAt: new Date(1000).toISOString() })
  assert.equal(p.rows[3].kind, 'theme')
  assert.equal(p.rows[3].dataAt, new Date(2000).toISOString())
  assert.ok(!('yaml' in p), 'polyglots-admin builds the tm.yaml entries itself')
  assert.deepEqual({ ...p, rows: [] }, { locale: 'tr_TR', set: 'default', rows: [], reviewed: 'Reviewed by the tr_TR team.', wporg: 'someuser', slack: 'Some User', github: '', consent: true, source: 'gte-dashboard', version: '0.17.0' })
})

test('buildSubmission: a slug that is not in the stored Top 500, or a row already fully in the TM, is an error', () => {
  const plugins = tmRows('plugins', [row('akismet', 80)], files([]), files(['wp-plugins/akismet/dev', 'wp-plugins/akismet/dev-readme']))
  const ctx = { wpLocale: 'tr_TR', set: 'default', plugins, themes: [], customPlugins: [], customThemes: [], pluginsAt: 1, themesAt: null, version: '0.17.0' }
  const base = { locale: 'tr', themes: [], customPlugins: [], customThemes: [], reviewed: 'Reviewed by the tr_TR team.', wporg: 'u', slack: 's', github: '' }
  const a = buildSubmission({ ...base, plugins: ['nope'] }, ctx)
  assert.ok('error' in a && /nope is not in the Top 500/.test(a.error))
  const b = buildSubmission({ ...base, plugins: ['akismet'] }, ctx)
  assert.ok('error' in b && /already in the TM/.test(b.error))
})

test('createTmData: reads core and locale files once per hour; a missing locale file is an empty TM', async () => {
  let t = 0
  const calls: string[] = []
  const fetch = (async (url: string) => {
    calls.push(url)
    if (url.endsWith('core/tm.yaml')) return new Response('projects:\n  - path: wp/dev\n')
    if (url.endsWith('locales/tr_TR/tm.yaml')) return new Response('projects:\n  - path: wp-themes/astra\nexclude:\n  - wp/dev\n')
    return new Response('not found', { status: 404 })
  }) as typeof globalThis.fetch
  const d = createTmData({ fetch, baseUrl: 'https://example.test/data/', now: () => t })
  const tr = await d.files('tr_TR')
  assert.deepEqual([[...tr.core.paths], [...tr.locale.paths], [...tr.locale.exclude]], [['wp/dev'], ['wp-themes/astra'], ['wp/dev']])
  const xx = await d.files('xx_XX')
  assert.deepEqual([xx.locale.paths.size, xx.locale.exclude.size], [0, 0])
  const n = calls.length
  await d.files('tr_TR')
  assert.equal(calls.length, n, 'cached')
  t += 3_600_001
  await d.files('tr_TR')
  assert.ok(calls.length > n, 'read again after 1 h')
})

test('createTmData: a failure with nothing cached throws; with a cached copy, the copy is used', async () => {
  let fail = true
  let t = 0
  const fetch = (async () => (fail ? new Response('down', { status: 500 }) : new Response('projects:\n  - path: wp/dev\n'))) as unknown as typeof globalThis.fetch
  const d = createTmData({ fetch, baseUrl: 'https://example.test/', now: () => t })
  await assert.rejects(d.files('tr_TR'))
  fail = false
  await d.files('tr_TR')
  fail = true
  t += 3_600_001
  const again = await d.files('tr_TR')
  assert.deepEqual([...again.core.paths], ['wp/dev'])
})

test('createSendLimiter: 5 sends per IP per hour', () => {
  let t = 0
  const l = createSendLimiter({ max: 5, windowMs: 3_600_000, now: () => t })
  for (let i = 0; i < 5; i++) assert.equal(l.take('1.1.1.1'), true)
  assert.equal(l.take('1.1.1.1'), false)
  assert.equal(l.take('2.2.2.2'), true)
  t += 3_600_001
  assert.equal(l.take('1.1.1.1'), true)
})

test('createTmSender: POST /tm as JSON over the Unix socket, and returns status and JSON body', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tm-sock-'))
  const sock = join(dir, 'intake.sock')
  let got: { method?: string; url?: string; host?: string; type?: string; body?: string } = {}
  const srv = http.createServer((req, res) => {
    let b = ''
    req.on('data', (c) => (b += c))
    req.on('end', () => {
      got = { method: req.method, url: req.url, host: req.headers.host, type: req.headers['content-type'], body: b }
      res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"locale is not a WordPress locale code"}')
    })
  })
  await new Promise<void>((r) => srv.listen(sock, r))
  try {
    const send = createTmSender(sock)
    const r = await send({ a: 1 })
    assert.deepEqual(r, { status: 400, body: { error: 'locale is not a WordPress locale code' } })
    assert.deepEqual(got, { method: 'POST', url: '/tm', host: 'localhost', type: 'application/json', body: '{"a":1}' })
    await assert.rejects(createTmSender(join(dir, 'missing.sock'))({}))
  } finally {
    srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// The service the server routes to: rows for the view, and a submit that validates, builds and sends.
import { createTmService } from '../src/tm.ts'

function service(over: { send?: (p: unknown) => Promise<{ status: number; body: unknown }>; fail?: boolean } = {}) {
  const sent: unknown[] = []
  const top: Record<string, StatRow[]> = { plugins: [row('contact-form-7', 95), row('akismet', 80)], themes: [row('astra', 92, 'themes')] }
  const s = createTmService({
    topRows: (key, type) => (key === 'tr' ? { rows: top[type], fetchedAt: 1000, pending: false } : { rows: null, fetchedAt: null, pending: false }),
    locale: (key) => (key === 'tr' ? { wpLocale: 'tr_TR' } : key === 'xx' ? { wpLocale: null } : null),
    data: { files: async () => { if (over.fail) throw new Error('down'); return { core: files([]), locale: files(['wp-plugins/akismet/dev']) } } },
    send: over.send ?? (async (p) => { sent.push(p); return { status: 200, body: { ok: true } } }),
    limiter: createSendLimiter({ max: 2 }),
    now: () => Date.parse('2026-12-16T10:00:00Z'),
    version: '0.17.0',
  })
  return { s, sent }
}

test('service view: Top 500 rows with path states for a known locale; null for an unknown one', async () => {
  const { s } = service()
  const v = await s.view('tr')
  assert.ok(v)
  assert.equal(v.wpLocale, 'tr_TR')
  assert.equal(v.tmError, null)
  assert.deepEqual(v.plugins.rows!.map((r) => r.paths.map((p) => p.state)), [['new', 'new'], ['in-tm', 'new']])
  assert.equal(v.themes.fetchedAt, 1000)
  assert.equal(await s.view('nope'), null)
  const down = await service({ fail: true }).s.view('tr')
  assert.match(down!.tmError!, /cannot be read/)
})

test('service submit: sends the built payload and answers ok; the honeypot answers ok and sends nothing', async () => {
  const { s, sent } = service()
  assert.deepEqual(await s.submit(body({ website: 'x' }), '1.1.1.1'), { status: 200, body: { ok: true } })
  assert.equal(sent.length, 0)
  assert.deepEqual(await s.submit(body(), '1.1.1.1'), { status: 200, body: { ok: true } })
  assert.equal(sent.length, 1)
  const p = sent[0] as { locale: string; rows: { path: string }[] }
  assert.equal(p.locale, 'tr_TR')
  assert.deepEqual(p.rows.map((r) => r.path), ['wp-plugins/contact-form-7/dev', 'wp-plugins/contact-form-7/dev-readme'])
})

test('service submit: errors the person can read; the per-IP limit; polyglots-admin errors passed on', async () => {
  const { s } = service()
  assert.equal((await s.submit(body({ consent: false }), 'a')).status, 400)
  assert.equal((await s.submit(body({ locale: 'xx' }), 'a')).status, 400)
  assert.equal((await s.submit(body({ plugins: ['nope'] }), 'a')).status, 400)
  assert.equal((await s.submit(body(), 'b')).status, 200)
  assert.equal((await s.submit(body(), 'b')).status, 200)
  const limited = await s.submit(body(), 'b')
  assert.equal(limited.status, 429)
  assert.match((limited.body as { error: string }).error, /this hour/)
  const down = await service({ fail: true }).s.submit(body(), 'c')
  assert.equal(down.status, 503)
  const rejected = await service({ send: async () => ({ status: 400, body: { error: 'yaml is empty' } }) }).s.submit(body(), 'd')
  assert.deepEqual(rejected, { status: 400, body: { error: 'yaml is empty' } })
  const broken = await service({ send: async () => { throw new Error('ENOENT') } }).s.submit(body(), 'e')
  assert.equal(broken.status, 502)
  assert.match((broken.body as { error: string }).error, /could not send/)
})

test('validateTmRequest: custom plugins and themes are parsed; a bad entry is a one-line error; custom alone is enough', () => {
  const r = validateTmRequest(body({ plugins: [], customPlugins: ['https://wordpress.org/plugins/hello-dolly/', 'wp-plugins/akismet/dev'], customThemes: ['neve'] }))
  assert.equal(r.ok, true)
  if (r.ok) assert.deepEqual([r.value.customPlugins, r.value.customThemes], [['hello-dolly', 'akismet'], ['neve']])
  const bad = validateTmRequest(body({ customThemes: ['wp-plugins/x'] }))
  assert.ok(!bad.ok && /a plugin, not a theme/.test(bad.error))
  const many = validateTmRequest(body({ customPlugins: Array.from({ length: 51 }, (_, i) => `p${i}`) }))
  assert.ok(!many.ok && /at most 50/.test(many.error))
})

test('buildSubmission: a custom slug outside the Top 500 is sent without numbers; one in the Top 500 uses its row', () => {
  const core = files([])
  const locale = files(['wp-plugins/akismet/dev', 'wp-plugins/akismet/dev-readme'])
  const plugins = tmRows('plugins', [row('contact-form-7', 95)], core, locale)
  const custom = tmCustomRows('plugins', ['hello-dolly', 'contact-form-7'], core, locale)
  const req = { locale: 'tr', plugins: [], themes: [], customPlugins: ['hello-dolly', 'contact-form-7'], customThemes: [], reviewed: 'Reviewed by the tr_TR team.', wporg: 'u', slack: 's', github: '' }
  const ctx = { wpLocale: 'tr_TR', set: 'default', plugins, themes: [], customPlugins: custom, customThemes: [], pluginsAt: 1000, themesAt: null, version: '0.17.2' }
  const r = buildSubmission(req, ctx)
  assert.ok('payload' in r)
  if (!('payload' in r)) return
  assert.deepEqual(r.payload.rows.map((x) => [x.path, x.pct, x.installs, x.dataAt]), [
    ['wp-plugins/hello-dolly/dev', null, null, null],
    ['wp-plugins/hello-dolly/dev-readme', null, null, null],
    ['wp-plugins/contact-form-7/dev', 95, 1000, new Date(1000).toISOString()],
    ['wp-plugins/contact-form-7/dev-readme', 95, 1000, new Date(1000).toISOString()],
  ])
  assert.equal(r.payload.rows[0].name, 'hello-dolly')
  const dup = buildSubmission({ ...req, plugins: ['contact-form-7'] }, ctx)
  assert.ok('payload' in dup && dup.payload.rows.length === 4, 'a slug picked twice is sent once')
  const inTm = buildSubmission({ ...req, customPlugins: ['akismet'] }, { ...ctx, customPlugins: tmCustomRows('plugins', ['akismet'], core, locale) })
  assert.ok('error' in inTm && /akismet is already in the TM/.test(inTm.error))
})

test('service view: the TM paths and the excluded core paths, for the custom preview', async () => {
  const { s } = service()
  const v = await s.view('tr')
  assert.deepEqual([v!.inTm, v!.excluded], [['wp-plugins/akismet/dev'], []])
})

test('service submit: a custom plugin goes out with pct null', async () => {
  const { s, sent } = service()
  assert.equal((await s.submit(body({ plugins: [], customPlugins: ['hello-dolly'] }), 'z')).status, 200)
  const p = sent[0] as { rows: { path: string; pct: number | null }[] }
  assert.deepEqual(p.rows.map((r) => [r.path, r.pct]), [['wp-plugins/hello-dolly/dev', null], ['wp-plugins/hello-dolly/dev-readme', null]])
})
