import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BLOCK_LIMIT, createStop } from '../src/stop.ts'

const T0 = 1_800_000_000_000
const HOUR = 3_600_000

function setup(file = join(mkdtempSync(join(tmpdir(), 'gte-stop-')), 'stop.json')) {
  let t = T0
  const logs: string[] = []
  const s = createStop({ file, now: () => t, log: (m) => logs.push(m) })
  return { s, file, logs, clock: { set: (v: number) => { t = v } } }
}

test('the third block in 24 h stops all refreshes; the first two do not', () => {
  assert.equal(BLOCK_LIMIT, 3)
  const h = setup()
  h.s.block('translate.wordpress.org')
  h.s.block('translate.wordpress.org')
  assert.equal(h.s.stoppedAt(), null)
  assert.equal(existsSync(h.file), true, 'block times are kept across a restart')
  h.clock.set(T0 + HOUR)
  h.s.block('make.wordpress.org')
  assert.equal(h.s.stoppedAt(), T0 + HOUR)
  assert.match(h.logs.at(-1)!, /stopped/)
  assert.equal(JSON.parse(readFileSync(h.file, 'utf8')).stoppedAt, T0 + HOUR)
})

test('blocks older than 24 h do not count', () => {
  const h = setup()
  h.s.block('a')
  h.s.block('a')
  h.clock.set(T0 + 25 * HOUR)
  h.s.block('a')
  assert.equal(h.s.stoppedAt(), null)
})

test('the stop survives a restart; deleting the file clears it', () => {
  const a = setup()
  for (let i = 0; i < 3; i++) a.s.block('a')
  const b = setup(a.file)
  assert.equal(b.s.stoppedAt(), T0)
  const c = setup(join(mkdtempSync(join(tmpdir(), 'gte-stop-')), 'stop.json'))
  assert.equal(c.s.stoppedAt(), null)
})

test('onStop is called once, when the stop trips', () => {
  const calls: [string, number][] = []
  let t = T0
  const s = createStop({ file: join(mkdtempSync(join(tmpdir(), 'gte-stop-')), 'stop.json'), now: () => t, log: () => {}, onStop: (host, at) => calls.push([host, at]) })
  s.block('a')
  s.block('a')
  assert.equal(calls.length, 0)
  t += 1000
  s.block('translate.wordpress.org')
  s.block('translate.wordpress.org')
  assert.deepEqual(calls, [['translate.wordpress.org', T0 + 1000]])
})
