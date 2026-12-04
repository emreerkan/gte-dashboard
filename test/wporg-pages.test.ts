import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseCards, parseRequestsFeed, parsePageCount, parseStats, parseSubProjects } from '../src/wporg-pages.ts'

const fx = (f: string) => readFileSync(`test/fixtures/${f}`, 'utf8')

test('parseRequestsFeed: open requests with projects, locales and comment counts', () => {
  const r = parseRequestsFeed(fx('requests-tr.xml'))
  assert.equal(r.length, 4)
  assert.deepEqual(r[0], {
    title: 'PTE Request for Taxten Fatura Entegratörü',
    link: 'https://make.wordpress.org/polyglots/2026/12/01/pte-request-for-taxten-fatura-entegratoru/',
    date: r[0].date,
    author: 'taxten',
    comments: 0,
    locales: ['tr_TR'],
    projects: [{ type: 'plugins', slug: 'taxten-fatura-entegratoru' }],
  })
  assert.equal(new Date(r[0].date).toISOString().slice(0, 10), '2026-12-01')
  assert.equal(r[1].title, 'PTE Request for NovoVerify – Product Authenticity Check')
  assert.deepEqual(r[3].locales, ['el', 'es_ES', 'fr_FR', 'it_IT', 'pt_BR', 'pt_PT', 'tr_TR'])
  assert.equal(r[3].comments, 6)
})

test('parseRequestsFeed: an empty feed is no requests; HTML is a changed source', () => {
  assert.deepEqual(parseRequestsFeed('<?xml version="1.0"?><rss><channel><title>x</title></channel></rss>'), [])
  assert.throws(() => parseRequestsFeed('<!doctype html><html></html>'), /source changed/)
})

test('parseCards: waiting queue cards', () => {
  const c = parseCards(fx('cards-plugins-tr.html'))
  assert.equal(c.length, 10)
  assert.deepEqual(c[0], { type: 'plugins', slug: 'learnpress', name: 'LearnPress – WordPress LMS Plugin to Create and Sell Online…', waitingFuzzy: 1921, remaining: 4825, percent: 46 })
  assert.equal(c[1].name, 'Email OTP & Two-Factor (2FA) for WooCommerce: ShivWeb Login Verification')
})

test('parseCards: "No projects found" is empty; unknown markup is a changed source', () => {
  assert.deepEqual(parseCards(fx('cards-empty.html')), [])
  assert.throws(() => parseCards('<html><body>maintenance</body></html>'), /source changed/)
})

test('parseStats: top 500 table rows', () => {
  const s = parseStats(fx('stats-plugins-tr.html'))
  assert.equal(s.length, 40)
  assert.deepEqual(s[0], { type: 'plugins', slug: 'elementor', name: 'Elementor Agent Ready Website Builder', installs: 10_000_000, percent: 87, translated: 3972, untranslated: 573, fuzzy: 0, waiting: 0 })
  assert.equal(s[1].name, 'Yoast SEO – Advanced SEO with real-time guidance and built-in AI')
  assert.throws(() => parseStats('<html></html>'), /source changed/)
})

test('parseSubProjects: the 4 sub-projects of a plugin on its locale page', () => {
  const rows = parseSubProjects(fx('locale-project-akismet-nl.html'))
  assert.deepEqual(rows.map((r) => r.sub), ['stable', 'stable-readme', 'dev', 'dev-readme'])
  assert.deepEqual(rows[2], { sub: 'dev', percent: 99, translated: 302, fuzzy: 0, untranslated: 2, waiting: 0 })
  assert.deepEqual(rows[3], { sub: 'dev-readme', percent: 98, translated: 92, fuzzy: 0, untranslated: 1, waiting: 0 })
})

test('parseSubProjects: a page without the sub-project table is a changed source', () => {
  assert.throws(() => parseSubProjects('<!doctype html><html><body><p>x</p></body></html>'), /source changed/)
  assert.throws(() => parseSubProjects('<table class="gp-table locale-sub-projects"><tbody><tr><td class="set-name">x</td></tr></tbody></table>'), /source changed/)
})

test('parsePageCount: the last page number of a paged queue; 1 without paging', () => {
  assert.equal(parsePageCount(fx('paging-hi.html')), 48)
  assert.equal(parsePageCount(fx('cards-plugins-tr.html')), 1)
})
