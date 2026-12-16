import { parseCustom, splitCustom } from '../../../src/tm-custom.ts'
import type { TmRow } from './types.ts'

/** A row can be picked when it adds at least one path that is not in the TM. */
export const tmSelectable = (r: TmRow): boolean => r.paths.some((p) => p.state === 'new')

const sub = (path: string) => path.split('/').at(-1) ?? path
const why = (state: string) => (state === 'excluded' ? 'is excluded by your locale' : 'is in the TM')

/** What picking the row adds, or why it cannot be picked. */
export function tmNote(r: TmRow): string {
  const add = r.paths.filter((p) => p.state === 'new')
  if (add.length === 0) return r.paths.some((p) => p.state === 'excluded') ? 'excluded by your locale' : 'already in the TM'
  if (r.type === 'themes') return add[0].path
  const skip = r.paths.filter((p) => p.state !== 'new')
  return `adds ${add.map((p) => sub(p.path)).join(' + ')}${skip.length ? ` (${skip.map((p) => `${sub(p.path)} ${why(p.state)}`).join(', ')})` : ''}`
}

/** The rows to list: only the ones that can be picked, unless `all`. */
export const tmShown = (rows: TmRow[], all: boolean): TmRow[] => (all ? rows : rows.filter(tmSelectable))

/** Selection ids are `<type>:<slug>`. Counts only selected rows that exist and can be picked. */
export function tmCount(plugins: TmRow[], themes: TmRow[], selected: ReadonlySet<string>): { plugins: number; themes: number; paths: number } {
  const pick = (rows: TmRow[]) => rows.filter((r) => selected.has(`${r.type}:${r.slug}`) && tmSelectable(r))
  const p = pick(plugins)
  const t = pick(themes)
  const paths = [...p, ...t].reduce((n, r) => n + r.paths.filter((x) => x.state === 'new').length, 0)
  return { plugins: p.length, themes: t.length, paths }
}

export type CustomEntry = { input: string; slug: string | null; adds: number; note: string; error: boolean }

/**
 * The preview of a custom box: per entry, the slug and what it adds, or why it cannot be sent.
 * `inTm`/`excluded` come from the server (api/tm); `top`: the Top 500 slugs of the box's type.
 */
export function customPreview(text: string, box: 'plugins' | 'themes', inTm: ReadonlySet<string>, excluded: ReadonlySet<string>, top: ReadonlySet<string>): CustomEntry[] {
  return splitCustom(text).map((input) => {
    const p = parseCustom(input, box)
    if (!p.ok) return { input, slug: null, adds: 0, note: p.error, error: true }
    const paths = (box === 'plugins' ? [`wp-plugins/${p.slug}/dev`, `wp-plugins/${p.slug}/dev-readme`] : [`wp-themes/${p.slug}`])
      .map((path) => ({ path, state: inTm.has(path) ? 'in-tm' as const : excluded.has(path) ? 'excluded' as const : 'new' as const }))
    const row: TmRow = { type: box, slug: p.slug, name: p.slug, installs: 0, percent: 0, paths }
    const adds = paths.filter((x) => x.state === 'new').length
    const note = box === 'themes' && adds ? `adds ${paths[0].path}` : tmNote(row)
    return { input, slug: p.slug, adds, note: adds === 0 ? note : `${note} · ${top.has(p.slug) ? 'in the Top 500 list' : 'not checked'}`, error: adds === 0 }
  })
}
