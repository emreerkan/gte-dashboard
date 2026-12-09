import { Check, ChevronsUpDown, Star } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { FAVORITES_MAX } from '@/lib/logic'
import type { LocaleInfo } from '@/lib/types'

export const localeLabel = (l: LocaleInfo) => `${l.name} (${l.wpLocale ?? l.key})`

/** Star button for a locale: adds or removes it; disabled when the favorites are full. */
export function FavoriteStar({ on, full, name, onToggle, className }: { on: boolean; full: boolean; name: string; onToggle: () => void; className?: string }) {
  const disabled = !on && full
  const label = on ? `Remove ${name} from favorites` : disabled ? `${FAVORITES_MAX} favorites at most. Remove one first.` : `Add ${name} to favorites`
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40', on && 'text-amber-500 hover:text-amber-600', className)}
      // Inside a picker row: the star must not also select the locale.
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation() }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle() }}
    >
      <Star className={cn('size-4', on && 'fill-current')} aria-hidden="true" />
    </button>
  )
}

/** Searchable locale list (name, wp_locale or slug), favorites first. */
export function LocalePicker({ locales, value, onChange, favorites = [], onToggleFavorite }: { locales: LocaleInfo[]; value: string | null; onChange: (key: string) => void; favorites?: string[]; onToggleFavorite?: (key: string) => void }) {
  const [open, setOpen] = useState(false)
  const current = locales.find((l) => l.key === value)
  const full = favorites.length >= FAVORITES_MAX
  const favs = favorites.map((k) => locales.find((l) => l.key === k)).filter((l): l is LocaleInfo => Boolean(l))
  const row = (l: LocaleInfo, prefix: string) => (
    <CommandItem key={prefix + l.key} value={`${prefix}${l.name} ${l.wpLocale ?? ''} ${l.key}`} onSelect={() => { onChange(l.key); setOpen(false) }}>
      <Check className={cn(l.key === value ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
      <span className="flex-1 truncate">{localeLabel(l)}</span>
      {onToggleFavorite && <FavoriteStar on={favorites.includes(l.key)} full={full} name={l.name} onToggle={() => onToggleFavorite(l.key)} />}
    </CommandItem>
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
          <span className="truncate">{current ? localeLabel(current) : value ?? (locales.length ? 'Choose a locale…' : 'Loading locales…')}</span>
          <ChevronsUpDown className="opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        {/* Substring match: the default fuzzy match ranks "ital" under Portuguese and German. */}
        <Command filter={(value, search) => (value.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Search locale…" />
          <CommandList>
            <CommandEmpty>No locale found.</CommandEmpty>
            {favs.length > 0 && <CommandGroup heading="Favorites">{favs.map((l) => row(l, 'favorite '))}</CommandGroup>}
            <CommandGroup heading={favs.length > 0 ? 'All locales' : undefined}>{locales.map((l) => row(l, ''))}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
