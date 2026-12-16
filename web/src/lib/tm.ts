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

/** Selection ids of the rows at 100 % (the Top 500 estimate) that can be picked. */
export const tmFullIds = (rows: TmRow[]): string[] => rows.filter((r) => tmSelectable(r) && r.percent >= 100).map((r) => `${r.type}:${r.slug}`)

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

export type CustomEntry = { input: string; slug: string | null; adds: number; paths: string[]; note: string; error: boolean }

/**
 * The preview of a custom box: per entry, the slug and what it adds, or why it cannot be sent.
 * `inTm`/`excluded` come from the server (api/tm); `top`: the Top 500 slugs of the box's type.
 */
export function customPreview(text: string, box: 'plugins' | 'themes', inTm: ReadonlySet<string>, excluded: ReadonlySet<string>, top: ReadonlySet<string>): CustomEntry[] {
  return splitCustom(text).map((input) => {
    const p = parseCustom(input, box)
    if (!p.ok) return { input, slug: null, adds: 0, paths: [], note: p.error, error: true }
    const paths = (box === 'plugins' ? [`wp-plugins/${p.slug}/dev`, `wp-plugins/${p.slug}/dev-readme`] : [`wp-themes/${p.slug}`])
      .map((path) => ({ path, state: inTm.has(path) ? 'in-tm' as const : excluded.has(path) ? 'excluded' as const : 'new' as const }))
    const row: TmRow = { type: box, slug: p.slug, name: p.slug, installs: 0, percent: 0, paths }
    const adds = paths.filter((x) => x.state === 'new').length
    const note = box === 'themes' && adds ? `adds ${paths[0].path}` : tmNote(row)
    return { input, slug: p.slug, adds, paths: paths.filter((x) => x.state === 'new').map((x) => x.path), note: adds === 0 ? note : `${note} · ${top.has(p.slug) ? 'in the Top 500 list' : 'not checked'}`, error: adds === 0 }
  })
}

// tm.yaml output, the same text polyglots-admin builds from a sent list (src/tm/yaml.js there).
const PLAIN = /^\p{L}[\p{L}\p{M}\p{N} _.,()'/+-]*[\p{L}\p{M}\p{N}.)]$/u
const RESERVED = /^(?:y|n|yes|no|on|off|true|false|null)$/i

/** A YAML scalar: plain when YAML reads it back as the same string, else double-quoted (JSON escaping is valid YAML). */
export const yamlScalar = (v: string): string => (PLAIN.test(v) && !RESERVED.test(v) ? v : JSON.stringify(v))

/**
 * The paths a send would add, in the order the server builds its rows: plugins, then themes;
 * Top 500 picks in list order, then typed entries; each slug once.
 */
export function tmPaths(plugins: TmRow[], themes: TmRow[], selected: ReadonlySet<string>, customPlugins: CustomEntry[], customThemes: CustomEntry[]): string[] {
  const out: string[] = []
  for (const [rows, custom] of [[plugins, customPlugins], [themes, customThemes]] as const) {
    const seen = new Set<string>()
    for (const r of rows) {
      if (!selected.has(`${r.type}:${r.slug}`) || !tmSelectable(r)) continue
      seen.add(r.slug)
      out.push(...r.paths.filter((p) => p.state === 'new').map((p) => p.path))
    }
    for (const e of custom) {
      if (e.error || !e.slug || seen.has(e.slug)) continue
      seen.add(e.slug)
      out.push(...e.paths)
    }
  }
  return out
}

/** tm.yaml entries, two-space indented, to paste under `projects:` in locales/<wp_locale>/tm.yaml. */
export function tmYaml(paths: string[], o: { added: string; by: string; reviewed: string }): string {
  return paths.map((p) => `  - path: ${yamlScalar(p)}\n    added: ${o.added}\n    by: ${yamlScalar(o.by)}\n    reviewed: ${yamlScalar(o.reviewed)}\n`).join('')
}
