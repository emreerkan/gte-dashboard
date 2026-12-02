import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from './client.ts'
import { createExtras, type ExtrasEntry } from './extras.ts'
import { createGate } from './gate.ts'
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
const client = createClient({}, { gapMs: cfg.gapMs })
// One gate per host: a 429 on translate.wordpress.org stops the project refresh and the extras.
const translate = { get: client.get, gate: createGate({ name: 'translate.wordpress.org' }) }
const makeClient = createClient({}, { name: 'make.wordpress.org' })
const make = { get: makeClient.get, gate: createGate({ name: 'make.wordpress.org' }) }
const refresher = createRefresher({ get: translate.get, gate: translate.gate, store, projects: () => projects, estimateMs: cfg.gapMs + 500 })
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
const server = createServer({ basePath: cfg.basePath, publicDir, projects: () => projects, store, refresher, extras })

server.listen(cfg.port, cfg.host, () => {
  console.log(`gte-dashboard: ${projects.length} projects, ${store.all().size} cached, ${cfg.gapMs / 1000} s between requests; listening on http://${cfg.host}:${cfg.port}${cfg.basePath}/`)
})

async function shutdown(signal: string): Promise<void> {
  console.log(`gte-dashboard: ${signal}, shutting down`)
  server.close()
  await Promise.all([store.flush(), extrasMap.flush()])
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
