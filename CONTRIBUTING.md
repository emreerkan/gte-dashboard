# Contributing

Thanks for helping GTEs see their work. Issues and pull requests are welcome.

## Add or remove a project

The tracked projects are in [`projects.yaml`](projects.yaml). To add one (a core,
meta or app project, or a plugin every locale should see), open a pull request that
changes that file:

- Use the path from translate.wordpress.org, without `/projects/` and without a
  trailing slash, for example `meta/wordcamp` or `wp-plugins/gutenberg/dev`.
- Add a `labels:` entry if the name derived from the path reads badly.
- Say in the pull request why the project matters to GTEs.

Every project costs one upstream request per refresh, for every locale's users, so
projects that only a few locales care about may be declined. To hide a project for
yourself, use **Edit my list** on the Projects page instead (it is kept in your
browser).

## Code changes

```sh
npm install && npm --prefix web install
npm test            # server and page logic
npm run typecheck
npm run build       # web/ -> dist/
npm start           # http://127.0.0.1:3030/gte-dashboard/
```

- Add or update a test for every behaviour change; `npm test` and `npm run typecheck`
  must pass.
- Keep the pull request to one topic.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/),
  for example `feat(queue): read all pages of short lists` or `fix: no "at least 0"`.
- Add user-facing changes to the `[Unreleased]` section of [`CHANGELOG.md`](CHANGELOG.md)
  ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/)). Releases use
  [Semantic Versioning](https://semver.org/); the version in `package.json` is shown in the page header.
- UI: shadcn/ui components and [Lucide](https://lucide.dev) icons; no emoji as icons.

## Be polite to wordpress.org

The dashboard reads translate.wordpress.org and make.wordpress.org, which are run by
volunteers. Changes must keep the rules in the README ("How data is fetched"):
one request at a time, the minimum gap between requests, the pause after a 429 or
a block, the hourly budget for locale pages, and a User-Agent that names the
instance. Do not add requests that a page load or a crawler can start.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
