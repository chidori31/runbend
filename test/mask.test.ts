import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cli } from '../src/cli.ts';
import { maskNames } from '../src/core/mask.ts';
import { read } from '../src/input/read.ts';

const fixture = {
  format: 'runbend/v1',
  title: 'PrivateCanary / deploy',
  source: 'https://github.com/PrivateCanary/service/actions/runs/71952/attempts/1',
  notes: ['Check PrivateCanary.yaml'],
  model: 'partial',
  skipped: 2,
  jobs: [
    {
      id: 'PrivateCanaryShip',
      name: 'PrivateCanary ship',
      start: 100,
      duration: 10,
      needs: ['PrivateCanaryWeb', 'PrivateCanaryAPI'],
    },
    {
      id: 'PrivateCanaryWeb',
      name: 'PrivateCanary test',
      start: 10,
      duration: 80,
      needs: ['PrivateCanaryBuild'],
      steps: [
        { name: 'PrivateCanary install', duration: 12 },
        { name: 'PrivateCanary install', duration: 8 },
      ],
    },
    {
      id: 'PrivateCanaryAPI',
      name: 'PrivateCanary test',
      start: 10,
      duration: 90,
      needs: ['PrivateCanaryBuild'],
      steps: [
        { name: 'PrivateCanary init', duration: 3 },
        { name: 'PrivateCanary install', duration: 4 },
      ],
    },
    { id: 'PrivateCanaryBuild', name: 'PrivateCanary build', start: 0, duration: 10 },
  ],
};
const template = '<script id="seed" type="application/json">{}</script>';
const local = (...args: string[]) => cli(args, 'test', template);

test('mask names across files, reports, repeated steps and forward references without changing timings', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'runbend-mask-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'PrivateCanary.json');
  const snapshot = join(dir, 'copy.json');
  const html = join(dir, 'copy.html');
  await writeFile(file, JSON.stringify(fixture));
  const pair = [file, '--job', 'PrivateCanaryWeb', '--vs', '--step', 'PrivateCanary install'];
  const original = await local(...pair, '--json');
  assert.match(original.output, /PrivateCanary/);
  const masked = await local(...pair, '--json', '--mask-names', '--html', html, '--snapshot', snapshot);
  const report = JSON.parse(masked.output);
  const copy = await readFile(snapshot, 'utf8');
  const page = await readFile(html, 'utf8');
  const graph = read(JSON.parse(copy));
  assert.deepEqual(maskNames(graph).graph.run, graph.run);
  assert.equal(masked.code, 0);
  assert.deepEqual(report.delta, JSON.parse(original.output).delta);
  assert.deepEqual(
    [report.a.workSaved, report.a.projected, report.b.workSaved, report.b.projected],
    [40, 110, 12, 108],
  );
  assert.equal(graph.run.source, undefined);
  assert.equal(graph.run.model, 'partial');
  assert.equal(graph.run.skipped, 2);
  assert.deepEqual(graph.run.jobs[0].needs, ['j2', 'j3']);
  assert.equal(graph.run.jobs[1].name, graph.run.jobs[2].name);
  assert.deepEqual(
    graph.run.jobs[2].steps.map((s) => s.name),
    ['Step 2', 'Step 1'],
  );
  const seed = JSON.parse(page.split('>')[1].split('<')[0]);
  assert.deepEqual(seed.run, graph.run);
  assert.deepEqual(seed.pinned, { kind: 'jobs', ids: ['j2'], percent: 50 });
  assert.deepEqual(seed.experiment, { kind: 'step', name: 'Step 1', percent: 50 });
  for (const text of [
    masked.output,
    copy,
    page,
    (await local(...pair, '--mask-names')).output,
    (await local('--mask-names', ...pair, '--markdown')).output,
    (await local(file, '--mask-names')).output,
  ]) {
    assert.doesNotMatch(text, /PrivateCanary|71952/i);
  }
  assert.equal(
    (await local(snapshot, '--step', 'Step 1', '--json')).output,
    JSON.stringify(report.b, null, 2),
  );
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), fixture);
  await assert.rejects(local(...pair, '--mask-names', '--snapshot', file), /EEXIST/);
  await assert.rejects(local('--series', file, snapshot), /masked/i);
  await assert.rejects(local('--series', '--demo', '--mask-names'), /unavailable/);
});

test('scoped steps and locked targets take original selectors but emit only local aliases', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'runbend-mask-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'input.json');
  await writeFile(file, JSON.stringify(fixture));
  const args = [
    file,
    '--step',
    'PrivateCanary install',
    '--job',
    'PrivateCanaryWeb',
    '--vs',
    '--target',
    '1:00',
    '--lock',
    'PrivateCanaryAPI',
    '--json',
  ];
  const before = JSON.parse((await local(...args)).output);
  const result = await local(...args, '--mask-names');
  assert.equal(result.code, 2);
  assert.doesNotMatch(result.output, /PrivateCanary/);
  const masked = JSON.parse(result.output);
  assert.deepEqual(masked.a.experiment, { kind: 'step', name: 'Step 1', id: 'j2', percent: 50 });
  assert.deepEqual(masked.b.experiment.locked, ['j3']);
  assert.deepEqual(masked.b.target, before.b.target);
  assert.deepEqual(masked.delta, before.delta);
  await assert.rejects(local(file, '--mask-names', '--step', 'Step 1'), /step/);
  await assert.rejects(local(file, '--mask-names', '--job', 'PrivateCanary test'), /Multiple jobs/);
});
