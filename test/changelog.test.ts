import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseChangelog } from '../src/changelog.ts'

const MD = `# Changelog

Intro text.

## [Unreleased]

### Added

- Not released yet.

## [0.10.0] - 2026-12-11

### Added

- Projects: Playground (\`meta/playground\`).

## [0.9.0] - 2026-12-10

### Added

- Notice after a deploy,
  on two lines.

### Fixed

- A fix.

[Unreleased]: https://example.com/compare/v0.10.0...HEAD
[0.10.0]: https://example.com/compare/v0.9.0...v0.10.0
`

test('parseChangelog: released versions newest first, sections and items; Unreleased and link lines skipped', () => {
  assert.deepEqual(parseChangelog(MD), [
    { version: '0.10.0', date: '2026-12-11', sections: [{ title: 'Added', items: ['Projects: Playground (`meta/playground`).'] }] },
    { version: '0.9.0', date: '2026-12-10', sections: [{ title: 'Added', items: ['Notice after a deploy, on two lines.'] }, { title: 'Fixed', items: ['A fix.'] }] },
  ])
})

test('parseChangelog: the shipped CHANGELOG.md parses, its first release is package.json version', () => {
  const releases = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'))
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(releases[0].version, version)
  assert.ok(releases.every((r) => r.sections.length > 0 && r.sections.every((s) => s.items.length > 0)))
})
