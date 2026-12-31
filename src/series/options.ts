import type { Graph } from '../core/model.ts';
import type { Target } from '../core/series.ts';
import { byImpact, type RankedTarget, rankSeries, topology, WideSeries } from '../core/shortlist.ts';
import { el, get, t } from './dom.ts';

const dialog = get<HTMLDialogElement>('alternatives');
const list = get<HTMLOListElement>('options');
const kind = get<HTMLSelectElement>('options-kind');
const order = get<HTMLSelectElement>('options-order');
const count = get('options-count');
const back = get<HTMLButtonElement>('options-back');
const next = get<HTMLButtonElement>('options-next');
const size = 5;
let active: AbortController | undefined;

get('options-close').addEventListener('click', () => dialog.close());

/** Only sweep on request. Moving the slider still evaluates a single change. */
export function compareOptions(
  graphs: Graph[],
  percent: number,
  selected: Target,
  seconds: (number: number) => string,
  pick: (option: Target) => void,
) {
  if (dialog.open) return;
  // A new interaction can arrive before the previous asynchronous close event.
  active?.abort();
  list.replaceChildren();
  let results: RankedTarget[] = [];
  try {
    results = rankSeries(graphs, percent);
  } catch (error) {
    if (!(error instanceof WideSeries)) throw error;
  }

  get('options-cut').textContent = `−${percent}%`;
  get('options-wide').hidden = results.length > 0;
  get('options-info').hidden = !results.length;
  dialog.setAttribute('aria-describedby', results.length ? 'options-info' : 'options-wide');
  get('options-content').hidden = !results.length;
  if (!results.length) {
    dialog.showModal();
    return;
  }
  const model = topology(graphs[0]);
  get('options-warning').hidden = !!model && graphs.slice(1).every((g) => topology(g) === model);
  kind.value = 'all';
  order.value = 'wins';
  for (const opt of kind.options) {
    opt.disabled = opt.value !== 'all' && !results.some((r) => r.target.kind === opt.value);
  }
  let start = 0;
  let ranked: RankedTarget[] = [];

  function show() {
    list.start = start + 1;
    list.replaceChildren();
    for (const row of ranked.slice(start, start + size)) {
      const { target } = row;
      const item = el('li');
      const button = el('button');
      button.type = 'button';
      if (target.name === selected.name && target.kind === selected.kind) {
        button.setAttribute('aria-current', 'true');
      }
      const label = el('span');
      const type = target.kind === 'job' ? t('Job', 'Задача', '任务') : t('Step', 'Шаг', '步骤');
      label.append(el('small', type), el('bdi', target.name));
      const wins = el('span');
      wins.append(
        el('small', t('Runs improved', 'С выигрышем', '提前结束次数')),
        `${row.improved} / ${graphs.length}`,
      );
      const median = el('span');
      median.append(el('small', t('Median saved', 'Медиана', '节省中位数')), seconds(row.median));
      button.append(label, wins, median);
      button.addEventListener('click', () => {
        dialog.close();
        pick(target);
      });
      item.append(button);
      list.append(item);
    }
    const end = Math.min(start + size, ranked.length);
    count.textContent = `${start + 1}–${end} / ${ranked.length}`;
    back.disabled = start === 0;
    next.disabled = end === ranked.length;
    get('options-pages').hidden = ranked.length <= size;
    get('options-zero').hidden = ranked.some((r) => r.improved);
  }
  function sort() {
    const subset = results.filter((r) => kind.value === 'all' || r.target.kind === kind.value);
    ranked = byImpact(subset, order.value === 'median' ? 'median' : 'wins');
    start = 0;
    show();
  }
  function move(delta: number) {
    start += delta;
    show();
    list.querySelector('button')?.focus();
  }
  const events = new AbortController();
  active = events;
  const options = { signal: events.signal };
  kind.addEventListener('change', sort, options);
  order.addEventListener('change', sort, options);
  back.addEventListener('click', () => move(-size), options);
  next.addEventListener('click', () => move(size), options);
  // Drop the labels and event handlers along with the dialog, even after Escape.
  dialog.addEventListener(
    'close',
    () => {
      if (dialog.open) return;
      events.abort();
      list.replaceChildren();
    },
    options,
  );
  sort();
  dialog.showModal();
}
