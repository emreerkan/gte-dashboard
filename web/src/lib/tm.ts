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
