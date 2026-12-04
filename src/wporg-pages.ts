/**
 * Parsers for wordpress.org pages that have no JSON API: the Polyglots request feed and
 * the translate.wordpress.org locale pages. Each parser throws `source changed` when it
 * does not find the structure it knows, so a markup change shows as an error, not as
 * "nothing to do".
 */

export type ProjectType = 'plugins' | 'themes'
export type ProjectRef = { type: ProjectType; slug: string }

export type Request = {
  title: string
  link: string
  date: number
  author: string
  comments: number
  /** Locale tags on the post (`tr_TR`, `de_DE_formal`, `el`, …). */
  locales: string[]
  projects: ProjectRef[]
}

export type Card = ProjectRef & { name: string; waitingFuzzy: number; remaining: number; percent: number }

export type StatRow = ProjectRef & {
  name: string
  installs: number
  percent: number
  translated: number
  untranslated: number
  fuzzy: number
  waiting: number
}

const changed = () => new Error('source changed')

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', ndash: '–', mdash: '—', nbsp: ' ' }

export function decode(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m)
}

const cdata = (s: string) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
const text = (s: string) => decode(cdata(s).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
const num = (s: string) => Number(s.replace(/[^\d.]/g, ''))
const LOCALE_TAG = /^[a-z]{2,3}(_[A-Z]{2})?(_[a-z]+)?$/

function tag(xml: string, name: string): string | undefined {
  return new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1]
}

function projectRefs(s: string): ProjectRef[] {
  const out: ProjectRef[] = []
  const seen = new Set<string>()
  const re = /(?:wordpress\.org\/(plugins|themes)\/|\/projects\/wp-(plugins|themes)\/)([a-z0-9-]+)/g
  for (const m of s.matchAll(re)) {
    const type = (m[1] ?? m[2]) as ProjectType
    const key = `${type}/${m[3]}`
    if (!seen.has(key)) { seen.add(key); out.push({ type, slug: m[3] }) }
  }
  return out
}

export function parseRequestsFeed(xml: string): Request[] {
  if (!/<rss[\s>]/.test(xml) || !/<channel[\s>]/.test(xml)) throw changed()
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => ({
    title: text(tag(it, 'title') ?? ''),
    link: text(tag(it, 'link') ?? ''),
    date: Date.parse(text(tag(it, 'pubDate') ?? '')),
    author: text(tag(it, 'dc:creator') ?? ''),
    comments: Number(text(tag(it, 'slash:comments') ?? '0')) || 0,
    locales: [...it.matchAll(/<category>([\s\S]*?)<\/category>/g)].map(([, c]) => text(c)).filter((c) => LOCALE_TAG.test(c)),
    projects: projectRefs(it),
  }))
}

export function parseCards(html: string): Card[] {
  if (html.includes('class="no-projects-found"')) return []
  const starts = [...html.matchAll(/<div class="project project-wp-(plugins|themes) /g)]
  if (starts.length === 0) throw changed()
  return starts.map((m, i) => {
    const block = html.slice(m.index, starts[i + 1]?.index ?? html.length)
    const a = /<div class="project-name">\s*<h4>\s*<a href="[^"]*\/wp-(?:plugins|themes)\/([^/"]+)\/">([\s\S]*?)<\/a>/.exec(block)
    const value = (cls: string) => {
      const v = new RegExp(`<div class="project-status-${cls}">[\\s\\S]*?<span class="project-status-value">([^<]*)</span>`).exec(block)
      if (!v) throw changed()
      return num(v[1])
    }
    if (!a) throw changed()
    return { type: m[1] as ProjectType, slug: a[1], name: text(a[2]), waitingFuzzy: value('waiting'), remaining: value('remaining'), percent: value('progress') }
  })
}

export function parseStats(html: string): StatRow[] {
  const body = tag(html, 'tbody')
  if (body === undefined) throw changed()
  const rows = [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, tr]) => {
    const th = /<th[^>]*data-sort-value="(\d+)"[^>]*>\s*<a href="\/projects\/wp-(plugins|themes)\/([^/"]+)\/">([\s\S]*?)<\/a>/.exec(tr)
    if (!th) throw changed()
    const col = (title: string) => {
      const v = new RegExp(`data-column-title="${title}"[^>]*>\\s*<a[^>]*>([^<]*)</a>`).exec(tr)
      if (!v) throw changed()
      return num(v[1])
    }
    return {
      type: th[2] as ProjectType,
      slug: th[3],
      name: text(th[4]),
      installs: Number(th[1]),
      percent: col('Translated Percent'),
      translated: col('Translated'),
      untranslated: col('Untranslated'),
      fuzzy: col('Fuzzy'),
      waiting: col('Waiting'),
    }
  })
  if (rows.length === 0) throw changed()
  return rows
}

/** One sub-project row of a plugin's locale page (`/locale/<locale>/<slug>/wp-plugins/<plugin>/`). */
export type SubProjectRow = { sub: string; percent: number; translated: number; fuzzy: number; untranslated: number; waiting: number }

/** The sub-project table of a plugin's locale page: one row each for stable, dev and their readmes. */
export function parseSubProjects(html: string): SubProjectRow[] {
  const table = /<table class="gp-table locale-sub-projects">([\s\S]*?)<\/table>/.exec(html)
  if (!table) throw changed()
  const rows = [...table[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
    .map(([, tr]) => tr)
    .filter((tr) => tr.includes('class="set-name"'))
    .map((tr) => {
      const name = /<td class="set-name">[\s\S]*?<a href="\/projects\/wp-plugins\/[^/"]+\/([^/"]+)\/[^"]*">[\s\S]*?class="sub-project-status[^"]*">\s*([\d.]+)%/.exec(tr)
      if (!name) throw changed()
      const col = (cls: string) => {
        const v = new RegExp(`<td class="stats ${cls}">\\s*<a[^>]*>([^<]*)</a>`).exec(tr)
        if (!v) throw changed()
        return num(v[1])
      }
      return { sub: name[1], percent: Number(name[2]), translated: col('translated'), fuzzy: col('fuzzy'), untranslated: col('untranslated'), waiting: col('waiting') }
    })
  if (rows.length === 0) throw changed()
  return rows
}

/** A locale queue lists 24 projects per page: the last page number of its paging, 1 without paging. */
export function parsePageCount(html: string): number {
  const paging = /<div class="paging">([\s\S]*?)<\/div>/.exec(html)
  if (!paging) return 1
  const pages = [...paging[1].matchAll(/[?&](?:#38;|amp;)?page=(\d+)/g)].map((m) => Number(m[1]))
  return Math.max(1, ...pages)
}
