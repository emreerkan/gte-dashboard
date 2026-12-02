// Renders scripts/og-image.html to web/public/og-image.png (1200x630) with headless Chrome.
// Chrome: $CHROME, else the first one found in PATH or in the usual macOS places.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const inPath = (cmd) => {
  try { return execFileSync('which', [cmd], { encoding: 'utf8' }).trim() || null } catch { return null }
}
const chrome = process.env.CHROME
  ?? ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map(inPath).find(Boolean)
  ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync)
if (!chrome) {
  console.error('og-image: no Chrome or Chromium found; set CHROME to its path')
  process.exit(1)
}
const out = join(root, 'web/public/og-image.png')
const r = spawnSync(chrome, [
  '--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630',
  '--virtual-time-budget=2000', `--screenshot=${out}`, pathToFileURL(join(root, 'scripts/og-image.html')).href,
], { stdio: ['ignore', 'ignore', 'inherit'] })
if (r.status !== 0) process.exit(r.status ?? 1)
console.log(`og-image: wrote ${out}`)
