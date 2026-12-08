import { useCallback, useMemo, useRef, useState } from 'react'
import { rangeIds, selectionState } from '@/lib/logic'

const EMPTY: ReadonlySet<string> = new Set()

/**
 * Row checkboxes of one list. `ids`: the rows shown now; a selected row that is no longer shown
 * (filtered out, refreshed away) does not count. `resetKey`: a change (the locale) clears the selection.
 */
export function useSelection(ids: string[], resetKey: unknown) {
  // The selection belongs to the reset key it was made under; another key reads as empty.
  const [state, setState] = useState<{ key: unknown; set: ReadonlySet<string> }>({ key: resetKey, set: EMPTY })
  const picked = state.key === resetKey ? state.set : EMPTY
  const idsKey = ids.join('\n')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selected = useMemo(() => new Set(ids.filter((id) => picked.has(id))), [idsKey, picked])
  const update = useCallback((f: (s: Set<string>) => void) => setState((st) => {
    const next = new Set(st.key === resetKey ? st.set : EMPTY)
    f(next)
    return { key: resetKey, set: next }
  }), [resetKey])
  const toggle = useCallback((id: string, on: boolean) => update((s) => { if (on) s.add(id); else s.delete(id) }), [update])
  /** The header checkbox: select every row of `of` (default: the whole list), or none of them. */
  const setAll = useCallback((on: boolean, of: string[] = ids) => update((s) => { for (const id of of) if (on) s.add(id); else s.delete(id) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [update, idsKey])
  /** The last clicked row: a shift-click sets every row from it to the clicked one. */
  const anchor = useRef<string | null>(null)
  /** A row checkbox click: flips the row; with Shift, the rows since the last click take its new state. */
  const click = useCallback((id: string, shift: boolean) => {
    const on = !selected.has(id)
    const range = shift ? rangeIds(ids, anchor.current, id) : [id]
    anchor.current = id
    update((s) => { for (const x of range) if (on) s.add(x); else s.delete(x) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, idsKey, update])
  const keep = useCallback((only: string[]) => setState({ key: resetKey, set: new Set(only) }), [resetKey])
  const clear = useCallback(() => setState({ key: resetKey, set: EMPTY }), [resetKey])
  return { selected, count: selected.size, toggle, click, setAll, keep, clear, header: (of: string[] = ids) => selectionState(of, selected) }
}

export type Selection = ReturnType<typeof useSelection>
