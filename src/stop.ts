import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const DAY = 86_400_000
/** Blocks (429, 403, …) in 24 h that stop every refresh until the owner clears the stop. */
export const BLOCK_LIMIT = 3

type StopFile = { blocks: number[]; stoppedAt: number | null }
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/**
 * The automatic stop. Each block from a wordpress.org host is counted; the BLOCK_LIMIT-th
 * block in 24 h switches the instance to read-only behavior. The stop is written to `file`
 * at once and survives restarts. To clear it: stop the service, delete the file, start it.
 */
export function createStop(o: { file: string; now?: () => number; log?: (m: string) => void; onStop?: (host: string, at: number) => void }) {
  const now = o.now ?? Date.now
  const log = o.log ?? console.log
  let s: StopFile = { blocks: [], stoppedAt: null }
  try {
    const raw = JSON.parse(readFileSync(o.file, 'utf8')) as Partial<StopFile>
    s = { blocks: Array.isArray(raw.blocks) ? raw.blocks.filter(isNum) : [], stoppedAt: isNum(raw.stoppedAt) ? raw.stoppedAt : null }
  } catch {
    // No file (or a broken one): no blocks, not stopped.
  }
  const write = () => {
    mkdirSync(dirname(o.file), { recursive: true })
    writeFileSync(`${o.file}.tmp`, JSON.stringify(s))
    renameSync(`${o.file}.tmp`, o.file)
  }
  return {
    stoppedAt: (): number | null => s.stoppedAt,
    /** A host answered with a block status. */
    block(host: string): void {
      const t = now()
      s.blocks = [...s.blocks.filter((b) => b > t - DAY), t]
      if (s.stoppedAt === null && s.blocks.length >= BLOCK_LIMIT) {
        s.stoppedAt = t
        log(`stop: ${host}: block ${s.blocks.length} in 24 h; every refresh is stopped until ${o.file} is deleted and the service restarts`)
        write()
        o.onStop?.(host, t)
        return
      }
      write()
    },
  }
}

export type Stop = ReturnType<typeof createStop>
