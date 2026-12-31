import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cli, embed } from '../src/cli.ts';
import { clock, duration, parseTime } from '../src/report.ts';

const viewer = '<script id="seed" type="application/json">{}</script>';
const run = (...args: string[]) => cli(args, '0.1.0', viewer);
const demo = (...args: string[]) => run('--demo', ...args);

test('clock and human time formats round-trip', () => {
  for (const time of [0, 1, 59, 60, 61, 120, 3600, 3660, 3721, 80000, 86400, 333333]) {
    assert.equal(parseTime(clock(time)), time);
    assert.equal(parseTime(duration(time)), time);
    assert.equal(parseTime(String(time)), time);
  }
  for (const bad of ['1:99', '1:60:00', '12:', '', 'oops', '-20', '1.5m'])
    assert.throws(() => parseTime(bad));
});

test('help, version, defaults and terminal ranking', async () => {
  assert.equal((await run('--version')).output, '0.1.0');
  assert.match((await run()).output, /--demo/);
  assert.match((await run('-h')).output, /--step/);
  const { code, output } = await demo();
  assert.equal(code, 0);
  assert.match(output, /6m 16s -> 3m 38s/);
  assert.match(output, /Individual scenarios/);
  assert.match(output, /0s +1m 38s/);
});

test('can restrict a cut to one repeated step, a single job, or several jobs', async () => {
  const result = async (...args: string[]) => JSON.parse((await demo(...args, '--json')).output);
  const family = await result('--step', 'Test serve');
  assert.equal(family.saved, 51);
  assert.equal(family.workSaved, 172);
  const isolated = await result('--step', 'Test serve', '--job', '161260266265');
  assert.equal(isolated.workSaved, 51);
  const both = await result('--job', '161260266265', '--job', 'Build&Test: node-26, windows-latest');
  assert.equal(both.saved, 177);
  assert.equal(both.workSaved, 275);
  assert.match((await demo('--step', 'Test serve', '--markdown')).output, /all matching jobs/);
  assert.match((await demo('--step', 'Test serve', '--job', '161260266265')).output, /in one job/);
});

test('repeated-step example separates work saved from elapsed time saved', async () => {
  const snapshot = new URL('../examples/repeated-step.json', import.meta.url);
  const { code, output } = await run(
    fileURLToPath(snapshot),
    '--job',
    'Web',
    '--vs',
    '--step',
    'Install',
    '--json',
  );
  assert.equal(code, 0);
  const { a, b } = JSON.parse(output);
  assert.equal(a.workSaved, 40);
  assert.equal(a.saved, 0);
  assert.equal(b.workSaved, 12);
  assert.equal(b.saved, 2);
});

test('target has an explicit infeasibility exit code and locks', async () => {
  const pass = await demo('--target', '4m', '--lock', 'Get changed files', '--markdown');
  assert.equal(pass.code, 0);
  assert.match(pass.output, /2m 16s/);
  assert.doesNotMatch(pass.output, /Get changed files/);
  const fail = await demo('--target', '3m', '--cap', '50', '--json');
  assert.equal(fail.code, 2);
  assert.equal(JSON.parse(fail.output).target.earliest, 194);
  assert.match((await demo('--target', '2m')).output, /Unreachable/);
  assert.match((await demo('--target', '2m', '--markdown')).output, /Target unreachable/);
});

test('locked jobs can start earlier when their parent gets shorter', async () => {
  const snapshot = fileURLToPath(new URL('../examples/fork.json', import.meta.url));
  const locks = ['--lock', 'Web', '--lock', 'API', '--lock', 'Package'];
  const pass = await run(snapshot, '--target', '1:36', ...locks, '--json');
  assert.equal(pass.code, 0);
  const plan = JSON.parse(pass.output);
  assert.equal(plan.target.minimumCut, 10);
  const web = plan.jobs.find((job: { id: string }) => job.id === 'web');
  assert.equal(web.observedStart, 34);
  assert.equal(web.projectedStart, 24);
  assert.equal(web.cut, 0);
  assert.equal(web.projectedFinish - web.projectedStart, 60);

  const fail = await run(snapshot, '--target', '1:30', ...locks, '--json');
  assert.equal(fail.code, 2);
  assert.equal(JSON.parse(fail.output).target.earliest, 91);
});

test('bad flags, unknown jobs and ambiguous scopes are rejected', async () => {
  await assert.rejects(run('--demo', 'oops'), /one URL/);
  await assert.rejects(demo('--cap', '90'), /requires/);
  await assert.rejects(demo('--lock', 'oops'), /requires/);
  await assert.rejects(demo('--auth'), /URL/);
  await assert.rejects(demo('--job', 'absent'), /No job/);
  await assert.rejects(demo('--target', '4m', '--percent', '12'), /cannot/);
  await assert.rejects(demo('--job', 'Get changed files', '--step', 'Test serve'), /does not/);
  await assert.rejects(demo('--json', '--markdown'), /Choose one/);
  await assert.rejects(demo('--step', 'x', '--job', 'a', '--job', 'b'), /one job/);
  await assert.rejects(demo('--workflow', 'foo'), /already/);
  await assert.rejects(demo('--percent', '101'), /percentage/);
  await assert.rejects(run('-', '--workflow', '-'), /stdin/);
});

test('offline outputs round-trip and never overwrite an existing report', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'runbend-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const snap = join(dir, 'timing.json');
  const html = join(dir, 'report.html');
  await demo('--target', '4m', '--snapshot', snap, '--html', html);
  assert.match(await readFile(html, 'utf8'), /"deadline":240/);
  assert.match((await run(snap, '--percent', '0')).output, /save 0s/);
  await assert.rejects(demo('--snapshot', snap), /EEXIST/);
  await assert.rejects(demo('--html', html), /EEXIST/);
  await assert.rejects(run(dir), /regular file/);
  const dirty = {
    format: 'runbend/v1',
    model: 'manual',
    title: '</script><img src=x> $&',
    jobs: [
      { name: '@@Bob|[unsafe](https://bad.invalid)', id: '1', start: 0, duration: 12 },
      { name: '@@Bob|[unsafe](https://bad.invalid)', id: '2', start: 0, duration: 5 },
    ],
  };
  const source = join(dir, 'custom.json');
  await writeFile(source, JSON.stringify(dirty));
  await assert.rejects(run(source, '--job', dirty.jobs[0].name), /Multiple jobs/);
  const { output } = await run(source, '--markdown');
  assert.doesNotMatch(output, /<img|@@Bob|\]\(https:\/\/bad/);
  assert.match(output, /&#64;/);
});

test('--vs resolves two scenarios on one graph and reports signed B minus A deltas', async () => {
  const flags = ['--job', '161260266313', '--vs', '--job', '161260266265'];
  const pair = JSON.parse((await demo(...flags, '--json')).output);
  assert.equal(pair.format, 'runbend/comparison-v1');
  assert.equal(pair.a.source, pair.b.source);
  assert.equal(pair.a.projected, 376);
  assert.equal(pair.b.projected, 218);
  assert.deepEqual(pair.delta, { projected: -158, saved: 158, workSaved: 79 });
  assert.match((await demo(...flags)).output, /B finishes 2m 38s earlier/);
  assert.match((await demo('--markdown', ...flags)).output, /Runbend comparison/);
  assert.equal(JSON.parse((await demo('--json')).output).format, 'runbend/report-v1');
});

test('percentages, job scopes and locks are independent on either side of --vs', async () => {
  const result = await demo(
    '--job',
    '161260266265',
    '--step',
    'Test serve',
    '--percent',
    '100',
    '--vs',
    '--step',
    'Test serve',
    '--json',
  );
  const pair = JSON.parse(result.output);
  assert.equal(pair.a.workSaved, 102);
  assert.equal(pair.b.workSaved, 172);
  assert.equal(pair.a.experiment.percent, 100);
  assert.equal(pair.b.experiment.percent, 50);
  assert.equal(pair.b.experiment.id, undefined);
  const failed = ['--target', '3m', '--cap', '25'];
  const success = ['--target', '4m', '--lock', '161260266313'];
  for (const flags of [
    [...failed, '--vs', ...success],
    [...success, '--vs', ...failed],
  ]) {
    const r = await demo(...flags, '--json');
    assert.equal(r.code, 2);
    const { a, b } = JSON.parse(r.output);
    const [pass, fail] = a.target.feasible ? [a, b] : [b, a];
    assert.equal(pass.target.feasible, true);
    assert.equal(fail.target.feasible, false);
    assert.deepEqual(pass.experiment.locked, ['161260266313']);
    assert.deepEqual(fail.experiment.locked, []);
  }
});

test('comparison HTML reopens both experiments and snapshots stay unchanged', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'runbend-compare-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const snap = join(dir, 'timing.json');
  const html = join(dir, 'pair.html');
  const flags = ['--step', 'Test serve', '--vs', '--target', '4m'];
  await demo(...flags, '--snapshot', snap, '--html', html);
  const file = await readFile(html, 'utf8');
  const seed = JSON.parse(file.slice(file.indexOf('>') + 1, file.lastIndexOf('<')));
  assert.equal(seed.pinned.kind, 'step');
  assert.equal(seed.experiment.deadline, 240);
  assert.deepEqual(JSON.parse(await readFile(snap, 'utf8')), seed.run);
  assert.match((await run(snap, ...flags, '--markdown')).output, /A.*Test serve/);
  await assert.rejects(demo(...flags, '--html', html), /EEXIST/);
});

test('reject incomplete comparisons and keep literal values distinct from --vs', async (t) => {
  await assert.rejects(demo('--vs', '--job', 'a'), /each side/);
  await assert.rejects(demo('--percent', '50', '--vs', '--markdown'), /each side/);
  await assert.rejects(demo('--vs', '--vs'), /only once/);
  await assert.rejects(demo('--percent', '1', '--vs', '--percent', '2', '--demo'), /only once/);
  await assert.rejects(demo('--job', 'a', '--vs', '--target', '4m', '--percent', '1'), /cannot/);
  await assert.rejects(demo('--target', '4m', '--job', 'a', '--vs', '--percent', '1'), /cannot/);
  const dir = await mkdtemp(join(tmpdir(), 'runbend-literal-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const snapshot = join(dir, 'literal.json');
  await writeFile(
    snapshot,
    JSON.stringify({
      format: 'runbend/v1',
      title: 'literal flag',
      model: 'manual',
      jobs: [{ id: 'one', name: '--vs', start: 0, duration: 20 }],
    }),
  );
  assert.equal(JSON.parse((await run(snapshot, '--job=--vs', '--json')).output).saved, 10);
  const r = await run(snapshot, '--job=--vs', '--vs', '--job=--vs', '--percent', '75', '--json');
  assert.equal(JSON.parse(r.output).delta.saved, 5);
});

test('snapshot data cannot close or replace the inline JSON element', () => {
  const data = { name: '</script><script>1</script>$&$1$`' };
  const page = embed(viewer, data);
  assert.equal(page.match(/<\/script>/g)?.length, 1);
  assert.deepEqual(JSON.parse(page.slice(page.indexOf('>') + 1, page.lastIndexOf('<'))), data);
  assert.throws(() => embed('', data), /template/);
});
