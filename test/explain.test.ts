import assert from 'node:assert/strict';
import test from 'node:test';
import vite from '../docs/series/vite.json' with { type: 'json' };
import { explain, weightMilli } from '../src/core/explain.ts';
import { read } from '../src/input/read.ts';

const mac = { kind: 'job' as const, name: 'Build&Test: node-26, macos-latest' };
const step = { kind: 'step' as const, name: 'Test' };

test('Windows holds the finish on both Vite attempts where a macOS cut saves no elapsed time', () => {
  for (const [i, wait, cut, minutes] of [
    [5, 24, 105, 23],
    [6, 3, 119, 24],
  ]) {
    const run = explain(read(vite[i]), mac, 50);
    assert.deepEqual([run.minutesBefore, run.minutesAfter], [minutes, minutes - 2]);
    const job = run.jobs.find((j) => j.name === mac.name);
    const windows = run.jobs.find((j) => j.name.endsWith('windows-latest'));
    assert.ok(job && windows);
    assert.deepEqual([job.cut, job.slackBefore, job.slackAfter], [cut, wait, wait + cut]);
    assert.deepEqual([job.minutesBefore, job.minutesAfter], [4, 2]);
    assert.deepEqual([windows.slackBefore, windows.slackAfter], [0, 0]);
    assert.equal(windows.finishBefore - job.finishBefore, wait);
    assert.equal(windows.finishAfter, windows.finishBefore);
  }
  const split = explain(read(vite[0]), mac, 50);
  assert.deepEqual(
    split.jobs.filter((j) => j.slackBefore === 0).map((j) => j.name),
    ['Get changed files', mac.name, 'Build & Test Passed or Skipped'],
  );
  assert.ok(
    split.jobs.some((j) => j.slackBefore > 0 && !j.slackAfter && j.name.endsWith('windows-latest')),
  );
});

test('round job durations individually, excluding fixed waits, with ties and repeated labels intact', () => {
  const snapshot = read({
    format: 'runbend/v1',
    title: 'CI',
    model: 'manual',
    jobs: [
      { id: 'gate', name: 'After', start: 135, duration: 0, needs: ['a', 'b'] },
      {
        id: 'a',
        name: 'Same',
        start: 60,
        duration: 61,
        steps: [
          { name: 'Test', duration: 1 },
          { name: 'Test', duration: 1 },
        ],
      },
      { id: 'b', name: 'Same', start: 61, duration: 60, steps: [{ name: 'Test', duration: 1 }] },
      { id: 'c', name: 'Wait', start: 110, duration: 0 },
    ],
  });
  const result = explain(snapshot, step, 50);
  assert.deepEqual([result.minutesBefore, result.minutesAfter], [3, 2]);
  assert.deepEqual(
    result.jobs.map((j) => [
      j.number,
      j.seconds,
      j.cut,
      j.minutesBefore,
      j.minutesAfter,
      j.slackBefore,
      j.slackAfter,
    ]),
    [
      [1, 61, 1, 2, 1, 0, 1],
      [2, 60, 0, 1, 1, 0, 0],
      [3, 0, 0, 0, 0, 25, 25],
      [4, 0, 0, 0, 0, 0, 0],
    ],
  );
  assert.equal(explain(snapshot, step, 0).minutesAfter, 3);
  assert.equal(explain(snapshot, step, 100).minutesAfter, 2);
  assert.throws(() => explain(snapshot, { kind: 'job', name: 'Same' }, 50), /exact name/);
  const all = explain(
    read({
      format: 'runbend/v1',
      model: 'manual',
      title: 'One',
      jobs: [{ name: 'One', id: 1, start: 72, duration: 60 }],
    }),
    { kind: 'job', name: 'One' },
    100,
  );
  assert.equal(all.minutesBefore, 1);
  assert.equal(all.minutesAfter, 0);
  assert.equal(all.jobs[0].finishAfter, 72);
});

test('an optional local weight uses exact thousandths and rejects partial or ambiguous values', () => {
  for (const [v, n] of [
    ['1', 1000],
    ['0', 0],
    ['10.125', 10125],
    ['1,05', 1050],
    ['0.001', 1],
    ['9999.999', 9999999],
  ] as const) {
    assert.equal(weightMilli(v), n);
  }
  for (const s of [
    '10000',
    '1e2',
    '',
    '-5',
    'Infinity',
    '1,2.3',
    '1.0001',
    '1.',
    ' 2',
    '2+2',
    '3\n',
    '1%',
  ]) {
    assert.equal(weightMilli(s), undefined);
  }
});
