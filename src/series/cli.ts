import vite from '../../docs/series/vite.json' with { type: 'json' };
import windowRows from '../../docs/series/window.json' with { type: 'json' };
import { explain } from '../core/explain.ts';
import { series, type Target } from '../core/series.ts';
import { fileLimit } from '../input/read.ts';
import { maxRuns, SeriesInputError, snapshots } from '../input/series.ts';
import { assumption, md, models } from '../report.ts';
import { seriesCSV } from './csv.ts';

const messages: Record<SeriesInputError['code'], string> = {
  read: 'Unable to read a snapshot. Check that the input is still accessible.',
  masked: 'Masked names apply to one run only. Choose the original snapshots.',
  count: `Use 2–${maxRuns} snapshots in total.`,
  size: 'The series exceeds 16 MiB in total.',
  duplicate: 'The same GitHub attempt appears twice. Remove the duplicate.',
  format: 'Supply runbend/v1 snapshots created with --snapshot.',
  common: 'No unambiguous job or shared step appears in every run.',
};

async function load(paths: string[], local: (path: string, maximum: number) => Promise<string>) {
  if (paths.length > maxRuns) throw new Error(messages.count);
  if (paths.some((path) => /^https?:/i.test(path)))
    throw new Error('Use local files with --series. Save each run with --snapshot first.');
  if (paths.filter((path) => path === '-').length > 1) throw new Error('Only one input can use stdin.');
  if (new Set(paths).size !== paths.length) throw new Error('Pass each snapshot path only once.');
  const files: Blob[] = [];
  if (!paths.length) files.push(new Blob([JSON.stringify(vite)]));
  let remaining = fileLimit;
  for (const path of paths) {
    const file = new Blob([await local(path, remaining)]);
    remaining -= file.size;
    if (remaining < 0) throw new Error(messages.size);
    files.push(file);
  }
  try {
    return await snapshots(files);
  } catch (error) {
    if (error instanceof SeriesInputError) throw new Error(messages[error.code]);
    throw error;
  }
}

interface Options {
  target?: Target;
  explainJobs?: boolean;
  percent: number;
  format: 'terminal' | 'json' | 'markdown' | 'csv';
}

export async function seriesOutput(
  paths: string[],
  local: (path: string, maximum: number) => Promise<string>,
  { target, percent, format, explainJobs }: Options,
) {
  const { graphs, targets } = await load(paths, local);
  const runs = graphs.length;
  if (!target) {
    if (format === 'json')
      return JSON.stringify({ format: 'runbend/targets-v1', runs, targets }, null, 2);
    return [
      `${runs} runs · Choose one exact name with --job or --step.`,
      '',
      ...(['job', 'step'] as const).flatMap((kind) => {
        const labels = targets.filter((t) => t.kind === kind).map((t) => `  ${t.name}`);
        return labels.length ? [`--${kind}`, ...labels] : [];
      }),
    ].join('\n');
  }
  if (!targets.some((t) => t.kind === target.kind && t.name === target.name))
    throw new Error('Choose an exact name shared by every run. Omit --job and --step to list names.');

  const numbers = paths.length ? [] : windowRows.filter((r) => r[4]).map((r) => Number(r[0]));
  const result = series(graphs, target, percent);
  if (format === 'csv') return seriesCSV(result, percent, numbers);
  const explanations = explainJobs ? graphs.map((g) => explain(g, target, percent)) : undefined;
  const rows = result.rows.map((m, i) => ({
    row: i + 1,
    runNumber: numbers[i],
    model: graphs[i].run.model,
    ...m,
  }));
  if (format === 'json') {
    if (explanations) {
      return JSON.stringify(
        {
          format: 'runbend/explain-v1',
          units: {
            time: 'seconds',
            minutesBefore: 'whole minutes per job, rounded up',
            minutesAfter: 'whole minutes per job, rounded up',
          },
          target,
          percent,
          assumption,
          ...result,
          rows: rows.map((row, i) => ({ ...row, ...explanations[i] })),
        },
        null,
        2,
      );
    }
    return JSON.stringify(
      { format: 'runbend/series-v1', unit: 'seconds', target, percent, assumption, ...result, rows },
      null,
      2,
    );
  }

  const modelNames = [...new Set(rows.map((r) => models[r.model]))].join(', ');
  const name = format === 'markdown' ? md(target.name) : target.name;
  const title = `Runbend estimate · Cut ${target.kind} “${name}” by ${percent}%`;
  const stats = `Median ${result.median}s saved · ${result.improved}/${runs} earlier finishes · range ${result.low}s–${result.high}s`;
  const note = `${modelNames}. ${assumption}`;
  const headers = [
    paths.length ? 'Row' : 'Vite run',
    'Observed',
    'Jobs',
    'Work cut',
    'Projected',
    'Saved',
  ];
  const values = rows.map((r) =>
    [r.runNumber ?? r.row, r.baseline, r.affectedJobs, r.workSaved, r.elapsed, r.saved].map(String),
  );
  if (format === 'markdown') {
    return [
      `### ${title}`,
      '',
      `**${stats}**`,
      '',
      `| ${headers.join(' | ')} |`,
      `|${' ---: |'.repeat(headers.length)}`,
      ...values.map((row) => `| ${row.join(' | ')} |`),
      '',
      `Times in seconds. ${note}`,
    ].join('\n');
  }
  const extra = explanations
    ? [
        '',
        'Job durations rounded up per job. Estimates exclude gaps and billing rules.',
        'Zero slack means a delay would move the finish. Ties are included.',
        ...explanations.flatMap((e, i) => {
          const row = rows[i];
          const id = row.runNumber ? `#${row.runNumber}` : `Row ${row.row}`;
          const names = (key: 'slackBefore' | 'slackAfter') =>
            e.jobs
              .filter((j) => !j[key])
              .map((j) => `[${j.number}] ${j.name}`)
              .join(' · ');
          return [
            '',
            `${id} · ${e.minutesBefore} → ${e.minutesAfter} min · ${row.workSaved}s less work · ${row.saved ? `${row.saved}s earlier` : 'same finish'}`,
            `  Zero slack before  ${names('slackBefore')}`,
            `  Zero slack after   ${names('slackAfter')}`,
            ...e.jobs
              .filter((j) => j.cut > 0)
              .map(
                (j) =>
                  `  [${j.number}] ${j.name} · ${j.seconds} → ${j.seconds - j.cut}s · ${j.minutesBefore} → ${j.minutesAfter} min · slack ${j.slackBefore} → ${j.slackAfter}s`,
              ),
          ];
        }),
      ]
    : [];
  const lines = [headers, ...values];
  const widths = headers.map((_, i) => Math.max(...lines.map((row) => row[i].length)));
  return [
    title,
    stats,
    '',
    ...lines.map((row) => row.map((v, i) => v.padStart(widths[i])).join('  ')),
    '',
    `Times in seconds. ${note}`,
    ...extra,
  ].join('\n');
}
