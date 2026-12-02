import http from 'node:http'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Extras } from './extras.ts'
import type { Project } from './projects.ts'
import type { Refresher } from './refresher.ts'
import type { Store } from './store.ts'
import { buildStatus, listLocales } from './view.ts'

export type ServerDeps = {
  basePath: string
  publicDir: string
  projects: () => Project[]
  store: Store
  refresher: Refresher
  extras: Extras
  now?: () => number
}

/** The only files the server ever reads from publicDir. */
const STATIC: Record<string, { file: string; type: string }> = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/logic.js': { file: 'logic.js', type: 'text/javascript; charset=utf-8' },
  '/style.css': { file: 'style.css', type: 'text/css; charset=utf-8' },
}

const CSP = "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
/** GlotPress locale slug, optionally followed by a set slug: tr, pt-br, art-xemoji, de/formal. */
const LOCALE_KEY_RE = /^[a-z]{2,3}(-[a-z0-9]{1,10})*(\/[a-z0-9-]{1,20})?$/

function send(res: http.ServerResponse, status: number, body: string | Buffer, headers: Record<string, string>): void {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers })
  // http.ServerResponse drops the body for HEAD requests by itself.
  res.end(body)
}
const json = (res: http.ServerResponse, status: number, body: unknown) =>
  send(res, status, JSON.stringify(body), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
const notFound = (res: http.ServerResponse) => json(res, 404, { error: 'not found' })

/**
 * Reads the static files once and replaces `__V__` with a hash of their
 * contents, so asset URLs change with every deploy. A CDN that overrides
 * the cache headers then still cannot serve an old file for a new page.
 */
function loadStatic(publicDir: string): Map<string, Buffer> {
  const files = [...new Set(Object.values(STATIC).map((s) => s.file))]
  const raw = new Map(files.map((f) => [f, readFileSync(join(publicDir, f), 'utf8')]))
  const hash = createHash('sha1')
  for (const f of files) hash.update(raw.get(f)!)
  const v = hash.digest('hex').slice(0, 10)
  return new Map(files.map((f) => [f, Buffer.from(raw.get(f)!.replaceAll('__V__', v))]))
}

export function createServer(d: ServerDeps): http.Server {
  const now = d.now ?? Date.now
  const files = loadStatic(d.publicDir)

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const raw = req.url ?? '/'
    // Reject any dot segment, encoded or not, before URL parsing can normalize it away.
    if (/(^|\/|%2f)(\.|%2e){2}(\/|%2f|$|\?)/i.test(raw)) return notFound(res)
    const url = new URL(raw, 'http://localhost')
    let path = url.pathname
    if (d.basePath && path === d.basePath) {
      return send(res, 301, '', { Location: `${d.basePath}/${url.search}` })
    }
    if (d.basePath && path.startsWith(`${d.basePath}/`)) path = path.slice(d.basePath.length)

    const read = req.method === 'GET' || req.method === 'HEAD'
    if (read && path === '/api/locales') {
      return json(res, 200, listLocales(d.projects(), d.store))
    }
    if (req.method === 'GET' && path === '/api/status') {
      const key = url.searchParams.get('locale') ?? ''
      if (!LOCALE_KEY_RE.test(key)) return json(res, 404, { error: 'unknown locale' })
      const status = buildStatus(key, d.projects(), d.store, d.refresher.state(), now())
      return status ? json(res, 200, status) : json(res, 404, { error: 'unknown locale' })
    }
    // The page sends this only after a person interacts with it, so bots that only load the
    // page (or poll /api/status) never cause upstream requests.
    if (req.method === 'POST' && path === '/api/view') {
      d.refresher.onPageView()
      const key = url.searchParams.get('locale')
      if (key !== null && LOCALE_KEY_RE.test(key)) d.extras.onView(key)
      return json(res, 202, { queued: true })
    }
    if (req.method === 'GET' && path === '/api/extras') {
      const key = url.searchParams.get('locale') ?? ''
      const v = LOCALE_KEY_RE.test(key) ? d.extras.view(key) : null
      return v ? json(res, 200, v) : json(res, 404, { error: 'unknown locale' })
    }
    if (req.method === 'POST' && path === '/api/refresh') {
      const p = url.searchParams.get('path')
      if (p === null) {
        d.refresher.refreshAll()
        return json(res, 202, { queued: true })
      }
      if (!d.projects().some((x) => x.path === p)) return json(res, 404, { error: 'unknown project' })
      return json(res, 202, { queued: d.refresher.refreshOne(p) })
    }
    const s = STATIC[path]
    if (read && s) {
      const body = files.get(s.file)!
      // no-cache: old and new module files must never mix after a deploy (files are small).
      const headers: Record<string, string> = { 'Content-Type': s.type, 'Cache-Control': 'no-cache' }
      if (s.file === 'index.html') headers['Content-Security-Policy'] = CSP
      return send(res, 200, body, headers)
    }
    return notFound(res)
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      console.error(`server: ${req.method} ${req.url}: ${(err as Error).message}`)
      if (!res.headersSent) json(res, 500, { error: 'internal error' })
      else res.destroy()
    })
  })
}
