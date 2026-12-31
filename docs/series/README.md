# Would the next Vite runs save 158 seconds?

[Interactive notebook](https://chidori31.github.io/runbend/series/) · [По-русски](https://chidori31.github.io/runbend/series/ru/) · [简体中文](https://chidori31.github.io/runbend/series/zh/) · [Eleven snapshots](vite.json) · [All 26 candidate runs](window.json)

On [Vite CI #34830](https://github.com/vitejs/vite/actions/runs/52150544006/attempts/1), cutting the macOS job duration by half would have moved the finish from 6:16 to 3:38. We replayed that change against the next comparable runs. The largest estimated saving was 146 seconds. Two runs saved nothing.

[**Check the same choices on the next 13 runs →**](later.md) Median savings of 47 seconds for the macOS job and 39 for the shared step. [Switch between both windows](https://chidori31.github.io/runbend/series/#chart-34863-step-50) without changing the percentage.

## Selection

We used [Vite's CI workflow](https://github.com/vitejs/vite/actions/workflows/ci.yml), workflow ID 6990137. The window starts one second after the [reference](../../src/input/sample.json) was created and ends at 00:00 UTC on 29 December 2026. All 26 pull request runs from #34831 through #34856 are accounted for. The reference stays outside all summary statistics.

```sh
gh api 'repos/vitejs/vite/actions/workflows/6990137/runs?event=pull_request&created=2026-12-27T18:12:43Z..2026-12-29T00:00:00Z&per_page=100' \
  --jq '.workflow_runs | sort_by(.run_number)[] | [.run_number,.id,.run_attempt,.conclusion]'
```

[window.json](window.json) contains the run number, run ID, attempt, conclusion and inclusion flag in that order. The recorded conclusions reflect the collection date. Later reruns may change the live summary.

- 13 failed runs and 1 cancellation were excluded. We wanted complete, successful builds with the same set of jobs.
- A successful [#34833](https://github.com/vitejs/vite/actions/runs/52213983185/attempts/1) had only three timed jobs. All six matrix jobs were absent, so it cannot answer the question.
- The other 11 runs all had nine timed jobs and the same dependency edges by name as the reference. Each was on its first attempt. All retained the observed delays and the final gate.

Only timing metadata and the workflow definition for each reported revision were read. The dataset contains the normalized snapshots. No Vite code ran in this experiment.

## Results in seconds

| Attempt | Observed | Halve macOS | Halve Windows | Halve Test serve in all six jobs |
| --- | ---: | ---: | ---: | ---: |
| [#34831](https://github.com/vitejs/vite/actions/runs/52191039601/attempts/1) | 274 | 28 | 0 | 39 |
| [#34832](https://github.com/vitejs/vite/actions/runs/52207339566/attempts/1) | 275 | 20 | 0 | 40 |
| [#34834](https://github.com/vitejs/vite/actions/runs/52217501517/attempts/1) | 340 | 102 | 0 | 40 |
| [#34836](https://github.com/vitejs/vite/actions/runs/52224183050/attempts/1) | 310 | 106 | 0 | 42 |
| [#34839](https://github.com/vitejs/vite/actions/runs/52247132186/attempts/1) | 313 | 52 | 0 | 41 |
| [#34840](https://github.com/vitejs/vite/actions/runs/52250114404/attempts/1) | 270 | 0 | 24 | 31 |
| [#34842](https://github.com/vitejs/vite/actions/runs/52304785528/attempts/1) | 275 | 0 | 3 | 35 |
| [#34844](https://github.com/vitejs/vite/actions/runs/52316401455/attempts/1) | 238 | 40 | 0 | 33 |
| [#34849](https://github.com/vitejs/vite/actions/runs/52382684423/attempts/1) | 368 | 146 | 0 | 46 |
| [#34850](https://github.com/vitejs/vite/actions/runs/52388415166/attempts/1) | 344 | 86 | 0 | 44 |
| [#34851](https://github.com/vitejs/vite/actions/runs/52394261249/attempts/1) | 320 | 99 | 0 | 42 |
| **Median** | **310** | **52** | **0** | **40** |

The last three columns are reductions in elapsed time, relative to each row's observed finish. Runbend rounds each job's cut down to whole seconds. A step target sums exact matches within each job before rounding. `Test serve (bundled dev)` is a different step. The macOS job in the reference spent 102 seconds on `Test serve` and 94 seconds on its bundled counterpart.

**Example from [#34840](https://github.com/vitejs/vite/actions/runs/52250114404/attempts/1).** macOS finished at 239 seconds, Windows at 263. The gate finished 7 seconds later. Shortening macOS alone leaves that 270-second finish unchanged. Cutting only Windows in half gives back 24 seconds. Cutting the exact `Test serve` step in all six jobs gives back 31 seconds.

Optimizing one complete job and optimizing the same step across six machines require different engineering work. The numbers are estimates of latency, with no inference about effort, feasibility, cost or Vite's future runs. These are eleven observations from a short window and may include related changes. Treat this sample as a case study of a single workflow.

## Why 105 seconds of work can save zero time

Open the [critical jobs and runner minutes for #34840](https://chidori31.github.io/runbend/series/#work). Use the right arrow next to the run number to reach [#34842](https://chidori31.github.io/runbend/series/#work-34842-mac-50). Both projections halve the duration of the entire macOS job, rounding its cut down to whole seconds.

| Vite run | macOS duration | macOS finish | Windows finish | CI finish | Summed runner minutes |
| --- | ---: | ---: | ---: | ---: | ---: |
| [#34840](https://github.com/vitejs/vite/actions/runs/52250114404/attempts/1) | 210 → 105 s | 239 → 134 s | 263 s | 270 s | 23 → 21 |
| [#34842](https://github.com/vitejs/vite/actions/runs/52304785528/attempts/1) | 239 → 120 s | 260 → 141 s | 263 s | 275 s | 24 → 22 |

**Who holds up the merge?** In these two runs Windows reached the final check 24 and 3 seconds after macOS. A longer Windows job would delay CI by the same amount. Its **slack** is zero. In [#34831](https://chidori31.github.io/runbend/series/#work-34831-mac-50) macOS has zero slack before the change, then Windows takes over. Several jobs can have zero slack together. Speeding up just one side of a tie may achieve nothing. The timings alone cannot tell us whether cache misses caused a slow job.

**How many minutes change?** For each job, round its duration up to whole minutes before and after the edit, then add each column. A zero-duration job contributes zero. Ignore start offsets and dependency waits. In #34840 only macOS changes. It goes from four minutes to two. The other eight jobs together contribute 19 minutes in both cases. Rounding the 105-second difference happens to give two minutes here, but cutting a 59-second job by 30 seconds would save zero whole minutes.

**How should different machines count?** Choose **Weight saved minutes**. Each job saving whole minutes starts at one unit per minute. Try 2.5 on macOS to see 5 units saved, then 0 to see none. Weights belong to a single run in this tab. The Vite link includes only the built-in run number, preset and percentage. Weights stay out of links, CSV and PNG. Opening a new dataset clears them.

This is a usage model. Runbend has no information about your bill, included usage, runner SKU or actual provider time. GitHub [rounds up per job](https://docs.github.com/en/billing/reference/actions-runner-pricing). [Standard hosted runners are free in public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). No monetary savings are claimed for Vite. [CLI and JSON](../cli.md#explain-runner-minutes-and-slack)

## Reproduce

From the repository root, install the locked dependencies as described in [Contributing](../../CONTRIBUTING.md). The first command checks the sample offline, including an independent formula at every integer percentage for the three published experiments. The remaining commands let you replay one original observation locally, then compare it to GitHub while the attempt is available.

```sh
node --test test/vite-series.test.ts
npm run build
node --input-type=module -e "import fs from 'node:fs'; console.log(JSON.stringify(JSON.parse(fs.readFileSync('docs/series/vite.json','utf8'))[5]))" | node dist/runbend.mjs - --step "Test serve"
node dist/runbend.mjs https://github.com/vitejs/vite/actions/runs/52250114404/attempts/1 --step "Test serve"
```

## Bring your own runs

### In a browser

Open the [import guide](https://chidori31.github.io/runbend/series/#start) and choose **Save example JSON**. Use **Choose files** to open `vite-pair.json` on the same page. This one file contains runs #34831 and #34832. Set **Job or step** to the exact step `Test serve` and keep the reduction at 50%. The two savings estimates are 39 and 40 seconds. The median is 39.5 seconds.

For your own data, [load a run](https://chidori31.github.io/runbend/) and use **Export → Timing snapshot**. Save each run under a different name. Repeat for another completed run of the same workflow, then choose the files together in the import guide. A timing snapshot contains the original data. Applied cuts and pinned comparisons stay in the viewer.

### In a terminal

If you downloaded the practice pair, try `node runbend.mjs --series vite-pair.json --step "Test serve"` offline with the [single-file CLI](https://github.com/chidori31/runbend/releases/latest/download/runbend.mjs). Both paths use the same timings and round the cut down per job.

Export two or more completed attempts with the [CLI](../cli.md). Use a new destination for each file.

```sh
node runbend.mjs https://github.com/vitejs/vite/actions/runs/52191039601/attempts/1 --snapshot first.json
node runbend.mjs https://github.com/vitejs/vite/actions/runs/52207339566/attempts/1 --snapshot next.json
node runbend.mjs --series first.json next.json --step "Test serve" --markdown
```

These two runs would save 39 and 40 seconds respectively. The two-run median is 39.5 seconds. For the entire sample, use `node runbend.mjs --series --demo --step "Test serve"`. The CLI includes the snapshots and works offline. [More CLI examples](../cli.md#compare-several-attempts).

Choose **Open snapshots** in the [notebook](https://chidori31.github.io/runbend/series/). Select 2–40 snapshots together, up to 16 MiB in total. Individual `runbend/v1` files and arrays of snapshots work. Input order is preserved. Use runs from the same workflow and compare the dependency models. A job name must occur exactly once in every run. Step names must appear in all runs and may match several jobs. No missing run is silently counted as zero.

The notebook processes files in memory. It never fetches a source URL from an imported snapshot. Reloading the page clears the imported data. The CSV contains numbers only, with one-based row positions for matching your files. For the demo, the run number is included too. Your snapshots can contain sensitive job names. Keep them private.

### Rank changes offline

Open the [import guide](https://chidori31.github.io/runbend/series/#start) while connected. Choose **Download this viewer for offline use**. For a practice file, click **Save example JSON**. The HTML contains the public Vite example only. Open the downloaded page in your browser, then load your snapshots. The single HTML file uses the language you downloaded. Links to other languages and documentation need a connection.

1. Pick a percentage. Choose **Compare changes** to evaluate every shared name with the same cut. For a large matrix the page may ask you to use fewer snapshots or inspect one change at a time.
2. Compare jobs and steps together or separately. **Most runs improved** sorts by the number of earlier finishes. **Largest median saved** sorts by the median across all runs, including zeros. Ties use the other measure, then the minimum saving. Each row is an independent estimate.
3. Pick one row. The main chart updates and keeps the selected run. Check the critical jobs and runner minutes, then export a CSV or chart.

The local viewer keeps every run you chose. It warns if job names or dependency edges differ across runs, if names are ambiguous or if any model lacks fully matched `needs`. A shared label can cover different work. Check the inputs before drawing conclusions. See [how the public search selects runs](../ranking.md#selection-rules).

The page download includes changes made since the v0.4.0 release. The archive attached to v0.4.0 compares one target at a time.
