# Would the same pick hold up on later Vite runs?

[Compare the two windows](https://chidori31.github.io/runbend/series/#chart-34863-step-50) · [13 timing snapshots](vite-later.json) · [All 23 candidates](window-later.json) · [First 11 runs](README.md)

**What counts as a good change?** On the first 11 Vite runs, halving the macOS job had the highest median saving of three experiments. Halving the exact `Test serve` step in six jobs helped most often. We kept both choices, the Windows comparison and the 50% cut, then replayed them on a separate window. Each column includes zeroes.

| One change at a time | First 11, median | Faster | Next 13, median | Faster | Next 13, range |
| --- | ---: | ---: | ---: | ---: | ---: |
| Entire macOS job | 52s | 9/11 | 47s | 10/13 | 0–164s |
| Entire Windows job | 0s | 2/11 | 0s | 3/13 | 0–50s |
| `Test serve` in six jobs | 40s | 11/11 | 39s | 13/13 | 33–48s |

The distinction carried over. **13/13** means the shared step would shorten every run, even the ones waiting for Windows. Compare the two projections head to head and the macOS cut saves more time on seven runs, the step on five. They tie at 41 seconds on [#34869](https://github.com/vitejs/vite/actions/runs/52662754347/attempts/1).

These are estimates on recorded CI schedules. We did not change Vite or measure a real speedup. Halving an entire job and halving a step on six machines can take very different amounts of engineering work.

## When Linux sets the finish

[Inspect #34863](https://chidori31.github.io/runbend/series/#work-34863-mac-50) · [Public attempt](https://github.com/vitejs/vite/actions/runs/52562302592/attempts/1)

The macOS job starts 29 seconds in and takes 228 seconds. Halving it brings the finish from 257 to 143. Windows finishes at 195. Stopping there would overstate the improvement by four seconds.

| Branch | Recorded finish | After the macOS cut |
| --- | ---: | ---: |
| macOS, Node 26 | 257s | 143s |
| Windows, Node 26 | 195s | 195s |
| Ubuntu, Node 20 | 199s | **199s** |
| Ubuntu, Node 22 | 188s | 188s |
| Ubuntu, Node 24 | 166s | 166s |
| Ubuntu, Node 26 | 175s | 175s |

Ubuntu on Node 20 becomes the last test job. The wait and final gate add 10 seconds in either case. Lint finishes earlier. The projected finish is **199 + 10 = 209 seconds**, down from 267. The job loses 114 seconds of work. The workflow saves 58.

## Reproduce the comparison

Download [the v0.4.0 CLI](https://github.com/chidori31/runbend/releases/download/v0.4.0/runbend.mjs) and [the new JSON file](https://chidori31.github.io/runbend/series/vite-later.json) to one directory. Use Node.js 22.18 or newer. These commands run offline.

```sh
node runbend.mjs --series vite-later.json --job "Build&Test: node-26, macos-latest" --explain
node runbend.mjs --series vite-later.json --job "Build&Test: node-26, windows-latest"
node runbend.mjs --series vite-later.json --step "Test serve" --csv
```

Replace `vite-later.json` with `--demo` for the first 11. In the browser, choose a job or step and a percentage. Switch between **First 11 runs** and **Next 13 runs**. A step missing from any run in the other set disables that switch until you choose a shared target. Imported files are kept separate from both samples.

## Which runs qualified?

The [original window](README.md#selection) ended at 00:00:00 UTC on 29 December 2026. We selected all pull request runs from the very next second through 23:59:59 UTC on 30 December in Vite CI workflow 6990137. The two samples never overlap. The original demonstration [#34830](https://github.com/vitejs/vite/actions/runs/52150544006/attempts/1) appears in neither.

```sh
gh api 'repos/vitejs/vite/actions/workflows/6990137/runs?event=pull_request&created=2026-12-29T00:00:01Z..2026-12-30T23:59:59Z&per_page=100' \
  --jq '.workflow_runs | sort_by(.run_number)[] | [.run_number,.id,.run_attempt,.conclusion]'
```

Of 23 runs from #34857 to #34879, nine failed and one succeeded on its third attempt. We kept all 13 first-attempt successes. Each matched the original nine timed jobs and dependency edges by name. [The manifest](window-later.json) records the run number, ID, attempt, conclusion and inclusion flag as of 31 December 2026 UTC. Later reruns can change a live summary.

We read public job and step timings and the workflow definition at each reported revision. No Vite code ran. Each row represents one run. Cuts round down to whole seconds within a job. Initial starts and gaps after dependencies stay fixed, including the final gate. `Test serve (bundled dev)` is a separate step. Related pull requests can share conditions, and different queues, caches or retries can change the outcome. This small, independent study has no affiliation with Vite.

## How many seconds would each run save?

| Attempt | Observed duration | macOS | Windows | Test serve |
| --- | ---: | ---: | ---: | ---: |
| [#34858](https://github.com/vitejs/vite/actions/runs/52501753824/attempts/1) | 290 | 0 | 15 | 34 |
| [#34860](https://github.com/vitejs/vite/actions/runs/52544719095/attempts/1) | 270 | 0 | 11 | 33 |
| [#34863](https://github.com/vitejs/vite/actions/runs/52562302592/attempts/1) | 267 | 58 | 0 | 35 |
| [#34864](https://github.com/vitejs/vite/actions/runs/52625145720/attempts/1) | 330 | 140 | 0 | 42 |
| [#34865](https://github.com/vitejs/vite/actions/runs/52631783739/attempts/1) | 402 | 164 | 0 | 48 |
| [#34866](https://github.com/vitejs/vite/actions/runs/52633446683/attempts/1) | 257 | 68 | 0 | 34 |
| [#34869](https://github.com/vitejs/vite/actions/runs/52662754347/attempts/1) | 307 | 41 | 0 | 41 |
| [#34870](https://github.com/vitejs/vite/actions/runs/52679571973/attempts/1) | 318 | 115 | 0 | 46 |
| [#34871](https://github.com/vitejs/vite/actions/runs/52680350157/attempts/1) | 272 | 0 | 50 | 33 |
| [#34873](https://github.com/vitejs/vite/actions/runs/52715965971/attempts/1) | 318 | 47 | 0 | 42 |
| [#34876](https://github.com/vitejs/vite/actions/runs/52751937184/attempts/1) | 292 | 8 | 0 | 39 |
| [#34877](https://github.com/vitejs/vite/actions/runs/52811275222/attempts/1) | 310 | 5 | 0 | 37 |
| [#34879](https://github.com/vitejs/vite/actions/runs/52853089734/attempts/1) | 295 | 72 | 0 | 44 |

All values are in seconds. [The regression tests](../../test/vite-series.test.ts) compare the workflow finish with a separate six-branch calculation for every integer percentage from 0 to 100 in both windows.
