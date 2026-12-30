import assert from 'node:assert/strict';
import test from 'node:test';
import vite from '../docs/series/vite.json' with { type: 'json' };
import { byImpact, rankSeries, topology, WideSeries } from '../src/core/shortlist.ts';
import { read } from '../src/input/read.ts';

test('a different ranking answers how often a change helps and how much it typically saves', () => {
  const graphs = vite.map((run) => read(run));
  const results = rankSeries(graphs, 50);
  assert.equal(results.length, 31);
  assert.equal(new Set(graphs.map(topology)).size, 1);
  assert.ok(topology(graphs[0]));
  const [steady] = byImpact(results, 'wins');
  const [large] = byImpact(results, 'median');
  assert.deepEqual(
    [steady.target, steady.median, steady.improved, steady.low, steady.high],
    [{ kind: 'step', name: 'Test serve' }, 40, 11, 31, 46],
  );
  assert.deepEqual(
    [large.target, large.median, large.improved, large.low, large.high],
    [{ kind: 'job', name: 'Build&Test: node-26, macos-latest' }, 52, 9, 0, 146],
  );
  assert.ok(rankSeries(graphs, 0).every((item) => item.high === 0));
  assert.deepEqual(byImpact([large, steady], 'wins'), [steady, large]);
  assert.throws(() => rankSeries([graphs[0]], 50), /two runs/);
});

test('matching is independent of IDs, timestamps, order and delimiters, but requires full dependencies', () => {
  const a = { id: '1', name: 'Build/Publish', start: 0, duration: 7 };
  const b = { id: '2', name: 'Lint', start: 0, duration: 5 };
  const c = { id: '3', name: 'Gate', needs: ['1', '2'], start: 10, duration: 2 };
  const run = (jobs: unknown[], model = 'needs') =>
    read({ format: 'runbend/v1', title: 'CI', model, jobs });
  const left = topology(run([a, b, c]));
  assert.ok(left);
  assert.equal(left, topology(run([b, { ...a, id: '4', duration: 8 }, { ...c, needs: ['2', '4'] }])));
  assert.notEqual(left, topology(run([a, b, { ...c, needs: ['1'] }])));
  assert.notEqual(left, topology(run([{ ...a, name: 'Build' }, { ...b, name: 'Publish/Lint' }, c])));
  assert.equal(topology(run([a, { ...b, name: a.name }])), undefined);
  assert.equal(topology(run([a, b], 'partial')), undefined);
});

test('refuse a pathological sweep without affecting ordinary single-target analysis', () => {
  const steps = Array.from({ length: 1700 }, (_, i) => ({ name: String(i), duration: 1 }));
  const graph = read({
    format: 'runbend/v1',
    title: 'CI',
    model: 'needs',
    jobs: [{ id: 'a', name: 'Build', start: 0, duration: 2000, steps }],
  });
  assert.throws(() => rankSeries([graph, graph], 50), WideSeries);
});
