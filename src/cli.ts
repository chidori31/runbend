import { readFile, stat, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { compareMarkdown, compareReport, compareTerminal } from './compare.ts';
import { type Experiment, evaluate, suggest } from './core/experiment.ts';
import { maskNames } from './core/mask.ts';
import type { Graph } from './core/model.ts';
import { fetchRun } from './input/github.ts';
import { fileLimit, parseJSON, read } from './input/read.ts';
import sample from './input/sample.json' with { type: 'json' };
import { markdown, parseTime, report, terminal } from './report.ts';
import { seriesOutput } from './series/cli.ts';

export const usage = `Runbend — explore GitHub Actions timing

  runbend --demo [options]
  runbend <run-url | jobs.json | snapshot.json | -> [options]
  runbend --series <snapshot.json ... | - | --demo> [options]

Multiple runs
  --series             Replay one cut on 2–40 local snapshots (16 MiB total).
                       Use one --job or --step with an exact shared name.
                       Omit both to list names. Accepts arrays or single files.
                       Example: runbend --series --demo --step "Test serve"
  --explain            Include job names, slack and rounded minutes in a series (text or --json).
  --csv                Numeric rows for a series. Also supports --json or --markdown.

Scenarios
  --job NAME_OR_ID     Shorten a job. Repeat for a group.
  --step NAME          Shorten a named step across jobs or in one --job.
  --percent N          Whole percent to remove, default 50.
  --target TIME        Find a minimum total cut for 4m30s, 4:30 or 270.
  --cap N              Max percentage cut per job for --target, default 50.
  --lock NAME_OR_ID    Keep a job's duration fixed in a plan. Repeatable.
  --vs                 Compare A and B on one run. Put a scenario on each side.
                       Example: runbend --demo --step "Test serve" --vs --target 4m

Data and output
  --workflow FILE      Read local YAML to resolve job dependencies.
  --auth               Use GH_TOKEN or GITHUB_TOKEN for this GitHub URL.
  --json               Print the timing report as JSON.
  --markdown           Print a pull request summary.
  --snapshot FILE      Save reusable timing data. Contains job and step names.
  --mask-names         Replace names and IDs in all outputs for one run.
                       Drops source and notes. Check timings and dependencies.
  --html FILE          Write a self-contained, interactive report.
  --version, --help    Print the version or this help.

With no scenario on a single run, try the job with the largest projected saving.
Exit codes: 0 success, 1 input or runtime error, 2 unreachable target.
`;

function percentage(value: string | undefined): number {
  if (value === undefined) return 50;
  if (!/^(?:\d{1,2}|100)$/.test(value)) throw new Error('Expected an integer percentage from 0 to 100.');
  return Number(value);
}

function resolveJob(graph: Graph, name: string): string {
  if (graph.index.has(name)) return name;
  const matches = graph.run.jobs.filter((j) => j.name === name);
  if (!matches.length) throw new Error('No job with that name or ID. Inspect --json for exact values.');
  if (matches.length > 1) throw new Error('Multiple jobs have that name. Pass the ID from --json.');
  return matches[0].id;
}

async function local(path: string, maximum = fileLimit): Promise<string> {
  if (path === '-') {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > maximum) throw new Error('Standard input exceeds the size limit.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  const info = await stat(path);
  if (!info.isFile() || info.size > maximum)
    throw new Error('Expected a regular file within the size limit.');
  return readFile(path, 'utf8');
}

export function embed(template: string, data: unknown): string {
  const marker = '<script id="seed" type="application/json">{}</script>';
  if (!template.includes(marker)) throw new Error('Invalid viewer template.');
  const payload = JSON.stringify(data).replaceAll('<', '\\u003c');
  return template.replace(marker, () => marker.replace('{}', () => payload));
}

function parse(args: string[]) {
  return parseArgs({
    args,
    tokens: true,
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      demo: { type: 'boolean' },
      series: { type: 'boolean' },
      csv: { type: 'boolean' },
      explain: { type: 'boolean' },
      auth: { type: 'boolean' },
      workflow: { type: 'string' },
      job: { type: 'string', multiple: true },
      step: { type: 'string' },
      percent: { type: 'string' },
      target: { type: 'string' },
      cap: { type: 'string' },
      lock: { type: 'string', multiple: true },
      vs: { type: 'boolean' },
      json: { type: 'boolean' },
      markdown: { type: 'boolean' },
      html: { type: 'string' },
      snapshot: { type: 'string' },
      'mask-names': { type: 'boolean' },
    },
  });
}

type Flags = ReturnType<typeof parse>['values'];

async function multiRun({ values: v, positionals, tokens }: ReturnType<typeof parse>) {
  const allowed = new Set([
    'series',
    'demo',
    'job',
    'step',
    'percent',
    'json',
    'markdown',
    'csv',
    'explain',
  ]);
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (!allowed.has(token.name)) throw new Error(`--${token.name} is unavailable with --series.`);
    if (seen.has(token.name)) throw new Error(`Use --${token.name} only once with --series.`);
    seen.add(token.name);
  }
  if (Boolean(v.demo) === Boolean(positionals.length))
    throw new Error('Pass --demo or local snapshots with --series.');
  if ([v.json, v.markdown, v.csv].filter(Boolean).length > 1)
    throw new Error('Choose one of --json, --markdown and --csv.');
  if (v.job && v.step !== undefined) throw new Error('Use one --job or one --step with --series.');
  if (v.explain && (v.csv || v.markdown))
    throw new Error('Use --explain with terminal output or --json.');
  if (!v.job && v.step === undefined && (v.percent !== undefined || v.csv || v.markdown || v.explain))
    throw new Error('Choose --job or --step first, or omit all but --json to list shared names.');
  return seriesOutput(positionals, local, {
    explainJobs: v.explain,
    target: v.job
      ? { kind: 'job', name: v.job[0] }
      : v.step !== undefined
        ? { kind: 'step', name: v.step }
        : undefined,
    percent: percentage(v.percent),
    format: v.json ? 'json' : v.markdown ? 'markdown' : v.csv ? 'csv' : 'terminal',
  });
}

function validateScenario(v: Flags, paired: boolean) {
  if (paired && !v.job && v.step === undefined && v.target === undefined && v.percent === undefined) {
    throw new Error('Choose an experiment on each side of --vs.');
  }
  if (v.target !== undefined && (v.job || v.step !== undefined || v.percent !== undefined)) {
    throw new Error('--target cannot be combined with --job, --step or --percent.');
  }
  if (v.target === undefined && v.cap !== undefined) throw new Error('--cap requires --target.');
  if (v.target === undefined && v.lock) throw new Error('--lock requires --target.');
  if (v.step !== undefined && (v.job?.length ?? 0) > 1)
    throw new Error('A step can be scoped to one job or all jobs.');
  percentage(v.percent);
  percentage(v.cap);
  if (v.target !== undefined) parseTime(v.target);
}

function scenario(graph: Graph, v: Flags): Experiment {
  const ids = [...new Set((v.job ?? []).map((name) => resolveJob(graph, name)))];
  const percent = percentage(v.percent);
  if (v.target !== undefined)
    return {
      kind: 'target',
      deadline: parseTime(v.target),
      cap: percentage(v.cap),
      locked: [...new Set(v.lock?.map((name) => resolveJob(graph, name)))],
    };
  if (v.step !== undefined) return { kind: 'step', id: ids[0], name: v.step, percent };
  if (ids.length) return { kind: 'jobs', ids, percent };
  return suggest(graph, percent);
}

export async function cli(
  args: string[],
  version: string,
  viewer: string,
): Promise<{ code: number; output: string }> {
  const { values: v, positionals, tokens } = parse(args);
  if (v.version) return { code: 0, output: version };
  if (v.help || !args.length) return { code: 0, output: usage };
  if (v.series) return { code: 0, output: await multiRun({ values: v, positionals, tokens }) };
  if (v.csv) throw new Error('--csv requires --series.');
  if (v.explain) throw new Error('--explain requires --series.');
  if (positionals.length !== (v.demo ? 0 : 1))
    throw new Error('Pass --demo or one URL or JSON file. See --help.');
  if (v.json && v.markdown) throw new Error('Choose one of --json and --markdown.');

  // Only scenario options change sides. The input, credentials and output files
  // belong to the whole command. A literal --job=--vs is not a separator.
  const separators = tokens.filter((t) => t.kind === 'option' && t.name === 'vs');
  if (separators.length > 1) throw new Error('Use --vs only once.');
  const split = separators[0]?.index;
  if (split !== undefined) {
    for (const key of ['demo', 'workflow', 'html', 'snapshot']) {
      if (tokens.filter((t) => t.kind === 'option' && t.name === key).length > 1)
        throw new Error(`Provide --${key} only once for both experiments.`);
    }
  }
  const first = split === undefined ? undefined : parse(args.slice(0, split)).values;
  const current = split === undefined ? v : parse(args.slice(split + 1)).values;
  if (first) validateScenario(first, true);
  validateScenario(current, Boolean(first));
  if (v.demo && v.workflow) throw new Error('The demo already includes resolved dependencies.');
  if (v.workflow === '-' && positionals[0] === '-') throw new Error('Only one input can use stdin.');
  const input = positionals[0] ?? '';
  const remote = /^https?:/i.test(input);
  if (v.auth && !remote) throw new Error('--auth requires a GitHub run URL.');
  const token = v.auth ? process.env.GH_TOKEN || process.env.GITHUB_TOKEN : undefined;
  if (v.auth && !token) throw new Error('Set GH_TOKEN or GITHUB_TOKEN in the environment first.');
  const workflow = v.workflow ? await local(v.workflow, 1024 * 1024) : undefined;
  const source = v.demo
    ? read(sample)
    : remote
      ? await fetchRun(input, { token, workflow })
      : read(parseJSON(await local(input)), { workflow });
  const masked = v['mask-names'] ? maskNames(source) : undefined;
  const graph = masked?.graph ?? source;
  const select = (flags: Flags) => {
    const choice = scenario(source, flags);
    return masked ? masked.experiment(choice) : choice;
  };
  const a = first ? evaluate(graph, select(first)) : undefined;
  const experiment = select(current);
  const result = evaluate(graph, experiment);
  if (v.html) {
    const html = embed(viewer, { run: graph.run, experiment, pinned: a?.experiment });
    await writeFile(v.html, html, { flag: 'wx', mode: 0o600 });
  }
  if (v.snapshot)
    await writeFile(v.snapshot, `${JSON.stringify(graph.run, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  let output: string;
  if (v.json)
    output = JSON.stringify(a ? compareReport(graph, a, result) : report(graph, result), null, 2);
  else if (v.markdown) output = a ? compareMarkdown(graph, a, result) : markdown(graph, result);
  else output = a ? compareTerminal(graph, a, result) : terminal(graph, result);
  const unreachable = a?.plan?.feasible === false || result.plan?.feasible === false;
  return { code: unreachable ? 2 : 0, output };
}
