import type { Graph } from '../core/model.ts';
import { topology } from '../core/shortlist.ts';
import { fetchAttempt, githubText } from './github.ts';
import { fileLimit, object, parseJSON } from './read.ts';
import { reference } from './url.ts';

export const requestLimit = 20;
type Failure = 'url' | 'first' | 'missing' | 'limit' | 'model' | 'insufficient' | 'github';

export class HistoryError extends Error {
  readonly code: Failure;
  constructor(code: Failure) {
    super(code);
    this.code = code;
  }
}

interface Settings {
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  progress?: (requests: number) => void;
}

type Row = Record<string, unknown>;
const positive = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0;
const success = (row: Row) =>
  row.run_attempt === 1 && row.status === 'completed' && row.conclusion === 'success';

export function publicRun(url: string) {
  let ref: ReturnType<typeof reference>;
  try {
    ref = reference(url);
  } catch {
    throw new HistoryError('url');
  }
  if (ref.attempt && ref.attempt !== 1) throw new HistoryError('first');
  return ref;
}

function previous(seed: Row, rows: unknown[]) {
  const candidates = new Map<number, Row>();
  for (const raw of rows) {
    const row = object(raw);
    if (
      !positive(row.id) ||
      !positive(row.run_number) ||
      row.id === seed.id ||
      row.run_number >= Number(seed.run_number) ||
      row.event !== seed.event ||
      row.workflow_id !== seed.workflow_id ||
      !success(row) ||
      (seed.event === 'push' && row.head_branch !== seed.head_branch) ||
      typeof row.created_at !== 'string' ||
      row.created_at > String(seed.created_at)
    )
      continue;
    candidates.set(row.id, row);
  }
  return [...candidates.values()]
    .sort((a, b) => Number(b.run_number) - Number(a.run_number))
    .slice(0, 5);
}

/** One bounded, anonymous search. No logs, credentials, background requests or retries. */
export async function collect(url: string, { fetcher = fetch, signal, progress }: Settings = {}) {
  const ref = publicRun(url);
  const root = `${ref.repo}/actions`;
  let count = 0;
  let stopped: HistoryError | undefined;
  const check = () => {
    signal?.throwIfAborted();
    if (stopped) throw stopped;
  };
  const options = {
    signal,
    fetcher: async (input: RequestInfo | URL, init?: RequestInit) => {
      check();
      if (count >= requestLimit) {
        stopped = new HistoryError('limit');
        throw stopped;
      }
      count++;
      progress?.(count);
      const response = await fetcher(input, init);
      if (response.status === 403 || response.status === 429) stopped = new HistoryError('limit');
      if (response.status === 404 && count === 1) stopped = new HistoryError('missing');
      return response;
    },
  };
  try {
    const seed = object(parseJSON(await githubText(`${root}/runs/${ref.id}`, options)));
    if (!success(seed)) throw new HistoryError('first');
    const { id, workflow_id, run_number, event, created_at, head_branch } = seed;
    if (
      !positive(id) ||
      String(id) !== ref.id ||
      !positive(workflow_id) ||
      !positive(run_number) ||
      typeof event !== 'string' ||
      !/^[a-z_]{1,80}$/.test(event) ||
      typeof created_at !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(created_at)
    )
      throw new HistoryError('github');
    const query = new URLSearchParams({
      event,
      status: 'success',
      created: `<=${created_at}`,
      per_page: '20',
      exclude_pull_requests: 'true',
    });
    if (event === 'push') {
      if (typeof head_branch !== 'string' || !head_branch || head_branch.length > 1024)
        throw new HistoryError('github');
      query.set('branch', head_branch);
    }
    const list = object(
      parseJSON(await githubText(`${root}/workflows/${workflow_id}/runs?${query}`, options)),
    );
    const rows = list.workflow_runs;
    if (!Array.isArray(rows) || rows.length > 20) throw new HistoryError('github');
    const candidates = previous(seed, rows);
    if (!candidates.length) throw new HistoryError('insufficient');
    const graphs: Graph[] = [];
    const numbers: number[] = [];
    const excluded: number[] = [];
    let sample: string | undefined;
    let size = 2;
    for (const meta of [seed, ...candidates]) {
      const run = Number(meta.id);
      const ordinal = Number(meta.run_number);
      // Pin the attempt even if another run starts between listing and reading jobs.
      const graph = await fetchAttempt({ repo: ref.repo, id: String(run), attempt: 1 }, meta, options);
      check();
      const shape = topology(graph);
      if (run === id) {
        if (!shape) throw new HistoryError('model');
        sample = shape;
      }
      if (shape !== sample) {
        excluded.push(ordinal);
        continue;
      }
      size += new TextEncoder().encode(JSON.stringify(graph.run)).length + 1;
      if (size > fileLimit) throw new HistoryError('limit');
      graphs.push(graph);
      numbers.push(ordinal);
      if (graphs.length === 5) break;
    }
    if (graphs.length < 2) throw new HistoryError('insufficient');
    return {
      repo: ref.repo,
      event,
      graphs: graphs.reverse(),
      numbers: numbers.reverse(),
      excluded,
      requests: count,
    };
  } catch (error) {
    check();
    if (error instanceof HistoryError) throw error;
    throw new HistoryError('github');
  }
}
