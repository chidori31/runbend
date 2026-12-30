import assert from 'node:assert/strict';
import test from 'node:test';
import { collect, HistoryError, requestLimit } from '../src/input/history.ts';
import { snapshots } from '../src/input/series.ts';

const url = 'https://github.com/acme/demo/actions/runs/50';
const endpoint = 'https://api.github.com/repos/acme/demo/';
const stamp = (n: number) => `2026-01-02T00:00:${n.toString().padStart(2, '0')}Z`;
const meta = (id: number) => ({
  id,
  workflow_id: 246,
  event: 'push',
  head_branch: 'main/release+candidate',
  run_number: id + 60,
  status: 'completed',
  conclusion: 'success',
  run_attempt: 1,
  created_at: stamp(id),
  run_started_at: stamp(0),
  path: '.github/workflows/check.yml',
  head_sha: id.toString().padStart(40, '0'),
  name: 'Tests',
});
const job = (id: number, name: string, start: number, duration: number) => ({
  id: id * 100 + start,
  run_id: id,
  run_attempt: 1,
  name,
  status: 'completed',
  conclusion: 'success',
  started_at: stamp(start),
  completed_at: stamp(start + duration),
  steps: [],
});

function api(tweak: (path: string) => Response | undefined = () => undefined) {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const path = String(input).slice(endpoint.length);
    assert.ok(String(input).startsWith(endpoint));
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.referrerPolicy, 'no-referrer');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('authorization'), null);
    calls.push(path);
    const answer = tweak(path);
    if (answer) return answer;
    if (path.startsWith('actions/workflows/246/runs?')) {
      return Response.json({
        workflow_runs: [meta(50), ...Array.from({ length: 10 }, (_, i) => meta(49 - i))],
      });
    }
    if (path.startsWith('contents/.github/workflows/check.yml?ref=')) {
      return new Response('jobs:\n  build: {}\n  done:\n    needs: build');
    }
    const id = Number(path.split('/')[2]);
    if (path.includes('/jobs?'))
      return Response.json({ total_count: 2, jobs: [job(id, 'build', 1, 12), job(id, 'done', 16, 6)] });
    return Response.json(meta(id));
  };
  return { fetcher, calls };
}

const reason = (code: HistoryError['code']) => (e: unknown) =>
  e instanceof HistoryError && e.code === code;

test('one click reads five first attempts in order and exports one reusable snapshot array', async () => {
  const { fetcher, calls } = api();
  const result = await collect(`${url}/job/29?check_suite_focus=true#details`, { fetcher });
  assert.deepEqual(result.numbers, [106, 107, 108, 109, 110]);
  assert.equal(result.requests, calls.length);
  assert.equal(calls.length, 12);
  assert.equal(new Set(calls).size, calls.length);
  assert.equal(calls[0], 'actions/runs/50');
  const params = new URLSearchParams(calls[1].split('?')[1]);
  assert.equal(params.get('branch'), 'main/release+candidate');
  assert.equal(params.get('event'), 'push');
  assert.equal(params.get('created'), '<=2026-01-02T00:00:50Z');
  assert.equal(params.get('status'), 'success');
  assert.equal(params.get('per_page'), '20');
  assert.ok(calls.every((path) => !/(logs|focus|details|job\/29)/.test(path)));
  assert.equal(result.graphs[4].run.source, `${url}/attempts/1`);
  const data = new Blob([JSON.stringify(result.graphs.map((g) => g.run))]);
  const reopened = await snapshots([data]);
  assert.deepEqual(reopened.graphs, result.graphs);
});

test('filter later, failed, unrelated, rerun, duplicate and structurally different candidates', async () => {
  const { fetcher, calls } = api((path) => {
    if (path.includes('/workflows/246/'))
      return Response.json({
        workflow_runs: [
          meta(50),
          meta(51),
          { ...meta(41), head_branch: 'feat' },
          { ...meta(42), workflow_id: 999 },
          { ...meta(43), run_attempt: 2 },
          { ...meta(44), conclusion: 'failure' },
          { ...meta(45), event: 'other' },
          { ...meta(46), created_at: stamp(56) },
          meta(47),
          meta(48),
          meta(49),
          meta(47),
        ],
      });
    if (path.startsWith('actions/runs/48/attempts/1/jobs'))
      return Response.json({ total_count: 1, jobs: [job(48, 'build', 1, 2)] });
  });
  const out = await collect(url, { fetcher });
  assert.deepEqual(out.numbers, [107, 109, 110]);
  assert.deepEqual(out.excluded, [108]);
  assert.equal(calls.length, 10);
});

test('pull requests may use different branches, and only the five nearest eligible predecessors are inspected', async () => {
  const { fetcher, calls } = api((path) => {
    if (path === 'actions/runs/50') return Response.json({ ...meta(50), event: 'pull_request' });
    if (path.includes('/workflows/246/'))
      return Response.json({
        workflow_runs: Array.from({ length: 12 }, (_, i) => ({
          ...meta(49 - i),
          event: 'pull_request',
          head_branch: 'feature',
        })),
      });
    if (/runs\/(48|49)\/attempts\/1\/jobs/.test(path))
      return Response.json({
        total_count: 1,
        jobs: [job(48 + Number(path.includes('/49/')), 'build', 1, 2)],
      });
  });
  const result = await collect(url, { fetcher });
  assert.deepEqual(result.numbers, [105, 106, 107, 110]);
  assert.deepEqual(result.excluded, [109, 108]);
  assert.equal(result.requests, 14);
  assert.ok(!calls[1].includes('branch='));
});

test('an unsuitable seed, no peers or an incomplete model never falls back to another sample', async () => {
  const unused = api();
  await assert.rejects(collect('not a run', unused), reason('url'));
  await assert.rejects(collect(`${url}/attempts/2`, unused), reason('first'));
  assert.equal(unused.calls.length, 0);
  for (const [key, fn] of [
    [
      'first',
      (p: string) =>
        p === 'actions/runs/50' ? Response.json({ ...meta(50), run_attempt: 2 }) : undefined,
    ],
    [
      'github',
      (p: string) =>
        p === 'actions/runs/50' ? Response.json({ ...meta(50), workflow_id: 0 }) : undefined,
    ],
    [
      'insufficient',
      (p: string) =>
        p.includes('/workflows/246/') ? Response.json({ workflow_runs: [meta(50)] }) : undefined,
    ],
    [
      'model',
      (p: string) => (p.startsWith('contents/') ? new Response('jobs:\n  other: {}') : undefined),
    ],
  ] as const) {
    await assert.rejects(collect(url, api(fn)), reason(key));
  }
});

test('no retries on access errors, a rate limit (even in YAML), or cancellation', async () => {
  for (const [code, status, match] of [
    ['missing', 404, 'actions/runs/50'],
    ['limit', 429, 'contents/'],
    ['limit', 403, 'actions/workflows/'],
    ['github', 502, 'actions/workflows/'],
  ] as const) {
    const scenario = api((p) => (p.startsWith(match) ? new Response('', { status }) : undefined));
    await assert.rejects(collect(url, scenario), reason(code));
    assert.ok(scenario.calls.at(-1)?.startsWith(match));
  }
  const stop = new AbortController();
  const scenario = api((p) => {
    if (p.includes('jobs?')) stop.abort();
    return undefined;
  });
  await assert.rejects(collect(url, { ...scenario, signal: stop.signal }), { name: 'AbortError' });
  assert.ok(scenario.calls.at(-1)?.includes('jobs?'));
});

test('a paginated matrix cannot exceed the public request budget', async () => {
  const scenario = api((path) => {
    if (path.startsWith('contents/'))
      return new Response('jobs:\n  a: {}\n  b: {}\n  c: {}\n  d: {}\n  e: {}\n  f: {}');
    if (!path.includes('jobs?')) return;
    const run = Number(path.split('/')[2]);
    const page = Number(new URL(endpoint + path).searchParams.get('page'));
    return Response.json({ total_count: 6, jobs: [job(run, 'abcdef'[page - 1], page, 2)] });
  });
  await assert.rejects(collect(url, scenario), reason('limit'));
  assert.equal(scenario.calls.length, requestLimit);
});
