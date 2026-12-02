import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { links, localeKey, parseAnswer, splitLocaleKey } from '../src/sets.ts'

const wpDev = readFileSync('test/fixtures/wp-dev.json', 'utf8')

test('parseAnswer maps fields', () => {
  const sets = parseAnswer(wpDev)
  assert.equal(sets.length, 6)
  const la = sets.find((s) => s.locale === 'la')!
  assert.equal(la.wpLocale, null)
  assert.equal(la.lastModified, null)
  const it = sets.find((s) => s.locale === 'it')!
  assert.deepEqual(
    { waiting: it.waiting, fuzzy: it.fuzzy, percent: it.percent, untranslated: it.untranslated, all: it.all, current: it.current, name: it.name, wpLocale: it.wpLocale, lastModified: it.lastModified },
    { waiting: 103, fuzzy: 4, percent: 98, untranslated: 0, all: 8312, current: 8308, name: 'Italian', wpLocale: 'it_IT', lastModified: '2026-12-01 10:00:00' },
  )
})

test('parseAnswer rejects junk', () => {
  assert.throws(() => parseAnswer('{}'))
  assert.throws(() => parseAnswer('<html>'))
  assert.throws(() => parseAnswer('{"translation_sets":[{"locale":"x"}]}'))
})

test('localeKey and splitLocaleKey', () => {
  assert.equal(localeKey('tr', 'default'), 'tr')
  assert.equal(localeKey('de', 'formal'), 'de/formal')
  assert.equal(localeKey('ca', 'valencia'), 'ca/valencia')
  assert.deepEqual(splitLocaleKey('ca-val'), { locale: 'ca-val', slug: 'default' })
  assert.deepEqual(splitLocaleKey('de/formal'), { locale: 'de', slug: 'formal' })
})

test('links', () => {
  const l = links('wp/7.1.x/admin/network', { locale: 'tr', slug: 'default' })
  assert.equal(l.set, 'https://translate.wordpress.org/projects/wp/7.1.x/admin/network/tr/default/')
  assert.ok(l.waiting.endsWith('/tr/default/?filters%5Bstatus%5D=waiting'))
  assert.ok(l.untranslated.endsWith('/tr/default/?filters%5Bstatus%5D=untranslated'))
  assert.ok(l.fuzzy.endsWith('/tr/default/?filters%5Bstatus%5D=fuzzy'))
})
