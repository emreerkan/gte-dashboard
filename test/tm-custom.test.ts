import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_CUSTOM, parseCustom, splitCustom } from '../src/tm-custom.ts'

test('parseCustom: a bare slug takes the type of its box', () => {
  assert.deepEqual(parseCustom('contact-form-7', 'plugins'), { ok: true, type: 'plugins', slug: 'contact-form-7' })
  assert.deepEqual(parseCustom('astra', 'themes'), { ok: true, type: 'themes', slug: 'astra' })
})

test('parseCustom: project paths and wordpress.org URLs give the slug', () => {
  const cases: [string, string][] = [
    ['wp-plugins/contact-form-7', 'contact-form-7'],
    ['wp-plugins/contact-form-7/dev', 'contact-form-7'],
    ['wp-plugins/contact-form-7/dev-readme/', 'contact-form-7'],
    ['https://wordpress.org/plugins/contact-form-7/', 'contact-form-7'],
    ['wordpress.org/plugins/contact-form-7', 'contact-form-7'],
    ['https://tr.wordpress.org/plugins/contact-form-7/', 'contact-form-7'],
    ['https://translate.wordpress.org/projects/wp-plugins/contact-form-7/dev/tr/default/', 'contact-form-7'],
    ['https://translate.wordpress.org/locale/tr/default/wp-plugins/contact-form-7/', 'contact-form-7'],
    ['  Contact-Form-7 ', 'contact-form-7'],
  ]
  for (const [input, slug] of cases) assert.deepEqual(parseCustom(input, 'plugins'), { ok: true, type: 'plugins', slug }, input)
  assert.deepEqual(parseCustom('https://wordpress.org/themes/astra/', 'themes'), { ok: true, type: 'themes', slug: 'astra' })
  assert.deepEqual(parseCustom('wp-themes/astra', 'themes'), { ok: true, type: 'themes', slug: 'astra' })
})

test('parseCustom: wrong type, other projects and bad input are errors', () => {
  for (const [input, type] of [['wp-themes/astra', 'plugins'], ['https://wordpress.org/plugins/x/', 'themes'], ['wp/dev', 'plugins'], ['meta/forums', 'plugins'], ['https://example.org/plugins/x/', 'plugins'], ['a b', 'plugins'], ['-x', 'plugins'], ['x'.repeat(201), 'plugins'], ['wp-plugins/x/stable', 'plugins']] as const) {
    const r = parseCustom(input, type)
    assert.equal(r.ok, false, input)
  }
})

test('splitCustom: one per line or comma separated, empty parts dropped, duplicates kept once', () => {
  assert.deepEqual(splitCustom('a\n b, c\n\n,a'), ['a', 'b', 'c'])
  assert.equal(MAX_CUSTOM, 50)
})
