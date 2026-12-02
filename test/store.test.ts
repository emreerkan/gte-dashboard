import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.ts'
import type { SetStats } from '../src/sets.ts'

const tmp = () => mkdtempSync(join(tmpdir(), 'gte-store-'))
const sets: SetStats[] = [{ locale: 'tr', slug: 'default', name: 'Turkish', wpLocale: 'tr_TR', current: 1, all: 1, untranslated: 0, waiting: 0, fuzzy: 0, percent: 100, lastModified: null }]

test('round trip', async () => {
  const file = join(tmp(), 'store.json')
  const a = createStore(file)
  a.saveOk('wp/dev', sets, 1000)
  await a.flush()
  const b = createStore(file)
  assert.deepEqual(b.get('wp/dev'), { sets, fetchedAt: 1000, error: null, errorAt: null })
})

test('saveError keeps last good data', () => {
  const s = createStore(join(tmp(), 'store.json'))
  s.saveOk('wp/dev', sets, 1)
  s.saveError('wp/dev', 'HTTP 503', 2)
  assert.deepEqual(s.get('wp/dev'), { sets, fetchedAt: 1, error: 'HTTP 503', errorAt: 2 })
  s.saveOk('wp/dev', sets, 3)
  assert.deepEqual(s.get('wp/dev'), { sets, fetchedAt: 3, error: null, errorAt: null })
})

test('saveError on a never-fetched project', () => {
  const s = createStore(join(tmp(), 'store.json'))
  s.saveError('wp/x', 'HTTP 404', 5)
  assert.deepEqual(s.get('wp/x'), { sets: null, fetchedAt: null, error: 'HTTP 404', errorAt: 5 })
})

test('corrupt store file starts empty', () => {
  for (const content of ['', '{"version":1,"proj', '[]', '{"version":2,"projects":{}}']) {
    const file = join(tmp(), 'store.json')
    writeFileSync(file, content)
    const logs: string[] = []
    const s = createStore(file, (m) => logs.push(m))
    assert.equal(s.all().size, 0, `content ${JSON.stringify(content)}`)
    assert.equal(logs.length, 1, `content ${JSON.stringify(content)}`)
  }
  const logs: string[] = []
  const s = createStore(join(tmp(), 'missing', 'store.json'), (m) => logs.push(m))
  assert.equal(s.all().size, 0)
  assert.equal(logs.length, 0, 'a missing file is normal on first start')
})

test('writes are debounced; flush writes at once', async () => {
  const file = join(tmp(), 'store.json')
  const s = createStore(file, () => {}, { debounceMs: 200 })
  for (let i = 0; i < 10; i++) s.saveOk(`p${i}`, sets, i)
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(existsSync(file), false, 'nothing written inside the debounce window')
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(createStore(file).all().size, 10, 'written after the window')
  s.saveOk('late', sets, 99)
  await s.flush()
  assert.equal(createStore(file).all().size, 11, 'flush does not wait for the window')
})

test('save is atomic and creates the directory', async () => {
  const dir = join(tmp(), 'nested')
  const file = join(dir, 'store.json')
  const s = createStore(file)
  s.saveOk('a', sets, 1)
  s.saveOk('b', sets, 2)
  await s.flush()
  assert.deepEqual(readdirSync(dir), ['store.json'])
  assert.equal(createStore(file).all().size, 2)
})
