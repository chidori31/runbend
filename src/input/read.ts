import { compile, type Graph, type Job, limits, type Run, type Step, seconds } from '../core/model.ts';
import { reference, runURL } from './url.ts';
import { linkJobs } from './workflow.ts';

type Row = Record<string, unknown>;

export function object(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected a JSON object.');
  return value as Row;
}

function array(value: unknown, max = limits.steps): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw new Error(`Expected a list of up to ${max} entries.`);
  return value;
}

function label(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048)
    throw new Error('Missing or excessively long name.');
  // Control characters and direction overrides have no place in terminal output.
  const text = value.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim();
  if (!text) throw new Error('Empty name.');
  return text;
}

function id(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === 'string' && /^[a-z0-9._-]{1,80}$/i.test(value)) return value;
  throw new Error('Missing or invalid job ID.');
}

function time(value: unknown): number {
  if (!seconds(value)) throw new Error('Invalid duration or offset in snapshot.');
  return value;
}

function snapshot(root: Row): Graph {
  const { model } = root;
  if (model !== 'needs' && model !== 'fixed' && model !== 'partial' && model !== 'manual') {
    throw new Error('Unrecognized dependency model.');
  }
  const jobs: Job[] = array(root.jobs, limits.jobs).map((raw) => {
    const j = object(raw);
    return {
      id: id(j.id),
      name: label(j.name),
      start: time(j.start),
      duration: time(j.duration),
      needs: array(j.needs ?? [], limits.jobs).map(id),
      steps: array(j.steps ?? []).map((item) => {
        const s = object(item);
        return { name: label(s.name), duration: time(s.duration) };
      }),
    };
  });
  const result: Run = {
    format: 'runbend/v1',
    title: label(root.title),
    model,
    jobs,
    skipped: time(root.skipped ?? 0),
    notes: array(root.notes ?? [], 100).map(label),
  };
  if (root.source) result.source = runURL(reference(label(root.source)));
  if (root.masked === true) result.masked = true;
  return compile(result);
}

function epoch(value: unknown): number {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
  ) {
    return Number.NaN;
  }
  return Math.floor(Date.parse(value) / 1000);
}
function begins(row: Row) {
  return epoch(row.started_at ?? row.startedAt);
}
function ends(row: Row) {
  return epoch(row.completed_at ?? row.completedAt);
}

function readSteps(job: Row, recorded: unknown[], stats: { omitted: number }): Step[] {
  const start = begins(job);
  const end = ends(job);
  const spans: { start: number; end: number; name: string }[] = [];
  for (const raw of recorded) {
    const s = object(raw);
    if (s.conclusion === 'skipped') continue;
    const a = begins(s);
    const b = ends(s);
    if (a === b) continue;
    if (!(a >= start && b <= end && a < b)) {
      stats.omitted++;
      continue;
    }
    spans.push({ start: a, end: b, name: label(s.name) });
  }
  // A concurrent step's own duration need not equal its effect on job time.
  // Exclude both sides of any overlap from step-level experiments.
  spans.sort((a, b) => a.start - b.start);
  const steps: Step[] = [];
  let latest = start;
  for (const [i, s] of spans.entries()) {
    if (s.start < latest || (i + 1 < spans.length && s.end > spans[i + 1].start)) stats.omitted++;
    else steps.push({ name: s.name, duration: s.end - s.start });
    latest = Math.max(latest, s.end);
  }
  return steps;
}

/** Accept GitHub REST jobs, paginated gh api --slurp output or gh run view --json jobs. */
function rows(input: unknown): Row[] {
  const parts = Array.isArray(input) ? input : [input];
  const objects = array(parts, limits.jobs).map(object);
  if (!objects.some((part) => Array.isArray(part.jobs))) {
    if (Array.isArray(input)) return objects;
    throw new Error('Expected an Actions jobs response, a list of jobs, or a runbend/v1 snapshot.');
  }
  const all = objects.flatMap((p) => array(p.jobs, limits.jobs).map(object));
  for (const page of objects) {
    if (page.total_count !== undefined && page.total_count !== all.length) {
      throw new Error('Incomplete jobs response. Include all pages with gh api --paginate --slurp.');
    }
  }
  if (all.length > limits.jobs)
    throw new Error(`Runs with more than ${limits.jobs} jobs are not supported.`);
  return all;
}

export interface ImportOptions {
  workflow?: string;
  source?: string;
  meta?: Row;
  note?: string;
}

export function read(input: unknown, options: ImportOptions = {}): Graph {
  const root = Array.isArray(input) ? {} : object(input);
  if (root.format === 'runbend/v1') return snapshot(root);
  if (root.format !== undefined) throw new Error('Unsupported snapshot version.');
  const all = rows(input);
  const meta = options.meta ?? root;
  const notes: string[] = [];
  if (options.note) notes.push(options.note);
  for (const field of ['run_id', 'run_attempt']) {
    const values = new Set(all.map((j) => j[field]).filter((v) => v !== undefined));
    if (values.size > 1)
      throw new Error('Mixed workflow runs or attempts. Export one attempt at a time.');
  }
  const jobs = all.filter((j) => j.conclusion !== 'skipped');
  if (!jobs.length) throw new Error('No timed jobs found. Choose a completed run with active jobs.');
  if (
    jobs.some((j) => (j.status !== undefined && j.status !== 'completed') || !(ends(j) >= begins(j)))
  ) {
    throw new Error('An active job is unfinished or has invalid timestamps. Choose a completed run.');
  }
  const first = Math.min(...jobs.map(begins));
  let origin = epoch(meta.run_started_at ?? meta.startedAt);
  if (!Number.isFinite(origin) || origin > first) {
    notes.push('No usable attempt start. Timing begins with the first active job.');
    origin = first;
  }
  if (Number(meta.run_attempt ?? jobs[0].run_attempt) > 1) {
    notes.push(
      'Reruns can omit jobs or reuse earlier results. Elapsed time can include idle time between attempts.',
    );
  }
  if (jobs.some((j) => j.conclusion && j.conclusion !== 'success')) {
    notes.push('This attempt includes unsuccessful jobs. Early exits can change the schedule.');
  }
  const stats = { omitted: 0 };
  const cancellations = new Set<string>();
  let waited = 0;
  const timed = jobs
    .map((j): Job => {
      const key = id(j.id ?? j.databaseId);
      const start = begins(j) - origin;
      const duration = ends(j) - begins(j);
      const recorded = array(j.steps ?? []);
      // GitHub can timestamp a cancelled job that never acquired a runner.
      // gh run view omits runner fields, so keep any recorded step as evidence.
      if (j.conclusion === 'cancelled' && !j.runner_id && !j.runner_name && recorded.length === 0) {
        cancellations.add(key);
        waited += duration;
        return {
          id: key,
          name: label(j.name),
          start: start + duration,
          duration: 0,
          needs: [],
          steps: [],
        };
      }
      return {
        id: key,
        name: label(j.name),
        start,
        duration,
        needs: [],
        steps: readSteps(j, recorded, stats),
      };
    })
    .sort((a, b) => a.start - b.start);
  if (stats.omitted)
    notes.push(
      `${stats.omitted} step interval(s) overlap, fall outside a job or lack usable timing. Excluded from step cuts.`,
    );
  const linked = linkJobs(timed, options.workflow);
  if (cancellations.size) {
    // Hold the cancellation instant fixed, including when a parent gets faster.
    // Downstream jobs can still depend on this zero-work milestone.
    for (const job of linked.jobs) {
      if (cancellations.has(job.id)) job.needs = [];
    }
    if (linked.model === 'needs') linked.model = 'partial';
    notes.push(
      `${cancellations.size} cancelled job(s) with no recorded runner or steps. ${waited}s of recorded intervals held fixed, including overlaps. Check runner availability.`,
    );
  }
  const data: Run = {
    format: 'runbend/v1',
    title: label(meta.name ?? meta.workflowName ?? jobs[0].workflow_name ?? 'Imported run'),
    model: linked.model,
    notes: [...linked.notes, ...notes],
    skipped: all.length - jobs.length,
    jobs: linked.jobs,
  };
  if (options.source) data.source = runURL(reference(options.source));
  return compile(data);
}

export const fileLimit = 16 * 1024 * 1024;

export function parseJSON(text: string): unknown {
  if (text.length > fileLimit) throw new Error('JSON exceeds the 16 MiB limit.');
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Invalid JSON. Supply one jobs response, an array of pages or a Runbend snapshot.');
  }
}
