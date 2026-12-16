import http from 'node:http'
import type { ProjectType, StatRow } from './wporg-pages.ts'
import { MAX_CUSTOM, parseCustom } from './tm-custom.ts'

/**
 * TM proposals: a GTE picks Top 500 plugins and themes for the locale's translation memory in
 * polyglots-data (`locales/<wp_locale>/tm.yaml`) and sends the list to the maintainer. No request
 * goes to translate.wordpress.org for this: the rows are the stored Top 500 lists, and their % is
 * the whole plugin or theme, an estimate. The maintainer checks each exact path before commit.
 */

export type TmFiles = { paths: Set<string>; exclude: Set<string> }
export type PathState = 'new' | 'in-tm' | 'excluded'
export type TmRow = { type: ProjectType; slug: string; name: string; installs: number; percent: number; paths: { path: string; state: PathState }[] }

/** A plugin or theme the GTE named that is not in the Top 500 lists: no numbers. */
export type CustomRow = { type: ProjectType; slug: string; paths: { path: string; state: PathState }[] }

/** `plugins`/`themes`: Top 500 slugs; `customPlugins`/`customThemes`: slugs the GTE typed (shape checked only). */
export type TmRequest = { locale: string; plugins: string[]; themes: string[]; customPlugins: string[]; customThemes: string[]; reviewed: string; wporg: string; slack: string; github: string }

export const TM_MAX_SLUGS = 1000
export const TM_SENDS_PER_HOUR = 5
export const TM_CACHE_MS = 3_600_000
export const TM_DATA_URL = 'https://raw.githubusercontent.com/emreerkan/polyglots-data/main/'

const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/
const LOCALE_KEY = /^[a-z]{2,10}(-[a-z0-9]{1,10})*(\/[a-z0-9-]{1,20})?$/
// The same shapes as polyglots-admin's rules route (src/rules/validate.js), so what passes here passes there.
const WPORG = /^[A-Za-z0-9][A-Za-z0-9 ._@-]*$/
const SLACK = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u
const GITHUB = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
const MAX_HANDLE = 60
const MAX_HONEYPOT = 2048
const FIELDS = ['locale', 'plugins', 'themes', 'customPlugins', 'customThemes', 'reviewed', 'wporg', 'slack', 'github', 'consent', 'website']

const pathsFor = (type: ProjectType, slug: string) => (type === 'plugins' ? [`wp-plugins/${slug}/dev`, `wp-plugins/${slug}/dev-readme`] : [`wp-themes/${slug}`])

/** The `path:` lines under `projects:` and the items under `exclude:` of a tm.yaml; everything else is ignored. */
export function parseTmYaml(text: string): { paths: string[]; exclude: string[] } {
  const paths: string[] = []
  const exclude: string[] = []
  let section: string | null = null
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const top = /^([a-z_]+):/.exec(line)
    if (top) {
      section = top[1]
      continue
    }
    if (section === 'projects') {
      const m = /^\s+-\s+path:\s*["']?([^"'\s]+)["']?$/.exec(line)
      if (m) paths.push(m[1])
    } else if (section === 'exclude') {
      const m = /^\s+-\s+["']?([^"'\s]+)["']?$/.exec(line)
      if (m) exclude.push(m[1])
    }
  }
  return { paths, exclude }
}

function stateOf(path: string, core: TmFiles, locale: TmFiles): PathState {
  if (locale.paths.has(path)) return 'in-tm'
  if (core.paths.has(path)) return locale.exclude.has(path) ? 'excluded' : 'in-tm'
  return 'new'
}

/** The custom slugs with the TM paths each adds and their state. */
export function tmCustomRows(type: ProjectType, slugs: string[], core: TmFiles, locale: TmFiles): CustomRow[] {
  return slugs.map((slug) => ({ type, slug, paths: pathsFor(type, slug).map((path) => ({ path, state: stateOf(path, core, locale) })) }))
}

/** The Top 500 rows with the TM paths each one adds, and whether each path is new, already in the TM, or a core path the locale excluded. */
export function tmRows(type: ProjectType, rows: StatRow[], core: TmFiles, locale: TmFiles): TmRow[] {
  return rows.map((r) => ({ type, slug: r.slug, name: r.name, installs: r.installs, percent: r.percent, paths: pathsFor(type, r.slug).map((path) => ({ path, state: stateOf(path, core, locale) })) }))
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The browser's request; `trapped`: the honeypot was filled (answer ok, send nothing). */
export function validateTmRequest(body: unknown): { ok: true; trapped: boolean; value: TmRequest } | { ok: false; error: string } {
  if (!isObject(body)) return { ok: false, error: 'not an object' }
  const unknown = Object.keys(body).filter((k) => !FIELDS.includes(k))
  if (unknown.length > 0) return { ok: false, error: `unknown field ${unknown[0]}` }
  if (typeof body.locale !== 'string' || !LOCALE_KEY.test(body.locale)) return { ok: false, error: 'the locale is not known' }
  const slugs = (v: unknown): string[] | null => (v === undefined ? [] : Array.isArray(v) && v.every((s) => typeof s === 'string') ? (v as string[]) : null)
  const plugins = slugs(body.plugins)
  const themes = slugs(body.themes)
  const rawPlugins = slugs(body.customPlugins)
  const rawThemes = slugs(body.customThemes)
  if (!plugins || !themes || !rawPlugins || !rawThemes) return { ok: false, error: 'plugins and themes are lists of slugs' }
  if (rawPlugins.length + rawThemes.length > MAX_CUSTOM) return { ok: false, error: `name at most ${MAX_CUSTOM} other plugins and themes` }
  const custom: Record<'plugins' | 'themes', string[]> = { plugins: [], themes: [] }
  for (const [box, list] of [['plugins', rawPlugins], ['themes', rawThemes]] as const) {
    for (const x of list) {
      const p = parseCustom(x, box)
      if (!p.ok) return { ok: false, error: p.error }
      custom[box].push(p.slug)
    }
  }
  if (plugins.length + themes.length + custom.plugins.length + custom.themes.length === 0) return { ok: false, error: 'select at least one plugin or theme' }
  if (plugins.length + themes.length > TM_MAX_SLUGS) return { ok: false, error: `select at most ${TM_MAX_SLUGS} plugins and themes` }
  const bad = [...plugins, ...themes].find((s) => !SLUG.test(s))
  if (bad !== undefined) return { ok: false, error: `${bad.slice(0, 40)} is not a plugin or theme slug` }

  const reviewed = typeof body.reviewed === 'string' ? body.reviewed.trim() : ''
  if (reviewed.length < 10 || reviewed.length > 300 || /[\u0000-\u001f\u007f]/.test(reviewed)) {
    return { ok: false, error: 'reviewed: one line, 10 to 300 characters, on who reviewed the translations' }
  }
  const handle = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/^@/, '') : '')
  const wporg = handle(body.wporg)
  const slack = handle(body.slack)
  const github = handle(body.github)
  if (!wporg || wporg.length > MAX_HANDLE || !WPORG.test(wporg)) return { ok: false, error: 'give your WordPress.org username' }
  if (!slack || slack.length > MAX_HANDLE || !SLACK.test(slack)) return { ok: false, error: 'give your WordPress Slack username' }
  if (github && (github.length > MAX_HANDLE || !GITHUB.test(github))) return { ok: false, error: 'the GitHub username does not look like one' }
  if (body.consent !== true) return { ok: false, error: 'consent is required' }
  const website = body.website ?? ''
  if (typeof website !== 'string' || website.length > MAX_HONEYPOT) return { ok: false, error: 'bad website' }
  return {
    ok: true,
    trapped: website.trim() !== '',
    value: { locale: body.locale, plugins: [...new Set(plugins)], themes: [...new Set(themes)], customPlugins: [...new Set(custom.plugins)], customThemes: [...new Set(custom.themes)], reviewed, wporg, slack, github },
  }
}

export type TmPayloadRow = { path: string; kind: 'plugin' | 'theme'; slug: string; name: string; pct: number | null; installs: number | null; dataAt: string | null }
export type TmPayload = {
  locale: string; set: string; rows: TmPayloadRow[]
  reviewed: string; wporg: string; slack: string; github: string; consent: true; source: 'gte-dashboard'; version: string
}
export type TmContext = { wpLocale: string; set: string; plugins: TmRow[]; themes: TmRow[]; customPlugins: CustomRow[]; customThemes: CustomRow[]; pluginsAt: number | null; themesAt: number | null; version: string }

/**
 * The submission for polyglots-admin, from the server's own rows: the numbers never come from the browser.
 * polyglots-admin builds the tm.yaml entries itself (path, added, by = wporg, reviewed).
 */
export function buildSubmission(req: TmRequest, c: TmContext): { payload: TmPayload } | { error: string } {
  const rows: TmPayloadRow[] = []
  for (const [type, picked, named, list, customList, at] of [['plugins', req.plugins, req.customPlugins, c.plugins, c.customPlugins, c.pluginsAt], ['themes', req.themes, req.customThemes, c.themes, c.customThemes, c.themesAt]] as const) {
    const bySlug = new Map(list.map((r) => [r.slug, r]))
    const customBySlug = new Map(customList.map((r) => [r.slug, r]))
    const seen = new Set<string>()
    for (const slug of [...picked, ...named]) {
      if (seen.has(slug)) continue
      seen.add(slug)
      const top = bySlug.get(slug)
      // A Top 500 pick must be in the list; a named slug uses the list row when it is there.
      const custom = top ? null : named.includes(slug) ? customBySlug.get(slug) : null
      if (!top && !custom) return { error: `${slug} is not in the Top 500 ${type} of this locale` }
      const r = (top ?? custom)!
      const add = r.paths.filter((p) => p.state === 'new')
      if (add.length === 0) return { error: `${top ? top.name : slug} is already in the TM` }
      const kind = type === 'plugins' ? 'plugin' : 'theme'
      for (const p of add) {
        rows.push(top
          ? { path: p.path, kind, slug, name: top.name, pct: top.percent, installs: top.installs, dataAt: at === null ? null : new Date(at).toISOString() }
          : { path: p.path, kind, slug, name: slug, pct: null, installs: null, dataAt: null })
      }
    }
  }
  return {
    payload: {
      locale: c.wpLocale, set: c.set, rows, reviewed: req.reviewed, wporg: req.wporg, slack: req.slack, github: req.github, consent: true, source: 'gte-dashboard', version: c.version,
    },
  }
}

/**
 * The TM files of polyglots-data (GitHub, not wordpress.org), cached `ttlMs`. A missing locale file
 * is an empty TM. If a read fails, the last copy is used; with no copy, `files` throws.
 */
export function createTmData(o: { fetch?: typeof globalThis.fetch; baseUrl?: string; now?: () => number; ttlMs?: number; userAgent?: string }) {
  const doFetch = o.fetch ?? globalThis.fetch
  const base = (o.baseUrl ?? TM_DATA_URL).replace(/\/*$/, '/')
  const now = o.now ?? Date.now
  const ttl = o.ttlMs ?? TM_CACHE_MS
  const cache = new Map<string, { at: number; files: TmFiles }>()

  async function read(file: string): Promise<TmFiles> {
    const hit = cache.get(file)
    if (hit && now() - hit.at <= ttl) return hit.files
    try {
      const res = await doFetch(base + file, { headers: o.userAgent ? { 'User-Agent': o.userAgent } : {}, signal: AbortSignal.timeout(15_000) })
      let text = ''
      if (res.ok) text = await res.text()
      else if (res.status !== 404 || file === 'core/tm.yaml') throw new Error(`${file}: HTTP ${res.status}`)
      const p = parseTmYaml(text)
      const files = { paths: new Set(p.paths), exclude: new Set(p.exclude) }
      cache.set(file, { at: now(), files })
      return files
    } catch (err) {
      if (hit) return hit.files
      throw err
    }
  }

  return {
    async files(wpLocale: string): Promise<{ core: TmFiles; locale: TmFiles }> {
      const [core, locale] = await Promise.all([read('core/tm.yaml'), read(`locales/${wpLocale}/tm.yaml`)])
      return { core, locale }
    },
  }
}

/** Sends per client IP in a sliding window. */
export function createSendLimiter(o: { max?: number; windowMs?: number; now?: () => number } = {}) {
  const max = o.max ?? TM_SENDS_PER_HOUR
  const windowMs = o.windowMs ?? 3_600_000
  const now = o.now ?? Date.now
  const sends = new Map<string, number[]>()
  return {
    take(ip: string): boolean {
      const t = now()
      const recent = (sends.get(ip) ?? []).filter((x) => t - x < windowMs)
      if (recent.length >= max) {
        sends.set(ip, recent)
        return false
      }
      recent.push(t)
      sends.set(ip, recent)
      for (const [k, v] of sends) if (v.every((x) => t - x >= windowMs)) sends.delete(k)
      return true
    },
  }
}

/** POST /tm as JSON to polyglots-admin's intake socket. Rejects on a socket error or a timeout. */
export function createTmSender(socketPath: string, timeoutMs = 15_000) {
  return (payload: unknown): Promise<{ status: number; body: unknown }> =>
    new Promise((resolve, reject) => {
      const data = Buffer.from(JSON.stringify(payload))
      const req = http.request({ socketPath, path: '/tm', method: 'POST', headers: { host: 'localhost', 'content-type': 'application/json', 'content-length': data.length }, timeout: timeoutMs }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          let body: unknown = null
          try {
            body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          } catch {
            body = null
          }
          resolve({ status: res.statusCode ?? 0, body })
        })
        res.on('error', reject)
      })
      req.on('timeout', () => req.destroy(new Error('timeout')))
      req.on('error', reject)
      req.end(data)
    })
}

type Answer = { status: number; body: unknown }
type Section = { rows: TmRow[] | null; fetchedAt: number | null; pending: boolean }

export type TmServiceDeps = {
  /** The stored Top 500 list of a locale (never fetched here). */
  topRows: (key: string, type: ProjectType) => { rows: StatRow[] | null; fetchedAt: number | null; pending: boolean }
  locale: (key: string) => { wpLocale: string | null } | null
  data: { files: (wpLocale: string) => Promise<{ core: TmFiles; locale: TmFiles }> }
  send: (payload: TmPayload) => Promise<Answer>
  limiter?: ReturnType<typeof createSendLimiter>
  now?: () => number
  version: string
}

const EMPTY: TmFiles = { paths: new Set(), exclude: new Set() }
const READ_ERROR = 'The TM lists of polyglots-data cannot be read now, so sending is off. Try again later.'

/** GET /api/tm and POST /api/tm. */
export function createTmService(d: TmServiceDeps) {
  const now = d.now ?? Date.now
  const limiter = d.limiter ?? createSendLimiter({ now })
  const setOf = (key: string) => key.split('/')[1] ?? 'default'

  async function filesFor(wpLocale: string): Promise<{ core: TmFiles; locale: TmFiles } | null> {
    try {
      return await d.data.files(wpLocale)
    } catch {
      return null
    }
  }

  return {
    async view(key: string): Promise<{ wpLocale: string; plugins: Section; themes: Section; inTm: string[]; excluded: string[]; tmError: string | null } | null> {
      const info = d.locale(key)
      if (!info?.wpLocale) return null
      const f = await filesFor(info.wpLocale)
      const section = (type: ProjectType): Section => {
        const t = d.topRows(key, type)
        return { rows: t.rows ? tmRows(type, t.rows, f?.core ?? EMPTY, f?.locale ?? EMPTY) : null, fetchedAt: t.fetchedAt, pending: t.pending }
      }
      // For the custom preview: the paths in the locale's TM, and the core paths the locale excluded.
      const core = f?.core ?? EMPTY
      const loc = f?.locale ?? EMPTY
      const inTm = [...new Set([...loc.paths, ...[...core.paths].filter((p) => !loc.exclude.has(p))])].sort()
      const excluded = [...core.paths].filter((p) => loc.exclude.has(p) && !loc.paths.has(p)).sort()
      return { wpLocale: info.wpLocale, plugins: section('plugins'), themes: section('themes'), inTm, excluded, tmError: f ? null : READ_ERROR }
    },

    async submit(body: unknown, ip: string): Promise<Answer> {
      const v = validateTmRequest(body)
      if (!v.ok) return { status: 400, body: { error: v.error } }
      if (v.trapped) return { status: 200, body: { ok: true } }
      const info = d.locale(v.value.locale)
      if (!info?.wpLocale) return { status: 400, body: { error: 'the locale is not known' } }
      const f = await filesFor(info.wpLocale)
      if (!f) return { status: 503, body: { error: READ_ERROR } }
      const section = (type: ProjectType) => {
        const t = d.topRows(v.value.locale, type)
        return { rows: t.rows ? tmRows(type, t.rows, f.core, f.locale) : [], at: t.fetchedAt }
      }
      const p = section('plugins')
      const t = section('themes')
      const built = buildSubmission(v.value, { wpLocale: info.wpLocale, set: setOf(v.value.locale), plugins: p.rows, themes: t.rows, customPlugins: tmCustomRows('plugins', v.value.customPlugins, f.core, f.locale), customThemes: tmCustomRows('themes', v.value.customThemes, f.core, f.locale), pluginsAt: p.at, themesAt: t.at, version: d.version })
      if ('error' in built) return { status: 400, body: { error: built.error } }
      if (!limiter.take(ip)) return { status: 429, body: { error: `You sent ${TM_SENDS_PER_HOUR} lists this hour. Try again later.` } }
      let r: Answer
      try {
        r = await d.send(built.payload)
      } catch {
        return { status: 502, body: { error: 'The server could not send the list. Try again later.' } }
      }
      if (r.status === 200) return { status: 200, body: { ok: true } }
      const error = (r.body as { error?: unknown } | null)?.error
      if ([400, 413, 415, 503].includes(r.status) && typeof error === 'string') return { status: r.status, body: { error } }
      return { status: 502, body: { error: 'The server could not send the list. Try again later.' } }
    },
  }
}

export type TmService = ReturnType<typeof createTmService>
