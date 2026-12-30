import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cli } from '../src/cli.ts';

const run = (...args: string[]) => cli(args, 'test', '');
const demo = (...args: string[]) => run('--series', '--demo', ...args);
const mac = 'Build&Test: node-26, macos-latest';
const label = '=private|<img>@team';
const sample = (id: string, duration: number) => ({
  format: 'runbend/v1',
  title: 'Private project',
  notes: ['internal note'],
  model: 'manual',
  jobs: [
    { id, name: label, start: 0, duration },
    { id: 'win', name: 'Windows', start: 0, duration: 10 },
  ],
});

test('the offline CLI demo reproduces the published 11-run follow-up including zero gains', async () => {
  const { output, code } = await demo('--job', mac, '--json');
  assert.equal(code, 0);
  const r = JSON.parse(output);
  assert.equal(r.format, 'runbend/series-v1');
  assert.equal(r.unit, 'seconds');
  assert.deepEqual(r.target, { kind: 'job', name: mac });
  assert.equal(r.percent, 50);
  assert.deepEqual([r.rows.length, r.median, r.low, r.high, r.improved], [11, 52, 0, 146, 9]);
  assert.equal(r.rows[0].runNumber, 34831);
  assert.match(r.assumption, /observed gaps/);
  const terminal = (await demo('--step', 'Test serve')).output;
  assert.match(terminal, /median 40s/i);
  assert.match(terminal, /11\/11/);
  assert.match(terminal, /31s.*46s/);
  const md = (await demo('--step', 'Test serve', '--markdown')).output;
  assert.match(md, /Runbend estimate/);
  assert.match(md, /34840.*270.*6.*163.*239.*31/);
});

test('discover exact shared names without having to inspect job IDs', async () => {
  const { output } = await demo();
  assert.match(output, /--job/);
  assert.match(output, /Test serve/);
  const list = JSON.parse((await demo('--json')).output);
  assert.equal(list.runs, 11);
  assert.ok(list.targets.some((t: { name: string }) => t.name === mac));
  await assert.rejects(demo('--job', '161260266265'), /exact name/);
  await assert.rejects(demo('--step', 'test serve'), /exact name/);
});

test('CSV uses the web columns and Vite run numbers', async () => {
  const { output } = await demo('--step', 'Test serve', '--csv');
  assert.ok(
    output.startsWith(
      'row,run_number,cut_percent,observed_s,jobs_targeted,work_cut_s,projected_s,saved_s\r\n',
    ),
  );
  assert.match(output, /\r\n6,34840,50,270,6,163,239,31\r\n/);
  assert.equal(output.trim().split('\r\n').length, 12);
});

test('files and arrays preserve order, decimal medians, privacy and literal Markdown', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'runbend-series-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const [a, b, ab] = ['a.json', 'b.json', 'ab.json'].map((name) => join(dir, name));
  const pair = [sample('a', 10), sample('b', 15)];
  await writeFile(a, JSON.stringify(pair[0]));
  await writeFile(b, JSON.stringify(pair[1]));
  await writeFile(ab, JSON.stringify(pair));
  const evaluate = (...files: string[]) => run('--series', '--job', label, ...files);
  const json = (await evaluate(a, b, '--json')).output;
  assert.equal(json, (await evaluate(ab, '--json')).output);
  assert.doesNotMatch(json, /Private project|internal note|\.json/);
  const result = JSON.parse(json);
  assert.equal(result.median, 2.5);
  assert.equal(result.improved, 1);
  assert.equal(result.rows[0].saved, 0);
  assert.equal(result.rows[1].model, 'manual');
  const csv = (await evaluate(b, a, '--csv')).output;
  assert.match(csv, /1,,50,15,1,7,10,5\r\n2,,50,10,1,5,10,0/);
  assert.doesNotMatch(csv, /private|=|<|>|@/i);
  const markdown = (await evaluate(ab, '--percent', '0', '--markdown')).output;
  assert.match(markdown, /0\/2/);
  assert.match(markdown, /\\\|&lt;img&gt;&#64;team/);
  assert.doesNotMatch(markdown, /Private project|internal note/);
  await assert.rejects(evaluate(a), /2.*40/);
  await assert.rejects(evaluate(a, a), /only once/);
  await writeFile(ab, JSON.stringify([{ jobs: [] }]));
  await assert.rejects(evaluate(ab), /runbend\/v1/);
  const attempt = { ...pair[0], source: 'https://github.com/acme/demo/actions/runs/10/attempts/1' };
  await writeFile(ab, JSON.stringify([attempt, attempt]));
  await assert.rejects(evaluate(ab), /same GitHub attempt/);
});

test('reject ambiguous series options, remote inputs and single-run flags before reading files', async () => {
  for (const flags of [
    ['--percent', '20'],
    ['--markdown'],
    ['--csv'],
    ['--job', mac, '--job', mac],
    ['--step', 'a', '--job', mac],
    ['--step', 'x', '--step', 'y'],
    ['--step', 'x', '--percent', '101'],
    ['--job', mac, '--csv', '--markdown'],
    ['--job', mac, '--json', '--csv'],
    ['--demo'],
    ['--vs'],
    ['--workflow', 'missing'],
    ['--auth'],
    ['--html', 'unused'],
    ['--snapshot', 'unused'],
    ['--target', '5m'],
    ['--cap', '60'],
    ['--lock', 'x'],
    ['extra.json'],
  ])
    await assert.rejects(demo(...flags), /--|percentage/, flags.join(' '));
  await assert.rejects(run('--demo', '--csv'), /--series/);
  await assert.rejects(run('--series'), /--demo/);
  await assert.rejects(run('--series', 'https://github.com/acme/demo/actions/runs/1'), /local/);
  await assert.rejects(run('--series', '-', '-'), /stdin/);
  await assert.rejects(run('--series', ...Array(41).fill('missing.json')), /40/);
});

test('--explain opts into per-job names, slack and rounded minutes without changing ordinary exports', async () => {
  const flags = ['--job', mac, '--explain'];
  const text = (await demo(...flags)).output;
  assert.match(text, /34840.*23 → 21 min/);
  assert.match(text, /windows-latest/);
  assert.match(text, /rounded up per job/i);
  const old = JSON.parse((await demo('--job', mac, '--json')).output);
  assert.ok(!('jobs' in old.rows[5]));
  const data = JSON.parse((await demo(...flags, '--json')).output);
  assert.equal(data.format, 'runbend/explain-v1');
  assert.equal(data.rows.length, 11);
  const line = data.rows[5];
  assert.deepEqual(
    [line.runNumber, line.workSaved, line.saved, line.minutesBefore, line.minutesAfter],
    [34840, 105, 0, 23, 21],
  );
  assert.deepEqual(
    line.jobs
      .filter((j: { slackBefore: number }) => j.slackBefore === 0)
      .map((j: { name: string }) => j.name),
    ['Get changed files', 'Build&Test: node-26, windows-latest', 'Build & Test Passed or Skipped'],
  );
  for (const [k, v] of Object.entries(old.rows[5])) assert.deepEqual(line[k], v);
  for (const extra of [
    ['--explain'],
    [...flags, '--csv'],
    [...flags, '--markdown'],
    [...flags, '--explain'],
  ]) {
    await assert.rejects(demo(...extra), /--/);
  }
  await assert.rejects(run('--demo', '--explain'), /--series/);
});
