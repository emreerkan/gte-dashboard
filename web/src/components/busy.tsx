import { RefreshCw } from 'lucide-react'
import { cn } from 'cn'

/** While `on`, the content is dimmed and takes no clicks or keyboard focus, with a spinner on top: its list is about to change. */
export function Busy({ on, label = 'Refreshing…', className, children }: { on: boolean; label?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={on ? 'relative min-h-24' : 'relative'} aria-busy={on || undefined}>
      <div inert={on} className={cn('transition-opacity', on && 'pointer-events-none select-none opacity-40', className)}>
        {children}
      </div>
      {on && (
        <div className="absolute inset-0" role="status" aria-live="polite">
          <span className="sticky top-1/3 mx-auto mt-8 flex w-fit items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm shadow-sm">
            <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
            {label}
          </span>
        </div>
      )}
    </div>
  )
}
