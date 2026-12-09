import { Check, ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { LocaleInfo } from '@/lib/types'

export const localeLabel = (l: LocaleInfo) => `${l.name} (${l.wpLocale ?? l.key})`

/** Searchable locale list (name, wp_locale or slug). */
export function LocalePicker({ locales, value, onChange }: { locales: LocaleInfo[]; value: string | null; onChange: (key: string) => void }) {
  const [open, setOpen] = useState(false)
  const current = locales.find((l) => l.key === value)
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
            <CommandGroup>
              {locales.map((l) => (
                <CommandItem key={l.key} value={`${l.name} ${l.wpLocale ?? ''} ${l.key}`} onSelect={() => { onChange(l.key); setOpen(false) }}>
                  <Check className={cn(l.key === value ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
                  <span className="truncate">{localeLabel(l)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
