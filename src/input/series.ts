import type { Graph } from '../core/model.ts';
import { sharedTargets } from '../core/series.ts';
import { fileLimit, object, parseJSON, read } from './read.ts';

export const maxRuns = 40;

type Reason = 'count' | 'size' | 'duplicate' | 'format' | 'common' | 'masked' | 'read';

export class SeriesInputError extends Error {
  readonly code: Reason;

  constructor(publicCode: Reason) {
    super(publicCode);
    this.code = publicCode;
  }
}

/** Accept only snapshots. A jobs API response alone may silently change the dependency model. */
export async function snapshots(files: Pick<File, 'size' | 'text'>[]) {
  if (!files.length || files.length > maxRuns) throw new SeriesInputError('count');
  if (files.reduce((sum, file) => sum + file.size, 0) > fileLimit) throw new SeriesInputError('size');
  const graphs: Graph[] = [];
  const sources = new Set<string>();
  for (const file of files) {
    let text: string;
    try {
      text = await file.text();
    } catch {
      throw new SeriesInputError('read');
    }
    const value = parseJSON(text);
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (graphs.length >= maxRuns) throw new SeriesInputError('count');
      if (object(entry).format !== 'runbend/v1') throw new SeriesInputError('format');
      const graph = read(entry);
      if (graph.run.masked) throw new SeriesInputError('masked');
      const source = graph.run.source?.toLowerCase();
      if (source && /\/attempts\/\d+$/.test(source)) {
        if (sources.has(source)) throw new SeriesInputError('duplicate');
        sources.add(source);
      }
      graphs.push(graph);
    }
  }
  if (graphs.length < 2) throw new SeriesInputError('count');
  const targets = sharedTargets(graphs);
  if (!targets.length) throw new SeriesInputError('common');
  return { graphs, targets };
}
