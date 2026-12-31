import type { Experiment } from '../core/experiment.ts';
import { type Summary, series, sharedTargets, type Target } from '../core/series.ts';
import { read } from '../input/read.ts';
import { SeriesInputError, snapshots } from '../input/series.ts';
import { clock } from '../report.ts';
import { scenarioLink } from '../ui/share.ts';
import { Session } from '../ui/state.ts';
import { seriesCard } from './card.ts';
import { seriesCSV } from './csv.ts';

import { el, get, t } from './dom.ts';
import { compareOptions } from './options.ts';
import { resetWork, workDetails } from './work.ts';

const work = get<HTMLDetailsElement>('work');
const publicLink = get<HTMLAnchorElement>('work-link');
const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
type Fixtures = { runs: unknown[]; numbers: number[] };
const fixtures = JSON.parse(get('fixtures').textContent ?? '') as Fixtures & { later: Fixtures };
function period(data: Fixtures, id: string, title: string) {
  const graphs = data.runs.map((run) => read(run));
  const button = get<HTMLButtonElement>(id);
  return { graphs, targets: sharedTargets(graphs), numbers: data.numbers, button, title };
}
const first = period(fixtures, 'early', t('Vite · 11 runs', 'Vite · 11 запусков', 'Vite · 11 次运行'));
const later = period(
  fixtures.later,
  'later',
  t('Vite · 13 runs', 'Vite · 13 запусков', 'Vite · 13 次运行'),
);
const periods = [first, later];
let active = first;
const cut = get<HTMLInputElement>('cut');
const target = get<HTMLSelectElement>('target');
const open = get<HTMLButtonElement>('open');
const choose = get<HTMLButtonElement>('choose');
const guide = get<HTMLDetailsElement>('start');
const languages = document.querySelectorAll<HTMLAnchorElement>('nav a[hreflang]');
if (location.protocol === 'file:') {
  for (const link of languages) {
    if (link.pathname.endsWith('/')) link.pathname += 'index.html';
  }
}
const files = get<HTMLInputElement>('files');
// Link only to the clean static build, never serialize a tab containing imported data.
get('offline').hidden = location.protocol === 'file:';
const restore = get<HTMLButtonElement>('restore');
const bars = get('bars');
const rows = get('rows');
const format = new Intl.NumberFormat(document.documentElement.lang, {
  maximumFractionDigits: 1,
  useGrouping: false,
});
const seconds = (n: number) => format.format(n) + t('s', ' с', ' 秒');
const initial = get('intro').cloneNode(true) as HTMLElement;
const scenarios: Record<string, Target> = {
  mac: { kind: 'job', name: 'Build&Test: node-26, macos-latest' },
  windows: { kind: 'job', name: 'Build&Test: node-26, windows-latest' },
  step: { kind: 'step', name: 'Test serve' },
};
let graphs = first.graphs;
let targets = first.targets;
let details: Summary;
let index = 5;
const local = () => graphs !== active.graphs;
const selected = () => targets[Number(target.value)];
const current = () => cut.valueAsNumber;
const number = (i: number) => (local() ? i + 1 : active.numbers[i]);
const names = (i: number) => (local() ? `${i + 1} · ${graphs[i].run.title}` : `#${number(i)}`);
const kindName = (kind: Target['kind']) =>
  kind === 'job' ? t('Job', 'Задача', '任务') : t('Step', 'Шаг', '步骤');
const preset = (input: string) => (Object.hasOwn(scenarios, input) ? input : 'mac');
const equal = (a: Target, b: Target) => a.name === b.name && a.kind === b.kind;

function fillOptions() {
  target.replaceChildren();
  for (const kind of ['job', 'step'] as const) {
    const group = el('optgroup');
    group.label = kindName(kind);
    for (const [i, tgt] of targets.entries()) {
      if (tgt.kind === kind) group.append(new Option(tgt.name, String(i)));
    }
    if (group.childElementCount) target.append(group);
  }
}

function inspect(i: number) {
  index = i;
  for (const [k, btn] of Array.from(bars.children).entries())
    btn.setAttribute('aria-pressed', String(k === i));
  const result = details.rows[i];
  const graph = graphs[i];
  get('attempt').textContent = names(i);
  get('result').textContent =
    `${clock(result.baseline)} → ${clock(result.elapsed)} · ${t('work cut', 'снято работы', '任务耗时合计减少')} ${seconds(result.workSaved)} · ${t('saved', 'выигрыш', '整个流程节省')} ${seconds(result.saved)}`;
  languageTarget();
  if (work.open) drawWork();
  const source = get<HTMLAnchorElement>('source');
  const replay = get<HTMLAnchorElement>('replay');
  for (const a of [source, replay]) {
    a.hidden = true;
    a.removeAttribute('href');
  }
  // File imports are never converted to remote links, even when a snapshot has a source.
  if (local()) return;
  const { name, kind } = selected();
  const percent = current();
  const exp: Experiment =
    kind === 'step'
      ? { kind, name, percent }
      : { kind: 'jobs', ids: graph.run.jobs.filter((j) => j.name === name).map((j) => j.id), percent };
  const link = scenarioLink(new Session(graph, 'public', exp));
  if (link) {
    replay.href = link;
    replay.hidden = false;
  }
  if (graph.run.source) {
    source.href = graph.run.source;
    source.hidden = false;
  }
}

function drawWork() {
  workDetails(graphs[index], names(index), selected(), current(), details.rows[index]);
}

// The two menus can be ordered differently. Compare the same kind and name,
// never the position of an option or a missing measurement treated as zero.
function showPeriods(choice: Target) {
  for (const p of periods) {
    const same = p === active;
    const available = p.targets.some((candidate) => equal(candidate, choice));
    p.button.setAttribute('aria-pressed', String(same));
    p.button.disabled = !available;
    const label = p.button.querySelector('small');
    if (!label) continue;
    if (!available) {
      label.textContent = t('Missing from some runs', 'Есть не во всех запусках', '部分运行中没有此项');
      continue;
    }
    const result = same ? details : series(p.graphs, choice, current());
    const hits = `${result.improved}/${p.graphs.length}`;
    const median = seconds(result.median);
    label.textContent = t(
      `Median ${median} · ${hits} faster`,
      `Медиана ${median} · быстрее в ${hits}`,
      `中位数 ${median} · ${hits} 次提前结束`,
    );
  }
}

function draw() {
  const choice = selected();
  details = series(graphs, choice, current());
  if (!local()) showPeriods(choice);
  const { median, low, high, improved } = details;
  const count = details.rows.length;
  get('amount').textContent = `${cut.value}%`;
  cut.setAttribute('aria-valuetext', `${cut.value}%`);
  get('median').textContent = seconds(median);
  get('hits').textContent = `${improved} / ${count}`;
  get('range').textContent = `${low}–${seconds(high)}`;
  for (const button of document.querySelectorAll<HTMLButtonElement>('#presets button')) {
    const which = scenarios[button.dataset.case ?? ''];
    button.setAttribute('aria-pressed', String(equal(choice, which)));
  }
  const max = Math.max(1, high);
  bars.replaceChildren();
  rows.replaceChildren();
  bars.style.setProperty('--count', String(count));
  bars.style.minWidth = `${count * (count > 11 ? 32 : 24)}px`;
  for (const [i, row] of details.rows.entries()) {
    const btn = el('button');
    btn.type = 'button';
    const title = `${names(i)} · ${t('saved', 'выигрыш', '整个流程节省')} ${seconds(row.saved)}`;
    btn.title = title;
    btn.addEventListener('click', () => inspect(i));
    const fill = el('span');
    fill.className = 'fill';
    fill.style.height = `${(100 * row.saved) / max}%`;
    if (!row.saved) fill.style.minHeight = '1px';
    const value = el('strong', String(row.saved));
    if (row.saved >= 1000) value.className = 'rotate';
    fill.append(value);
    const track = el('span');
    track.className = 'track';
    track.append(fill);
    const saved = el('span', t('Seconds saved', 'Выигрыш в секундах', '节省时间（秒）'));
    const ordinal = el('span', t('Run', 'Запуск', '运行'));
    saved.className = ordinal.className = 'assist';
    btn.append(saved, track, ordinal, el('span', String(i + 1)));
    bars.append(btn);
    const tr = el('tr');
    const th = el('th', names(i));
    th.scope = 'row';
    tr.append(th);
    for (const n of [row.baseline, row.affectedJobs, row.workSaved, row.elapsed, row.saved])
      tr.append(el('td', String(n)));
    rows.append(tr);
  }
  bars.classList.toggle('long', high >= 1000);
  inspect(index);
}

// Public links name a preset. Language links can also refer to the fixed Vite menu by index.
function linkedCase(key: string) {
  const match = /^(work|chart)-(\d+)-(mac|windows|step|t\d+)-(100|[1-9]?\d)$/.exec(key);
  if (!match) return;
  const [, panel, run, name, percent] = match;
  const group = periods.find((p) => p.numbers.includes(Number(run)));
  if (!group) return;
  const position = group.numbers.indexOf(Number(run));
  const option = name.startsWith('t')
    ? Number(name.slice(1))
    : group.targets.findIndex((tgt) => equal(tgt, scenarios[name]));
  if (!group.targets[option]) return;
  return { group, position, option, percent, panel };
}

function usePeriod(group: typeof first) {
  active = group;
  graphs = group.graphs;
  targets = group.targets;
  get('sample').textContent = group.title;
  resetWork();
  fillOptions();
}

for (const group of periods) {
  group.button.addEventListener('click', () => {
    if (local() || active === group) return;
    const option = group.targets.findIndex((value) => equal(value, selected()));
    if (option < 0) return;
    usePeriod(group);
    target.value = String(option);
    index = group === first ? 4 : 2;
    draw();
    remember(`#${publicFragment()}`);
  });
}

function showCase(key: string, focus = false) {
  if (local()) return;
  const linked = linkedCase(key);
  const recent = /^later-(mac|windows|step)$/.test(key);
  const group = linked?.group ?? (recent ? later : first);
  if (active !== group) usePeriod(group);
  const name = preset(recent ? key.slice(6) : key);
  const option = linked?.option ?? targets.findIndex((tgt) => equal(tgt, scenarios[name]));
  target.value = String(option);
  cut.value = linked?.percent ?? '50';
  const reveal = key === 'work' || linked?.panel === 'work';
  index = linked?.position ?? (recent ? 2 : name === 'mac' && !reveal ? 4 : 5);
  if (linked || reveal) work.open = reveal;
  draw();
  if (reveal && !get('lab').hidden) work.scrollIntoView({ block: 'start' });
  if (focus) {
    get('target').focus({ preventScroll: true });
    get('lab').scrollIntoView({ block: 'start' });
  }
}

function toggleData() {
  resetWork();
  get('story').hidden = local();
  get('presets').hidden = local();
  get('periods').hidden = local();
  restore.hidden = !local();
  get('feedback').textContent = '';
  const intro = initial.cloneNode(true) as HTMLElement;
  if (local()) {
    const one = el('h1', t('Compare your CI runs', 'Сравнение запусков CI', '比较多次 CI 运行'));
    const lead = el(
      'p',
      t(
        'Files stay in this tab. Choose a job or step shared across all runs.',
        'Файлы остаются в этой вкладке. Выберите задачу или шаг, который есть во всех запусках.',
        '文件只在当前标签页中处理。请选择每次运行都包含的任务或步骤。',
      ),
    );
    lead.className = 'lead';
    intro.replaceChildren(one, lead);
  }
  get('intro').replaceWith(intro);
  const sample = get('sample');
  const model = t('Dependency models', 'Модели зависимостей', '依赖模型');
  sample.textContent = local()
    ? `${t('Your runs', 'Ваши запуски', '你的运行记录')} · ${graphs.length}`
    : active.title;
  if (local()) {
    const models = [...new Set(graphs.map((g) => g.run.model))];
    const note = el('small', `${model} · ${models.join(', ')}`);
    sample.append(note);
  }
  fillOptions();
  cut.value = '50';
  index = 0;
  if (local()) draw();
  else showCase(location.hash.slice(1));
}

function exportCSV() {
  const csv = seriesCSV(details, current(), local() ? [] : active.numbers);
  download(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    `runbend-${selected().kind}-${current()}.csv`,
  );
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const messages: Record<SeriesInputError['code'], string> = {
  read: t(
    'The browser could not read a file. Save a local copy and select it again.',
    'Браузер не смог прочитать файл. Сохраните локальную копию и выберите её заново.',
    '浏览器无法读取文件。请保存一份本地副本后重新选择。',
  ),
  masked: t(
    'Masked names apply to one run only. Choose the original snapshots.',
    'Имена в копии заменены отдельно для каждого запуска. Выберите исходные снимки.',
    '替换后的名称只在单次运行中有效。请选择保留原始名称的快照。',
  ),
  count: t(
    'Choose 2–40 snapshots together.',
    'Выберите от 2 до 40 снимков одновременно.',
    '请同时选择 2 到 40 份快照。',
  ),
  size: t(
    'Choose up to 16 MiB in total.',
    'Общий размер файлов должен быть не больше 16 МиБ.',
    '文件总大小不能超过 16 MiB。',
  ),
  duplicate: t(
    'The same GitHub attempt appears twice. Remove duplicate attempts.',
    'Одна попытка GitHub встречается дважды. Уберите повторы.',
    '同一次 GitHub 运行的同一次尝试出现了两次。请移除重复项。',
  ),
  format: t(
    'Use runbend/v1 files from Export → Timing snapshot or the CLI flag --snapshot.',
    'Нужны файлы runbend/v1 из меню Export → Timing snapshot или из CLI с флагом --snapshot.',
    '请使用通过 Export → Timing snapshot 或命令行参数 --snapshot 导出的 runbend/v1 文件。',
  ),
  common: t(
    'No unique job or shared step appears in every run.',
    'У запусков нет общей задачи с уникальным именем или общего шага.',
    '没有找到每次运行都包含的唯一任务或同名步骤。',
  ),
};

function publicFragment() {
  if (local()) return '';
  const key = Object.keys(scenarios).find((k) => equal(scenarios[k], selected())) ?? `t${target.value}`;
  return `${work.open ? 'work' : 'chart'}-${number(index)}-${key}-${current()}`;
}

// Fast keyboard changes can exceed the browser's history update limit.
// Apply the first selection immediately, then keep just the latest one.
let pending: number | undefined;
let lastWrite = -Infinity;
function remember(hash: string) {
  clearTimeout(pending);
  if (local() || location.protocol === 'file:' || location.hash === hash) return;
  const write = () => {
    if (local()) return;
    lastWrite = performance.now();
    history.replaceState(null, '', hash);
  };
  const delay = lastWrite + 350 - performance.now();
  if (delay > 0) pending = window.setTimeout(write, delay);
  else write();
}

function languageTarget() {
  const match = !local()
    ? Object.keys(scenarios).find((k) => equal(scenarios[k], selected()))
    : undefined;
  const hash = work.open && match ? `work-${number(index)}-${match}-${current()}` : '';
  // Only public demo coordinates can cross pages. Never transfer files or weights.
  const fragment = publicFragment();
  for (const link of languages) link.hash = guide.open ? 'start' : fragment;
  publicLink.hidden = !hash || !canonical;
  if (canonical && hash) publicLink.href = `${canonical}#${hash}`;
  else publicLink.removeAttribute('href');
}
guide.addEventListener('toggle', languageTarget);
work.addEventListener('toggle', () => {
  if (work.open) drawWork();
  languageTarget();
});
get('work-prev').addEventListener('click', () => inspect((index + graphs.length - 1) % graphs.length));
get('work-next').addEventListener('click', () => inspect((index + 1) % graphs.length));
get('pair').addEventListener('click', () => {
  // The download is always the same public sample, even after importing local files.
  download(
    new Blob([JSON.stringify(fixtures.runs.slice(0, 2))], { type: 'application/json' }),
    'vite-pair.json',
  );
});
for (const trigger of [open, choose]) trigger.addEventListener('click', () => files.click());
files.addEventListener('change', async () => {
  if (!files.files?.length) return;
  clearTimeout(pending);
  const chosen = Array.from(files.files);
  files.value = '';
  const feedback = get('feedback');
  feedback.textContent = '';
  open.disabled = choose.disabled = restore.disabled = true;
  try {
    const loaded = await snapshots(chosen);
    graphs = loaded.graphs;
    targets = loaded.targets;
    guide.open = false;
    toggleData();
    target.focus({ preventScroll: true });
    get('lab').scrollIntoView({ block: 'start' });
  } catch (error) {
    feedback.textContent =
      error instanceof SeriesInputError
        ? messages[error.code]
        : t(
            'Could not read the selection. Check that each file contains valid snapshots.',
            'Не удалось открыть выбранные файлы. Проверьте формат каждого снимка.',
            '无法读取所选文件。请检查每个文件是否包含有效的快照。',
          );
    feedback.scrollIntoView({ block: 'nearest' });
  } finally {
    open.disabled = choose.disabled = restore.disabled = false;
  }
});
restore.addEventListener('click', () => {
  graphs = active.graphs;
  targets = active.targets;
  toggleData();
  open.focus();
});
cut.addEventListener('input', draw);
target.addEventListener('change', draw);
get('compare-options').addEventListener('click', () => {
  compareOptions(graphs, current(), selected(), seconds, (option) => {
    target.value = String(targets.findIndex((tgt) => equal(tgt, option)));
    draw();
    target.focus({ preventScroll: true });
    get('panel').scrollIntoView({ block: 'start' });
  });
});
get('csv').addEventListener('click', exportCSV);
get('png').addEventListener('click', async () => {
  const name = `runbend-${selected().kind}-${current()}.png`;
  try {
    const blob = await seriesCard(details, selected(), current(), local() ? 'files' : 'vite');
    download(blob, name);
  } catch {
    get('feedback').textContent = t(
      'PNG export is unavailable. Try CSV.',
      'PNG недоступен. Попробуйте CSV.',
      '无法导出 PNG。请尝试导出 CSV。',
    );
  }
});
for (const control of document.querySelectorAll<HTMLElement>('[data-case]')) {
  control.addEventListener('click', (event) => {
    if (local()) return;
    event.preventDefault();
    const choice = preset(control.dataset.case ?? 'mac');
    const key = control.tagName === 'BUTTON' && active === later ? `later-${choice}` : choice;
    showCase(key, control.tagName === 'A');
    remember(`#${key}`);
  });
}
// A user may have moved the slider since following this same fragment.
for (const link of document.querySelectorAll<HTMLAnchorElement>('#story a[href^="#work-"]')) {
  link.addEventListener('click', (event) => {
    if (local() || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    showCase(link.hash.slice(1));
    get('work-prev').focus({ preventScroll: true });
    remember(link.hash);
  });
}
window.addEventListener('hashchange', () => {
  clearTimeout(pending);
  if (location.hash === '#start') guide.open = true;
  else showCase(location.hash.slice(1));
});
toggleData();
guide.open = location.hash === '#start';
get('lab').hidden = false;
if (work.open) work.scrollIntoView({ block: 'start' });
