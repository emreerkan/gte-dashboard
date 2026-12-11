// CHANGELOG.md (Keep a Changelog) as data: the new-version notice lists what a tab missed.

export type ChangeSection = { title: string; items: string[] }
export type ChangeRelease = { version: string; date: string; sections: ChangeSection[] }

/** Released versions, newest first (file order). `[Unreleased]`, prose and link lines are skipped; an item may wrap onto indented lines. */
export function parseChangelog(md: string): ChangeRelease[] {
  const out: ChangeRelease[] = []
  let release: ChangeRelease | null = null
  let section: ChangeSection | null = null
  for (const line of md.split('\n')) {
    const h2 = line.match(/^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?/)
    if (h2) {
      release = h2[1] === 'Unreleased' ? null : { version: h2[1], date: h2[2] ?? '', sections: [] }
      if (release) out.push(release)
      section = null
      continue
    }
    if (!release) continue
    const h3 = line.match(/^### (.+)/)
    if (h3) {
      section = { title: h3[1].trim(), items: [] }
      release.sections.push(section)
      continue
    }
    if (!section) continue
    const item = line.match(/^- (.*)/)
    if (item) section.items.push(item[1].trim())
    else if (/^\s+\S/.test(line) && section.items.length) section.items[section.items.length - 1] += ` ${line.trim()}`
  }
  return out.map((r) => ({ ...r, sections: r.sections.filter((s) => s.items.length) })).filter((r) => r.sections.length)
}
