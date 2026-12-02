import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { SetStats } from './sets.ts'

/** Last good answer of one project, plus the last error after it (if any). */
export type ProjectEntry = { sets: SetStats[] | null; fetchedAt: number | null; error: string | null; errorAt: number | null }

const VERSION = 1

function load<E>(file: string, field: string, log: (m: string) => void): Map<string, E> {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') log(`store: cannot read ${file}: ${(err as Error).message}; starting empty`)
    return new Map()
  }
  try {
    const j = JSON.parse(text) as Record<string, unknown>
    const v = j?.[field]
    if (j?.version !== VERSION || typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('unexpected format')
    return new Map(Object.entries(v as Record<string, E>))
  } catch (err) {
    log(`store: ${file} is unreadable (${(err as Error).message}); starting empty`)
    return new Map()
  }
}

/**
 * A Map persisted to one JSON file as `{ version, [field]: {…} }`. Writes are debounced
 * (the file can be several MB and a run saves every few seconds), coalesced (at most one
 * in flight) and atomic (temp file + rename), so a crash during a write leaves the
 * previous file intact.
 */
export function createJsonMap<E>(file: string, field: string, log: (m: string) => void = console.error, opts: { debounceMs?: number } = {}) {
  const debounceMs = opts.debounceMs ?? 30_000
  const data = load<E>(file, field, log)
  let dirty = false
  let writing: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  async function writeLoop(): Promise<void> {
    while (dirty) {
      dirty = false
      const json = JSON.stringify({ version: VERSION, [field]: Object.fromEntries(data) })
      try {
        await mkdir(dirname(file), { recursive: true })
        await writeFile(`${file}.tmp`, json)
        await rename(`${file}.tmp`, file)
      } catch (err) {
        log(`store: write failed: ${(err as Error).message}`)
      }
    }
    writing = null
  }

  function startWrite(): void {
    if (timer) { clearTimeout(timer); timer = null }
    writing ??= writeLoop()
  }

  return {
    data,
    set(key: string, value: E): void {
      data.set(key, value)
      dirty = true
      if (!timer && !writing) {
        timer = setTimeout(startWrite, debounceMs)
        timer.unref()
      }
    },
    async flush(): Promise<void> {
      if (dirty) startWrite()
      while (writing) await writing
    },
  }
}

/** In-memory store of project answers, persisted to one JSON file. */
export function createStore(file: string, log: (m: string) => void = console.error, opts: { debounceMs?: number } = {}) {
  const m = createJsonMap<ProjectEntry>(file, 'projects', log, opts)
  return {
    get: (path: string): ProjectEntry | undefined => m.data.get(path),
    all: (): Map<string, ProjectEntry> => m.data,
    saveOk(path: string, sets: SetStats[], at: number): void {
      m.set(path, { sets, fetchedAt: at, error: null, errorAt: null })
    },
    saveError(path: string, error: string, at: number): void {
      const prev = m.data.get(path)
      m.set(path, { sets: prev?.sets ?? null, fetchedAt: prev?.fetchedAt ?? null, error, errorAt: at })
    },
    flush: m.flush,
  }
}

export type Store = ReturnType<typeof createStore>
