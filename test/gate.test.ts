import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGate, type GateState } from '../src/gate.ts'

const T0 = 1_800_000_000_000
const MIN = 60_000

function setup(saved?: GateState | null) {
  let t = T0
  const saves: { s: GateState; urgent: boolean }[] = []
  const g = createGate({ name: 'h', now: () => t, log: () => {}, saved, save: (s, urgent) => saves.push({ s, urgent }) })
  return { g, saves, clock: { set: (v: number) => { t = v } } }
}

test('a pause is saved at once (urgent) and a saved pause holds after a restart', () => {
  const a = setup()
  a.g.pause(30 * MIN)
  assert.deepEqual(a.saves.at(-1), { s: { pausedUntil: T0 + 30 * MIN, lastRequestAt: null, spent: [] }, urgent: true })
  const b = setup(a.saves.at(-1)!.s)
  assert.equal(b.g.paused(), true)
  assert.equal(b.g.pausedUntil(), T0 + 30 * MIN)
  b.clock.set(T0 + 31 * MIN)
  assert.equal(b.g.paused(), false)
})

test('the last request time and the budget are saved (not urgent) and restored; spends older than 1 h drop out', () => {
  const a = setup()
  a.g.noteRequest(T0 - 2 * MIN)
  a.g.spend()
  assert.deepEqual(a.saves.at(-1), { s: { pausedUntil: null, lastRequestAt: T0 - 2 * MIN, spent: [T0] }, urgent: false })
  const b = setup({ pausedUntil: null, lastRequestAt: T0 - 2 * MIN, spent: [T0 - 61 * MIN, T0 - 10 * MIN] })
  assert.equal(b.g.lastRequestAt(), T0 - 2 * MIN)
  assert.equal(b.g.spentLastHour(), 1)
  assert.deepEqual(b.g.state().spent, [T0 - 10 * MIN])
})

test('a missing or broken saved state starts clean', () => {
  for (const saved of [null, undefined, { junk: 1 } as unknown as GateState]) {
    const h = setup(saved)
    assert.equal(h.g.paused(), false)
    assert.equal(h.g.lastRequestAt(), null)
    assert.equal(h.g.spentLastHour(), 0)
  }
})
