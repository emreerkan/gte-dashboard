// Applies the saved colour theme before the first paint (see src/lib/theme.ts).
// An external file, because the page's Content-Security-Policy allows no inline script.
;(function () {
  var t = null
  try { t = localStorage.getItem('gte-dashboard:theme') } catch (e) {}
  var dark = t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
})()
