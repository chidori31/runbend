import assert from 'node:assert/strict';
import test from 'node:test';
import { measure, series, sharedTargets, type Target } from '../src/core/series.ts';
import { read } from '../src/input/read.ts';
import { snapshots } from '../src/input/series.ts';

function run(id: string, time: number, delay = 0, step = 'Build') {
  return {
    format: 'runbend/v1',
    title: 'CI',
    model: 'manual',
    jobs: [
      {
        id,
        name: 'macOS',
        start: delay,
        duration: time,
        steps: [
          { name: step, duration: 6 },
          { name: step, duration: 3 },
        ],
      },
      { id: 'win', name: 'Windows', start: 0, duration: 10, steps: [{ name: step, duration: 7 }] },
      {
        id: 'gate',
        name: 'Gate',
        start: Math.max(time + delay, 10) + 3,
        duration: 4,
        needs: [id, 'win'],
      },
    ],
  };
}
const mac: Target = { kind: 'job', name: 'macOS' };
const build: Target = { kind: 'step', name: 'Build' };
const file = (...items: unknown[]) => new Blob([JSON.stringify(items.length === 1 ? items[0] : items)]);

test('a job follows its exact name across changing IDs, with observed gaps and zero gains retained', () => {
  const results = series([read(run('1', 14)), read(run('2', 10)), read(run('3', 13, 2))], mac, 50);
  assert.deepEqual(
    results.rows.map((r) => [r.baseline, r.workSaved, r.saved, r.elapsed]),
    [
      [21, 7, 4, 17],
      [17, 5, 0, 17],
      [22, 6, 5, 17],
    ],
  );
  assert.deepEqual([results.median, results.improved, results.low, results.high], [4, 2, 0, 5]);
  assert.equal(series([read(run('a', 10)), read(run('b', 14, 1))], mac, 50).median, 2.5);
});

test('step totals are floored per job, with a unique job count and exact case', () => {
  const g = read(run('a', 14));
  assert.deepEqual(measure(g, build, 50), {
    baseline: 21,
    elapsed: 17,
    workSaved: 7,
    saved: 4,
    affectedJobs: 2,
  });
  assert.equal(measure(g, build, 0).saved, 0);
  assert.equal(measure(g, build, 100).workSaved, 16);
  assert.throws(() => measure(g, { kind: 'step', name: 'build' }, 50));
  assert.throws(() => measure(g, mac, 101));
  assert.throws(() => series([g], build, 50));
});

test('missing steps and ambiguous job labels never count as a zero', () => {
  const left = run('x', 10);
  const right = run('y', 12, 0, 'Run');
  right.jobs[1].name = 'macOS';
  const gs = [read(left), read(right)];
  assert.deepEqual(sharedTargets(gs), [{ kind: 'job', name: 'Gate' }]);
  assert.deepEqual(sharedTargets([]), []);
  assert.throws(() => series(gs, mac, 50), /exact name/);
  assert.throws(() => series(gs, build, 50), /exact name/);
});

test('import accepts several local files or a JSON array, in file order', async () => {
  const a = run('a', 15),
    b = run('b', 17);
  const left = await snapshots([file(a), file(b)]);
  const right = await snapshots([file(a, b)]);
  assert.deepEqual(left.targets, right.targets);
  assert.deepEqual(
    left.graphs.map((g) => g.baseline),
    [22, 24],
  );
  assert.equal(left.targets.length, 4);
  assert.ok(left.targets.find((t) => t.name === 'Build' && t.kind === 'step'));
});

test('invalid, oversized or duplicate inputs cannot silently change the sample', async () => {
  const a = run('a', 15),
    b = run('b', 17, 0, 'Run');
  const pinned = { ...a, source: 'https://github.com/acme/ci/actions/runs/42/attempts/1' };
  await assert.rejects(snapshots([file(pinned, pinned)]), /duplicate/);
  const same = { ...pinned, source: pinned.source.replace('acme/ci', 'Acme/CI') };
  await assert.rejects(snapshots([file(pinned, same)]), /duplicate/);
  await assert.rejects(snapshots([file(a)]), /count/);
  await assert.rejects(snapshots([file(Array(41).fill(a))]), /count/);
  await assert.rejects(snapshots(Array(41).fill(file(a))), /count/);
  await assert.rejects(snapshots([{ size: 20e6, text: async () => '' }]), /size/);
  const missing = {
    size: 1,
    text: async () => {
      throw new Error('inaccessible local path');
    },
  };
  await assert.rejects(snapshots([file(a), missing]), { message: 'read' });
  await assert.rejects(snapshots([{ size: 1, text: async () => '[' }]), /Invalid JSON/);
  await assert.rejects(snapshots([file(a, { jobs: [] })]), /format/);
  for (const job of b.jobs) job.name += '!';
  await assert.rejects(snapshots([file(a, b)]), /common/);
  const other = { ...pinned, source: pinned.source.replace(/1$/, '2') };
  assert.equal((await snapshots([file(pinned, other)])).graphs.length, 2);
});
