import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildIndex, fold, matchRanges, queryWords, searchHits } from '../web/src/lib/search.ts'

test('fold: case, marks and special letters fold to plain lower case', () => {
  assert.equal(fold('Çeviri Şablonu İçin'), 'ceviri sablonu icin')
  assert.equal(fold('ıI'), 'ii')
  assert.equal(fold('Łódź Ørsted Đắk Straße'), 'lodz orsted dak strasse')
  assert.equal(fold('Português'), 'portugues')
})

test('queryWords: folded words, empty for blanks', () => {
  assert.deepEqual(queryWords('  Twenty  TWO '), ['twenty', 'two'])
  assert.deepEqual(queryWords('   '), [])
})

test('matchRanges: ranges in the original text, merged and sorted', () => {
  assert.deepEqual(matchRanges('Twenty Twenty-Two', ['two', 'twenty']), [[0, 6], [7, 13], [14, 17]])
  assert.deepEqual(matchRanges('Türkçe', ['turk']), [[0, 4]])
  assert.deepEqual(matchRanges('abc', []), [])
  // Overlapping words become one range.
  assert.deepEqual(matchRanges('gutenberg', ['guten', 'tenb']), [[0, 6]])
})

const row = (path, label) => ({ path, label, state: 'ok', waiting: 0, untranslated: 0, fuzzy: 0, percent: 100, fetchedAt: 0, needsReview: false, needsTranslation: false, links: { set: `https://t/${path}/`, waiting: '', untranslated: '', fuzzy: '' } })
const input = {
  locale: 'tr',
  wpLocale: 'tr_TR',
  rows: [row('wp-themes/twentytwentytwo', 'Twenty Twenty-Two'), row('wp-plugins/gutenberg/dev', 'Gutenberg'), row('wp-plugins/gutenberg/dev-readme', 'Gutenberg (readme)'), row('meta/credits', 'Meta: Credits')],
  hidden: ['meta/credits'],
  requests: [{ title: 'Request: Yoast SEO', link: 'https://make/1', date: 0, author: 'ayse', comments: 2, locales: ['tr_TR'], projects: [{ type: 'plugins', slug: 'wordpress-seo' }], counts: [] }],
  cards: [{ type: 'plugins', slug: 'akismet', name: 'Akismet Anti-spam', waitingFuzzy: 3, remaining: 10, percent: 90 }],
  top: [{ type: 'plugins', slug: 'akismet', name: 'Akismet Anti-spam', installs: 1, percent: 90, translated: 0, untranslated: 0, fuzzy: 0, waiting: 0 }, { type: 'themes', slug: 'astra', name: 'Astra', installs: 1, percent: 95, translated: 0, untranslated: 0, fuzzy: 0, waiting: 0 }],
  locales: [{ key: 'tr', name: 'Turkish', wpLocale: 'tr_TR' }, { key: 'pt', name: 'Portuguese (Portugal)', wpLocale: 'pt_PT' }],
  tmEnabled: false,
}

test('buildIndex: projects carry their path and the hidden mark', () => {
  const idx = buildIndex(input)
  const credits = idx.find((h) => h.key === 'project:meta/credits')
  assert.equal(credits.group, 'Projects')
  assert.deepEqual(credits.action, { kind: 'project', path: 'meta/credits' })
  assert.equal(credits.href, 'https://t/meta/credits/')
  assert.equal(credits.sub, 'meta/credits · 100% · hidden by your list')
})

test('buildIndex: one plugin hit per type and slug, linked to the locale page', () => {
  const idx = buildIndex(input).filter((h) => h.group === 'Plugins & themes')
  assert.deepEqual(idx.map((h) => h.key), ['plugins:akismet', 'themes:astra'])
  assert.equal(idx[0].href, 'https://translate.wordpress.org/locale/tr/default/wp-plugins/akismet/')
  assert.equal(idx[0].action.kind, 'url')
})

test('buildIndex: TM page only when enabled; locale views only with a locale', () => {
  const pages = (i) => buildIndex(i).filter((h) => h.group === 'Pages').map((h) => h.action.view)
  assert.ok(!pages(input).includes('tm'))
  assert.ok(pages({ ...input, tmEnabled: true }).includes('tm'))
  assert.deepEqual(pages({ ...input, locale: null, wpLocale: null, rows: [], requests: null, cards: [], top: [] }), ['links'])
})

test('searchHits: every word must match, folded', () => {
  const g = searchHits(buildIndex(input), 'TWENTY two')
  assert.deepEqual(g.map((x) => x.group), ['Projects'])
  assert.deepEqual(g[0].hits.map((h) => h.key), ['project:wp-themes/twentytwentytwo'])
  assert.deepEqual(searchHits(buildIndex(input), 'portugues').map((x) => x.group), ['Locales'])
  assert.deepEqual(searchHits(buildIndex(input), 'ayse').map((x) => x.group), ['Requests'])
})

test('searchHits: a title that starts with the first word comes first', () => {
  const g = searchHits(buildIndex(input), 'credits')
  assert.equal(g[0].hits[0].key, 'project:meta/credits')
  const r = searchHits(buildIndex(input), 'readme')
  assert.equal(r[0].hits[0].key, 'project:wp-plugins/gutenberg/dev-readme')
})

test('searchHits: empty query shows pages and links only; group cut at max with the full total', () => {
  assert.deepEqual(searchHits(buildIndex(input), '').map((x) => x.group), ['Pages', 'Links'])
  const many = { ...input, rows: Array.from({ length: 12 }, (_, i) => row(`meta/x${i}`, `Meta: X${i}`)) }
  const g = searchHits(buildIndex(many), 'meta', 8).find((x) => x.group === 'Projects')
  assert.equal(g.total, 12)
  assert.equal(g.hits.length, 8)
})

test('focusRows: adds a left-out row with the reason, else changes nothing', async () => {
  const { focusRows } = await import('../web/src/lib/search.ts')
  const a = { path: 'a' }, b = { path: 'wp/6.0.x' }, c = { path: 'c' }, d = { path: 'd' }
  const ctx = { hidden: ['c'], branchPaths: new Set(['a', 'c', 'd']) }
  assert.deepEqual(focusRows([a], [a, b, c, d], null, ctx), { rows: [a], mark: null })
  assert.deepEqual(focusRows([a], [a, b, c, d], 'a', ctx), { rows: [a], mark: null })
  assert.deepEqual(focusRows([a], [a, b, c, d], 'c', ctx), { rows: [a, c], mark: 'hidden by your list' })
  assert.deepEqual(focusRows([a], [a, b, c, d], 'wp/6.0.x', ctx), { rows: [a, b], mark: 'older branch' })
  assert.deepEqual(focusRows([a], [a, b, c, d], 'd', ctx), { rows: [a, d], mark: 'not in this tab' })
  assert.deepEqual(focusRows([a], [a], 'gone', ctx), { rows: [a], mark: null })
})
