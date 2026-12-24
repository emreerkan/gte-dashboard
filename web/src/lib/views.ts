export type View = 'overview' | 'core' | 'requests' | 'plugins' | 'themes' | 'top' | 'tm' | 'links'
export const VIEWS: View[] = ['overview', 'core', 'requests', 'plugins', 'themes', 'top', 'tm', 'links']
export const VIEW_TITLES: Record<View, string> = {
  overview: 'Overview', core: 'Projects', requests: 'Open requests', plugins: 'Plugins', themes: 'Themes', top: 'Top 500', tm: 'TM proposals', links: 'Links & tools',
}
