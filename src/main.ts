import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from './client.ts'
import { env } from './config.ts'
import { loadProjects } from './projects.ts'
import { createRefresher } from './refresher.ts'
import { createServer } from './server.ts'
import { createStore } from './store.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cfg = env()
const projects = loadProjects(join(root, 'projects.yaml'))
const store = createStore(join(cfg.dataDir, 'store.json'))
const client = createClient({}, { gapMs: cfg.gapMs })
const refresher = createRefresher({ get: client.get, store, projects: () => projects })
const server = createServer({ basePath: cfg.basePath, publicDir: join(root, 'public'), projects: () => projects, store, refresher })

server.listen(cfg.port, cfg.host, () => {
  console.log(`gte-dashboard: ${projects.length} projects, ${store.all().size} cached, ${cfg.gapMs / 1000} s between requests; listening on http://${cfg.host}:${cfg.port}${cfg.basePath}/`)
})

async function shutdown(signal: string): Promise<void> {
  console.log(`gte-dashboard: ${signal}, shutting down`)
  server.close()
  await store.flush()
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
