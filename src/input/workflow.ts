import { parseDocument } from 'yaml';
import type { Job, Run } from '../core/model.ts';
import { limits } from '../core/model.ts';

interface Definition {
  key: string;
  label: string;
  parts: string[];
  needs: string[];
  matrix: boolean;
  reusable: boolean;
}

const expression = /\$\{\{[^{}]{1,512}\}\}/g;

/** Read a bounded subset of the workflow. No expression or action is executed. */
function definitions(text: string): Definition[] {
  if (text.length > 1024 * 1024) throw new Error('Workflow exceeds 1 MiB.');
  const doc = parseDocument(text, { schema: 'core', logLevel: 'silent', prettyErrors: false });
  if (doc.errors.length) throw new Error('Invalid workflow YAML.');
  const root = doc.toJS({ mapAsMap: true, maxAliasCount: 50 });
  const jobs = root instanceof Map ? root.get('jobs') : null;
  if (!(jobs instanceof Map) || jobs.size > limits.jobs || !jobs.size)
    throw new Error('Missing workflow jobs.');
  const result: Definition[] = [];
  for (const [key, value] of jobs) {
    if (typeof key !== 'string' || !(value instanceof Map)) throw new Error('Invalid job definition.');
    const needs = value.get('needs') ?? [];
    const list = Array.isArray(needs) ? needs : [needs];
    if (list.length > limits.jobs || list.some((x) => typeof x !== 'string'))
      throw new Error('Invalid needs list.');
    const name = value.get('name') ?? key;
    if (typeof name !== 'string' || name.length > 1024) throw new Error('Invalid job name.');
    const label = name.trim();
    const strategy = value.get('strategy');
    result.push({
      key,
      label,
      parts: label.split(expression),
      needs: [...new Set<string>(list)],
      matrix: strategy instanceof Map && strategy.has('matrix'),
      reusable: value.has('uses'),
    });
  }
  return result;
}

/** Match literal portions in order. Never feed workflow strings to RegExp. */
function template(parts: string[], name: string): boolean {
  if (parts.length === 1 || !parts.some((p) => /[A-Za-z0-9\u0080-\uffff]/.test(p))) return false;
  const last = parts[parts.length - 1];
  if (!name.startsWith(parts[0]) || !name.endsWith(last)) return false;
  let pos = parts[0].length;
  for (let i = 1; i < parts.length - 1; i++) {
    const found = name.indexOf(parts[i], pos);
    if (found === -1) return false;
    pos = found + parts[i].length;
  }
  return pos <= name.length - last.length;
}

function score(def: Definition, name: string): number {
  if (name === def.label) return 4;
  if (def.reusable && name.startsWith(`${def.label} / `)) return 3;
  if (def.matrix && name.startsWith(`${def.label} (`) && name.endsWith(')')) return 2;
  if (template(def.parts, name)) return 1;
  return 0;
}

type Links = Pick<Run, 'model' | 'notes'> & { jobs: Job[] };

/** A missing parent makes the entire join uncertain. Pin that start instead. */
export function linkJobs(jobs: Job[], yaml?: string, fixedStarts?: ReadonlySet<string>): Links {
  const fixed = (reason: string): Links => ({ jobs, model: 'fixed', notes: [reason] });
  if (!yaml?.trim()) return fixed('No workflow YAML. All jobs keep their original start times.');
  let defs: Definition[];
  try {
    defs = definitions(yaml);
  } catch {
    return fixed('Could not read the workflow job definitions. Start times are fixed.');
  }
  const matches = new Map<string, Definition>();
  const groups = new Map<string, Job[]>();
  let reusable = false;
  for (const job of jobs) {
    let best = 0;
    let match: Definition | undefined;
    for (const def of defs) {
      const current = score(def, job.name);
      if (current > best) {
        best = current;
        match = def;
      } else if (current === best) match = undefined;
    }
    if (!match) continue;
    if (match.reusable) reusable = true;
    matches.set(job.id, match);
    let list = groups.get(match.key);
    if (!list) {
      list = [];
      groups.set(match.key, list);
    }
    list.push(job);
  }
  if (!matches.size)
    return fixed('No job names matched the workflow unambiguously. Start times are fixed.');
  const notes: string[] = [];
  const unknown = jobs.length - matches.size;
  if (unknown) notes.push(`${unknown} job(s) could not be matched by name. Their starts are fixed.`);
  if (reusable)
    notes.push('Reusable workflow calls use outer dependencies only. Internal waits stay fixed.');
  let uncertain = 0;
  let budget = limits.edges;
  const linked = jobs.map((job) => {
    const def = matches.get(job.id);
    // Cancelled jobs without a runner stay fixed but can still be parents.
    if (!def?.needs.length || fixedStarts?.has(job.id)) return job;
    const needs: string[] = [];
    for (const key of def.needs) {
      const parents = groups.get(key);
      if (
        !parents ||
        needs.length + parents.length > budget ||
        parents.some((p) => p.id === job.id || p.start + p.duration > job.start)
      ) {
        uncertain++;
        return job;
      }
      for (const p of parents) needs.push(p.id);
    }
    budget -= needs.length;
    return { ...job, needs };
  });
  if (uncertain)
    notes.push(
      `${uncertain} join(s) have absent, skipped or inconsistent parents. Their starts are fixed.`,
    );
  return { jobs: linked, model: notes.length ? 'partial' : 'needs', notes };
}
