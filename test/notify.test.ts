import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSlackNotifier, slackFromEnv } from '../src/notify.ts'

test('slackFromEnv: both variables, else null', () => {
  assert.deepEqual(slackFromEnv({ SLACK_BOT_TOKEN: 'xoxb-1', SLACK_CHANNEL: '#ops' }), { token: 'xoxb-1', channel: '#ops' })
  assert.equal(slackFromEnv({ SLACK_BOT_TOKEN: 'xoxb-1' }), null)
  assert.equal(slackFromEnv({ SLACK_CHANNEL: '#ops' }), null)
  assert.equal(slackFromEnv({ SLACK_BOT_TOKEN: ' ', SLACK_CHANNEL: '#ops' }), null)
})

test('sends chat.postMessage with the bot token, channel and text', async () => {
  const sent: { url: string; init: RequestInit }[] = []
  const fetch = (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response('{"ok":true}') }) as unknown as typeof globalThis.fetch
  const n = createSlackNotifier({ token: 'xoxb-1', channel: '#ops' }, { fetch, log: () => {}, userAgent: 'gte-dashboard (+x)' })
  assert.equal(await n.send('hello'), true)
  assert.equal(sent[0].url, 'https://slack.com/api/chat.postMessage')
  const h = new Headers(sent[0].init.headers)
  assert.equal(h.get('authorization'), 'Bearer xoxb-1')
  assert.equal(h.get('user-agent'), 'gte-dashboard (+x)')
  assert.match(h.get('content-type')!, /application\/json/)
  assert.deepEqual(JSON.parse(String(sent[0].init.body)), { channel: '#ops', text: 'hello' })
})

test('a Slack error or a network failure is logged, never thrown, and never logs the token', async () => {
  const logs: string[] = []
  const bad = createSlackNotifier({ token: 'xoxb-secret', channel: '#ops' }, { fetch: (async () => new Response('{"ok":false,"error":"channel_not_found"}')) as unknown as typeof globalThis.fetch, log: (m) => logs.push(m) })
  assert.equal(await bad.send('x'), false)
  const down = createSlackNotifier({ token: 'xoxb-secret', channel: '#ops' }, { fetch: (async () => { throw new Error('ECONNRESET') }) as unknown as typeof globalThis.fetch, log: (m) => logs.push(m) })
  assert.equal(await down.send('x'), false)
  assert.match(logs[0], /channel_not_found/)
  assert.match(logs[1], /ECONNRESET/)
  assert.ok(logs.every((l) => !l.includes('xoxb-secret')))
})
