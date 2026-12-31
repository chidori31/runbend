# Command line

The [single-file CLI](https://github.com/chidori31/runbend/releases/latest/download/runbend.mjs) needs Node.js 22.18 or later. It bundles the HTML viewer and YAML parser. There is nothing to install alongside the file.

```sh
node runbend.mjs --demo
node runbend.mjs --demo --percent 75 --html report.html
node runbend.mjs --demo --target 4:00 --lock "Get changed files" --json
```

You can also install a specific release tarball in a project. The example pins [v0.4.0](https://github.com/chidori31/runbend/releases/tag/v0.4.0), which includes `--explain` and `--mask-names`.

```sh
npm install --save-dev https://github.com/chidori31/runbend/releases/download/v0.4.0/runbend-0.4.0.tgz
npx runbend --demo
```

## Load one completed attempt

```sh
node runbend.mjs https://github.com/vitejs/vite/actions/runs/52150544006 --snapshot vite.json
node runbend.mjs vite.json --step "Test serve" --percent 50 --markdown
```

A URL with `/attempts/2` selects attempt 2. A plain run URL uses the latest attempt when requested. A job link selects its containing run. A rerun can omit jobs or include jobs with timestamps from an earlier attempt. In that case the measured span can include idle time between attempts. Compare full attempts when testing changes.

The CLI requests run metadata, all pages of that attempt's jobs and the workflow file at the reported head SHA. It never requests logs. The hosted viewer makes the same requests anonymously. Only `https://github.com` run URLs are supported.

## Compare several attempts

Start with [11 comparable Vite runs](series/) included in the CLI. This works offline.

```sh
node runbend.mjs --series --demo --job "Build&Test: node-26, macos-latest"
node runbend.mjs --series --demo --step "Test serve" --markdown
```

The first command estimates a median saving of 52 seconds across 11 runs, with two unchanged finishes. The second estimates 31–46 seconds saved per run, with a median of 40. The larger median and the most consistent result come from different changes.

### Explain runner minutes and slack

```sh
node runbend.mjs --series --demo --job "Build&Test: node-26, macos-latest" --explain
node runbend.mjs --series --demo --step "Test serve" --explain --json
```

`--explain` includes **other job names** in the output. Review it before sharing. Text lists all jobs with zero slack before and after the change, including ties, then shows the duration, rounded minutes and slack for shortened jobs. Numbers in brackets identify jobs within one run. A later finish for a job with zero slack would delay CI.

For [Vite #34840](https://chidori31.github.io/runbend/series/#work), the first command shows the same 4:30 finish with 105 seconds less work and 23 → 21 job minutes. [Work through both zero-gain runs](series/#why-105-seconds-of-work-can-save-zero-time).

`--explain --json` returns `runbend/explain-v1`. Each row keeps the existing series measurements and adds `minutesBefore`, `minutesAfter` and `jobs`. Job entries use a one-based `number` in topological order, `name`, original duration `seconds`, `cut`, `finishBefore`, `finishAfter`, `slackBefore`, `slackAfter`, `minutesBefore` and `minutesAfter`. Finishes are offsets from the run start. All times except the two minute fields are in seconds. The minute fields round each job duration up separately, excluding waits.

To apply your own weights, multiply each job's `minutesBefore - minutesAfter` by its units per minute and sum those products. Use your own runner data. Runbend does not infer a rate from the job name. The interactive [weight calculator](https://chidori31.github.io/runbend/series/#work) uses one unit by default. See [GitHub's billing rules](https://docs.github.com/en/billing/concepts/product-billing/github-actions).

The flag requires `--series` and a single `--job` or `--step`. Omit it for Markdown, CSV or the original `runbend/series-v1` JSON.

### Try your own runs

Save comparable completed attempts from the same workflow under different filenames. Check for changes to the job matrix, runner types and dependency model. The series command reads only local snapshots. It never follows the URLs inside them.

```sh
node runbend.mjs "$FIRST_RUN_URL" --snapshot first.json
node runbend.mjs "$NEXT_RUN_URL" --snapshot next.json
node runbend.mjs --series first.json next.json
```

The last command lists exact, case-sensitive names shared by all runs. Replace `Install` below with a step from your list.

```sh
node runbend.mjs --series first.json next.json --step "Install" --percent 25
node runbend.mjs --series first.json next.json --step "Install" --percent 25 --csv > cuts.csv
```

- Supply 2–40 `runbend/v1` snapshots, up to 16 MiB combined. A file can contain one snapshot or a JSON array. Use `-` once to read a UTF-8 document from stdin. Files and array entries keep their order. A repeated GitHub attempt with the same explicit attempt URL is rejected. Check for duplicates yourself when no attempt number is available.
- Choose one `--job` by name, unique within every run, or one `--step` across all jobs. A missing target is an error. When a step occurs several times in one job, the cut is rounded down once on the combined time. The default cut is 50%.
- Each run contributes one saving, including zero. For an even count the median averages the middle two values. **Jobs** counts matching jobs. **Work cut** sums the seconds removed across jobs. **Saved** measures how much earlier the entire run would finish.
- `--json` without a target prints `runbend/targets-v1`. With a target and no `--explain` it prints `runbend/series-v1` with the selected name, percentage, summary and per-run timings in seconds. `low`, `median` and `high` describe time saved. `improved` counts strictly earlier finishes.
- `--markdown` includes the selected name. `--csv` contains numeric measurements and one-based row positions. Only the built-in demo includes public run numbers. Even unnamed timings may be sensitive.

For a chart, open the same files together in the [series viewer](https://chidori31.github.io/runbend/series/) or the [offline download](https://github.com/chidori31/runbend/releases/latest/download/runbend-series.zip). The viewer uses the same calculation and CSV format.

## When a cancelled job never got a runner

[One Runbend attempt](https://github.com/chidori31/runbend/actions/runs/52544963177/attempts/1) lists **902 seconds** between the macOS job's start and cancellation. The [runner annotation](https://github.com/chidori31/runbend/actions/runs/52544963177/job/162572162547) says no runner acquired it. Windows and the browser ran for 26 seconds each, Linux for 11. That leaves **63 seconds of work** across the three jobs and **15:02** on the clock.

Replay the [trimmed jobs response](../examples/cancelled-before-start.json) from a checkout. Only the cancelled job retains its runner and step fields.

```sh
node dist/runbend.mjs examples/cancelled-before-start.json --job 162572162547 --percent 50
node dist/runbend.mjs examples/cancelled-before-start.json --target 10m --cap 100 --json
```

The first command saves zero seconds. The second exits with code 2 because the earliest modeled finish remains 902 seconds. Investigate runner availability before tuning tests.

On raw imports, a cancelled job with no recorded runner ID, name or steps becomes a fixed point at cancellation. It contributes zero work. Earlier jobs cannot move that point, and later jobs can still depend on it. Waits can overlap. An export that omits runner and step details may be ambiguous. Prefer the full REST response. A recorded runner or step keeps the original interval.

Existing snapshots carry the model used at export. For an older snapshot containing such a cancellation, import the original attempt again with v0.3.0 or later.

## Private projects

Use `--auth` to opt in to `GH_TOKEN` or `GITHUB_TOKEN`, in that order. The CLI ignores both by default. Give the token Actions read and Contents read access only to the project you want to inspect. Never pass a token in the URL or command arguments.

If you already use GitHub CLI, export one attempt and work offline. In the example below, set `REPO` to `owner/name` and `RUN_ID` to a numeric run ID. Replace `1` with the desired attempt.

```sh
gh api --paginate --slurp "repos/$REPO/actions/runs/$RUN_ID/attempts/1/jobs?per_page=100" > jobs.json
node runbend.mjs jobs.json --workflow .github/workflows/ci.yml --html report.html
```

On PowerShell, use the same commands with `$REPO` and `$RUN_ID` set in your shell. Save JSON as UTF-8. Use the workflow definition for the same revision. For raw jobs without a run start, the clock starts with the first timed job. A snapshot from `--snapshot` retains the initial delay.

Raw API data can include runner labels, repository details and names. A saved snapshot omits most API metadata but still contains job names, step names and the source URL when known. Review files before sharing. The viewer can open the same files at **Load run → Local file**.

## Share one run without names

Try a comparison on the bundled example. The command works offline.

```sh
node runbend.mjs --demo --step "Test serve" --vs --target 4m --mask-names --snapshot timings.json --html comparison.html
node runbend.mjs timings.json --step "Step 16" --vs --target 4m
```

Both print the same estimates. A finishes at **5:25** and B at **4:00**. In the first command, use the original names or IDs on both sides of `--vs`. In this snapshot the repeated step becomes `Step 16`. The HTML stores both scenarios. The JSON contains the underlying run so you can try other cuts.

`--mask-names` applies to terminal, Markdown and JSON reports as well as both files. It replaces the title, numbers job IDs, job names and step names, and drops the run URL and original notes. Equal names share a number. Jobs with identical labels still have distinct IDs. Dependencies, offsets, durations, skipped counts and model type remain. Check the original notes locally for any limitations.

In the viewer choose **Export → Preview without names**, inspect the timeline, then use **Copy report** or **Export**. The preview has no share link. **Back to original** discards edits made in the preview. The exported copy has no way back to your original. Use the viewer's own download buttons.

Treat the result as project data. The timing pattern can identify a workflow. Check what you are allowed to share, including filenames and any shell history, before sending a file. For a public issue about a private workflow, prefer a small [invented example](snapshot.md). Use original snapshots locally for `--series`. Numbering starts over in every run.

## Experiments

| Option | Meaning |
| --- | --- |
| `--demo` | Use the bundled Vite timings. Works offline. |
| `--job NAME_OR_ID` | Shorten one job. Repeat for a group. Pass IDs to disambiguate duplicate labels. |
| `--step NAME` | Shorten all exact matches across the run. With one `--job`, limit this to that job. |
| `--percent N` | Remove N percent of each selection, rounded down per job. Default 50. |
| `--target TIME` | Minimize the total job seconds removed. Accepts whole seconds, `4m30s`, `4:30` or `1:02:03`. |
| `--cap N` | Limit the percentage removed from any eligible job in target mode. Default 50. |
| `--lock NAME_OR_ID` | Keep a job's duration fixed in target mode. Repeat as needed. Its start may move. |
| `--workflow FILE` | Supply workflow YAML with raw jobs or override the file fetched for a URL. Snapshots already include links. |
| `--auth` | Use a token from the environment for this URL only. |

Use whole percentages from 0 to 100. Without a selection, Runbend ranks jobs by the elapsed saving from shortening them individually. Ties favor the larger job cut. A zero-saving suggestion can indicate parallel critical paths. Try several jobs together or a target.

### How a locked job can start earlier

Run these commands from the repository root after `npm run build`:

```sh
node dist/runbend.mjs examples/fork.json --target 1:36 --lock Web --lock API --lock Package --json
node dist/runbend.mjs examples/fork.json --target 1:30 --lock Web --lock API --lock Package --json
```

The example takes 1:46 (106 seconds). Reaching 1:36 saves 10 seconds, all from Build, the only unlocked job. Build finishes at second 22 instead of 32. Web still waits two seconds for its start, so its `observedStart` of 34 becomes a `projectedStart` of 24. Web runs for the full 60 seconds with `cut` equal to 0.

The default 50% cap lets Build lose at most 15 of its 30 seconds. That puts the earliest finish at 106 − 15 = 91 seconds (1:31). The second command asks for one second more than the plan can save, so it reports `target.earliest` of 91 and exits with code 2.

## Compare two changes

Put `--vs` between two experiments. A and B run independently against one attempt. Selection, percentages, locks and caps apply only to their own side. Input, authentication and output files are shared. Specify the source once.

```sh
node runbend.mjs --demo --job 161260266313 --vs --job 161260266265 --markdown
node runbend.mjs --demo --step "Test serve" --vs --target 4m --html review.html
node runbend.mjs --demo --job 161260266265 --percent 50 --vs --job 161260266265 --percent 75 --json
```

In the [first comparison](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50), A halves Windows and still finishes at 6:16. B halves macOS and finishes at 3:38. The [second comparison](https://chidori31.github.io/runbend/#demo=vite&target=240&cap=50&a_step=Test+serve&a_cut=50) opens offline with A pinned and B editable. The third cuts an additional 88 job seconds on macOS with no additional saving in elapsed time.

With `--vs --json` (and an experiment on each side), the output format is `runbend/comparison-v1`. Fields `a` and `b` each contain a complete `runbend/report-v1`. Each delta is **B minus A**, measured in seconds. For the first comparison, `delta` is `{"projected":-158,"saved":158,"workSaved":79}`. A negative `projected` value means B finishes earlier. If either target is unreachable, the command prints both results and exits with code `2`.

## Single-run outputs

| Option | Result |
| --- | --- |
| `--json` | Print `runbend/report-v1` or, with `--vs`, `runbend/comparison-v1`. Times are integer seconds. Each job has a projected start, finish, cut and slack. |
| `--markdown` | Print a PR summary. Up to 30 changed rows are shown. |
| `--snapshot FILE` | Write the [reusable original graph](snapshot.md), without the experiment. |
| `--mask-names` | Replace labels and IDs across all outputs of one run, including both sides of `--vs`. |
| `--html FILE` | Save the current experiment and, for comparisons, its pinned alternative in an interactive standalone viewer. |

Choose at most one print format. Output files use exclusive creation, so a previous report is left intact. Use `-` to read a UTF-8 JSON document from standard input. JSON report output and an input snapshot have different purposes.

Exit codes are `0` for success, `1` for invalid input or runtime failure, and `2` for an unreachable target. In the last case, the projection shows all eligible jobs at the cap, and `target.minimumCut` is `null`.

[Back to Runbend](../README.md)
