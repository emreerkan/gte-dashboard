import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { createServer } from '../src/server.ts'
import { createStore } from '../src/store.ts'
import { parseAnswer } from '../src/sets.ts'
import type { Refresher } from '../src/refresher.ts'
import type { Extras } from '../src/extras.ts'

const publicDir = mkdtempSync(join(tmpdir(), 'gte-public-'))
for (const f of ['logic.js', 'style.css']) writeFileSync(join(publicDir, f), `/* ${f} */`)
writeFileSync(join(publicDir, 'index.html'), '<link href="style.css?v=__V__"><script src="app.js?v=__V__"></script>')
writeFileSync(join(publicDir, 'app.js'), "import './logic.js?v=__V__'")
const store = createStore(join(mkdtempSync(join(tmpdir(), 'gte-srv-')), 'store.json'))
store.saveOk('wp/dev', parseAnswer(readFileSync('test/fixtures/wp-dev.json', 'utf8')), Date.now())

const calls: string[] = []
const refresher = {
  onPageView: () => { calls.push('view') },
  refreshAll: () => { calls.push('all') },
  refreshOne: (p: string) => { calls.push(`one:${p}`); return true },
  state: () => ({ running: false, queued: 0, pausedUntil: null }),
  idle: async () => {},
} as Refresher
const extras = {
  onView: (k: string) => { calls.push(`extras:${k}`); return k === 'it' },
  view: (k: string) => (k === 'it' ? { requests: null, queued: 0 } : null),
  idle: async () => {},
} as unknown as Extras

const server = createServer({ basePath: '/gte-dashboard', publicDir, projects: () => [{ path: 'wp/dev', label: 'WordPress (dev)' }], store, refresher, extras })
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const port = (server.address() as AddressInfo).port
after(() => server.close())

/** Raw request: the path is sent exactly as given (fetch would normalize `..`). */
function req(method: string, path: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body }))
    })
    r.on('error', reject)
    r.end()
  })
}

test('status reads data only: no upstream refresh', async () => {
  calls.length = 0
  const r = await req('GET', '/gte-dashboard/api/status?locale=it')
  assert.equal(r.status, 200)
  assert.equal(r.headers['cache-control'], 'no-store')
  assert.match(String(r.headers['content-type']), /application\/json/)
  assert.deepEqual(calls, [])
  const j = JSON.parse(r.body)
  assert.equal(j.locale.key, 'it')
  assert.equal(j.rows[0].waiting, 103)
})

test('unknown locale and path give 404 JSON', async () => {
  for (const [m, p] of [['GET', '/gte-dashboard/api/status?locale=%3Cscript%3E'], ['GET', '/gte-dashboard/api/status?locale=xx'], ['GET', '/gte-dashboard/api/status'], ['POST', '/gte-dashboard/api/refresh?path=..%2Fetc'], ['POST', '/gte-dashboard/api/refresh?path=wp%2Fnope']]) {
    const r = await req(m, p)
    assert.equal(r.status, 404, `${m} ${p}`)
    assert.match(String(r.headers['content-type']), /application\/json/)
    assert.ok(!r.body.includes('<script>'), r.body)
  }
})

test('refresh endpoints', async () => {
  calls.length = 0
  const a = await req('POST', '/gte-dashboard/api/refresh')
  const b = await req('POST', '/gte-dashboard/api/refresh?path=wp%2Fdev')
  assert.equal(a.status, 202)
  assert.equal(b.status, 202)
  assert.deepEqual(JSON.parse(b.body), { queued: true })
  assert.deepEqual(calls, ['all', 'one:wp/dev'])
  assert.equal((await req('GET', '/gte-dashboard/api/refresh')).status, 404)
})

test('POST /api/view starts the page-view refresh; GET does not', async () => {
  calls.length = 0
  const r = await req('POST', '/gte-dashboard/api/view')
  assert.equal(r.status, 202)
  assert.equal(r.headers['cache-control'], 'no-store')
  assert.deepEqual(calls, ['view'])
  assert.equal((await req('GET', '/gte-dashboard/api/view')).status, 404)
  assert.deepEqual(calls, ['view'])
  calls.length = 0
  assert.equal((await req('POST', '/gte-dashboard/api/view?locale=it')).status, 202)
  assert.equal((await req('POST', '/gte-dashboard/api/view?locale=%3Cx%3E')).status, 202)
  assert.deepEqual(calls, ['view', 'extras:it', 'view'], 'a bad locale key never reaches extras')
})

test('GET /api/extras reads only', async () => {
  calls.length = 0
  const r = await req('GET', '/gte-dashboard/api/extras?locale=it')
  assert.equal(r.status, 200)
  assert.equal(r.headers['cache-control'], 'no-store')
  assert.deepEqual(JSON.parse(r.body), { requests: null, queued: 0 })
  assert.equal((await req('GET', '/gte-dashboard/api/extras?locale=xx')).status, 404)
  assert.equal((await req('GET', '/gte-dashboard/api/extras?locale=%3Cx%3E')).status, 404)
  assert.deepEqual(calls, [])
})

test('static route rejects traversal', async () => {
  for (const p of ['/gte-dashboard/../package.json', '/gte-dashboard/%2e%2e/package.json', '/gte-dashboard/src/main.ts', '/gte-dashboard/projects.yaml', '/gte-dashboard/%2E%2E%2Fpackage.json']) {
    const r = await req('GET', p)
    assert.equal(r.status, 404, p)
  }
})

test('static files and security headers', async () => {
  const r = await req('GET', '/gte-dashboard/')
  assert.equal(r.status, 200)
  // Asset URLs carry a content hash, so a CDN that overrides cache headers cannot serve old files.
  assert.match(r.body, /^<link href="style\.css\?v=[0-9a-f]{10}"><script src="app\.js\?v=[0-9a-f]{10}"><\/script>$/)
  assert.match(String(r.headers['content-type']), /text\/html/)
  assert.match(String(r.headers['content-security-policy']), /default-src 'self'/)
  assert.equal(r.headers['x-content-type-options'], 'nosniff')
  const js = await req('GET', '/gte-dashboard/app.js')
  assert.match(String(js.headers['content-type']), /text\/javascript/)
  // Old and new module files must never mix after a deploy.
  assert.equal(r.headers['cache-control'], 'no-cache')
  assert.equal(js.headers['cache-control'], 'no-cache')
})

test('base path with and without prefix', async () => {
  const a = await req('GET', '/api/locales')
  const b = await req('GET', '/gte-dashboard/api/locales')
  assert.equal(a.status, 200)
  assert.equal(a.body, b.body)
  assert.ok(JSON.parse(a.body).some((l: { key: string }) => l.key === 'de/formal'))
  const c = await req('GET', '/gte-dashboard?locale=tr')
  assert.equal(c.status, 301)
  assert.equal(c.headers.location, '/gte-dashboard/?locale=tr')
})

test('HEAD works on static files and locales', async () => {
  for (const p of ['/gte-dashboard/', '/gte-dashboard/app.js', '/gte-dashboard/api/locales']) {
    const r = await req('HEAD', p)
    assert.equal(r.status, 200, p)
    assert.equal(r.body, '', p)
  }
})

test('app.js imports logic.js with the same version as index.html', async () => {
  const html = (await req('GET', '/gte-dashboard/')).body
  const js = (await req('GET', '/gte-dashboard/app.js?v=x')).body
  const v = /v=([0-9a-f]{10})/.exec(html)![1]
  assert.equal(js, `import './logic.js?v=${v}'`)
})
