import type { Graph } from './model.ts';
import { fraction, replay, stepCuts } from './replay.ts';

export interface Target {
  kind: 'job' | 'step';
  name: string;
}

export interface Measurement {
  baseline: number;
  elapsed: number;
  workSaved: number;
  saved: number;
  affectedJobs: number;
}

export interface Summary {
  rows: Measurement[];
  median: number;
  low: number;
  high: number;
  improved: number;
}

/** Job IDs change between attempts. A job name must identify exactly one job per run. */
function names(graph: Graph) {
  const jobs = new Set<string>();
  const ambiguous = new Set<string>();
  const steps = new Set<string>();
  for (const { job } of graph.nodes) {
    if (jobs.has(job.name)) ambiguous.add(job.name);
    jobs.add(job.name);
    for (const step of job.steps) steps.add(step.name);
  }
  for (const name of ambiguous) jobs.delete(name);
  return { job: jobs, step: steps };
}

export function sharedTargets(graphs: Graph[]): Target[] {
  const sets = graphs.map(names);
  if (!sets.length) return [];
  return (['job', 'step'] as const).flatMap((kind) =>
    [...sets[0][kind]]
      .filter((name) => sets.every((set) => set[kind].has(name)))
      .map((name) => ({ kind, name })),
  );
}

export function targetCuts(graph: Graph, target: Target, percent: number) {
  if (target.kind === 'job') {
    const matches = graph.nodes.filter(({ job }) => job.name === target.name);
    if (matches.length !== 1) throw new Error('Expected one job with this exact name in every run.');
    const { job } = matches[0];
    return new Map([[job.id, fraction(job.duration, percent)]]);
  }
  return stepCuts(graph, target.name, percent);
}

export function measure(graph: Graph, target: Target, percent: number): Measurement {
  const cuts = targetCuts(graph, target, percent);
  const { elapsed, workSaved, saved } = replay(graph, cuts);
  return { baseline: graph.baseline, elapsed, workSaved, saved, affectedJobs: cuts.size };
}

/** One vote per run, including zero savings. Never pool timings before replay. */
export function series(graphs: Graph[], target: Target, percent: number): Summary {
  if (graphs.length < 2) throw new Error('Choose at least two runs.');
  const rows = graphs.map((graph) => measure(graph, target, percent));
  const values = rows.map((row) => row.saved).sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return {
    rows,
    median: values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2,
    low: values[0],
    high: values[values.length - 1],
    improved: values.filter((v) => v > 0).length,
  };
}
