/** A small, portable description of one completed attempt. Times are integer seconds. */
export interface Step {
  name: string;
  duration: number;
}

export interface Job {
  id: string;
  name: string;
  start: number;
  duration: number;
  needs: string[];
  steps: Step[];
}

export interface Run {
  format: 'runbend/v1';
  title: string;
  source?: string;
  /** Numbered labels only have meaning within this snapshot. */
  masked?: true;
  model: 'needs' | 'fixed' | 'partial' | 'manual';
  notes: string[];
  skipped: number;
  jobs: Job[];
}

export interface Vertex {
  job: Job;
  /** Indices into graph.nodes, all strictly earlier in topological order. */
  parents: number[];
  /** Seconds from the last parent finishing to this job starting. */
  gap: number;
}

export interface Graph {
  run: Run;
  nodes: Vertex[];
  index: Map<string, number>;
  baseline: number;
  work: number;
}

export const limits = { jobs: 1000, edges: 50000, steps: 30000, span: 86400 * 90 };

export function seconds(value: unknown, limit = limits.span): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= limit;
}

/** Kahn ordering, with observed start time as a stable tie breaker. */
export function compile(run: Run): Graph {
  if (!run.jobs.length || run.jobs.length > limits.jobs) {
    throw new Error(`Expected 1–${limits.jobs} timed jobs in one run.`);
  }
  const byId = new Map<string, Job>();
  const children = new Map<string, Job[]>();
  const waiting = new Map<string, number>();
  let baseline = 0;
  let work = 0;
  let edges = 0;
  let steps = 0;
  for (const job of run.jobs) {
    if (!job.id || byId.has(job.id)) throw new Error('Missing or duplicate job ID.');
    if (!seconds(job.start) || !seconds(job.duration) || !seconds(job.start + job.duration)) {
      throw new Error('Invalid job time. Use whole seconds within a 90-day window.');
    }
    let stepSum = 0;
    for (const step of job.steps) {
      if (!seconds(step.duration)) throw new Error('Invalid step duration.');
      stepSum += step.duration;
    }
    if (stepSum > job.duration) throw new Error('Step time exceeds the job duration.');
    byId.set(job.id, job);
    children.set(job.id, []);
    waiting.set(job.id, job.needs.length);
    baseline = Math.max(baseline, job.start + job.duration);
    work += job.duration;
    edges += job.needs.length;
    steps += job.steps.length;
  }
  if (edges > limits.edges || steps > limits.steps) throw new Error('Too many dependencies or steps.');
  if (baseline === 0) throw new Error('This run has no measurable elapsed time.');
  for (const job of run.jobs) {
    if (new Set(job.needs).size !== job.needs.length) throw new Error('Duplicate job dependency.');
    for (const id of job.needs) {
      const next = children.get(id);
      if (!next) throw new Error('A dependency refers to a missing job.');
      next.push(job);
    }
  }
  const ready = run.jobs.filter((j) => !j.needs.length).sort((a, b) => a.start - b.start);
  const nodes: Vertex[] = [];
  const index = new Map<string, number>();
  for (let cursor = 0; cursor < ready.length; cursor++) {
    const job = ready[cursor];
    const parents = job.needs.map((id) => index.get(id) as number);
    let latest = 0;
    for (const p of parents) {
      const parent = nodes[p].job;
      latest = Math.max(latest, parent.start + parent.duration);
    }
    if (latest > job.start) throw new Error('A job starts before its dependency finishes.');
    index.set(job.id, nodes.length);
    nodes.push({ job, parents, gap: job.start - latest });
    for (const child of children.get(job.id) ?? []) {
      const left = (waiting.get(child.id) as number) - 1;
      waiting.set(child.id, left);
      if (left === 0) ready.push(child);
    }
  }
  if (nodes.length !== run.jobs.length) throw new Error('Cycle in job dependencies.');
  return { run, nodes, index, baseline, work };
}
