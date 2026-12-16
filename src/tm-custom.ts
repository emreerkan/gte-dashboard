/**
 * Custom TM projects: plugins and themes a GTE names that are not in the Top 500 lists. Shared by
 * the server and the page (no Node imports). Only the shape is checked; no request is made, so a
 * slug that does not exist is found by the maintainer's `npm run check-paths`.
 */

export type CustomType = 'plugins' | 'themes'
export type CustomParse = { ok: true; type: CustomType; slug: string } | { ok: false; error: string }

/** At most this many custom entries per send. */
export const MAX_CUSTOM = 50

const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/
const KIND: Record<string, CustomType> = { 'wp-plugins': 'plugins', 'wp-themes': 'themes', plugins: 'plugins', themes: 'themes' }
const one = (t: CustomType) => (t === 'plugins' ? 'plugin' : 'theme')

/** One entry of a box: a slug, a project path (`wp-plugins/<slug>[/dev|/dev-readme]`, `wp-themes/<slug>`) or a wordpress.org URL. */
export function parseCustom(input: string, box: CustomType): CustomParse {
  let s = input.trim().toLowerCase().replace(/[?#].*$/, '')
  const bad = (): CustomParse => ({ ok: false, error: `${input.trim().slice(0, 60)}: not a ${one(box)} slug, path or wordpress.org URL` })
  let type: CustomType = box
  let slug: string
  let rest: string[] = []
  const url = /^(?:https?:\/\/)?((?:[a-z-]+\.)?wordpress\.org)(\/.*)?$/.exec(s)
  if (url) {
    const seg = (url[2] ?? '').split('/').filter(Boolean)
    if (url[1] === 'translate.wordpress.org') {
      // /projects/wp-plugins/<slug>/... or /locale/<locale>/<set>/wp-plugins/<slug>/
      const at = seg.findIndex((x) => x === 'wp-plugins' || x === 'wp-themes')
      if (at < 0 || (seg[0] !== 'projects' && seg[0] !== 'locale')) return bad()
      type = KIND[seg[at]]
      slug = seg[at + 1] ?? ''
    } else {
      if (seg[0] !== 'plugins' && seg[0] !== 'themes') return bad()
      type = KIND[seg[0]]
      slug = seg[1] ?? ''
    }
  } else if (s.includes('/')) {
    s = s.replace(/\/+$/, '')
    const seg = s.split('/')
    if (seg[0] !== 'wp-plugins' && seg[0] !== 'wp-themes') return bad()
    type = KIND[seg[0]]
    slug = seg[1] ?? ''
    rest = seg.slice(2)
    if (type === 'plugins' ? rest.length > 1 || (rest.length === 1 && rest[0] !== 'dev' && rest[0] !== 'dev-readme') : rest.length > 0) return bad()
  } else slug = s
  if (type !== box) return { ok: false, error: `${input.trim().slice(0, 60)}: a ${one(type)}, not a ${one(box)}` }
  if (!SLUG.test(slug)) return bad()
  return { ok: true, type, slug }
}

/** The entries of a box: one per line or comma separated; empty parts dropped, each kept once. */
export const splitCustom = (text: string): string[] => [...new Set(text.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))]
