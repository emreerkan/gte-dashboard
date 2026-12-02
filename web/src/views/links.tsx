import { ExternalLink } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Dashboard } from '@/hooks/use-dashboard'
import { shortcuts } from '@/lib/logic'

const TOOLS: { name: string; href: string; text: string; extra?: { label: string; href: string }[] }[] = [
  { name: 'polyglots', href: 'https://ada.tools/polyglots/', text: "Review and translate a locale's .po files (waiting strings fetched from translate.wordpress.org) with deterministic checks, an AI review agent and repairs written into the file. App or command line." },
  { name: 'GlotDict', href: 'https://github.com/Mte90/GlotDict', text: 'Glossary in the editor, placeholder and punctuation warnings, review shortcuts.', extra: [{ label: 'Chrome', href: 'https://chromewebstore.google.com/detail/glotdict/jfdkihdmokdigeobcmnjmgigcgckljgl' }, { label: 'Firefox', href: 'https://addons.mozilla.org/en-US/firefox/addon/glotdict/' }] },
  { name: 'WordPress Translation Filler Extended', href: 'https://github.com/vibgyj/WPTranslationFiller', text: 'Quality checks and machine translation suggestions.', extra: [{ label: 'Chrome', href: 'https://chromewebstore.google.com/detail/wordpress-translation-fil/fpmjcgmhkbgdkggnkbamibglcpiijhim' }, { label: 'Firefox', href: 'https://addons.mozilla.org/nl/firefox/addon/wp-translation-filler-extended/' }] },
  { name: 'WPGP Tools', href: 'https://github.com/vlad-timotei/wpgp-tools', text: 'Consistency lookup, translation history, checks. Last release 2023.', extra: [{ label: 'Chrome', href: 'https://chromewebstore.google.com/detail/wpgp-tools/bioidgadpdnajjaddfmoaohflfbmmhcn' }, { label: 'Firefox', href: 'https://addons.mozilla.org/en-US/firefox/addon/wpgpt/' }] },
  { name: 'WP Polyglots Facilitator', href: 'https://wp-polyglots-facilitator.jesusamieiro.com/', text: 'Pre-translated .po files from a related locale.' },
]
const DOCS = [
  { label: 'Polyglots handbook for editors', href: 'https://make.wordpress.org/polyglots/handbook/for-editors/' },
  { label: 'PTE requests', href: 'https://make.wordpress.org/polyglots/handbook/plugin-theme-authors-guide/pte-request/' },
  { label: 'Handbook tools page', href: 'https://make.wordpress.org/polyglots/handbook/translating/glotpress-translate-wordpress-org/tools/' },
  { label: 'All locales stats', href: 'https://translate.wordpress.org/stats/' },
  { label: 'Translation events', href: 'https://translate.wordpress.org/events/' },
]
const link = 'link'

export function LinksView({ d }: { d: Dashboard }) {
  const key = d.ui.locale
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {key && (
        <Card>
          <CardHeader>
            <CardTitle>Locale shortcuts</CardTitle>
            <CardDescription>translate.wordpress.org and Polyglots pages for this locale.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2">
              {shortcuts(key, d.status?.locale.wpLocale ?? null).map((s) => (
                <li key={s.label}>
                  <a target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover:bg-muted" href={s.href}>
                    {s.label}<ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Tools for editors</CardTitle>
          <CardDescription>Browser extensions and apps that help with review.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-3">
            {TOOLS.map((t) => (
              <li key={t.name} className="text-sm">
                <a target="_blank" rel="noreferrer" className={`font-medium ${link}`} href={t.href}>{t.name}</a>
                {t.extra && <span className="text-muted-foreground"> ({t.extra.map((e, i) => <span key={e.label}>{i > 0 && ', '}<a target="_blank" rel="noreferrer" className={link} href={e.href}>{e.label}</a></span>)})</span>}
                <p className="text-muted-foreground">{t.text}</p>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-sm">
            {DOCS.map((x) => <a target="_blank" rel="noreferrer" key={x.label} className={link} href={x.href}>{x.label}</a>)}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
