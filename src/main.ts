import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from './client.ts'
import { createExtras, type ExtrasEntry } from './extras.ts'
import { createGate, type GateState } from './gate.ts'
import { env } from './config.ts'
import { loadProjects } from './projects.ts'
import { createRefresher } from './refresher.ts'
import { createServer } from './server.ts'
import { createJsonMap, createStore } from './store.ts'
import { listLocales } from './view.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cfg = env()
const projects = loadProjects(join(root, 'projects.yaml'))
const store = createStore(join(cfg.dataDir, 'store.json'))
// Pauses, last request times, the extras budget and an unfinished refresh run survive a restart.
type Pending = { paths: string[]; bust: string[] }
const state = createJsonMap<unknown>(join(cfg.dataDir, 'state.json'), 'state')
function host(name: string, gapMs?: number) {
  const key = `gate:${name}`
  const gate = createGate({
    name,
    saved: state.data.get(key) as GateState | undefined,
    save: (s, urgent) => {
      state.set(key, s)
      if (urgent) void state.flush()
    },
  })
  const client = createClient({}, { name, gapMs, lastRequestAt: gate.lastRequestAt(), onRequestEnd: (at) => gate.noteRequest(at) })
  return { get: client.get, gate }
}
// One gate per host: a 429 on translate.wordpress.org stops the project refresh and the extras.
const translate = host('translate.wordpress.org', cfg.gapMs)
const make = host('make.wordpress.org')
const refresher = createRefresher({ get: translate.get, gate: translate.gate, store, projects: () => projects, gapMs: cfg.gapMs })
const saved = state.data.get('refresh:pending') as Pending | undefined
if (saved && Array.isArray(saved.paths) && Array.isArray(saved.bust)) refresher.resume(saved)
const resumed = refresher.pending().paths.length
// Used once: after a crash, an old saved run must not start again.
state.set('refresh:pending', { paths: [], bust: [] })
const extrasMap = createJsonMap<ExtrasEntry>(join(cfg.dataDir, 'extras.json'), 'entries')
const extras = createExtras({
  translate,
  make,
  map: extrasMap,
  locale: (key) => listLocales(projects, store).find((l) => l.key === key) ?? null,
})
const publicDir = join(root, 'dist')
if (!existsSync(join(publicDir, 'index.html'))) {
  console.error(`gte-dashboard: ${publicDir}/index.html is missing; run \`npm run build\` first`)
  process.exit(1)
}
const server = createServer({ basePath: cfg.basePath, publicDir, projects: () => projects, store, refresher, extras, autoRefresh: cfg.autoRefresh })

server.listen(cfg.port, cfg.host, () => {
  const paused = translate.gate.pausedUntil()
  console.log(
    `gte-dashboard: ${projects.length} projects, ${store.all().size} cached, ${cfg.gapMs / 1000} s between requests, auto refresh ${cfg.autoRefresh ? 'on' : 'off'}` +
      (resumed ? `, resuming a run of ${resumed}` : '') +
      (paused ? `, paused until ${new Date(paused).toISOString()}` : '') +
      `; listening on http://${cfg.host}:${cfg.port}${cfg.basePath}/`,
  )
})

async function shutdown(signal: string): Promise<void> {
  console.log(`gte-dashboard: ${signal}, shutting down`)
  server.close()
  state.set('refresh:pending', refresher.pending())
  await Promise.all([store.flush(), extrasMap.flush(), state.flush()])
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
