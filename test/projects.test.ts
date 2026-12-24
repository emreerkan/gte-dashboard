import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { defaultView, labelFor, parseProjects } from '../src/projects.ts'

const L = { 'wp-plugins/bp-classic': 'BP Classic', 'wp-themes/twentytwentyfive': 'Twenty Twenty-Five', 'meta/wordpress-org': 'WordPress.org' }

test('labelFor derives labels from paths', () => {
  assert.equal(labelFor('wp/dev', L), 'WordPress (dev)')
  assert.equal(labelFor('wp/dev/admin/network', L), 'WordPress (dev) — Network Admin')
  assert.equal(labelFor('wp/7.1.x/cc', L), 'WordPress 7.1.x — Continents & Cities')
  assert.equal(labelFor('wp/7.1.x/admin', L), 'WordPress 7.1.x — Admin')
  assert.equal(labelFor('wp-plugins/gutenberg/dev', L), 'Gutenberg')
  assert.equal(labelFor('wp-plugins/gutenberg/dev-readme', L), 'Gutenberg (readme)')
  assert.equal(labelFor('wp-plugins/bp-classic/dev', L), 'BP Classic')
  assert.equal(labelFor('wp-plugins/secure-custom-fields/dev', L), 'Secure Custom Fields')
  assert.equal(labelFor('wp-themes/twentytwentyfive', L), 'Twenty Twenty-Five')
  assert.equal(labelFor('wp-themes/storefront', L), 'Storefront')
  assert.equal(labelFor('apps/ios/release-notes', L), 'iOS app — Release notes')
  assert.equal(labelFor('apps/android/dev', L), 'Android app')
  assert.equal(labelFor('meta/forums', L), 'Meta: Forums')
  assert.equal(labelFor('meta/wordpress-org', L), 'Meta: WordPress.org')
  assert.equal(labelFor('foo/bar', L), 'foo/bar')
})

test('parseProjects reads the shipped projects.yaml', () => {
  const { paths, labels } = parseProjects(readFileSync('projects.yaml', 'utf8'))
  assert.equal(paths.length, 163)
  assert.equal(new Set(paths).size, 163)
  assert.ok(paths.includes('wp-themes/ipsum'), 'the WordPress 7.2 default theme')
  assert.ok(paths.includes('meta/playground'))
  assert.equal(labels['meta/playground'], 'Playground')
  for (const p of ['meta/contributor-toolkit', 'meta/credits', 'wp-themes/twentytwentythree', 'wp-themes/twentytwentytwo', 'wp-plugins/wordpress-importer/dev']) assert.ok(paths.includes(p), p)
  assert.equal(labels['wp-plugins/wordpress-importer'], 'WordPress Importer')
  assert.ok(paths.includes('wp/7.1.x/admin/network'))
  assert.ok(paths.includes('wp/4.7.x/cc'))
  assert.equal(labels['wp-plugins/woocommerce'], 'WooCommerce')
})

test('parseProjects rejects bad input', () => {
  assert.throws(() => parseProjects('projects:\n  - path: wp/dev\n  - path: wp/dev\n'), /duplicate/)
  assert.throws(() => parseProjects('projects:\n  - path: ../etc\n'), /line 2/)
  assert.throws(() => parseProjects('labels:\n  a: b\n'), /no projects/)
})

test('defaultView: paths without a branch, and paths of the latest 3 branches', () => {
  const v = defaultView(['wp/dev', 'wp/4.7.x', 'wp/6.10.x/admin', 'wp/6.9.x', 'wp/7.0.x/cc', 'wp/6.8.x', 'meta/forums'])
  assert.deepEqual([...v].sort(), ['meta/forums', 'wp/6.10.x/admin', 'wp/7.0.x/cc', 'wp/6.9.x', 'wp/dev'].sort())
})
