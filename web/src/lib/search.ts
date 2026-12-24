// Search (⌘K): pure logic. The index is built from the data the page already holds; no request is sent.
import { projectLink, shortcuts, type ProjectRef } from './logic.ts'
import type { LocaleInfo } from './types.ts'
import { VIEW_TITLES, type View } from './views.ts'

const SPECIAL: Record<string, string> = { ı: 'i', ł: 'l', Ł: 'l', ø: 'o', Ø: 'o', đ: 'd', Đ: 'd', ß: 'ss', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe' }
const MARKS = /\p{M}/gu

/** One character folded for matching; can be empty (a lone mark) or longer (ß). */
const foldChar = (c: string) => SPECIAL[c] ?? c.normalize('NFD').replace(MARKS, '').toLowerCase()

/** Lower case without marks, so "portugues" finds "Português" and "turkce" finds "Türkçe". */
export const fold = (s: string): string => Array.from(s, foldChar).join('')

export const queryWords = (q: string): string[] => fold(q).split(/\s+/).filter(Boolean)

/** The parts of `text` that match any word, as [start, end) in the original text, merged and sorted. */
export function matchRanges(text: string, words: string[]): [number, number][] {
  if (!words.length) return []
  // The folded text with, for each folded character, the original index it came from.
  let f = ''
  const from: number[] = []
  let i = 0
  for (const c of text) {
    const part = foldChar(c)
    for (let k = 0; k < part.length; k++) from.push(i)
    f += part
    i += c.length
  }
  const raw: [number, number][] = []
  for (const w of words) {
    for (let at = f.indexOf(w); at !== -1; at = f.indexOf(w, at + 1)) {
      const last = from[at + w.length - 1]
      raw.push([from[at], last + (text.codePointAt(last)! > 0xffff ? 2 : 1)])
    }
  }
  raw.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const out: [number, number][] = []
  for (const r of raw) {
    const prev = out[out.length - 1]
    if (prev && r[0] <= prev[1]) prev[1] = Math.max(prev[1], r[1])
    else out.push([r[0], r[1]])
  }
  return out
}

export type SearchGroup = 'Projects' | 'Requests' | 'Plugins & themes' | 'Pages' | 'Links' | 'Locales'
export const GROUPS: SearchGroup[] = ['Projects', 'Requests', 'Plugins & themes', 'Pages', 'Links', 'Locales']
export type SearchAction = { kind: 'project'; path: string } | { kind: 'view'; view: View } | { kind: 'locale'; key: string } | { kind: 'url' }
export type Hit = { key: string; group: SearchGroup; title: string; sub: string; text: string; action: SearchAction; href: string | null }

type RowIn = { path: string; label: string; percent: number | null; links: { set: string } | null }
type RequestIn = { title: string; link: string; author: string; comments: number; projects: ProjectRef[] }
type ItemIn = ProjectRef & { name: string; percent: number }
export type IndexInput = {
  locale: string | null
  wpLocale: string | null
  rows: RowIn[]
  hidden: string[]
  requests: RequestIn[] | null
  /** Plugin and theme cards and Top 500 rows; the first one per type and slug wins. */
  cards: ItemIn[]
  top: ItemIn[]
  locales: LocaleInfo[]
  tmEnabled: boolean
}

const LOCALE_VIEWS: View[] = ['overview', 'core', 'requests', 'plugins', 'themes', 'top', 'tm']

export function buildIndex(o: IndexInput): Hit[] {
  const hits: Hit[] = []
  const hidden = new Set(o.hidden)
  for (const r of o.rows) {
    const sub = [r.path, r.percent !== null ? `${r.percent}%` : null, hidden.has(r.path) ? 'hidden by your list' : null].filter(Boolean).join(' · ')
    hits.push({ key: `project:${r.path}`, group: 'Projects', title: r.label, sub, text: r.path, action: { kind: 'project', path: r.path }, href: r.links?.set ?? null })
  }
  for (const q of o.requests ?? []) {
    hits.push({
      key: `request:${q.link}`, group: 'Requests', title: q.title, sub: `${q.author} · ${q.comments} comment${q.comments === 1 ? '' : 's'}`,
      text: `${q.author} ${q.projects.map((p) => p.slug).join(' ')}`, action: { kind: 'url' }, href: q.link,
    })
  }
  if (o.locale) {
    const seen = new Set<string>()
    for (const p of [...o.cards, ...o.top]) {
      const key = `${p.type}:${p.slug}`
      if (seen.has(key)) continue
      seen.add(key)
      hits.push({ key, group: 'Plugins & themes', title: p.name, sub: `${p.type === 'plugins' ? 'Plugin' : 'Theme'} · ${p.slug} · ${p.percent}%`, text: p.slug, action: { kind: 'url' }, href: projectLink(o.locale, p) })
    }
  }
  const views = [...(o.locale ? LOCALE_VIEWS.filter((v) => v !== 'tm' || o.tmEnabled) : []), 'links' as View]
  for (const v of views) hits.push({ key: `view:${v}`, group: 'Pages', title: VIEW_TITLES[v], sub: '', text: v, action: { kind: 'view', view: v }, href: null })
  if (o.locale) {
    for (const l of shortcuts(o.locale, o.wpLocale)) hits.push({ key: `link:${l.label}`, group: 'Links', title: l.label, sub: l.href.replace(/^https:\/\//, ''), text: '', action: { kind: 'url' }, href: l.href })
  }
  for (const l of o.locales) {
    hits.push({ key: `locale:${l.key}`, group: 'Locales', title: l.name, sub: l.wpLocale ?? l.key, text: `${l.wpLocale ?? ''} ${l.key}`, action: { kind: 'locale', key: l.key }, href: null })
  }
  return hits
}

/**
 * Hits per group, in GROUPS order. Every query word must match the title, sub or text. A title that starts
 * with the first word ranks first, then a title that contains it. An empty query lists Pages and Links.
 */
export function searchHits(index: Hit[], q: string, max = 8): { group: SearchGroup; total: number; hits: Hit[] }[] {
  const words = queryWords(q)
  const pick = words.length
    ? index
      .map((h, i) => {
        const all = fold(`${h.title} ${h.sub} ${h.text}`)
        if (!words.every((w) => all.includes(w))) return null
        const t = fold(h.title)
        return { h, i, rank: t.startsWith(words[0]) ? 0 : t.includes(words[0]) ? 1 : 2 }
      })
      .filter((x): x is { h: Hit; i: number; rank: number } => x !== null)
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .map((x) => x.h)
    : index.filter((h) => h.group === 'Pages' || h.group === 'Links')
  return GROUPS.map((group) => {
    const all = pick.filter((h) => h.group === group)
    return { group, total: all.length, hits: all.slice(0, max) }
  }).filter((g) => g.total > 0)
}

/**
 * The Projects table after a search jump: when the tab, the branch filter or the person's list leaves the
 * focused row out, the row is added with the reason. The person's settings do not change.
 */
export function focusRows<R extends { path: string }>(visible: R[], all: R[], path: string | null, ctx: { hidden: string[]; branchPaths: Set<string> }): { rows: R[]; mark: string | null } {
  if (!path || visible.some((r) => r.path === path)) return { rows: visible, mark: null }
  const row = all.find((r) => r.path === path)
  if (!row) return { rows: visible, mark: null }
  const mark = ctx.hidden.includes(path) ? 'hidden by your list' : !ctx.branchPaths.has(path) ? 'older branch' : 'not in this tab'
  return { rows: [...visible, row], mark }
}
