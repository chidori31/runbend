import type { Graph } from './model.ts';
import { replay } from './replay.ts';
import { type Target, targetCuts } from './series.ts';

/** Round the two durations independently. Gaps and changes in start time are not work. */
export function explain(graph: Graph, target: Target, percent: number) {
  const before = replay(graph);
  const after = replay(graph, targetCuts(graph, target, percent));
  let minutesBefore = 0;
  let minutesAfter = 0;
  const jobs = graph.nodes.map(({ job }, i) => {
    const old = before.times[i];
    const next = after.times[i];
    const original = Math.ceil(job.duration / 60);
    const projected = Math.ceil((job.duration - next.cut) / 60);
    minutesBefore += original;
    minutesAfter += projected;
    return {
      number: i + 1,
      name: job.name,
      seconds: job.duration,
      cut: next.cut,
      finishBefore: old.finish,
      finishAfter: next.finish,
      slackBefore: old.slack,
      slackAfter: next.slack,
      minutesBefore: original,
      minutesAfter: projected,
    };
  });
  return { minutesBefore, minutesAfter, jobs };
}

/** At most 1,000 jobs × 129,600 minutes × 9,999,999 thousandths fits in a safe integer. */
export function weightMilli(value: string) {
  const match = /^([0-9]{1,4})(?:[.,]([0-9]{1,3}))?$/.exec(value);
  if (!match) return undefined;
  return Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'));
}
