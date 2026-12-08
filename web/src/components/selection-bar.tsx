import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Selection } from '@/hooks/use-selection'
import { countLabel, namesText } from '@/lib/logic'

/**
 * "Copy names": puts the project paths of the selected rows on the clipboard, one per line, in
 * list order (`wp-themes/astra`, `meta/forums`). Always shown; disabled with nothing selected.
 */
export function CopyNames({ sel, name }: { sel: Selection; name: (id: string) => string | null }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const text = namesText([...sel.selected].map(name))
  const n = text ? text.split('\n').length : 0
  useEffect(() => {
    if (state === 'idle') return
    const id = window.setTimeout(() => setState('idle'), 2000)
    return () => window.clearTimeout(id)
  }, [state])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <Button size="sm" variant="outline" disabled={n === 0} onClick={() => void copy()} aria-live="polite"
      title={state === 'failed' ? 'The browser did not allow access to the clipboard' : 'Copy the project names, one per line'}>
      {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {state === 'copied' ? `Copied ${n}` : state === 'failed' ? 'Copy failed' : `Copy names${countLabel(n)}`}
    </Button>
  )
}
