# GitHub Action

Runbend writes an estimate to **the report workflow’s own job summary** after CI completes. It needs no package install, build, checkout of the analyzed revision, logs, PR comments or write token.

[Compare a 52s finish with a 50s plan](#why-two-smaller-cuts-win) using a real run and the offline CLI.

## Add a report after CI

Put the report on your default branch. The example pins the [v0.4.0 release](https://github.com/chidori31/runbend/releases/tag/v0.4.0) by its full commit SHA.

Save this as `.github/workflows/runbend.yml` and replace `CI` with the exact `name` of the workflow to analyze.

```yaml
name: Runbend report
on:
  workflow_run:
    workflows: [CI]
    types: [completed]

permissions:
  actions: read
  contents: read

jobs:
  estimate:
    if: github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: chidori31/runbend@516a54dc3577586678ecb310414d581aa16475b5 # v0.4.0
        with:
          run-id: ${{ github.event.workflow_run.id }}
          attempt: ${{ github.event.workflow_run.run_attempt }}
          target: 4m30s
          # Optional. Omit the run link, job names and original notes from this summary.
          # mask-names: 'true'
          percent: '50'
```

Omit `target` to try the best individual job at the requested percentage. With a target, `percent` is the maximum reduction allowed per job. If it is out of reach, the summary shows the earliest modeled finish and the step completes successfully. Input and API errors fail the step.

The trigger can access a privileged context. Keep the report job read-only. Do not fetch or execute code or artifacts from an untrusted pull request. Pin the action to the full commit SHA of a reviewed release for controlled environments. See [GitHub's workflow_run guidance](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run) and [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use).

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `run-id` | Triggering workflow run ID | Numeric ID of a completed run in this repository. Required outside `workflow_run`. |
| `attempt` | Latest | Pass the event's attempt to avoid a race with reruns. |
| `token` | `github.token` | Used only for GitHub API requests to the current repository. |
| `target` | Empty | Elapsed time goal in seconds, `m:ss` or `4m30s` format. |
| `percent` | 50 | Whole percent from 0 to 100. |
| `mask-names` | `false` | With v0.4.0 or later, pass `'true'` to replace job names and IDs, omit the run URL and drop original notes in the summary. |

## Outputs

`observed`, `projected`, `saved` and `work-saved` are whole seconds. `model` is `needs`, `partial` or `fixed`. `feasible` is `true`, `false` or `n/a`. A downstream check can use these outputs without parsing Markdown. By default the report also links to the original run.

With `mask-names: 'true'` the job summary uses labels like `Job 1`. Outputs stay identical. Timings can identify the workflow. Review the original run for warnings before relying on the estimate. The setting affects only Runbend's summary. GitHub still shows the repository, workflow and logs.

To try the Action on demand in this repository, use the [manual workflow](../.github/workflows/report.yml). The committed [action bundle](../action/index.mjs) is compiled from [TypeScript](../src/action.ts) and checked for drift in CI.

## Why two smaller cuts win

On [this CI attempt](https://github.com/chidori31/runbend/actions/runs/52603942257/attempts/1), `Offline browser` finished at 51s. The publish job waited another 8s, then ran for 9s. The observed finish was **68s**.

| What changes | Job seconds removed | Estimated finish | Elapsed saving |
| --- | ---: | ---: | ---: |
| Cut `Offline browser` by 50% | 19s | 52s | 16s |
| Set a 50s target with a 50% cap | 16s from browser + 2s from publish | 50s | 18s |

The 39s browser job loses 19 whole seconds in the first plan. It finishes at 32s, but Ubuntu runs until 35s. Add the same 8s gap and 9s publish job to get **52s**.

In the [v0.3.0 Action run](https://github.com/chidori31/runbend/actions/runs/52608347512), the planner brought the browser finish to 35s, level with Ubuntu. Cutting publish to 7s gives **35 + 8 + 7 = 50s**. The report returned `observed=68`, `projected=50` and `saved=18`. These are estimates with the recorded delays held fixed.

The [v0.4.0 report workflow](https://github.com/chidori31/runbend/actions/runs/52848946443) repeated this calculation with `mask-names: 'true'`. The **Check published numeric outputs** step recorded the same three values. To reproduce them locally, save the snapshot below and run `node runbend.mjs action-report.json --target 50s --mask-names --markdown`.

[Compare both plans in the viewer](https://chidori31.github.io/runbend/#run=chidori31/runbend/52603942257/1&target=50&cap=50&a_job=162776730011&a_cut=50) while GitHub retains the attempt. To replay it offline, save [action-report.json](https://raw.githubusercontent.com/chidori31/runbend/main/examples/action-report.json) and the [v0.3.0 CLI](https://github.com/chidori31/runbend/releases/download/v0.3.0/runbend.mjs) in one directory. Run this with Node.js 22.18+.

```sh
node runbend.mjs action-report.json --job "Offline browser" --percent 50 --vs --target 50s
```

## What happened on Runbend's first build?

Our [first CI run](https://github.com/chidori31/runbend/actions/runs/52174922958) took 647 seconds. The macOS job started 605 seconds into the run and ran for 21 seconds. The [Action report](https://github.com/chidori31/runbend/actions/runs/52176219049) and CLI both estimated **637 seconds** after cutting that job by 50%. The 605-second delay stays in the model. In this case, investigate runner availability before tuning the tests.

[Replay the same public attempt](https://chidori31.github.io/runbend/#run=chidori31/runbend/52174922958/1&job=161338536758&cut=50) while GitHub retains it, or use the CLI.

```sh
node runbend.mjs https://github.com/chidori31/runbend/actions/runs/52174922958/attempts/1 --job 161338536758 --percent 50
```

[Back to Runbend](../README.md)
