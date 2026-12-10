import { Code } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Toggle } from '@/components/ui/toggle'
import { api, devMode, setDevMode } from '@/lib/api'
import type { Me } from '@/lib/types'

/** The owner's switch: shown only to an OWNER_IPS address. On, the server skips the limits; off, the owner sees what everybody sees. */
export function DevMode({ onChange }: { onChange: () => void }) {
  const [me, setMe] = useState<Me | null>(null)
  const [on, setOn] = useState(devMode)
  useEffect(() => {
    let live = true
    api.me().then((r) => { if (live) setMe(r.body) }).catch(() => { /* no toggle */ })
    return () => { live = false }
  }, [on])
  if (!me?.ownerIp) return null
  const label = on ? 'Developer mode on: no limits for this browser' : 'Developer mode off: the limits that everybody has'
  return (
    <Toggle
      variant="outline"
      size="sm"
      pressed={on}
      onPressedChange={(v) => { setDevMode(v); setOn(v); onChange() }}
      aria-label="Developer mode"
      title={label}
      className="data-[state=on]:border-amber-500 data-[state=on]:bg-amber-500/15 data-[state=on]:text-amber-700 dark:data-[state=on]:text-amber-400"
    >
      <Code aria-hidden="true" />
      <span className="hidden sm:inline">Developer mode</span>
    </Toggle>
  )
}
