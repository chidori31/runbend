import assert from 'node:assert/strict';
import test from 'node:test';
import unassigned from '../examples/cancelled-before-start.json' with { type: 'json' };
import { rank, replay, stepCuts } from '../src/core/replay.ts';
import { target } from '../src/core/target.ts';
import { fetchRun } from '../src/input/github.ts';
import { fileLimit, parseJSON, read } from '../src/input/read.ts';
import sample from '../src/input/sample.json' with { type: 'json' };
import { reference, runURL } from '../src/input/url.ts';

const url = 'https://github.com/demo/run/actions/runs/99';
const at = (s: number) => new Date(Date.UTC(2026, 1, 1, 0, 0, s)).toISOString();
const job = (id: number, name: string, start: number, duration: number) => ({
  id,
  name,
  run_id: 99,
  run_attempt: 1,
  status: 'completed',
  conclusion: 'success',
  started_at: at(start),
  completed_at: at(start + duration),
});
const meta = {
  id: 99,
  run_attempt: 1,
  name: 'Tests',
  status: 'completed',
  run_started_at: at(0),
  head_sha: 'a'.repeat(40),
  path: '.github/workflows/test.yml',
};
const jobs = [
  job(1, 'Prep', 1, 12),
  job(2, 'Build Linux', 14, 25),
  job(3, 'Build Mac', 15, 30),
  job(4, 'final', 46, 6),
];
const workflow = `jobs:
  setup:
    name: Prep
  build:
    name: Build \${{ matrix.os }}
    needs: setup
    strategy:
      matrix:
        os: [Linux, Mac]
  final:
    needs: [build]
`;

test('the bundled Vite example is replayable without the API', () => {
  const graph = read(sample);
  assert.equal(graph.baseline, 376);
  assert.equal(graph.work, 1233);
  assert.equal(graph.nodes.length, 9);
  const [best] = rank(graph);
  assert.equal(best.job.name, 'Build&Test: node-26, macos-latest');
  assert.equal(best.saved, 158);
  assert.equal(best.cut, 177);
  assert.equal(replay(graph, stepCuts(graph, 'Test serve', 50)).saved, 51);
  assert.equal(target(graph, 240).minimum, 136);
  assert.equal(target(graph, 180).feasible, false);
});

test('fan-in covers all matrix jobs and reads paginated responses', () => {
  const graph = read(
    [
      { jobs: jobs.slice(0, 2), total_count: 4 },
      { jobs: jobs.slice(2), total_count: 4 },
    ],
    { meta, workflow },
  );
  assert.equal(graph.run.model, 'needs');
  assert.deepEqual(
    graph.nodes.map((n) => n.gap),
    [1, 1, 2, 1],
  );
  assert.deepEqual(graph.nodes[3].parents, [1, 2]);
  assert.equal(replay(graph, new Map([['3', 20]])).saved, 6);
  assert.equal(read(graph.run).baseline, 52);
  assert.throws(() => read({ jobs, total_count: 5 }), /Incomplete/);
  assert.throws(() => read([{ ...jobs[0], run_id: 18 }, jobs[1]]), /Mixed/);
});

test('CLI output can be used without YAML, status or a workflow start', () => {
  const raw = {
    workflowName: 'CI',
    jobs: jobs.map((j) => ({
      databaseId: j.id,
      name: j.name,
      startedAt: j.started_at,
      completedAt: j.completed_at,
    })),
  };
  const graph = read(raw);
  assert.equal(graph.run.model, 'fixed');
  assert.equal(graph.run.title, 'CI');
  assert.equal(graph.baseline, 51);
  assert.equal(graph.run.notes.length, 2);
  assert.equal(replay(graph, new Map([['1', 10]])).saved, 0);
});

test('conflicting times or missing dependencies pin the affected join', () => {
  const data = jobs.map((j) => (j.id === 4 ? job(4, 'final', 40, 8) : j));
  const graph = read(data, { workflow });
  assert.equal(graph.run.model, 'partial');
  assert.equal(graph.nodes.find((n) => n.job.id === '4')?.parents.length, 0);
  assert.equal(graph.nodes.find((n) => n.job.id === '2')?.parents.length, 1);
  assert.equal(
    read(jobs, { workflow: workflow.replace('[build]', '[build, other]') }).run.model,
    'partial',
  );
});

test('a pinned matrix join leaves the dependency budget for later jobs', () => {
  const builds = Array.from({ length: 200 }, (_, i) => job(i + 1, `build (${i})`, 0, 20));
  const tests = Array.from({ length: 250 }, (_, i) => job(i + 201, `test (${i})`, 20, 1));
  const data = [...builds, ...tests, job(451, 'Lint', 0, 1), job(452, 'publish', 21, 8)];
  const matrix = `jobs:
  build:
    strategy: {matrix: {shard: [${builds.map((_, i) => i)}]}}
  lint: {name: Lint}
  other: {name: Lint}
  test:
    strategy: {matrix: {shard: [${tests.map((_, i) => i)}]}}
    needs: [build, lint]
  publish: {needs: build}
`;
  const cancelled = tests.map((j) => ({ ...j, conclusion: 'cancelled' }));
  const needsBuild = matrix.replace('[build, lint]', 'build');
  for (const graph of [
    read(data, { workflow: matrix }),
    read([...builds, ...cancelled, job(452, 'publish', 21, 8)], { workflow: needsBuild }),
  ]) {
    assert.equal(graph.run.model, 'partial');
    assert.equal(graph.nodes.find((n) => n.job.id === '201')?.parents.length, 0);
    assert.equal(graph.nodes.find((n) => n.job.id === '452')?.parents.length, builds.length);
    assert.equal(replay(graph, new Map(builds.map((j) => [String(j.id), 4]))).saved, 4);
  }

  const full = read(data, { workflow: needsBuild });
  assert.equal(full.nodes.find((n) => n.job.id === '450')?.parents.length, builds.length);
  assert.equal(full.nodes.find((n) => n.job.id === '452')?.parents.length, 0);
});

test('name matching is literal, skips ambiguous templates and honors matrix suffixes', () => {
  const matrix = 'jobs: {test: {strategy: {matrix: {os: [linux]}}}, end: {needs: test}}';
  const graph = read([job(1, 'test (linux)', 0, 8), job(2, 'end', 8, 3)], { workflow: matrix });
  assert.deepEqual(graph.nodes[1].parents, [0]);
  const duplicate = `${workflow}  other:
    name: Build \${{ matrix.name }}
`;
  assert.equal(read(jobs, { workflow: duplicate }).run.model, 'partial');
  assert.equal(read(jobs, { workflow: 'jobs: [oops' }).run.model, 'fixed');
  assert.equal(read(jobs, { workflow: 'jobs: {}' }).run.model, 'fixed');
  assert.equal(read(jobs, { workflow: 'jobs: {unknown: {}}' }).run.model, 'fixed');
});

test('reusable workflow children retain only outer links', () => {
  const graph = read([jobs[0], job(2, 'Check / lint', 14, 5)], {
    workflow: 'jobs: {Prep: {}, calls: {name: Check, uses: ./tests.yml, needs: Prep}}',
  });
  assert.equal(graph.run.model, 'partial');
  assert.deepEqual(graph.nodes[1].parents, [0]);
  assert.match(graph.run.notes[0], /Reusable/);
});

test('skips and bad step intervals cannot inflate savings', () => {
  const a = {
    ...jobs[0],
    steps: [
      job(6, 'A', 1, 3),
      job(7, 'B', 2, 3),
      job(8, 'C', 7, 4),
      job(9, 'D', 12, 10),
      job(10, 'E', 11, 0),
    ],
  };
  const graph = read([a, { ...jobs[1], conclusion: 'skipped', started_at: null, completed_at: null }], {
    meta,
  });
  assert.equal(graph.run.skipped, 1);
  assert.deepEqual(graph.nodes[0].job.steps, [{ name: 'C', duration: 4 }]);
  assert.match(graph.run.notes.join(' '), /3 step/);
});

test('invalid or incomplete data fails with an actionable diagnostic', () => {
  assert.throws(() => read({}), /Expected/);
  assert.throws(() => read([]), /No timed/);
  assert.throws(() => read([{ ...jobs[0], completed_at: null }]), /unfinished/);
  assert.throws(() => read([{ ...jobs[0], status: 'waiting' }]), /unfinished/);
  assert.throws(() => read({ format: 'runbend/v2' }), /Unsupported/);
  assert.throws(() => read({ ...sample, model: 'other' }), /Unrecognized/);
  assert.throws(() => read({ ...sample, source: 'javascript:alert(1)' }), /Paste/);
  assert.throws(() => read([{ ...jobs[0], id: null }]), /ID/);
  assert.throws(() => read([{ ...jobs[0], name: '' }]), /name/);
  assert.throws(() => parseJSON('not json'), /Invalid JSON/);
  assert.equal(read(parseJSON(`\uFEFF${JSON.stringify(jobs)}`)).nodes.length, 4);
});

test('only canonical GitHub URLs are accepted', () => {
  assert.equal(runURL(reference(`${url}/job/121?x=3#step:1:2`)), url);
  assert.equal(reference(`${url}/attempts/2`).attempt, 2);
  for (const bad of [
    'xxx',
    url.replace('https', 'http'),
    url.replace('github.com', 'github.com.invalid'),
    url.replace('github', 'user@github'),
    `${url}/../jobs`,
    `${url}/attempts/0`,
  ]) {
    assert.throws(() => reference(bad), /Paste/);
  }
});

function fake(...items: (object | string | number)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    const result = items.shift();
    if (typeof result === 'number') return new Response('error', { status: result });
    if (result === undefined) throw new Error('Offline');
    return new Response(typeof result === 'string' ? result : JSON.stringify(result));
  };
  return { calls, fetcher };
}

test('loader pins an attempt, pages all jobs and asks for YAML by SHA', async () => {
  const { calls, fetcher } = fake(
    meta,
    { total_count: 4, jobs: jobs.slice(0, 2) },
    { total_count: 4, jobs: jobs.slice(2) },
    workflow,
  );
  const graph = await fetchRun(url, { fetcher });
  assert.equal(graph.run.source, `${url}/attempts/1`);
  assert.equal(graph.run.model, 'needs');
  assert.equal(calls.length, 4);
  assert.match(calls[2].url, /attempts\/1\/jobs\?per_page=100&page=2/);
  assert.ok(calls[3].url.endsWith(`contents/${meta.path}?ref=${meta.head_sha}`));
  for (const call of calls) {
    assert.ok(call.url.startsWith('https://api.github.com/repos/demo/run/'));
    assert.equal(call.init.redirect, 'error');
    assert.equal(call.init.credentials, 'omit');
    assert.equal(new Headers(call.init.headers).has('Authorization'), false);
  }
});

test('job pages share one byte limit even with multibyte names', async () => {
  const first = JSON.stringify({ total_count: 4, jobs: [{ ...jobs[0], name: '准备' }, jobs[1]] });
  const last = JSON.stringify({ total_count: 4, jobs: jobs.slice(2) });
  const padding = ' '.repeat(fileLimit - Buffer.byteLength(first) - Buffer.byteLength(last));
  const load = (page: string) => fetchRun(url, fake(meta, first + padding, page, workflow));

  assert.equal((await load(last)).nodes.length, 4);
  await assert.rejects(load(`${last} `), /Jobs response is too large/);
});

test('job size errors survive a failed stream cancellation', async () => {
  const first = fake(meta, { total_count: 4, jobs: jobs.slice(0, 2) });
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Leave one byte queued for cancellation, but let a missed cancellation reach EOF.
      controller.enqueue(Buffer.alloc(fileLimit - 1, 32));
      controller.enqueue(Buffer.from(' '));
      controller.close();
    },
    cancel() {
      cancelled = true;
      throw new Error('Cleanup failed');
    },
  });
  const fetcher: typeof fetch = async (input, init) =>
    String(input).endsWith('page=2') ? new Response(stream) : first.fetcher(input, init);

  await assert.rejects(fetchRun(url, { fetcher }), /Jobs response is too large/);
  assert.equal(cancelled, true);
});

test('missing YAML keeps fixed starts and token use is explicit', async () => {
  const { fetcher, calls } = fake(meta, { jobs, total_count: 4 }, 404);
  const graph = await fetchRun(`${url}/attempts/1`, { fetcher, token: 'example' });
  assert.equal(graph.run.model, 'fixed');
  assert.equal(new Headers(calls[0].init.headers).get('Authorization'), 'Bearer example');
  assert.equal(JSON.stringify(graph.run).includes('example'), false);
  assert.ok(calls[0].url.endsWith('/attempts/1'));
});

test('API faults do not produce plausible but partial results', async () => {
  for (const status of [401, 403, 404, 429, 500]) await assert.rejects(fetchRun(url, fake(status)));
  await assert.rejects(fetchRun(url, fake()), /Cannot reach/);
  await assert.rejects(fetchRun(url, fake({ ...meta, status: 'in_progress' })), /not finished/);
  await assert.rejects(fetchRun(url, fake({ ...meta, id: 12 })), /Invalid run/);
  await assert.rejects(fetchRun(url, fake(meta, { jobs })), /Invalid GitHub/);
  await assert.rejects(fetchRun(url, fake(meta, { jobs, total_count: 1001 })), /exceeds/);
  await assert.rejects(
    fetchRun(url, fake(meta, { jobs: [{ ...jobs[0], run_attempt: 2 }], total_count: 1 })),
    /different run/,
  );
});

test('a cancelled job without runner or steps preserves elapsed time but adds no work', () => {
  const graph = read(unassigned);
  assert.equal(graph.baseline, 902);
  assert.equal(graph.work, 63);
  assert.equal(graph.run.skipped, 1);
  assert.match(graph.run.notes.join(' '), /cancelled.*902s.*fixed/i);
  const marker = graph.nodes.find((n) => n.job.id === '162572162547');
  assert.ok(marker);
  assert.deepEqual([marker.job.start, marker.job.duration, marker.parents], [902, 0, []]);
  assert.ok(rank(graph).every((item) => item.saved === 0));
  assert.equal(target(graph, 600, 100).earliest, 902);
  assert.equal(target(graph, 600, 100).feasible, false);
  assert.throws(() => replay(graph, new Map([[marker.job.id, 1]])), /outside/);
  const again = read(JSON.parse(JSON.stringify(graph.run)));
  assert.equal(again.work, 63);
  assert.equal(target(again, 600, 100).earliest, 902);
});

test('gh run view can omit runner metadata. Keep cancellation fixed across a join', () => {
  const wait = {
    databaseId: 3,
    name: 'Build Mac',
    startedAt: at(15),
    completedAt: at(45),
    conclusion: 'cancelled',
    steps: [],
  };
  const graph = read([jobs[0], jobs[1], wait, jobs[3]], { workflow, meta });
  const ends = replay(
    graph,
    new Map([
      ['1', 12],
      ['2', 25],
    ]),
  );
  assert.equal(ends.elapsed, 52);
  assert.equal(ends.saved, 0);
  assert.deepEqual(graph.nodes.find((n) => n.job.id === '3')?.job.needs, []);
  assert.deepEqual(graph.nodes.find((n) => n.job.id === '4')?.job.needs, ['2', '3']);
  assert.equal(graph.run.model, 'partial');
  assert.equal(target(graph, 46, 100).minimum, 6);
  assert.equal(target(graph, 45, 100).feasible, false);
});

test('retain actual job intervals when runner or step data exists, even after cancellation', () => {
  const stop = { ...jobs[0], conclusion: 'cancelled' };
  for (const raw of [
    { ...stop, runner_id: 42, steps: [] },
    { ...stop, runner_name: 'worker', steps: [] },
    { ...stop, steps: [job(7, 'Test', 1, 3)] },
    { ...jobs[0], steps: [] },
    { ...jobs[0], conclusion: 'failure', runner_id: 0, steps: [] },
  ]) {
    const graph = read([raw], { meta });
    assert.equal(graph.baseline, 13);
    assert.equal(graph.work, 12);
    assert.equal(rank(graph)[0].saved, 6);
  }
  assert.throws(() => read([{ ...stop, steps: 'bad' }]), /Expected a list/);
});

test('overlapping unassigned cancellations are separate waits on a single clock', () => {
  const wait = (n: number, start: number, duration: number) => ({
    ...job(n, 'Matrix', start, duration),
    conclusion: 'cancelled',
    steps: [],
    runner_id: 0,
  });
  const graph = read([wait(1, 0, 100), wait(2, 1, 100), wait(3, 104, 0)], { meta });
  assert.equal(graph.baseline, 104);
  assert.equal(graph.work, 0);
  assert.match(graph.run.notes.join(' '), /cancelled.*200s.*overlap/);
  assert.equal(target(graph, 103, 100).earliest, 104);
  assert.equal(rank(graph).length, 3);
  assert.ok(rank(graph).every((item) => item.cut === 0 && item.saved === 0));
});
