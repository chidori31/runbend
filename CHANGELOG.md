# Changelog

## 0.4.0

- See [why 105 seconds of work can save zero time](https://chidori31.github.io/runbend/series/#work). Compare the jobs with zero slack and rounded runner minutes before and after each change. Set your own weights in the browser or inspect all jobs with [`--series --explain`](docs/cli.md#explain-runner-minutes-and-slack). Existing exports stay unchanged.
- Inspect a [copy without names](docs/cli.md#share-one-run-without-names) in **Export → Preview without names**, or pass `--mask-names` to the CLI. Keep both experiments, locks, repeated steps, timings and dependencies. Review the result before sharing. Numbered labels only apply to one run.
- Use `mask-names: 'true'` in the GitHub Action to replace names and omit the original link and notes from the summary. Numeric outputs stay the same.
- Reach every row of a long target plan using Tab and End. Plans that already fit have no extra tab stop.
- Try a [repeated step on two parallel jobs](docs/snapshot.md#compare-a-repeated-step-across-parallel-jobs). Thanks to [Hiue259](https://github.com/chidori31/runbend/pull/3) for the example and regression test.
- Use the embedded icon on both series pages to avoid a blocked favicon request in Firefox. Thanks to [ame-ml-ai](https://github.com/chidori31/runbend/pull/5).
- Skip the suggestion to raise a 100% limit when a target is out of reach. Thanks to [Debykyl88](https://github.com/chidori31/runbend/pull/7).

## 0.3.0

- Replay one job or step change on 2–40 snapshots. The [series viewer](https://chidori31.github.io/runbend/series/) and `--series` CLI show how often the change helps, the median saving including zeros and the range across runs.
- Try 11 subsequent Vite runs offline with `node runbend.mjs --series --demo --step "Test serve"`. Omit the step to list the exact job and step names shared by all runs.
- Export the same numeric CSV from the viewer and CLI. The viewer also exports a chart. The CLI supports Markdown, `runbend/series-v1` JSON and a `runbend/targets-v1` list. Single-run and paired report formats are unchanged.
- Count [a cancellation with no recorded runner or steps](docs/cli.md#when-a-cancelled-job-never-got-a-runner) as a fixed wait when importing GitHub jobs. This keeps all 902 seconds of a real runner delay on the clock and avoids recommending a cut to work that never ran.
- Match the accessible names of timeline buttons to their visible job labels. The original job names remain in the tooltips.
- Open the multi-run viewer from either import tab. The [Simplified Chinese guide](README.zh-CN.md) reproduces the Vite timings, and the start page links to a worked example with JavaScript disabled.

## 0.2.0

- Pin one result, change a job, step or target and compare the two projections for the same attempt. Swap the results to edit either choice.
- Share both scenarios in one link, Markdown table, PNG or offline HTML file. Local imports stay link-free.
- Use `--vs` in the CLI for side-by-side output or `runbend/comparison-v1` JSON with signed time differences. Single-experiment JSON is unchanged.
- Explore the [Vite case study](https://chidori31.github.io/runbend/98-seconds/) in English or Russian.

## 0.1.0

- Replay a GitHub Actions attempt in the browser or CLI using recorded job times and matched workflow dependencies.
- Compare job and repeated-step changes, including tied critical paths.
- Plan for a target finish with a per-job limit and fixed jobs.
- Share links to public scenarios, interactive HTML, PNG, Markdown and reusable JSON snapshots.
- Generate a read-only timing summary from a completed workflow using the packaged GitHub Action.
