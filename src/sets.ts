import { SITE_BASE } from './config.ts'

/** One translation set of one project, reduced to what the dashboard shows. */
export type SetStats = {
  locale: string
  slug: string
  name: string
  wpLocale: string | null
  current: number
  all: number
  untranslated: number
  waiting: number
  fuzzy: number
  percent: number
  lastModified: string | null
}

const num = (v: unknown, field: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`bad answer: ${field} is not a number`)
  return v
}
const str = (v: unknown, field: string): string => {
  if (typeof v !== 'string' || v === '') throw new Error(`bad answer: ${field} is not a string`)
  return v
}

/** Parses `GET /api/projects/<path>/`. Throws on anything that is not the expected shape. */
export function parseAnswer(body: string): SetStats[] {
  const j: unknown = JSON.parse(body)
  const sets = (j as { translation_sets?: unknown } | null)?.translation_sets
  if (!Array.isArray(sets)) throw new Error('bad answer: no translation_sets array')
  return sets.map((s: Record<string, unknown>) => ({
    locale: str(s.locale, 'locale'),
    slug: str(s.slug, 'slug'),
    name: str(s.name, 'name'),
    wpLocale: typeof s.wp_locale === 'string' && s.wp_locale !== '' ? s.wp_locale : null,
    current: num(s.current_count, 'current_count'),
    all: num(s.all_count, 'all_count'),
    untranslated: num(s.untranslated_count, 'untranslated_count'),
    waiting: num(s.waiting_count, 'waiting_count'),
    fuzzy: num(s.fuzzy_count, 'fuzzy_count'),
    percent: num(s.percent_translated, 'percent_translated'),
    lastModified: typeof s.last_modified === 'string' && s.last_modified !== '' ? s.last_modified : null,
  }))
}

/** `tr` for slug `default`, else `de/formal`. */
export const localeKey = (locale: string, slug: string): string => (slug === 'default' ? locale : `${locale}/${slug}`)

export function splitLocaleKey(key: string): { locale: string; slug: string } {
  const i = key.indexOf('/')
  return i === -1 ? { locale: key, slug: 'default' } : { locale: key.slice(0, i), slug: key.slice(i + 1) }
}

export function links(path: string, s: Pick<SetStats, 'locale' | 'slug'>): { set: string; waiting: string; untranslated: string; fuzzy: string; changesRequested: string } {
  const set = `${SITE_BASE}${path}/${s.locale}/${s.slug}/`
  const f = (status: string) => `${set}?filters%5Bstatus%5D=${status}`
  return { set, waiting: f('waiting'), untranslated: f('untranslated'), fuzzy: f('fuzzy'), changesRequested: f('changesrequested') }
}
