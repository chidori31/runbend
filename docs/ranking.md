# Which CI change should I try first?

[Open the ranking](https://chidori31.github.io/runbend/rank/) · [По-русски](https://chidori31.github.io/runbend/rank/ru/) · [简体中文](https://chidori31.github.io/runbend/rank/zh/)

The built-in [Vite sample](series/) needs no API calls. Start at 50%. **Most often** puts `Test serve` first. The model predicts a shorter finish in all 11 runs, with a median saving of 40 seconds. **Largest median** puts the macOS test job first. The median rises to 52 seconds and two runs gain nothing. Pick a row to inspect the individual estimates.

## Try Runbend's own builds

Choose **Fill with a sample link**, then **Compare runs**. The sample starts at [CI #21](https://github.com/chidori31/runbend/actions/runs/52854067007). For another project, paste a public GitHub Actions run URL that passed on its first attempt without a rerun.

Here is what we saw on 30 December 2026. Each experiment halves one complete job. All times are seconds.

| Run | Observed | Saved by shortening `Publish viewer` | Saved by shortening macOS tests |
| --- | ---: | ---: | ---: |
| [#13](https://github.com/chidori31/runbend/actions/runs/52609141706/attempts/1) | 346 | 4 | 12 |
| [#17](https://github.com/chidori31/runbend/actions/runs/52844853122/attempts/1) | 58 | 5 | 0 |
| [#19](https://github.com/chidori31/runbend/actions/runs/52848910711/attempts/1) | 347 | 5 | 7 |
| [#20](https://github.com/chidori31/runbend/actions/runs/52850348045/attempts/1) | 348 | 5 | 12 |
| [#21](https://github.com/chidori31/runbend/actions/runs/52854067007/attempts/1) | 81 | 4 | 0 |
| **Median** | **346** | **5** | **7** |

In #21, macOS finished at 33s. The browser test finished at 64s. Publication began at 72s and took 9s. Halving macOS removes 14 seconds of work while the browser still controls the start of publication. Halving publication removes 4 whole seconds and moves the finish from 81s to 77s.

A faster deployment may do little for a team that only waits on tests. Check whether the end of the workflow corresponds to your actual feedback loop. Runs #13, #19 and #20 have large start gaps. The replay holds them fixed. Investigate runner availability separately.

## Check the calculation offline

Use **All snapshots ↓ JSON**. The download includes job and step names, timings, dependency links and public attempt URLs. Open it in the [series viewer](https://chidori31.github.io/runbend/series/#start) or use the [standalone CLI](https://github.com/chidori31/runbend/releases/download/v0.4.0/runbend.mjs) with Node.js 22.18+.

```sh
node runbend.mjs --series runbend-runs.json --job "Publish viewer" --explain
node runbend.mjs --series runbend-runs.json --job "Tests on macos-latest with Node 26" --explain
```

**Selected change ↓ CSV** contains numeric results in the same order, including public run numbers. The local CLI numbers rows by their position. Use the JSON file to preserve the sample if a run is later deleted or rerun.

To re-rank the sample offline, [download the current series viewer](series/#rank-changes-offline). Import `runbend-runs.json` and choose **Compare changes** at 50%. In the five builds above, **Most runs improved** puts `Publish viewer` first. Under **Jobs only**, switching to **Largest median saved** puts macOS first. Either median includes all five builds.

**Chart ↓ PNG** shows the projected saving for each run. Except for the built-in Vite example, it omits repository, job and step names. Timings and the type of change remain visible. Review the image before sharing.

## Selection rules

1. Only a submitted public link starts the lookup. The browser reads the [run metadata and workflow history](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow) directly from GitHub with credentials omitted. It requests one page of up to 20 successful runs created up to and including the linked run, using the same workflow ID and event. Pushes must match the branch. Pull requests may span branches.
2. Keep the linked run and inspect up to five earlier successful first attempts by descending run number. Each [jobs request](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt) is pinned to attempt 1. Read the workflow definition at that run's reported head SHA. No checkout or log access is needed.
3. Require a fully matched dependency model, unique timed job names and the same dependency edges by name. Stop at five matching runs. Show at least two in ascending order. In the example, #15, #16 and #18 had reruns. This is a sample of successful first attempts. It does not measure reliability, failures or retries.
4. Compare the same job or exact step name in every run. Step times are summed per job before cuts are rounded down to whole seconds. A row is one independent change. Results do not add together. Count a win only when the workflow ends earlier. Keep zeros in the median. A tie uses the other ranking metric first, then the minimum saving.
5. The browser makes up to 20 sequential requests. Five small runs typically need 12. GitHub [limits anonymous access](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). A usage limit, oversized data or an incomplete baseline can prevent comparison. The [local viewer](https://chidori31.github.io/runbend/series/) supports selecting one target across 2–40 snapshots. See the [CLI guide for private projects](cli.md#private-projects).

Matching job names and dependencies cannot prove that machines, workload or cache state were the same. Check the linked attempts. These estimates do not measure implementation effort or actual savings.
