import { type Experiment, evaluate, type Result, suggest } from '../core/experiment.ts';
import { maskNames } from '../core/mask.ts';
import type { Graph, Job } from '../core/model.ts';
import { type Projection, rank, replay, stepCuts } from '../core/replay.ts';
import { read } from '../input/read.ts';
import sample from '../input/sample.json' with { type: 'json' };

export function example(experiment?: Experiment, pinned?: Experiment) {
  return new Session(read(sample), 'demo', experiment, pinned);
}

export type Origin = 'demo' | 'public' | 'local';

export class Session {
  readonly graph: Graph;
  readonly origin: Origin;
  readonly base: Projection;
  readonly order: number[];
  readonly suggestions: ReturnType<typeof rank>;
  readonly groups: { name: string; count: number; cut: number; saved: number }[];
  selected: string;
  ids: string[];
  step?: string;
  allSteps = false;
  percent = 50;
  deadline: number;
  cap = 50;
  locked: string[] = [];
  mode: 'experiment' | 'target' = 'experiment';
  critical = false;
  search = '';
  result: Result;
  pinned?: Result;

  constructor(graph: Graph, origin: Origin = 'local', experiment?: Experiment, pinned?: Experiment) {
    this.graph = graph;
    this.origin = origin;
    this.order = graph.nodes
      .map((_, i) => i)
      .sort((a, b) => graph.nodes[a].job.start - graph.nodes[b].job.start);
    this.base = replay(graph);
    this.suggestions = rank(graph);
    this.groups = stepIdeas(graph);
    const best = this.suggestions[0].job.id;
    this.deadline = origin === 'demo' ? 240 : Math.max(1, Math.floor(graph.baseline * 0.8));
    this.selected = best;
    this.ids = [best];
    const current = experiment ?? { kind: 'jobs', ids: [best], percent: 50 };
    this.result = evaluate(graph, current);
    if (pinned) this.pinned = evaluate(graph, pinned);
    if (current.kind === 'target') {
      this.mode = 'target';
      this.deadline = current.deadline;
      this.cap = current.cap;
      this.locked = current.locked ?? [];
    } else {
      this.percent = current.percent;
      if (current.kind === 'jobs') {
        this.ids = [...current.ids];
        this.selected = current.ids[0];
      } else {
        this.step = current.name;
        this.allSteps = !current.id;
        this.selected =
          current.id ??
          this.suggestions.find((s) => s.job.steps.some((step) => step.name === current.name))?.job.id ??
          best;
        this.ids = [this.selected];
      }
    }
  }

  get job(): Job {
    return this.graph.nodes[this.graph.index.get(this.selected) as number].job;
  }

  get choices() {
    const totals = new Map<string, number>();
    for (const step of this.job.steps)
      totals.set(step.name, (totals.get(step.name) ?? 0) + step.duration);
    return [...totals].sort((a, b) => b[1] - a[1]);
  }

  update() {
    let experiment: Experiment;
    if (this.mode === 'target')
      experiment = { kind: 'target', deadline: this.deadline, cap: this.cap, locked: this.locked };
    else if (this.step)
      experiment = {
        kind: 'step',
        name: this.step,
        id: this.allSteps ? undefined : this.selected,
        percent: this.percent,
      };
    else experiment = { kind: 'jobs', ids: this.ids, percent: this.percent };
    this.result = evaluate(this.graph, experiment);
  }

  select(id: string, add = false) {
    if (add && !this.step && this.mode === 'experiment') {
      if (this.ids.includes(id) && this.ids.length > 1)
        this.ids = this.ids.filter((value) => value !== id);
      else if (!this.ids.includes(id)) this.ids = [...this.ids, id];
    } else this.ids = [id];
    this.selected = this.ids.includes(id) ? id : this.ids[0];
    this.mode = 'experiment';
    this.step = undefined;
    this.allSteps = false;
    this.update();
  }

  chooseStep(name: string) {
    const graph = this.graph;
    const representative = this.suggestions.find((row) => row.job.steps.some((s) => s.name === name));
    if (!representative) return;
    this.selected = representative.job.id;
    this.ids = [this.selected];
    this.mode = 'experiment';
    this.step = name;
    this.allSteps = true;
    this.percent = 50;
    this.result = evaluate(graph, { kind: 'step', name, percent: 50 });
  }

  pin() {
    // Keep an independent snapshot even when the editor modifies a selection.
    this.pinned = structuredClone(this.result);
  }

  unpin() {
    this.pinned = undefined;
  }

  swap(): Session {
    if (!this.pinned) return this;
    return new Session(this.graph, this.origin, this.pinned.experiment, this.result.experiment);
  }

  reset() {
    return new Session(this.graph, this.origin, suggest(this.graph));
  }

  masked(): Session {
    const copy = maskNames(this.graph);
    return new Session(
      copy.graph,
      'local',
      copy.experiment(this.result.experiment),
      this.pinned && copy.experiment(this.pinned.experiment),
    );
  }
}

/** Limit suggestions to the 30 largest repeated step names before replay. */
function stepIdeas(graph: Graph) {
  const sums = new Map<string, { name: string; count: number; work: number }>();
  for (const { job } of graph.nodes) {
    const seen = new Set<string>();
    for (const step of job.steps) {
      const row = sums.get(step.name) ?? { name: step.name, count: 0, work: 0 };
      if (!seen.has(step.name)) row.count++;
      seen.add(step.name);
      row.work += step.duration;
      sums.set(step.name, row);
    }
  }
  return [...sums.values()]
    .filter((s) => s.count > 1)
    .sort((a, b) => b.work - a.work)
    .slice(0, 30)
    .map(({ name, count }) => {
      const p = replay(graph, stepCuts(graph, name, 50));
      return { name, count, cut: p.workSaved, saved: p.saved };
    })
    .filter((row) => row.cut > 0)
    .sort((a, b) => b.saved - a.saved || b.cut - a.cut);
}
