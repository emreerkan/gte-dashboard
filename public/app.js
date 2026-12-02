import { applyBranchFilter, countTabs, filterRows, formatAge, latestBranches, latestOnly, localeFromSearch, sortRows, unknownNote, viewDue } from './logic.js?v=__V__'

const POLL_MS = 10_000
const MIN_AGE_MS = 120_000
/** Same as the server's MAX_AGE: the server ignores data younger than this anyway. */
const VIEW_EVERY_MS = 900_000
const INTERACTIONS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart']
const TABS = ['work', 'review', 'translate', 'all']
const SVG_NS = 'http://www.w3.org/2000/svg'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const ui = {
  locale: localeFromSearch(location.search),
  tab: TABS.includes(params.get('tab')) ? params.get('tab') : 'work',
  branches: params.get('branches') === 'all' ? 'all' : 'latest',
  sort: { key: 'work', dir: 'desc' },
  status: null,
  skew: 0, // server clock - client clock
  timer: null,
  requests: latestOnly(),
  lastView: null, // when this tab last asked the server to refresh old data
}

/** One pending status reload at most. */
function reloadIn(ms) {
  clearTimeout(ui.timer)
  ui.timer = setTimeout(loadStatus, ms)
}

function icon(id, size = 16) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  const use = document.createElementNS(SVG_NS, 'use')
  use.setAttribute('href', `#${id}`)
  svg.append(use)
  return svg
}

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v
    else if (k === 'text') e.textContent = v
    else e.setAttribute(k, v)
  }
  e.append(...children)
  return e
}

const serverNow = () => Date.now() + ui.skew

function notice(text) {
  const n = $('notice')
  n.replaceChildren()
  if (!text) { n.hidden = true; return }
  n.append(icon('i-alert'), el('span', { text }))
  n.hidden = false
}

function syncUrl() {
  const p = new URLSearchParams()
  if (ui.locale) p.set('locale', ui.locale)
  if (ui.tab !== 'work') p.set('tab', ui.tab)
  if (ui.branches !== 'latest') p.set('branches', ui.branches)
  const qs = p.toString().replace(/%2F/g, '/')
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname)
}

async function loadLocales() {
  let list = []
  try {
    const res = await fetch('api/locales')
    if (res.ok) list = await res.json()
  } catch {
    notice('The dashboard server does not answer. Try again later.')
  }
  const sel = $('locale')
  sel.replaceChildren(el('option', { value: '', text: list.length ? 'Choose a locale…' : 'Loading locales…' }))
  for (const l of list) {
    const o = el('option', { value: l.key, text: `${l.name} (${l.wpLocale ?? l.key})` })
    if (l.key === ui.locale) o.selected = true
    sel.append(o)
  }
  return list.length
}

async function loadStatus() {
  clearTimeout(ui.timer)
  if (!ui.locale) return
  const token = ui.requests.next()
  let res
  let body = null
  try {
    res = await fetch(`api/status?locale=${encodeURIComponent(ui.locale)}`)
    if (res.ok) body = await res.json()
  } catch {
    if (!ui.requests.isCurrent(token)) return
    notice('The dashboard server does not answer. Try again later.')
    reloadIn(POLL_MS * 3)
    return
  }
  // The user changed locale (or another reload started) while this one was in flight.
  if (!ui.requests.isCurrent(token)) return
  if (res.status === 404) {
    ui.status = null
    $('view').hidden = true
    $('refresh-all').hidden = true
    notice(`No translation sets found for locale "${ui.locale}". Choose a locale from the list.`)
    return
  }
  if (!res.ok) {
    notice(`The dashboard server answered HTTP ${res.status}.`)
    reloadIn(POLL_MS * 3)
    return
  }
  ui.status = body
  ui.skew = ui.status.now - Date.now()
  if (ui.status.refreshing) reloadIn(POLL_MS)
  // First run on an empty server: the locale list fills while rows arrive.
  if ($('locale').options.length <= 1) await loadLocales()
  render()
}

function render() {
  const s = ui.status
  $('hint').hidden = Boolean(ui.locale)
  if (!s) return
  $('view').hidden = false
  $('refresh-all').hidden = false

  if (s.pausedUntil) {
    notice(`translate.wordpress.org asked us to slow down. Refresh resumes at ${new Date(s.pausedUntil).toLocaleTimeString()}.`)
  } else notice('')

  const latest = latestBranches(s.rows.map((r) => r.path))
  const scoped = applyBranchFilter(s.rows, ui.branches, latest)
  const counts = countTabs(scoped)
  for (const b of document.querySelectorAll('.tab')) {
    b.setAttribute('aria-pressed', String(b.dataset.tab === ui.tab))
    b.querySelector('.n').textContent = `(${counts[b.dataset.tab]})`
  }
  for (const b of document.querySelectorAll('.seg')) b.setAttribute('aria-pressed', String(b.dataset.branches === ui.branches))
  for (const th of document.querySelectorAll('th[data-sort]')) {
    if (th.dataset.sort === ui.sort.key) th.setAttribute('aria-sort', ui.sort.dir === 'asc' ? 'ascending' : 'descending')
    else th.removeAttribute('aria-sort')
  }

  const now = serverNow()
  const fetched = scoped.map((r) => r.fetchedAt).filter((t) => t !== null)
  const loading = scoped.filter((r) => r.state === 'loading').length
  const parts = [s.locale.wpLocale ? `${s.locale.name} (${s.locale.wpLocale})` : s.locale.name]
  if (fetched.length) parts.push(`oldest data ${formatAge(now - Math.min(...fetched))}`)
  if (s.refreshing) parts.push(loading ? `loading ${loading} project(s)…` : 'refreshing…')
  $('meta').textContent = parts.join(' · ')
  $('refresh-all').disabled = Boolean(s.pausedUntil) || s.refreshing

  const rows = sortRows(filterRows(scoped, ui.tab), ui.sort.key, ui.sort.dir)
  $('rows').replaceChildren(...rows.map((r) => renderRow(r, now, Boolean(s.pausedUntil))))
  const unknown = unknownNote(scoped)
  $('unknown').textContent = unknown ?? ''
  $('unknown').hidden = !unknown || ui.tab === 'all'
  const empty = $('empty')
  empty.hidden = rows.length > 0
  empty.textContent = ui.tab === 'all' ? 'No projects.' : unknown ? 'Nothing to do among the projects with data.' : 'Nothing to do in this view.'
}

function countCell(value, href) {
  if (value === null) return el('td', { class: 'num muted' })
  if (value === 0) return el('td', { class: 'num muted', text: '0' })
  return el('td', { class: 'num' }, el('a', { href, text: value.toLocaleString('en') }))
}

function renderRow(r, now, paused) {
  const tr = el('tr')
  const name = r.links ? el('a', { href: r.links.set, text: r.label }) : el('span', { text: r.label })
  tr.append(el('td', { class: 'project' }, name))

  if (r.state === 'ok') {
    tr.append(
      el('td', { class: 'num', text: `${r.percent}%` }),
      countCell(r.waiting, r.links.waiting),
      countCell(r.untranslated, r.links.untranslated),
      countCell(r.fuzzy, r.links.fuzzy),
    )
  } else {
    const text = r.state === 'no-set' ? 'no set' : r.state === 'loading' ? 'loading…' : `error: ${r.error}`
    tr.append(el('td', { class: 'num muted', text }), el('td'), el('td'), el('td'))
  }

  const age = el('td', { class: 'num' })
  if (r.fetchedAt !== null) {
    if (r.stale) {
      age.className = 'num stale'
      age.title = `Last refresh failed: ${r.error}`
      age.append(icon('i-alert', 14))
    }
    age.append(document.createTextNode(formatAge(now - r.fetchedAt)))
  }
  tr.append(age)

  const btn = el('button', { type: 'button', class: 'row-refresh', 'aria-label': `Refresh ${r.label}` }, icon('i-refresh'))
  btn.disabled = paused || (r.fetchedAt !== null && now - r.fetchedAt <= MIN_AGE_MS)
  btn.title = btn.disabled ? 'Refreshed less than 2 minutes ago' : 'Refresh this project now'
  btn.addEventListener('click', async () => {
    btn.disabled = true
    await fetch(`api/refresh?path=${encodeURIComponent(r.path)}`, { method: 'POST' })
    reloadIn(4000)
  })
  tr.append(el('td', {}, btn))
  return tr
}

function wire() {
  $('locale').addEventListener('change', (e) => {
    ui.locale = e.target.value || null
    ui.status = null
    $('view').hidden = true
    syncUrl()
    notice('')
    render()
    loadStatus()
  })
  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => { ui.tab = b.dataset.tab; syncUrl(); render() })
  }
  for (const b of document.querySelectorAll('.seg')) {
    b.addEventListener('click', () => { ui.branches = b.dataset.branches; syncUrl(); render() })
  }
  for (const th of document.querySelectorAll('th[data-sort]')) {
    th.querySelector('button').addEventListener('click', () => {
      const key = th.dataset.sort
      if (ui.sort.key === key) ui.sort.dir = ui.sort.dir === 'asc' ? 'desc' : 'asc'
      else ui.sort = { key, dir: key === 'label' ? 'asc' : 'desc' }
      render()
    })
  }
  $('refresh-all').addEventListener('click', async () => {
    $('refresh-all').disabled = true
    await fetch('api/refresh', { method: 'POST' })
    reloadIn(1000)
  })
  // Keep the age column current between polls.
  setInterval(() => { if (ui.status) render() }, 30_000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadIn(0) })
}

/**
 * Old data is refreshed only after a person interacts with the page (not on page load),
 * so crawlers and link previews never cause requests to translate.wordpress.org.
 */
function onInteraction() {
  const t = Date.now()
  if (document.hidden || !viewDue(ui.lastView, t, VIEW_EVERY_MS)) return
  ui.lastView = t
  fetch('api/view', { method: 'POST' }).then(() => reloadIn(1000), () => {})
}

wire()
for (const e of INTERACTIONS) window.addEventListener(e, onInteraction, { passive: true, capture: true })
loadLocales().then(() => { render(); loadStatus() })
