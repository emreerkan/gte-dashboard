import { readFileSync } from 'node:fs'

export type Project = { path: string; label: string }

const PATH_RE = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/

/**
 * Parses the small, fixed YAML subset of projects.yaml:
 *   projects:
 *     - path: <path>
 *   labels:
 *     <key>: <name>
 */
export function parseProjects(text: string): { paths: string[]; labels: Record<string, string> } {
  const paths: string[] = []
  const labels: Record<string, string> = {}
  let section: 'projects' | 'labels' | null = null
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1
    const line = lines[i].replace(/\s+$/, '')
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (line === 'projects:') { section = 'projects'; continue }
    if (line === 'labels:') { section = 'labels'; continue }
    if (section === 'projects') {
      const m = line.match(/^\s+-\s+path:\s*(\S+)$/)
      if (!m || !PATH_RE.test(m[1])) throw new Error(`projects.yaml line ${n}: expected "  - path: <path>", got "${line.trim()}"`)
      if (paths.includes(m[1])) throw new Error(`projects.yaml line ${n}: duplicate path ${m[1]}`)
      paths.push(m[1])
    } else if (section === 'labels') {
      const m = line.match(/^\s+([a-z0-9][a-z0-9._/-]*):\s+(.+)$/)
      if (!m) throw new Error(`projects.yaml line ${n}: expected "  <key>: <name>", got "${line.trim()}"`)
      labels[m[1]] = m[2]
    } else {
      throw new Error(`projects.yaml line ${n}: unexpected "${line.trim()}"`)
    }
  }
  if (paths.length === 0) throw new Error('projects.yaml: no projects')
  return { paths, labels }
}

const titleCase = (slug: string) => slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
const WP_PARTS: Record<string, string> = { cc: 'Continents & Cities', admin: 'Admin', 'admin/network': 'Network Admin' }
const APPS: Record<string, string> = { ios: 'iOS', android: 'Android' }

export function labelFor(path: string, labels: Record<string, string>): string {
  const seg = path.split('/')
  const name = (key: string, slug: string) => labels[key] ?? titleCase(slug)
  if (seg[0] === 'wp' && seg.length >= 2) {
    const base = seg[1] === 'dev' ? 'WordPress (dev)' : `WordPress ${seg[1]}`
    const rest = seg.slice(2).join('/')
    if (!rest) return base
    return WP_PARTS[rest] ? `${base} — ${WP_PARTS[rest]}` : path
  }
  if (seg[0] === 'wp-plugins' && seg.length === 3) {
    const n = name(`wp-plugins/${seg[1]}`, seg[1])
    if (seg[2] === 'dev') return n
    if (seg[2] === 'dev-readme') return `${n} (readme)`
    return path
  }
  if (seg[0] === 'wp-themes' && seg.length === 2) return name(path, seg[1])
  if (seg[0] === 'apps' && seg.length === 3 && APPS[seg[1]]) {
    const n = `${APPS[seg[1]]} app`
    if (seg[2] === 'dev') return n
    if (seg[2] === 'release-notes') return `${n} — Release notes`
    return path
  }
  if (seg[0] === 'meta' && seg.length === 2) return `Meta: ${name(path, seg[1])}`
  return path
}

export function loadProjects(file: string): Project[] {
  const { paths, labels } = parseProjects(readFileSync(file, 'utf8'))
  return paths.map((path) => ({ path, label: labelFor(path, labels) }))
}

const BRANCH = /^wp\/(\d+)\.(\d+)\.x(\/|$)/

/**
 * The paths the page shows by default: everything that is not a release branch, plus
 * the latest 3 release branches (same rule as the page's "Latest 3" filter).
 */
export function defaultView(paths: string[], n = 3): Set<string> {
  const branches = new Map<string, number>()
  for (const p of paths) {
    const m = BRANCH.exec(p)
    if (m) branches.set(`${m[1]}.${m[2]}`, Number(m[1]) * 1000 + Number(m[2]))
  }
  const latest = new Set([...branches].sort((a, b) => b[1] - a[1]).slice(0, n).map(([b]) => b))
  return new Set(paths.filter((p) => {
    const m = BRANCH.exec(p)
    return !m || latest.has(`${m[1]}.${m[2]}`)
  }))
}
