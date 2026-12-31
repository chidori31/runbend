import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Job, Run } from '../src/core/model.ts';
import { series, sharedTargets } from '../src/core/series.ts';
import { topology } from '../src/core/shortlist.ts';
import { read } from '../src/input/read.ts';
import sample from '../src/input/sample.json' with { type: 'json' };

function data(name: string) {
  return JSON.parse(readFileSync(new URL(`../docs/series/${name}.json`, import.meta.url), 'utf8'));
}

const runs: Run[] = data('vite');
const graphs = runs.map((run) => read(run));
const mac = { kind: 'job', name: 'Build&Test: node-26, macos-latest' } as const;
const win = { kind: 'job', name: 'Build&Test: node-26, windows-latest' } as const;
const step = { kind: 'step', name: 'Test serve' } as const;

test('the sample keeps the original attempt separate and includes every eligible row in order', () => {
  const window: [number, number, number, string, boolean][] = data('window');
  assert.deepEqual(
    window.map((r) => r[0]),
    Array.from({ length: 26 }, (_, i) => 34831 + i),
  );
  assert.equal(window.filter((r) => r[3] === 'success').length, 12);
  const eligible = window.filter((r) => r[3] === 'success' && r[0] !== 34833);
  assert.deepEqual(
    window.filter((r) => r[4]),
    eligible,
  );
  assert.equal(eligible.length, 11);
  assert.deepEqual(
    runs.map((r) => r.source),
    eligible.map(
      ([, id, attempt]) => `https://github.com/vitejs/vite/actions/runs/${id}/attempts/${attempt}`,
    ),
  );
  assert.ok(!runs.some((r) => r.source === sample.source));
  const topology = (jobs: Job[]) =>
    jobs.map((j) => [j.name, j.needs.map((n) => jobs.find((p) => p.id === n)?.name).sort()]).sort();
  for (const r of runs) {
    assert.equal(r.model, 'needs');
    assert.deepEqual(r.notes, []);
    assert.deepEqual(topology(r.jobs), topology(sample.jobs));
  }
});

test('published claims hold for the original reference and the eleven follow-ups', () => {
  const results = series(graphs, mac, 50);
  assert.deepEqual(
    results.rows.map((r) => r.saved),
    [28, 20, 102, 106, 52, 0, 0, 40, 146, 86, 99],
  );
  assert.equal(results.median, 52);
  assert.equal(results.improved, 9);
  assert.equal(series(graphs, win, 50).improved, 2);
  const all = series(graphs, step, 50);
  assert.deepEqual([all.median, all.low, all.high, all.improved], [40, 31, 46, 11]);
  assert.ok(all.rows.every((r) => r.affectedJobs === 6));
  assert.deepEqual(series([read(sample), ...graphs], mac, 50).rows[0], {
    baseline: 376,
    elapsed: 218,
    saved: 158,
    workSaved: 177,
    affectedJobs: 1,
  });
});

const next: Run[] = data('vite-later');
const later = next.map((run) => read(run));

test('the next window includes every comparable first-attempt success, in order', () => {
  const rows: [number, number, number, string, boolean][] = data('window-later');
  assert.deepEqual(
    rows.map((r) => r[0]),
    Array.from({ length: 23 }, (_, i) => 34857 + i),
  );
  assert.equal(rows.filter((r) => r[3] === 'failure').length, 9);
  assert.equal(rows.filter((r) => r[2] > 1).length, 1);
  const eligible = rows.filter((r) => r[2] === 1 && r[3] === 'success');
  assert.deepEqual(
    rows.filter((r) => r[4]),
    eligible,
  );
  assert.equal(eligible.length, 13);
  assert.deepEqual(
    next.map((r) => r.source),
    eligible.map(([, id]) => `https://github.com/vitejs/vite/actions/runs/${id}/attempts/1`),
  );
  assert.equal(new Set([...runs, ...next].map((r) => r.source)).size, 24);
  for (const graph of later) {
    assert.equal(topology(graph), topology(read(sample)));
    assert.deepEqual(graph.run.notes, []);
  }
});

test('the same three 50% cuts on the later window preserve zeroes and the Linux handoff', () => {
  const results = series(later, mac, 50);
  assert.deepEqual(
    results.rows.map((r) => r.saved),
    [0, 0, 58, 140, 164, 68, 41, 115, 0, 47, 8, 5, 72],
  );
  assert.deepEqual([results.median, results.improved], [47, 10]);
  const windows = series(later, win, 50);
  assert.deepEqual([windows.median, windows.improved, windows.high], [0, 3, 50]);
  const shared = series(later, step, 50);
  assert.deepEqual([shared.low, shared.median, shared.high, shared.improved], [33, 39, 48, 13]);
  assert.ok(shared.rows.every((r) => r.affectedJobs === 6));
  const linux = next[2].jobs.find((j) => j.name === 'Build&Test: node-20, ubuntu-latest');
  assert.ok(linux);
  assert.equal(linux.start + linux.duration, 199);
  assert.deepEqual(results.rows[2], {
    baseline: 267,
    elapsed: 209,
    workSaved: 114,
    saved: 58,
    affectedJobs: 1,
  });
});

// Independently recompute the Vite finish from the six branches and the final gate.
test('all displayed percentages agree with the Vite matrix join, including ties and zeroes', () => {
  const targets = [mac, win, step];
  const both = [...graphs, ...later];
  const available = sharedTargets(both);
  for (const target of targets) {
    assert.ok(available.some((t) => t.name === target.name && t.kind === target.kind));
    for (let percent = 0; percent <= 100; percent++) {
      const { rows } = series(both, target, percent);
      for (const [index, run] of [...runs, ...next].entries()) {
        const jobs = run.jobs;
        const matrix = jobs.filter((j) => j.name.startsWith('Build&Test:'));
        assert.equal(matrix.length, 6);
        const end = (j: Job) => j.start + j.duration;
        const gate = jobs.find((j) => j.name === 'Build & Test Passed or Skipped');
        assert.ok(gate);
        const tail = end(gate) - Math.max(...matrix.map(end));
        const others = jobs.filter((j) => j !== gate && !matrix.includes(j));
        const cut = (j: Job) => {
          const length =
            target.kind === 'job'
              ? j.name === target.name
                ? j.duration
                : 0
              : j.steps.filter((s) => s.name === target.name).reduce((a, s) => a + s.duration, 0);
          return Math.floor((length * percent) / 100);
        };
        const last = Math.max(...matrix.map((j) => end(j) - cut(j)));
        const elapsed = Math.max(...others.map(end), last + tail);
        assert.equal(rows[index].elapsed, elapsed);
        assert.equal(rows[index].saved, Math.max(...jobs.map(end)) - elapsed);
        assert.equal(
          rows[index].workSaved,
          matrix.reduce((a, j) => a + cut(j), 0),
        );
      }
    }
  }
});
