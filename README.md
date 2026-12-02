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

There is no cron. When someone opens the page and a project's data is older than
15 minutes, the server refreshes it in the background through one serial queue:
one request at a time, 3 s apart, with a cache-busting query (the upstream edge
cache keeps answers for 15 minutes). One API answer holds every locale, so one
GTE's visit refreshes the data for everyone. A per-row button refreshes one
project if it is older than 2 minutes.

Upstream politeness: User-Agent `gte-dashboard (+ada.tools/gte-dashboard)`;
429 and 5xx retried with 10/30/90 s backoff and `Retry-After` (cap 5 min); after
a failed run nothing is fetched for at least 15 minutes. The request rate has a
fixed ceiling (~18/min while a run is active), whatever the traffic.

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
