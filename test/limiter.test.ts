import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROW_MAX, ROW_WAITS_MS, createRowLimiter } from '../src/limiter.ts'

const T0 = 1_800_000_000_000
const S = 1000

function setup() {
  let t = T0
  let pending: string[] = []
  const l = createRowLimiter({ now: () => t, pending: () => pending })
  return { l, clock: { set: (v: number) => { t = v } }, setPending: (p: string[]) => { pending = p } }
}

test('waits between presses: 0, 10, 20, 30, 40 s (1:40 for 5); then the buttons close for 50 s', () => {
  assert.equal(ROW_MAX, 5)
  assert.deepEqual(ROW_WAITS_MS, [0, 10 * S, 20 * S, 30 * S, 40 * S, 50 * S])
  const h = setup()
  assert.deepEqual(h.l.state('a'), { used: 0, max: 5, nextAt: null, pending: 0 })
  let at = T0
  for (let i = 0; i < 5; i++) {
    at += ROW_WAITS_MS[i]
    h.clock.set(at - 1)
    if (i > 0) assert.equal(h.l.allowed('a'), false, `press ${i + 1} 1 ms early`)
    h.clock.set(at)
    assert.equal(h.l.allowed('a'), true, `press ${i + 1}`)
    h.l.press('a', `p${i}`)
  }
  assert.equal(at - T0, 100 * S)
  assert.deepEqual(h.l.state('a'), { used: 5, max: 5, nextAt: at + 50 * S, pending: 0 })
  h.clock.set(at + 50 * S - 1)
  assert.equal(h.l.allowed('a'), false)
  h.clock.set(at + 50 * S)
  assert.equal(h.l.allowed('a'), true, 'a new series')
  assert.deepEqual(h.l.state('a'), { used: 0, max: 5, nextAt: null, pending: 0 })
})

test('a series also ends after a quiet time: the next press waits 0 s again', () => {
  const h = setup()
  h.l.press('a', 'x')
  h.clock.set(T0 + 10 * S)
  h.l.press('a', 'y')
  h.clock.set(T0 + 10 * S + 50 * S)
  assert.deepEqual(h.l.state('a'), { used: 0, max: 5, nextAt: null, pending: 0 })
})

test('IPs are separate; at most 5 of one IP wait or run at the same time', () => {
  const h = setup()
  h.l.press('a', 'p1')
  assert.equal(h.l.allowed('b'), true)
  h.setPending(['p1', 'p2', 'p3', 'p4', 'p5'])
  for (const p of ['p2', 'p3', 'p4', 'p5']) h.l.press('a', p)
  h.clock.set(T0 + 10 * 60 * S)
  assert.equal(h.l.allowed('a'), false, 'still 5 in the queue')
  assert.equal(h.l.state('a').pending, 5)
  h.setPending(['p2'])
  assert.equal(h.l.allowed('a'), true)
})
