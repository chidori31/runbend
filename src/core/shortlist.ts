import type { Graph } from './model.ts';
import { type Summary, series, sharedTargets, type Target } from './series.ts';

export interface RankedTarget extends Summary {
  target: Target;
}

export type Order = 'wins' | 'median';

/** A different run ID or matrix order is fine. A renamed or rewired job changes the sample. */
export function topology(graph: Graph): string | undefined {
  if (graph.run.model !== 'needs') return;
  const labels = graph.nodes.map(({ job }) => job.name);
  if (new Set(labels).size !== labels.length) return;
  // Store each label once. Repeating long matrix names on every edge can dwarf the graph.
  const sorted = labels.slice().sort();
  const order = new Map(sorted.map((label, i) => [label, i]));
  const rows = sorted.map(() => [] as number[]);
  for (const { job, parents } of graph.nodes) {
    rows[order.get(job.name) as number] = parents
      .map((p) => order.get(labels[p]) as number)
      .sort((a, b) => a - b);
  }
  return JSON.stringify([sorted, rows]);
}

export class WideSeries extends Error {}

/** Evaluate complete alternatives. Never sum independently achievable savings. */
export function rankSeries(graphs: Graph[], percent: number) {
  if (graphs.length < 2) throw new Error('Choose at least two runs.');
  const targets = sharedTargets(graphs);
  // A full sweep scans each graph once per target. Keep large matrices in the single-target viewer.
  const scan = graphs.reduce(
    (total, graph) =>
      graph.nodes.reduce((n, node) => n + 1 + node.job.steps.length + node.parents.length, total),
    0,
  );
  if (scan * targets.length > 5_000_000) throw new WideSeries();
  return targets.map((target) => ({ target, ...series(graphs, target, percent) }));
}

export function byImpact(results: RankedTarget[], order: Order) {
  return results.slice().sort((a, b) => {
    const median = b.median - a.median;
    const wins = b.improved - a.improved;
    return (order === 'wins' ? wins || median : median || wins) || b.low - a.low;
  });
}
