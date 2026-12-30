# Timing snapshot v1

A snapshot describes one observed schedule. Author one by hand, or export it from the viewer or CLI. The example below is also available as [a JSON file](../examples/fork.json).

```json
{
  "format": "runbend/v1",
  "title": "Parallel tests",
  "model": "manual",
  "jobs": [
    { "id": "build", "name": "Build", "start": 2, "duration": 30 },
    { "id": "web", "name": "Web", "start": 34, "duration": 60, "needs": ["build"] },
    { "id": "api", "name": "API", "start": 34, "duration": 60, "needs": ["build"] },
    { "id": "ship", "name": "Package", "start": 96, "duration": 10, "needs": ["web", "api"] }
  ]
}
```

The run ends at 106 seconds. Cutting Web alone saves zero elapsed seconds. Cutting Build by 10 seconds saves all 10. Run `node dist/runbend.mjs examples/fork.json --target 1:36` to try the solver.

## Compare a repeated step across parallel jobs

The invented [repeated-step snapshot](../examples/repeated-step.json) has Build first, then Web (80 seconds) and API (90 seconds) in parallel, then Package after both. The original finish is 110 seconds. API is the slower branch. Web has two steps named Install (12 and 8 seconds); API has one (4 seconds).

```sh
node dist/runbend.mjs examples/repeated-step.json --job Web --vs --step Install
```

Both scenarios use the default 50% cut:

| Scenario | Job time saved (`workSaved`) | Elapsed time saved (`saved`) |
| --- | ---: | ---: |
| A: shorten Web | 40 s | 0 s |
| B: shorten all Install steps | 12 s | 2 s |

A cuts Web to 40 seconds, but API and the finish are unchanged. B aggregates the two Web Install steps (20 seconds), cutting 10 seconds there and 2 seconds on API. API remains the slower branch at 88 seconds and the run ends at 108 seconds. Add `--json` to inspect both savings numerically.

## Fields

- `format` must be `runbend/v1`. Use a short `title`. An optional `source` must be a GitHub Actions run URL.
- `model` is `manual` for explicit dependencies. Exported graphs use `needs` for workflow matches, `partial` for incomplete inference or `fixed` for independent starts. The actual links are the `needs` arrays.
- `jobs` is an array of 1–1,000 jobs, in any order. Each has a unique `id`, a nonempty `name`, and whole nonnegative seconds for `start` and `duration`. Zero duration is allowed if the overall run has positive length.
- IDs use letters, numbers, underscores, dots or dashes, up to 80 characters. Numeric IDs must be safe nonnegative integers. Display names can repeat.
- `needs` lists parent IDs. Parents must finish by the stated start. Omitted `needs` means the start is fixed. Cycles, unknown parents and duplicate edges are rejected.
- Optional `steps` is an array of objects like `{"name":"Compile","duration":12}`. Use non-overlapping durations totaling at most the job duration. Duplicate step names are aggregated within the same job.
- Optional `skipped` counts excluded jobs. Optional `notes` is an array of short strings.
- Runbend writes `"masked": true` when labels are numbered for one run only. The series viewer and CLI reject these snapshots because equal numbers can refer to unrelated jobs. The flag is metadata. Setting it by hand leaves every name intact.
- Times must fit in a 90-day window. Runbend accepts at most 50,000 edges and 30,000 steps. The viewer file limits are 16 MiB for JSON and 1 MiB for workflow YAML.

A run exported by the CLI contains no logs, raw YAML or token fields. Names and the run URL can reveal private details. You can [replace names when exporting](cli.md#share-one-run-without-names). Check the timings and dependencies too. For a public issue, use a small invented example whenever possible.

[Back to Runbend](../README.md)
