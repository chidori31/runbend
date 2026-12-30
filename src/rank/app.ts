import type { Graph } from '../core/model.ts';
import { byImpact, type Order, type RankedTarget, rankSeries, WideSeries } from '../core/shortlist.ts';
import { collect, HistoryError, requestLimit } from '../input/history.ts';
import { read } from '../input/read.ts';
import { seriesCard } from '../series/card.ts';
import { seriesCSV } from '../series/csv.ts';
import { el, get, t } from '../series/dom.ts';

const fixtures = JSON.parse(get('fixtures').textContent ?? '') as { runs: unknown[]; numbers: number[] };
interface Sample {
  repo: string;
  graphs: Graph[];
  numbers: number[];
  excluded: number[];
  event: string;
}
const demo: Sample = {
  repo: 'vitejs/vite',
  graphs: fixtures.runs.map((r) => read(r)),
  numbers: fixtures.numbers,
  event: 'pull_request',
  excluded: [],
};
const form = get<HTMLFormElement>('lookup');
const kind = get<HTMLSelectElement>('kind');
const field = get<HTMLInputElement>('url');
const names = get<HTMLOListElement>('names');
const detail = get('detail');
const result = get('report');
const status = get('status');
const example = get<HTMLButtonElement>('example');
const compare = get<HTMLButtonElement>('compare');
const cancel = get<HTMLButtonElement>('cancel');
const prev = get<HTMLButtonElement>('prev');
const next = get<HTMLButtonElement>('next');
const format = new Intl.NumberFormat(document.documentElement.lang, {
  maximumFractionDigits: 1,
  useGrouping: false,
});
const seconds = (value: number) => format.format(value) + t('s', ' с', ' 秒');
const size = 5;
let sample = demo;
let percent = 50;
let order: Order = 'wins';
let page = 0;
let computed: RankedTarget[] = [];
let ranked: RankedTarget[] = [];
let selected: RankedTarget | undefined;
let controller: AbortController | undefined;

const jobLabel = (entry: RankedTarget) =>
  entry.target.kind === 'job' ? t('Job', 'Задача', '任务') : t('Step', 'Шаг', '步骤');
const hits = (entry: RankedTarget) => `${entry.improved} / ${entry.rows.length}`;

function inspect(entry: RankedTarget, focus = false) {
  selected = entry;
  const controls = names.querySelectorAll('button');
  for (const [i, button] of controls.entries()) {
    button.setAttribute('aria-pressed', String(ranked[page * size + i] === entry));
  }
  get('type').textContent = `${jobLabel(entry)} · −${percent}%`;
  get('selection').textContent = entry.target.name;
  get('hits').textContent = hits(entry);
  get('median').textContent = seconds(entry.median);
  const list = get('savings');
  list.replaceChildren();
  const max = Math.max(1, entry.high);
  for (const [i, row] of entry.rows.entries()) {
    const li = el('li');
    const graph = sample.graphs[i];
    const link = el('a', `#${sample.numbers[i]}`);
    if (graph.run.source) {
      link.href = graph.run.source;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    const track = el('span');
    const bar = el('i');
    track.className = 'track';
    bar.style.width = `${(100 * row.saved) / max}%`;
    if (row.saved) bar.style.minWidth = '2px';
    track.append(bar);
    const times = `${seconds(row.baseline)} → ${seconds(row.elapsed)}`;
    link.title = times;
    const value = el('strong', seconds(row.saved));
    if (!row.saved) li.className = 'zero';
    li.append(link, track, value);
    list.append(li);
  }
  const n = entry.rows.map((r) => r.affectedJobs);
  const lo = Math.min(...n),
    hi = Math.max(...n);
  get('affected').textContent =
    `${t('Jobs targeted per run', 'Задач в расчёте на запуск', '每次涉及的任务数')} · ${lo === hi ? lo : `${lo}–${hi}`}`;
  if (focus && matchMedia('(max-width: 800px)').matches) {
    get('selection').focus({ preventScroll: true });
    detail.scrollIntoView({ block: 'start' });
  }
}

function showPage(moveFocus = false) {
  names.replaceChildren();
  const first = page * size;
  const entries = ranked.slice(first, first + size);
  names.start = first + 1;
  detail.hidden = get('csv').hidden = get('png').hidden = !entries.length;
  get('image-error').textContent = '';
  get('empty').hidden = !!entries.length;
  get('pages').hidden = ranked.length <= size;
  get('count').textContent = `${first + 1}–${first + entries.length} / ${ranked.length}`;
  prev.disabled = page === 0;
  next.disabled = first + size >= ranked.length;
  selected = undefined;
  for (const [i, entry] of entries.entries()) {
    const li = el('li');
    const button = el('button');
    const id = el('span', String(first + i + 1).padStart(2, '0'));
    id.className = 'ordinal';
    const left = el('span');
    left.className = 'item';
    const label = el('span');
    label.append(el('small', jobLabel(entry)), el('b', entry.target.name));
    left.append(id, label);
    button.append(left, el('span', hits(entry)), el('strong', seconds(entry.median)));
    button.setAttribute('aria-describedby', 'columns');
    button.setAttribute('aria-controls', 'detail');
    button.addEventListener('click', () => inspect(entry, true));
    li.append(button);
    names.append(li);
  }
  if (entries.length) inspect(entries[0]);
  if (moveFocus) names.querySelector('button')?.focus();
}

function sort() {
  page = 0;
  ranked = byImpact(
    computed.filter((r) => kind.value === 'all' || r.target.kind === kind.value),
    order,
  );
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-sort]'))
    button.setAttribute('aria-pressed', String(order === button.dataset.sort));
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-cut]'))
    button.setAttribute('aria-pressed', String(percent === Number(button.dataset.cut)));
  showPage();
}

function setSample(data: Sample) {
  const scores = rankSeries(data.graphs, percent);
  sample = data;
  computed = scores;
  kind.value = 'all';
  get('demo').hidden = data === demo;
  const imageLabel =
    data === demo
      ? t('Chart', 'График', '图表')
      : t('Chart without names', 'График без имён', '不含名称的图表');
  get('png').textContent = `${imageLabel} ↓ PNG`;
  get('origin').textContent =
    data === demo ? t('Example', 'Пример', '示例') : t('Public CI', 'Публичный CI', '公开 CI');
  const n = data.numbers.length;
  const count = t(`${n} runs`, `${n} ${n < 5 ? 'запуска' : 'запусков'}`, `${n} 次运行`);
  get('sample').textContent = `${data.repo} · ${data.event} · ${count}`;
  get('provenance').textContent = data.excluded.length
    ? `${t('Skipped because job names or dependencies did not match', 'Пропущены из-за различий в задачах или зависимостях', '任务名称或依赖不匹配，已跳过')} ${data.excluded.map((n) => `#${n}`).join(', ')}`
    : '';
  sort();
  result.hidden = false;
}

function download(name: string, content: string | Blob, type: string) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const link = el('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 3000);
}

get('png').addEventListener('click', async () => {
  if (!selected) return;
  const name = `runbend-${selected.target.kind}-${percent}.png`;
  get('image-error').textContent = '';
  try {
    const chart = await seriesCard(
      selected,
      selected.target,
      percent,
      sample === demo ? 'vite' : 'public',
    );
    download(name, chart, chart.type);
  } catch {
    get('image-error').textContent = t(
      'Could not export a chart. Try CSV.',
      'Не удалось сохранить график. Попробуйте CSV.',
      '无法导出图表。请尝试 CSV。',
    );
  }
});
get('json').addEventListener('click', () =>
  download(
    'runbend-runs.json',
    JSON.stringify(sample.graphs.map((graph) => graph.run)),
    'application/json',
  ),
);
get('csv').addEventListener('click', () => {
  if (selected)
    download(
      `runbend-${selected.target.kind}-${percent}.csv`,
      seriesCSV(selected, percent, sample.numbers),
      'text/csv;charset=utf-8',
    );
});
prev.addEventListener('click', () => {
  page--;
  showPage(true);
});
next.addEventListener('click', () => {
  page++;
  showPage(true);
});
get('back').addEventListener('click', () => {
  const button = names.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
  button?.focus({ preventScroll: true });
  button?.scrollIntoView({ block: 'center' });
});
kind.addEventListener('change', sort);
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-sort]')) {
  button.addEventListener('click', () => {
    order = button.dataset.sort === 'wins' ? 'wins' : 'median';
    sort();
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-cut]')) {
  button.addEventListener('click', () => {
    percent = Number(button.dataset.cut);
    computed = rankSeries(sample.graphs, percent);
    sort();
  });
}

const messages: Record<HistoryError['code'], string> = {
  url: t(
    'Paste a GitHub Actions run URL ending in /actions/runs/123.',
    'Вставьте ссылку на запуск GitHub Actions вида /actions/runs/123.',
    '请粘贴以 /actions/runs/123 结尾的 GitHub Actions 运行链接。',
  ),
  first: t(
    'Choose a completed run that succeeded on its first attempt without a rerun.',
    'Выберите успешный запуск с первой попытки без повторов.',
    '请选择一次首次尝试即成功且没有重跑的运行。',
  ),
  missing: t(
    'GitHub could not find this public run. Check the URL or use local files.',
    'GitHub не нашёл публичный запуск. Проверьте адрес или используйте локальные файлы.',
    'GitHub 未找到此公开运行。请核对链接或使用本地文件。',
  ),
  limit: t(
    'A request or size limit was reached. Try later or use local files.',
    'Достигнут лимит запросов или размера данных. Попробуйте позже или откройте локальные файлы.',
    '已达请求或大小上限。请稍后再试或使用本地文件。',
  ),
  model: t(
    'This run needs unique job names and a complete dependency model. Inspect it in the single-run viewer.',
    'Для сравнения нужны уникальные имена задач и полная модель зависимостей. Проверьте запуск на главной странице.',
    '需要唯一的任务名称和完整的依赖模型。请使用单次运行分析页检查此运行。',
  ),
  insufficient: t(
    'No matching earlier success was found in the search window. Try another run or use local snapshots.',
    'В выборке нет подходящего предыдущего запуска. Попробуйте другую ссылку или откройте сохранённые снимки.',
    '在搜索范围内未找到匹配的早期成功运行。请更换运行链接或使用本地快照。',
  ),
  github: t(
    'Could not read the public history from GitHub. Try again later.',
    'Не удалось прочитать публичную историю с GitHub. Попробуйте позже.',
    '无法从 GitHub 读取公开运行历史。请稍后再试。',
  ),
};

function clearStatus() {
  field.removeAttribute('aria-invalid');
  status.textContent = '';
  status.classList.remove('error');
}
function busy(active: boolean) {
  example.disabled = field.disabled = get<HTMLButtonElement>('demo').disabled = compare.hidden = active;
  cancel.hidden = !active;
}
field.addEventListener('input', clearStatus);
example.addEventListener('click', () => {
  clearStatus();
  field.value = 'https://github.com/chidori31/runbend/actions/runs/52854067007';
  field.focus();
});
get('demo').addEventListener('click', () => {
  clearStatus();
  field.value = '';
  percent = 50;
  order = 'wins';
  setSample(demo);
  get('sample').focus();
});
cancel.addEventListener('click', () => controller?.abort());

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (controller) return;
  clearStatus();
  const current = new AbortController();
  controller = current;
  busy(true);
  cancel.focus({ preventScroll: true });
  let completed = false;
  try {
    const data = await collect(field.value, {
      signal: current.signal,
      progress: (count) => {
        status.textContent = `${t('Reading GitHub · request', 'Читаю данные GitHub · запрос', '正在读取 GitHub · 请求')} ${count} / ${requestLimit}`;
      },
    });
    current.signal.throwIfAborted();
    setSample(data);
    completed = true;
    field.value = '';
    status.textContent = `${t('Compared', 'Сравнение готово', '已比较')} · ${data.repo} · ${t('API requests', 'Запросов к API', 'API 请求次数')} ${data.requests}`;
  } catch (error) {
    if (current.signal.aborted)
      status.textContent = t(
        'Cancelled. Results unchanged.',
        'Отменено. Результаты не изменились.',
        '已取消。结果保持不变。',
      );
    else {
      const msg =
        error instanceof HistoryError
          ? messages[error.code]
          : error instanceof WideSeries
            ? t(
                'Too many targets for a full ranking. Try one job in the local viewer.',
                'Слишком много вариантов. Сравните одну задачу в локальном режиме.',
                '优化对象过多。请在本地分析页比较单个任务。',
              )
            : messages.github;
      if (error instanceof HistoryError && ['url', 'first'].includes(error.code))
        field.setAttribute('aria-invalid', 'true');
      status.classList.add('error');
      status.textContent = `${msg} ${t('Still showing', 'На экране остаётся', '仍显示')} ${sample.repo}.`;
    }
  } finally {
    controller = undefined;
    busy(false);
    if (completed) {
      get('sample').focus({ preventScroll: true });
      result.scrollIntoView({ block: 'start' });
    } else field.focus({ preventScroll: true });
  }
});
setSample(demo);
form.hidden = false;
