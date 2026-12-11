import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageBuild, newRelease, checkDue, VERSION_CHECK_MS, compareVersions, missedReleases } from '../web/src/lib/version.ts'

test('pageBuild: the entry script name of the running page, or null in dev', () => {
  assert.equal(pageBuild(['https://ada.tools/gte-dashboard/assets/index-DqS7jW5y.js']), 'index-DqS7jW5y.js')
  assert.equal(pageBuild(['http://localhost:5173/src/main.tsx', 'https://x/theme.js']), null)
})

test('newRelease: a different build on the server is a new release; same build, no build or dev page is not', () => {
  assert.deepEqual(newRelease('index-a.js', '0.8.0', { version: '0.9.0', build: 'index-b.js' }), { version: '0.9.0', bumped: true })
  // A deploy without a version bump still needs a refresh.
  assert.deepEqual(newRelease('index-a.js', '0.8.0', { version: '0.8.0', build: 'index-b.js' }), { version: '0.8.0', bumped: false })
  assert.equal(newRelease('index-a.js', '0.8.0', { version: '0.8.0', build: 'index-a.js' }), null)
  assert.equal(newRelease('index-a.js', '0.8.0', { version: null, build: null }), null)
  assert.equal(newRelease(null, '0.8.0', { version: '0.9.0', build: 'index-b.js' }), null)
})

test('checkDue: at most one check per minute, on focus or on the 10 minute timer', () => {
  assert.equal(VERSION_CHECK_MS, 10 * 60_000)
  assert.equal(checkDue(0, 30_000), false)
  assert.equal(checkDue(0, 60_000), true)
})

test('compareVersions: SemVer order, numeric per part', () => {
  assert.ok(compareVersions('0.10.0', '0.9.0') > 0)
  assert.ok(compareVersions('0.9.0', '0.10.0') < 0)
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0)
  assert.ok(compareVersions('1.0.0', '0.99.99') > 0)
})

test('missedReleases: only the releases newer than this tab, newest first', () => {
  const rel = (version) => ({ version, date: '2026-12-11', sections: [] })
  const all = [rel('0.10.0'), rel('0.9.0'), rel('0.8.0')]
  assert.deepEqual(missedReleases('0.8.0', all).map((r) => r.version), ['0.10.0', '0.9.0'])
  assert.deepEqual(missedReleases('0.10.0', all), [])
  assert.deepEqual(missedReleases('0.8.0', undefined), [])
})
