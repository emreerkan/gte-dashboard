# GTE dashboard

A small dashboard for WordPress GTEs (General Translation Editors). Pick a locale
and see at once which WordPress core projects need translation or review, with
one-click links into translate.wordpress.org.

- **Needs work** (default tab): projects with untranslated or fuzzy strings, or
  suggestions waiting for review. Sorted with the review queue first.
- **Review / Translate / All** tabs; sortable columns; per-row data age.
- **WordPress branches**: the latest 3 release branches by default, or all
  (4.7.x and newer).
- Each non-zero count links to that filter on translate.wordpress.org.
- Variants (`de/formal`, `ca-val`, …) are separate locales. A project without a
  set for the locale shows "no set", not 0 %.

## How data is fetched

There is no cron, and loading the page fetches nothing upstream. When a person
interacts with the page (mouse, scroll, key, touch), the page asks the server once
(then at most every 15 minutes) to refresh projects whose data is older than 15
minutes. Crawlers and link previews that only load the page cause no upstream
requests. The server refreshes in the background through one serial queue: one
request at a time, at least 3 s apart (`GAP_MS`). These refreshes read through the upstream edge
cache (it keeps answers for 15 minutes), so data can be up to ~30 minutes old;
the refresh buttons add a cache-busting query. One API answer holds every
locale, so one GTE's visit refreshes the data for everyone. A per-row button
refreshes one project if it is older than 2 minutes.

Upstream politeness: User-Agent `gte-dashboard (+ada.tools/gte-dashboard)`. A 429
is not retried: all requests pause for 15 minutes or `Retry-After`, whichever is
longer. 401/403/407/451 and a non-JSON answer pause the same way. 5xx is retried
after 10/30/90 s, then pauses. The request rate has a fixed ceiling
(60 s / `GAP_MS` per minute while a run is active), whatever the traffic.

translate.wordpress.org publishes no rate limit for its API. Measured: from a
residential IP, a 3 s gap caused no 429; from a datacenter IP, the 8th request at
a 3 s gap got a 429, and a 10 s gap caused none over a full run. Raise `GAP_MS` if
your host gets 429s.

Background and measurements: [`SPIKE.md`](SPIKE.md).

## Run

Requires Node 24 or newer (TypeScript runs natively; no build step, no runtime
dependencies).

```sh
npm install        # dev tools only (typescript for npm run typecheck)
npm test
npm start          # http://127.0.0.1:3030/gte-dashboard/
```

Environment:

| Variable | Default | |
|---|---|---|
| `PORT` | `3030` | |
| `HOST` | `127.0.0.1` | |
| `DATA_DIR` | `./data` | holds `store.json` (last good answer per project) |
| `BASE_PATH` | `/gte-dashboard` | public path prefix |
| `GAP_MS` | `3000` | pause between upstream requests; can only be raised (a host whose IP gets 429s needs more) |

## Projects

[`projects.yaml`](projects.yaml) lists every project path. To add a release
branch, add its 4 paths at the top of the branch block and restart:

```yaml
  - path: wp/7.2.x
  - path: wp/7.2.x/cc
  - path: wp/7.2.x/admin
  - path: wp/7.2.x/admin/network
```

Labels are derived from the path; `labels:` fixes names that title case gets
wrong.

## Deploy

A Node process behind a reverse proxy. See [`deploy/`](deploy/) for an example
systemd unit and proxy configs. Copy the repository (without `data/` and
`node_modules/`) to the server, create the service user, enable the unit.
