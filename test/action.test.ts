import assert from 'node:assert/strict';
import test from 'node:test';
import recorded from '../examples/action-report.json' with { type: 'json' };
import { analyzeAction } from '../src/action.ts';
import { evaluate, suggest } from '../src/core/experiment.ts';
import { read } from '../src/input/read.ts';

const env = {
  'INPUT_RUN-ID': '128',
  INPUT_ATTEMPT: '2',
  INPUT_TOKEN: 'test-only',
  GITHUB_REPOSITORY: 'demo/test',
};
const meta = {
  id: 128,
  name: 'CI',
  run_attempt: 2,
  status: 'completed',
  run_started_at: '2026-03-01T10:00:00Z',
  head_sha: 'a'.repeat(40),
  path: '.github/workflows/ci.yml',
};
const jobs = {
  total_count: 1,
  jobs: [
    {
      name: 'build',
      id: 23,
      run_id: 128,
      run_attempt: 2,
      started_at: '2026-03-01T10:00:02Z',
      completed_at: '2026-03-01T10:00:42Z',
    },
  ],
};

const request: typeof fetch = async (input, init) => {
  const url = String(input);
  assert.ok(url.startsWith('https://api.github.com/repos/demo/test/'));
  assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-only');
  if (url.includes('/contents/')) return new Response('jobs: {build: {}}');
  assert.match(url, /runs\/128\/attempts\/2/);
  return Response.json(url.includes('/jobs?') ? jobs : meta);
};

test('Action writes only numbers and known status strings to the output channel', async () => {
  const result = await analyzeAction(env, request);
  assert.equal(
    result.outputs,
    ['observed=42', 'projected=22', 'saved=20', 'work-saved=20', 'model=needs', 'feasible=n/a'].join(
      '\n',
    ),
  );
  assert.match(result.summary, /build/);
  assert.doesNotMatch(result.summary, /test-only/);
});

test('Action can omit names and source links without changing numeric outputs', async () => {
  for (const target of ['', '20', '30']) {
    const options = { ...env, INPUT_TARGET: target };
    const plain = await analyzeAction(options, request);
    const masked = await analyzeAction({ ...options, 'INPUT_MASK-NAMES': 'true' }, request);
    assert.equal(masked.outputs, plain.outputs);
    assert.doesNotMatch(masked.summary, /demo\/test|build|Original run|test-only/);
    assert.match(masked.summary, /Masked run/);
    assert.match(masked.summary, /Job 1/);
    assert.deepEqual(await analyzeAction({ ...options, 'INPUT_MASK-NAMES': 'false' }, request), plain);
  }
});

test('Action exposes an infeasible target without failing the workflow', async () => {
  const result = await analyzeAction({ ...env, INPUT_TARGET: '20', INPUT_PERCENT: '25' }, request);
  assert.match(result.outputs, /feasible=false/);
  assert.match(result.summary, /Target unreachable/);
});

test('invalid inputs are rejected before network access', async () => {
  for (const bad of [
    { 'INPUT_RUN-ID': 'anything' },
    { INPUT_ATTEMPT: '../1' },
    { INPUT_PERCENT: '150' },
    { 'INPUT_MASK-NAMES': 'treu' },
    { 'INPUT_MASK-NAMES': '' },
    { GITHUB_REPOSITORY: 'example.org/other/repo' },
    { INPUT_TARGET: 'nope' },
  ]) {
    let count = 0;
    await assert.rejects(
      analyzeAction({ ...env, ...bad }, async () => {
        count++;
        throw new Error('Unexpected request.');
      }),
    );
    assert.equal(count, 0);
  }
});

test('an unassigned cancellation cannot be the recommended optimization', async () => {
  const result = await analyzeAction(env, async (input, init) => {
    if (!String(input).includes('/jobs?')) return request(input, init);
    return Response.json({
      total_count: 1,
      jobs: [{ ...jobs.jobs[0], conclusion: 'cancelled', runner_id: 0, steps: [] }],
    });
  });
  assert.match(result.outputs, /observed=42\nprojected=42\nsaved=0\nwork-saved=0/);
  assert.match(result.summary, /cancelled.*40s.*fixed/i);
});

test('the published Action report hits 50s with less work removed than halving one job', () => {
  const graph = read(recorded);
  const single = evaluate(graph, suggest(graph, 50)).projection;
  const target = evaluate(graph, { kind: 'target', deadline: 50, cap: 50 });
  const { elapsed, workSaved, saved } = target.projection;
  assert.equal(graph.baseline, 68);
  assert.deepEqual([single.elapsed, single.workSaved, single.saved], [52, 19, 16]);
  assert.equal(target.plan?.feasible, true);
  assert.deepEqual([elapsed, workSaved, saved], [50, 18, 18]);
});
