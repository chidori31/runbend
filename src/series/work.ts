import { explain, weightMilli } from '../core/explain.ts';
import type { Graph } from '../core/model.ts';
import type { Measurement, Target } from '../core/series.ts';
import { clock } from '../report.ts';
import { el, get, t } from './dom.ts';

type Job = ReturnType<typeof explain>['jobs'][number];
const all = get<HTMLInputElement>('work-all');
const weighted = get<HTMLInputElement>('work-weighted');
const reset = get<HTMLButtonElement>('work-reset');
const total = get('work-total');
const list = get('work-list');
const size = 10;
const units = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 3 });
let weights = new WeakMap<Graph, Map<number, string>>();
const unitS = t('s', ' с', ' 秒');
let current: Map<number, string>;
let jobs: Job[] = [];
let start = 0;
const relevant = (j: Job) => j.cut > 0 || !j.slackBefore || !j.slackAfter;
const delta = (j: Job) => j.minutesBefore - j.minutesAfter;

function updateTotal() {
  if (!weighted.checked) return;
  let amount = 0;
  let invalid: number | undefined;
  for (const j of jobs) {
    if (!delta(j)) continue;
    const value = weightMilli(current.get(j.number) ?? '1');
    if (value === undefined) {
      invalid = j.number;
      break;
    }
    amount += value * delta(j);
  }
  total.textContent =
    invalid === undefined
      ? `${t('Estimated units saved', 'Экономия в условных единицах', '预计节省的单位数')} · ${units.format(amount / 1000)}`
      : `${t('Check the weight for job', 'Проверьте вес задачи', '请检查此任务的权重')} ${invalid}`;
}

function control(j: Job) {
  const box = el('label', t('Units per minute', 'Единиц за минуту', '每分钟的单位数'));
  box.className = 'job-weight';
  const input = el('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.setAttribute('aria-describedby', 'work-help');
  box.append(el('span', ` · ${j.number} · ${j.name}`));
  box.lastElementChild?.classList.add('assist');
  input.value = current.get(j.number) ?? '1';
  const display = el('strong');
  function show() {
    const value = weightMilli(input.value);
    input.setAttribute('aria-invalid', String(value === undefined));
    display.textContent =
      value === undefined
        ? t('Check value', 'Проверьте значение', '请检查输入')
        : `× ${delta(j)} ${t('min', 'мин', '分钟')} = ${units.format((value * delta(j)) / 1000)}`;
  }
  show();
  input.addEventListener('input', () => {
    current.set(j.number, input.value);
    show();
    updateTotal();
  });
  box.append(input, display);
  return box;
}

function jobRow(j: Job) {
  const row = el('li');
  const label = el('strong', `${j.number}. ${j.name}`);
  label.className = 'job-name';
  row.append(label);
  const fields: [string, number, number][] = [
    [t('Duration, s', 'В работе, с', '耗时（秒）'), j.seconds, j.seconds - j.cut],
    [t('Finish, s', 'Финиш, с', '结束时间（秒）'), j.finishBefore, j.finishAfter],
    [t('Slack, s', 'Запас, с', '时间余量（秒）'), j.slackBefore, j.slackAfter],
    [t('Minutes', 'Минуты', '分钟数'), j.minutesBefore, j.minutesAfter],
  ];
  for (const [i, [name, before, after]] of fields.entries()) {
    const cell = el('div');
    const fmt = (n: number) => {
      const value = el('b', String(n));
      if (i === 2 && !n) value.className = 'no-slack';
      return value;
    };
    const pair = el('span');
    pair.append(fmt(before), ' → ', fmt(after));
    cell.append(el('small', name), pair);
    row.append(cell);
  }
  if (weighted.checked && delta(j)) row.append(control(j));
  return row;
}

function renderPage() {
  const entries = all.checked ? jobs : jobs.filter(relevant);
  const next = entries.slice(start, start + size);
  list.replaceChildren(...next.map(jobRow));
  get('work-pages').hidden = entries.length <= size;
  get('work-back').setAttribute('aria-disabled', String(start === 0));
  get('work-more').setAttribute('aria-disabled', String(start + size >= entries.length));
  get('work-count').textContent = `${start + 1}–${start + next.length} / ${entries.length}`;
  reset.hidden = get('work-help').hidden = total.hidden = !weighted.checked;
  updateTotal();
}

for (const input of [all, weighted])
  input.addEventListener('change', () => {
    start = 0;
    renderPage();
  });
reset.addEventListener('click', () => {
  current.clear();
  renderPage();
});
for (const [id, direction] of [
  ['work-back', -1],
  ['work-more', 1],
] as const) {
  const button = get(id);
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    start += direction * size;
    renderPage();
    list.focus();
  });
}

export function resetWork() {
  weights = new WeakMap();
  current = new Map();
  weighted.checked = false;
  all.checked = false;
  jobs = [];
  list.replaceChildren();
  total.textContent = '';
  for (const id of [
    'work-title',
    'work-target',
    'work-count',
    'work-minutes',
    'work-time',
    'work-cut',
    'work-saved',
  ])
    get(id).textContent = '';
  reset.hidden = get('work-help').hidden = total.hidden = true;
}

export function workDetails(
  graph: Graph,
  name: string,
  choice: Target,
  percent: number,
  m: Measurement,
) {
  const detail = explain(graph, choice, percent);
  start = 0;
  jobs = detail.jobs;
  current = weights.get(graph) ?? new Map();
  weights.set(graph, current);
  get('work-title').textContent = name;
  get('work-target').textContent = `${choice.name} · −${percent}%`;
  get('work-time').textContent = `${clock(m.baseline)} → ${clock(m.elapsed)}`;
  get('work-saved').textContent = m.saved
    ? `${t('Time saved', 'Выигрыш', '流程节省')} · ${m.saved}${unitS}`
    : t('Same finish', 'Финиш не изменился', '结束时间不变');
  get('work-minutes').textContent = `${detail.minutesBefore} → ${detail.minutesAfter}`;
  get('work-cut').textContent =
    `${t('Job time saved', 'Экономия на задачах', '任务耗时合计减少')} · ${m.workSaved}${unitS}`;
  renderPage();
}
