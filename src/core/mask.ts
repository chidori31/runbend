import type { Experiment } from './experiment.ts';
import { compile, type Graph } from './model.ts';

function alias(map: Map<string, string>, name: string, label: string) {
  const value = map.get(name) ?? `${label} ${map.size + 1}`;
  map.set(name, value);
  return value;
}

/** Assign names within one run. Never carry arbitrary source fields into a copy. */
export function maskNames(source: Graph) {
  const run = source.run;
  // Dependencies may point to jobs later in the input.
  const ids = new Map(run.jobs.map((job, i) => [job.id, `j${i + 1}`]));
  const names = new Map<string, string>();
  const steps = new Map<string, string>();
  const id = (value: string) => {
    const mapped = ids.get(value);
    if (!mapped) throw new Error('Selected job is missing from this run.');
    return mapped;
  };
  const graph = compile({
    format: 'runbend/v1',
    title: 'Masked run',
    masked: true,
    model: run.model,
    skipped: run.skipped,
    notes: [
      'Names apply only to this run. Original notes are excluded. Review visible timings and dependencies before sharing.',
    ],
    jobs: run.jobs.map((job) => ({
      id: id(job.id),
      name: alias(names, job.name, 'Job'),
      start: job.start,
      duration: job.duration,
      needs: job.needs.map(id),
      steps: job.steps.map((step) => ({
        name: alias(steps, step.name, 'Step'),
        duration: step.duration,
      })),
    })),
  });

  function experiment(e: Experiment): Experiment {
    switch (e.kind) {
      case 'jobs':
        return { kind: 'jobs', ids: e.ids.map(id), percent: e.percent };
      case 'target':
        return { kind: 'target', deadline: e.deadline, cap: e.cap, locked: e.locked?.map(id) };
      case 'step': {
        const name = steps.get(e.name);
        if (!name) throw new Error('No timed step with that name.');
        return { kind: 'step', name, id: e.id === undefined ? undefined : id(e.id), percent: e.percent };
      }
    }
  }

  return { graph, experiment };
}
