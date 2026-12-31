# Runbend

**What if your slowest GitHub Actions job took half as long?**

Runbend replays a completed CI run. Shorten a job or step and watch the bottleneck move. Or give it a deadline and get a plan with the smallest total cut in job time.

[**Try the interactive demo →**](https://chidori31.github.io/runbend/) · [Download offline HTML](https://github.com/chidori31/runbend/releases/latest/download/runbend.html) · [CLI](docs/cli.md) · [GitHub Action](docs/action.md) · [По-русски](README.ru.md) · [简体中文](README.zh-CN.md)

[![CI](https://github.com/chidori31/runbend/actions/workflows/ci.yml/badge.svg)](https://github.com/chidori31/runbend/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-30343b)](LICENSE)

[![Two estimates for Vite CI. Halving the Windows job leaves the finish at 6:16. Halving macOS moves it to 3:38.](docs/compare.png)](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50)

[**Open this comparison →**](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50) · [View the timeline](docs/demo.png)

## Where did the last 19 seconds go?

In [one Vite run](https://github.com/vitejs/vite/actions/runs/52150544006), the macOS job took 354 seconds. Halve it and you remove 177 seconds of work. The workflow finishes only **158 seconds earlier**. Windows now finishes last in the test matrix.

Try **50% → 75%** on macOS in the [demo](https://chidori31.github.io/runbend/). The green bar shrinks, but the finish stays at 3m 38s. Shift-click Windows to move it again.

| Experiment on the same run | Total job time cut | Elapsed time saved |
| --- | ---: | ---: |
| [Halve the Windows job](https://chidori31.github.io/runbend/#demo=vite&job=161260266313&cut=50) | 1m 38s | 0s |
| [Halve `Test serve` in six jobs](https://chidori31.github.io/runbend/#demo=vite&step=Test+serve&cut=50) | 2m 52s | 51s |
| [Halve the macOS job](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50) | 2m 57s | 2m 38s |
| [Halve both macOS and Windows](https://chidori31.github.io/runbend/#demo=vite&job=161260266265,161260266313&cut=50) | 4m 35s | 2m 57s |

These are simulations using [recorded timings](src/input/sample.json). [Try all four job combinations](https://chidori31.github.io/runbend/98-seconds/) or [reproduce the numbers](docs/field-notes.md).

## Would the same change pay off again?

We tried the macOS change on the [next 11 comparable Vite runs](https://chidori31.github.io/runbend/series/). The median projected saving was **52 seconds**. Twice it was zero. Halving the exact [Test serve step](https://chidori31.github.io/runbend/series/#step) across all six jobs saved an estimated 31–46 seconds on every run.

[**Try 13 later runs →**](https://chidori31.github.io/runbend/series/#chart-34863-step-50) The shared step helped in all 13 projections. Halving macOS beat it head to head seven times. On [#34863](https://chidori31.github.io/runbend/series/#work-34863-mac-50), Ubuntu on Node 20 sets the new finish. [Results and inputs](docs/series/later.md)

[**Why 105 seconds can save zero time →**](https://chidori31.github.io/runbend/series/#work) On #34840, Windows still holds the finish at 4:30. The sum of job durations rounded up separately falls from 23 to 21 minutes. Inspect the critical jobs and try your own weights. [Method](docs/series/#why-105-seconds-of-work-can-save-zero-time)

[**Rank changes from one public run link →**](https://chidori31.github.io/runbend/rank/) Paste a first-attempt success. Compare up to five runs with matching jobs and dependencies. Sort by how often a change helps or by the median time saved. [Try it on Runbend’s own CI](docs/ranking.md) and check the estimates offline.

[**Compare local snapshots →**](https://chidori31.github.io/runbend/series/#start) Save each run with **Export → Timing snapshot**. Open 2–40 snapshots together and choose **Compare changes**. Pick a row to see which runs would finish earlier. The [import guide](docs/series/) includes an example and a download for offline use. Your files stay in the tab.

Reproduce the 11-run estimate offline with [one CLI file](https://github.com/chidori31/runbend/releases/latest/download/runbend.mjs) and Node.js 22.18+.

```sh
node runbend.mjs --series --demo --step "Test serve"
```

[Use your own snapshots from the terminal](docs/cli.md#compare-several-attempts) · [Download the offline comparison kit](https://github.com/chidori31/runbend/releases/latest/download/runbend-series.zip)

## Try your own run

1. Open [Runbend](https://chidori31.github.io/runbend/), choose **Load run** and paste a completed public GitHub Actions run URL.
2. Click a row. Try an entire job, one step, or the same step across a matrix.
3. Choose **Pin result** to keep A. Select another job or step for B. Both start from the original timings. Use **Swap A and B** to edit the first choice.
4. Try **Target time** for B. Enter a goal like [`4:00`](https://chidori31.github.io/runbend/#demo=vite&target=240&cap=50&a_step=Test+serve&a_cut=50) and lock jobs you can't shorten.
5. **Copy report** gives you a Markdown comparison for a pull request. **Export** saves both experiments as a link, PNG or interactive HTML. A JSON snapshot saves the underlying run, including names by default, without your experiments.

The viewer runs in your browser. Public URLs go directly to GitHub's API. Local files stay on your machine. No sign-in, tracking, server or API key is needed for the demo.

Shared links contain the public attempt and both sets of experiment settings, including selected step names. Recipients choose whether to fetch the run from GitHub. Local imports have no link export. Save interactive HTML to preserve a run after it expires.

**Need to show a teammate the timing without the names?** Choose **Export → Preview without names**. Inspect the numbered jobs and steps, then copy the report or export the file. **Back to original** restores your previous comparison. The [CLI equivalent](docs/cli.md#share-one-run-without-names) is `--mask-names`. Timings and dependencies can still identify a project.

### Command line

Download [runbend.mjs](https://github.com/chidori31/runbend/releases/latest/download/runbend.mjs) and run it with Node.js 22.18+.

```sh
node runbend.mjs --demo
node runbend.mjs --demo --target 4m --lock "Get changed files"
node runbend.mjs --demo --step "Test serve" --vs --target 4m --markdown
```

The last command [compares two estimates](https://chidori31.github.io/runbend/#demo=vite&target=240&cap=50&a_step=Test+serve&a_cut=50). Halving `Test serve` across the matrix removes 172 job seconds and saves 51 seconds of waiting. The four-minute plan removes 136 job seconds and saves the full 136. Check whether the proposed cuts are practical before changing CI.

For private repositories, the CLI can use an existing `GH_TOKEN` or `GITHUB_TOKEN` with explicit `--auth`. Keep private reports out of public issues.

```sh
node runbend.mjs "$RUN_URL" --auth --mask-names --html report.html
```

[CLI and local import guide](docs/cli.md) · [Snapshot format](docs/snapshot.md)

### GitHub Actions

Add a [read-only report workflow](docs/action.md) to see a timing estimate in a job summary after CI. Runbend reads timings and workflow definitions. It does not check out or execute the analyzed code.

[Replay an Action report offline](docs/action.md#why-two-smaller-cuts-win). On a 68s build, cutting one job by 19s would save 16s. Splitting an 18s cut between two jobs would save all 18s.

## How it works

The viewer matches jobs to `needs` in workflow YAML, keeps observed gaps fixed and replays the dependency graph in topological order. Missing or ambiguous links are labeled. Open **Timing model** to check the assumptions.

The deadline solver uses a network flow formulation of the project time–cost tradeoff. It checks every feasible plan against a lower bound and replays it. The tests compare the solver with exhaustive search on 600 small generated graphs.

**What the estimate means.** A second has the same weight in any job. Real engineering effort, billing, cache effects, runner contention and required-check settings can differ. The finish is the last timed job of one attempt. Validate changes on several real runs.

[Solver and proof](docs/solver.md) · [Field notes](docs/field-notes.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)
