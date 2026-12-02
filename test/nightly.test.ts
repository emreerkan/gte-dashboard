import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activeLocales, createNightly, lastSlot, parseUtcTime, runNight, type NightDeps } from '../src/nightly.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const AT = { h: 23, m: 18 }

test('parseUtcTime: HH:MM in UTC, anything else turns the night run off', () => {
  assert.deepEqual(parseUtcTime('23:18'), { h: 23, m: 18 })
  assert.deepEqual(parseUtcTime('00:05'), { h: 0, m: 5 })
  for (const s of ['', 'off', '24:00', '23:60', '7:05', '23:18:00', undefined]) assert.equal(parseUtcTime(s), null, String(s))
})

test('lastSlot: the latest scheduled time at or before now', () => {
  assert.equal(lastSlot(Date.UTC(2026, 11, 2, 23, 17), AT), Date.UTC(2026, 11, 1, 23, 18))
  assert.equal(lastSlot(Date.UTC(2026, 11, 2, 23, 18), AT), Date.UTC(2026, 11, 2, 23, 18))
  assert.equal(lastSlot(Date.UTC(2026, 11, 3, 4, 0), AT), Date.UTC(2026, 11, 2, 23, 18))
})

test('activeLocales: a button press in the last 7 days', () => {
  const now = Date.UTC(2026, 11, 2)
  assert.deepEqual(activeLocales({ tr: now - 6 * DAY, hi: now - 8 * DAY, 'de/formal': now - HOUR }, now), ['de/formal', 'tr'])
  assert.deepEqual(activeLocales({}, now), [])
})

function deps(over: Partial<NightDeps> = {}) {
  const calls: string[] = []
  let t = Date.UTC(2026, 11, 2, 23, 18)
  const d: NightDeps = {
    refreshCore: () => calls.push('core'),
    coreIdle: async () => { calls.push('core idle') },
    locales: () => ['hi', 'tr'],
    refreshPanels: (k) => calls.push(`panels ${k}`),
    panelsIdle: async () => { calls.push('panels idle') },
    ready: () => true,
    hasRoom: () => true,
    sleep: async (ms) => { t += ms; calls.push(`sleep ${ms / MIN}m`) },
    now: () => t,
    log: () => {},
    ...over,
  }
  return { d, calls, clock: () => t }
}

test('runNight: core data first, then the panels of each active locale, one locale at a time', async () => {
  const { d, calls } = deps()
  const r = await runNight(d, Date.UTC(2026, 11, 3, 20))
  assert.deepEqual(calls, ['core', 'core idle', 'panels hi', 'panels idle', 'panels tr', 'panels idle'])
  assert.deepEqual(r, { locales: 2, skipped: 0 })
})

test('runNight: waits for budget room before a locale', async () => {
  let room = 0
  const { d, calls } = deps({ locales: () => ['tr'], hasRoom: () => room++ >= 2 })
  await runNight(d, Date.UTC(2026, 11, 3, 20))
  assert.deepEqual(calls, ['core', 'core idle', 'sleep 5m', 'sleep 5m', 'panels tr', 'panels idle'])
})

test('runNight: waits for a pause to end before core data', async () => {
  let n = 0
  const { d, calls } = deps({ locales: () => [], ready: () => n++ >= 1 })
  await runNight(d, Date.UTC(2026, 11, 3, 20))
  assert.deepEqual(calls, ['sleep 5m', 'core', 'core idle'])
})

test('runNight: at the deadline it skips what is left', async () => {
  const { d, calls } = deps({ hasRoom: () => false })
  const r = await runNight(d, Date.UTC(2026, 11, 2, 23, 18) + 12 * MIN)
  assert.deepEqual(r, { locales: 0, skipped: 2 })
  assert.equal(calls.filter((c) => c.startsWith('panels')).length, 0)
})

function scheduler(lastRun: number | null, now: number) {
  let saved = lastRun
  const timers: number[] = []
  let runs = 0
  const n = createNightly({
    at: AT,
    now: () => now,
    lastRun: { get: () => saved, set: (v) => { saved = v } },
    run: async () => { runs++ },
    setTimer: (_fn, ms) => { timers.push(ms) },
    log: () => {},
  })
  return { n, timers, runs: () => runs, saved: () => saved }
}

test('createNightly: the first start ever does not run, it waits for the next slot', async () => {
  const now = Date.UTC(2026, 11, 2, 14, 0)
  const s = scheduler(null, now)
  await s.n.start()
  assert.equal(s.runs(), 0)
  assert.equal(s.saved(), now)
  assert.deepEqual(s.timers, [Date.UTC(2026, 11, 2, 23, 18) - now])
})

test('createNightly: a start after a missed slot runs now, then waits for the next slot', async () => {
  const now = Date.UTC(2026, 11, 3, 6, 0)
  const s = scheduler(Date.UTC(2026, 11, 1, 23, 18), now)
  await s.n.start()
  assert.equal(s.runs(), 1)
  assert.equal(s.saved(), now)
  assert.deepEqual(s.timers, [Date.UTC(2026, 11, 3, 23, 18) - now])
})

test('createNightly: a start after a slot that ran does not run again', async () => {
  const now = Date.UTC(2026, 11, 3, 6, 0)
  const s = scheduler(Date.UTC(2026, 11, 2, 23, 18) + 5 * MIN, now)
  await s.n.start()
  assert.equal(s.runs(), 0)
  assert.deepEqual(s.timers, [Date.UTC(2026, 11, 3, 23, 18) - now])
})

test('createNightly: a timer that fires a moment early does not schedule the same slot again', async () => {
  const slot = Date.UTC(2026, 11, 2, 23, 18)
  const s = scheduler(slot - DAY, slot - 5)
  await s.n.start()
  assert.equal(s.runs(), 0)
  assert.deepEqual(s.timers, [5 + DAY])
})

test('runNight: a locale cut by a pause is tried again after the pause, at most 3 times', async () => {
  let paused = false
  let presses = 0
  const { d, calls } = deps({
    locales: () => ['tr'],
    ready: () => !paused,
    hasRoom: () => !paused,
    // The first two tries of tr get a 429 that pauses the host; the pause ends after one wait.
    refreshPanels: (k) => { presses++; calls.push(`panels ${k}`); if (presses <= 2) paused = true },
    sleep: async () => { paused = false; calls.push('sleep') },
  })
  const r = await runNight(d, Date.UTC(2026, 11, 3, 20))
  assert.equal(presses, 3)
  assert.deepEqual(r, { locales: 1, skipped: 0 })
  assert.deepEqual(calls.filter((c) => c !== 'panels idle'), ['core', 'core idle', 'panels tr', 'sleep', 'panels tr', 'sleep', 'panels tr'])
})

test('runNight: a locale cut 3 times counts as skipped', async () => {
  let paused = false
  const { d } = deps({
    locales: () => ['tr'],
    ready: () => !paused,
    hasRoom: () => !paused,
    refreshPanels: () => { paused = true },
    sleep: async () => { paused = false },
  })
  assert.deepEqual(await runNight(d, Date.UTC(2026, 11, 3, 20)), { locales: 0, skipped: 1 })
})
