import { evaluate, suggest } from './core/experiment.ts';
import { maskNames } from './core/mask.ts';
import { fetchRun } from './input/github.ts';
import { markdown, parseTime } from './report.ts';

/** Restrict token use to the current repository and read only completed attempts. */
export async function analyzeAction(
  env: Record<string, string | undefined>,
  fetcher: typeof fetch = fetch,
) {
  const repo = env.GITHUB_REPOSITORY ?? '';
  const id = env['INPUT_RUN-ID']?.trim() ?? '';
  const attempt = env.INPUT_ATTEMPT?.trim();
  const raw = env.INPUT_PERCENT?.trim() || '50';
  const goal = env.INPUT_TARGET?.trim();
  const mask = env['INPUT_MASK-NAMES']?.trim().toLowerCase() ?? 'false';
  if (mask !== 'true' && mask !== 'false') throw new Error('Set mask-names to true or false.');
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || !/^[1-9]\d{0,18}$/.test(id)) {
    throw new Error('Provide a completed run-id in the current repository.');
  }
  if (attempt && !/^[1-9]\d{0,5}$/.test(attempt)) throw new Error('Invalid attempt number.');
  if (!/^(?:\d{1,2}|100)$/.test(raw)) throw new Error('Use an integer percent from 0 to 100.');
  const percent = Number(raw);
  const deadline = goal ? parseTime(goal) : undefined;
  const url = `https://github.com/${repo}/actions/runs/${id}${attempt ? `/attempts/${attempt}` : ''}`;
  const source = await fetchRun(url, { token: env.INPUT_TOKEN, fetcher });
  const graph = mask === 'true' ? maskNames(source).graph : source;
  const result = evaluate(
    graph,
    deadline === undefined
      ? suggest(graph, percent)
      : {
          kind: 'target',
          deadline,
          cap: percent,
        },
  );
  const { projection: p, plan } = result;
  const summary = markdown(graph, result);
  if (Buffer.byteLength(summary) > 950000)
    throw new Error('This summary is too large for GitHub Actions.');
  // Never send workflow-provided strings to the runner command channel.
  const outputs = [
    `observed=${graph.baseline}`,
    `projected=${p.elapsed}`,
    `saved=${p.saved}`,
    `work-saved=${p.workSaved}`,
    `model=${graph.run.model}`,
    `feasible=${plan?.feasible ?? 'n/a'}`,
  ].join('\n');
  return { summary, outputs };
}
