import type { Graph } from '../core/model.ts';
import { limits } from '../core/model.ts';
import { fileLimit, object, parseJSON, read } from './read.ts';
import { type Reference, reference, runURL } from './url.ts';

export interface RequestOptions {
  token?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  workflow?: string;
}

interface ResponseBudget {
  remaining: number;
  message: string;
}

async function body(response: Response, budget: ResponseBudget): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty GitHub response.');
  const decoder = new TextDecoder();
  let result = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) return result + decoder.decode();
    budget.remaining -= value.byteLength;
    if (budget.remaining < 0) {
      // Cancellation may wait for another reader of a cloned response.
      void reader.cancel().catch(() => undefined);
      throw new Error(budget.message);
    }
    result += decoder.decode(value, { stream: true });
  }
}

async function get(
  path: string,
  options: RequestOptions,
  raw = false,
  budget: ResponseBudget = {
    remaining: raw ? 1024 * 1024 : fileLimit,
    message: 'GitHub response exceeds the size limit.',
  },
): Promise<string> {
  const headers: Record<string, string> = {
    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const timeout = AbortSignal.timeout(20000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(`https://api.github.com/repos/${path}`, {
      headers,
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      signal,
    });
  } catch {
    if (timeout.aborted)
      throw new Error('GitHub took over 20 seconds to respond. Retry or import a JSON file.');
    if (options.signal?.aborted) throw new Error('Request cancelled.');
    throw new Error('Cannot reach api.github.com. Check the URL and connection or import a JSON file.');
  }
  if (!response.ok) {
    if (response.status === 404)
      throw new Error('Run not found or private. Check the link or import a local JSON file.');
    if (response.status === 401) throw new Error('GitHub did not accept these credentials.');
    if (response.status === 403 || response.status === 429)
      throw new Error('GitHub denied access or reached its API limit. Try again later or import JSON.');
    throw new Error(`GitHub returned HTTP ${response.status}. Try again or import JSON.`);
  }
  return body(response, budget);
}

export { get as githubText };

/** Pin jobs to one attempt. Fetch definitions only from that repo at its reported head SHA. */
export async function fetchRun(url: string, options: RequestOptions = {}): Promise<Graph> {
  const ref = reference(url);
  const root = `${ref.repo}/actions/runs/${ref.id}`;
  const path = ref.attempt ? `${root}/attempts/${ref.attempt}` : root;
  const meta = object(parseJSON(await get(path, options)));
  return fetchAttempt(ref, meta, options);
}

/** Run listings carry the same timing metadata. Keep validation and pagination in one place. */
export async function fetchAttempt(
  ref: Reference,
  meta: Record<string, unknown>,
  options: RequestOptions,
): Promise<Graph> {
  const root = `${ref.repo}/actions/runs/${ref.id}`;
  if (meta.status !== 'completed')
    throw new Error('This run has not finished yet. Choose a completed attempt.');
  const attempt = Number(meta.run_attempt);
  if (
    !Number.isSafeInteger(attempt) ||
    attempt < 1 ||
    attempt > 999999 ||
    (ref.attempt && attempt !== ref.attempt) ||
    String(meta.id) !== ref.id
  ) {
    throw new Error('Invalid run or attempt returned by GitHub.');
  }
  const pages = [];
  let total = 0;
  const budget = { remaining: fileLimit, message: 'Jobs response is too large for this viewer.' };
  for (let page = 1; page <= Math.ceil(limits.jobs / 100); page++) {
    const path = `${root}/attempts/${attempt}/jobs?per_page=100&page=${page}`;
    const text = await get(path, options, false, budget);
    const data = object(parseJSON(text));
    if (
      !Array.isArray(data.jobs) ||
      typeof data.total_count !== 'number' ||
      !Number.isSafeInteger(data.total_count)
    ) {
      throw new Error('Invalid GitHub jobs response.');
    }
    if (data.total_count > limits.jobs) throw new Error(`Run exceeds the ${limits.jobs} job limit.`);
    for (const raw of data.jobs) {
      const job = object(raw);
      if (String(job.run_id) !== ref.id || Number(job.run_attempt) !== attempt)
        throw new Error('Unexpected job from a different run or attempt.');
    }
    total += data.jobs.length;
    pages.push(data);
    if (total >= data.total_count || !data.jobs.length) break;
  }
  let workflow = options.workflow;
  let note: string | undefined;
  const file = typeof meta.path === 'string' ? meta.path : '';
  const sha = typeof meta.head_sha === 'string' ? meta.head_sha : '';
  if (
    !workflow &&
    /^\.github\/workflows\/[^/\\]+\.ya?ml$/i.test(file) &&
    /^[a-f0-9]{40,64}$/i.test(sha)
  ) {
    try {
      const safePath = file.split('/').map(encodeURIComponent).join('/');
      workflow = await get(`${ref.repo}/contents/${safePath}?ref=${sha}`, options, true);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      note =
        'The workflow at the reported head SHA was unavailable. Import it alongside jobs JSON for dependency analysis.';
    }
  }
  return read(pages, { meta, source: runURL({ ...ref, attempt }), workflow, note });
}
