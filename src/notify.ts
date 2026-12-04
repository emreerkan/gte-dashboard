/**
 * Owner notifications through a Slack bot (chat.postMessage). Optional: set SLACK_BOT_TOKEN
 * and SLACK_CHANNEL (a channel ID or name) in the service environment; without both, nothing
 * is sent. A failed send is logged and never stops the service; the token is never logged.
 */
export type SlackConfig = { token: string; channel: string }

export function slackFromEnv(e: NodeJS.ProcessEnv = process.env): SlackConfig | null {
  const token = e.SLACK_BOT_TOKEN?.trim()
  const channel = e.SLACK_CHANNEL?.trim()
  return token && channel ? { token, channel } : null
}

export function createSlackNotifier(c: SlackConfig, o: { fetch?: typeof fetch; log?: (m: string) => void; userAgent?: string } = {}) {
  // Not the wordpress.org client: a stopped instance must still be able to tell the owner.
  const doFetch = o.fetch ?? ((input: string, init?: RequestInit) => globalThis.fetch(input, init))
  const log = o.log ?? console.log
  return {
    async send(text: string): Promise<boolean> {
      try {
        const res = await doFetch('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${c.token}`,
            'Content-Type': 'application/json; charset=utf-8',
            ...(o.userAgent ? { 'User-Agent': o.userAgent } : {}),
          },
          body: JSON.stringify({ channel: c.channel, text }),
          signal: AbortSignal.timeout(15_000),
        })
        const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
        if (body.ok) return true
        log(`notify: Slack refused the message: ${body.error ?? `HTTP ${res.status}`}`)
      } catch (err) {
        log(`notify: Slack send failed: ${(err as Error).message}`)
      }
      return false
    },
  }
}
