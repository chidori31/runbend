# Contributing to Runbend

The most useful issue is a small graph where a timing result is surprising. Please use [the timing template](https://github.com/chidori31/runbend/issues/new?template=timing.yml) and include a public run or an invented [snapshot](docs/snapshot.md). Leave out private workflow names, logs and credentials.

## Local development

Use Node.js 22.18+ and npm from the repository root.

```sh
npm ci --ignore-scripts
npm run verify
node dist/runbend.mjs --demo
```

Open `dist/site/index.html` directly. Rebuild with `npm run build` after a change. The demo has no network dependency.

```sh
npm run coverage
npx playwright install chromium
npm run test:browser
```

With a local Chrome or Edge installation you can instead set `PLAYWRIGHT_CHANNEL` to `chrome` or `msedge`. The browser test uses a fresh offline context, imports local data, reloads exported reports, checks mobile layouts and runs selected axe accessibility checks. `npm run screenshots` refreshes the README images from the real viewer.

## Project map

| Path | Responsibility |
| --- | --- |
| `src/core` | Validate a graph, replay cuts, solve target times |
| `src/input` | Read GitHub responses, match YAML, load snapshots |
| `src/ui` | Offline viewer, charts and export |
| `src/series` | Multi-run CLI and viewer with a shared CSV export |
| `src/rank` | Compare changes across a bounded history of public runs |
| `src/report.ts` | Terminal, JSON and Markdown reports |
| `src/cli.ts` | Arguments and local files |
| `src/action.ts` | GitHub Action inputs and outputs |
| `scripts` | Build and check distributable files |

When changes affect the Action, run `npm run bundle:action` and include `action/index.mjs` in your commit. The runner needs this prebuilt file. `npm run check:action` detects drift. Keep the viewer and CLI builds out of Git.

Run `npm run format`, then `npm run verify`. For scheduling changes, keep the exhaustive oracle independent of production replay code. For parser changes, include a case with ambiguous names. For UI changes, confirm keyboard use and a narrow layout.

## Good first contributions

- Add a small, public example of a matrix naming pattern that loses dependencies.
- Test another browser with the offline report and include a precise reproduction for any issue.
- Translate a guide while preserving command flags and numerical examples.

[Back to Runbend](README.md)
