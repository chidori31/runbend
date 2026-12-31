import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';
import { series } from '../src/core/series.ts';
import { read } from '../src/input/read.ts';
import { project, website } from '../src/report.ts';
import { translator } from '../src/series/language.ts';
import { publishRanking } from './rank.mjs';

const dir = 'docs/series';
const out = 'dist/site/series';
const get = (path) => readFile(`${dir}/${path}`, 'utf8');
const dest = `${website}series/`;

const languages = [
  { key: 'en', lang: 'en', path: '', name: 'English' },
  { key: 'ru', lang: 'ru', path: 'ru/', name: 'По-русски' },
  { key: 'zh', lang: 'zh-CN', path: 'zh/', name: '简体中文' },
];

export async function publishSeries(notices, icon) {
  const runs = JSON.parse(await get('vite.json'));
  const window = JSON.parse(await get('window.json'));
  const numbers = window.filter((r) => r[4]).map((r) => r[0]);
  const snapshot = JSON.stringify({ runs, numbers }).replaceAll('<', '\\u003c');
  const later = {
    runs: JSON.parse(await get('vite-later.json')),
    numbers: JSON.parse(await get('window-later.json'))
      .filter((r) => r[4])
      .map((r) => r[0]),
  };
  const examples = JSON.stringify({ runs, numbers, later }).replaceAll('<', '\\u003c');
  const graphs = runs.map((run) => read(run));
  const start = series(graphs, { kind: 'job', name: 'Build&Test: node-26, macos-latest' }, 50);
  const web = await build({
    entryPoints: ['src/series/app.ts'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    minify: true,
    charset: 'utf8',
    write: false,
    legalComments: 'none',
  });
  const code = web.outputFiles[0].text.replace(/\r\n/g, '\n');
  const hash = createHash('sha256').update(code).digest('base64');
  const { code: css } = await transform(await get('style.css'), { loader: 'css', minify: true });
  const font = async (set) =>
    (
      await readFile(`node_modules/@fontsource-variable/geist/files/geist-${set}-wght-normal.woff2`)
    ).toString('base64');
  const styles = css
    .replace('SANS_LATIN', await font('latin'))
    .replace('SANS_CYRILLIC', await font('cyrillic'));
  await publishRanking({ notices, icon, languages, snapshot, font });
  await mkdir(out, { recursive: true });
  await copyFile(`${dir}/vite.json`, `${out}/vite.json`);
  await copyFile(`${dir}/vite-later.json`, `${out}/vite-later.json`);
  const alternates = languages
    .map((l) => `<link rel="alternate" hreflang="${l.lang}" href="${dest}${l.path}">`)
    .join('\n');
  for (const { key, lang, path } of languages) {
    await mkdir(`${out}/${path}`, { recursive: true });
    await copyFile(`${dir}/${key}.png`, `${out}/${key}.png`);
    const nav = languages
      .filter((l) => l.lang !== lang)
      .map(
        (l) =>
          `<a lang="${l.lang}" hreflang="${l.lang}" href="${path ? '../' : ''}${l.path}">${l.name}</a>`,
      )
      .join('');
    const t = translator(lang);
    const columns = [
      t('Run', 'Запуск', '运行'),
      t('Observed', 'Исходное время', '实际耗时'),
      t('Jobs targeted', 'Задач в расчёте', '涉及的任务数'),
      t('Work cut', 'Убрано работы', '任务耗时合计减少'),
      t('Projected', 'Прогноз', '预计耗时'),
      t('Saved', 'Выигрыш', '整个流程节省'),
    ];
    const heading = t(
      'Would the same CI fix work again?',
      'Повторится ли выигрыш в CI?',
      '同样的优化，下次 CI 还能省多少时间？',
    );
    const intro = t(
      'Halving the macOS job would save 158 seconds in one Vite run. The median fell to 52 seconds across the next 11 runs and 47 in a second set of 13. Try the Test serve step across six jobs instead.',
      'В одном запуске Vite сокращение задачи macOS вдвое сэкономило бы 158 секунд. В следующих 11 запусках медиана составила 52 секунды, ещё в 13 — 47 секунд. Сравните с шагом Test serve в шести задачах.',
      '在 Vite 的一次运行中，macOS 任务耗时减半预计能省 158 秒。在随后 11 次可比的运行中，中位数为 52 秒，再往后 13 次则为 47 秒。试着把六个任务中的 Test serve 步骤耗时减半，看看结果如何。',
    );
    const body = await get(`${key}.html`);
    const label = t('Seconds saved', 'Выигрыш в секундах', '节省时间（秒）');
    const unit = t('s', ' с', ' 秒');
    const plain = start.rows
      .map((r, i) => `<li><a href="${runs[i].source}">#${numbers[i]}</a> · ${r.saved}${unit}</li>`)
      .join('');
    const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
${icon}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="description" content="${intro}">
<meta name="theme-color" content="#f6f6f1">
<link rel="canonical" href="${dest}${path}">
${alternates}
<meta property="og:url" content="${dest}${path}">
<meta property="og:type" content="article">
<meta property="og:title" content="${heading} · Runbend">
<meta property="og:description" content="${intro}">
<meta property="og:image" content="${dest}${key}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${intro}">
<meta name="twitter:card" content="summary_large_image">
<title>${heading} · Runbend</title>
<style>${styles}</style>
</head>
<body>
<header>
 <a class="brand" href="${website}"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#141619"/><path fill="none" stroke="#c4f768" stroke-width="3.5" d="M5 8h13l4 4-4 4H9M4 16h2M5 24h8l5-5m4 0 5 5"/></svg>Runbend</a>
 <nav>${nav}<a href="${project}">GitHub ↗</a></nav>
</header>
<main>
 <div id="intro">
  <div class="kicker"><span>${t('Field note', 'Разбор', '案例')} 02</span><b>/</b>vitejs/vite<b>/</b>CI</div>
  <h1>${heading}</h1>
  <p class="lead">${intro} <a href="${website}rank/${path}" target="_blank" rel="noopener noreferrer">${t('Rank changes from one public run link', 'Что ускорить в своём CI по одной публичной ссылке', '用一个公开运行链接比较优化方案')} ↗</a></p>
 </div>
 <noscript><h2>macOS · −50% · ${label}</h2><ol>${plain}</ol></noscript>
 <section id="lab" hidden aria-labelledby="sample">
  <div class="top">
   <h2 id="sample"></h2>
   <div class="tools">
     <button hidden id="restore">${t('Back to Vite', 'Пример Vite', '回到 Vite 示例')}</button>
     <button id="open"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${t('Open snapshots', 'Открыть снимки', '打开快照')}</button>
     <input id="files" type="file" multiple hidden accept=".json,application/json" aria-label="${t('Select snapshots', 'Выбрать снимки', '选择快照')}">
   </div>
  </div>
  <details id="start">
   <summary>${t('How do I get snapshots?', 'Где взять снимки?', '如何获取快照？')}</summary>
   <div class="guide">
    <div class="practice">
     <h3>${t('Try two Vite runs', 'Попробуйте на двух запусках Vite', '先用两次 Vite 运行试试')}</h3>
     <p>${t('Save the example and open that one JSON file here. It contains runs #34831 and #34832.', 'Сохраните пример и откройте здесь один файл JSON. Внутри два запуска, № 34831 и № 34832.', '下载示例，再在这里打开这个 JSON 文件。文件包含第 34831 和 34832 次运行的快照。')}</p>
     <button id="pair" type="button">${t('Save example JSON', 'Скачать пример JSON', '下载示例 JSON')} ↓</button>
     <p><a id="offline" hidden href="./" download="runbend-series-${key}.html">${t('Download this viewer for offline use', 'Скачать просмотрщик для работы без сети', '下载此页面以离线使用')} ↓</a></p>
     <p>${t('Select the', 'Выберите шаг', '选择')} <strong>Test serve</strong> ${t('step at 50%. Expect savings of 39s and 40s, with a median of 39.5s.', 'и оставьте 50 %. Прогноз выигрыша составит 39 и 40 с, медиана — 39,5 с.', '步骤，把耗时缩短 50%。预计分别能省 39 秒和 40 秒，中位数为 39.5 秒。')}</p>
    </div>
    <div class="own">
     <h3>${t('Bring your own runs', 'Добавьте свои запуски', '比较自己的运行记录')}</h3>
     <ol>
      <li>${t('Open the', 'Откройте', '打开')} <a href="${website}" target="_blank" rel="noopener noreferrer">${t('single-run viewer', 'анализ одного запуска', '单次运行分析页')} ↗</a>${t('. Choose', '. Нажмите', '。选择')} <strong>Load run</strong>${t(', paste a completed public GitHub Actions run URL and choose', ', вставьте ссылку на завершённый публичный запуск GitHub Actions и нажмите', '，粘贴一次已完成的公开 GitHub Actions 运行的链接，再选择')} <strong>Analyze run</strong>${t('.', '.', '。')}</li>
      <li>${t('Choose', 'Выберите', '选择')} <strong>Export → Timing snapshot</strong>${t('. Save each run under a different name. Repeat for another run of the same workflow.', '. Дайте файлу уникальное имя. Повторите для другого запуска того же процесса CI.', '。为每次运行保存一个文件，文件名不要重复。对同一工作流的另一次运行重复此操作。')}</li>
      <li>${t('Return here and select all the snapshots together. Check the dependency models before comparing results.', 'Вернитесь сюда и выберите все снимки сразу. Перед сравнением проверьте модели зависимостей.', '回到这里，同时选中所有快照。比较前请核对各次运行的任务依赖关系。')}</li>
     </ol>
     <p><a href="${project}/blob/main/docs/cli.md#try-your-own-runs">${t('Use the CLI', 'Сохранить через CLI', '使用命令行')}</a> · <a href="${project}/blob/main/docs/cli.md#private-projects">${t('Private repositories', 'Закрытые репозитории', '私有仓库')}</a></p>
    </div>
   </div>
   <div class="use-snapshots">
    <p>${t('Select 2–40 runbend/v1 snapshots, up to 16 MiB total. Separate files and JSON arrays both work. Your files stay in this tab.', 'Выберите 2–40 снимков runbend/v1 общим размером до 16 МиБ. Подойдут отдельные файлы и массивы JSON. Данные останутся в этой вкладке.', '同时选择 2 到 40 份 runbend/v1 快照，总大小不超过 16 MiB。可以选择多个文件，也可以在一个文件里放入 JSON 数组。文件只在当前标签页中处理。')}</p>
    <button id="choose" type="button">${t('Choose files', 'Выбрать файлы', '选择文件')}</button>
   </div>
  </details>
  <p role="alert" id="feedback"></p>
  <dialog id="alternatives" aria-labelledby="options-title" aria-describedby="options-info">
   <div class="top tools">
    <h3 id="options-title">${t('Compare changes', 'Сравнить варианты', '比较优化方案')} · <span id="options-cut"></span></h3>
    <button type="button" id="options-close">${t('Close', 'Закрыть', '关闭')}</button>
   </div>
   <p id="options-info">${t('Pick a change to see each run. Each row is a separate estimate. Zeros count toward the median.', 'Выберите вариант, чтобы увидеть каждый запуск. Строки рассчитаны независимо. Нули входят в медиану.', '选择一个方案，查看每次运行的结果。每一行都是独立的估算。计算中位数时保留零值。')}</p>
   <p id="options-wide" hidden>${t('Too much data to compare every change at once. Choose one job or step in the chart, or open fewer snapshots.', 'Слишком много данных для общего расчёта. Выберите одну задачу или шаг на графике либо откройте меньше снимков.', '数据量过大，无法一次比较所有方案。请在图表中单独选择任务或步骤，或减少快照数量。')}</p>
   <div id="options-content">
    <p id="options-warning" hidden>${t('The jobs or dependencies differ, or the model is incomplete. Check that the runs are comparable. Only shared names appear here.', 'Набор задач или зависимостей различается либо модель неполная. Проверьте сопоставимость запусков. В списке только общие имена.', '各次运行的任务或依赖关系不同，或模型不完整。请检查这些运行是否可比。这里只显示共有的名称。')}</p>
    <div class="options-controls">
     <label>${t('Compare', 'Сравнить', '比较对象')}
      <select id="options-kind"><option value="all">${t('Jobs and steps', 'Задачи и шаги', '任务和步骤')}</option><option value="job">${t('Jobs only', 'Только задачи', '仅任务')}</option><option value="step">${t('Steps only', 'Только шаги', '仅步骤')}</option></select>
     </label>
     <label>${t('Sort by', 'Сортировка', '排序方式')}
      <select id="options-order"><option value="wins">${t('Most runs improved', 'Частота выигрыша', '提前结束次数最多')}</option><option value="median">${t('Largest median saved', 'Медиана выигрыша', '节省时间中位数最大')}</option></select>
     </label>
    </div>
    <p id="options-zero" hidden>${t('None of these changes would shorten the workflow at this percentage.', 'При таком проценте ни один из этих вариантов не ускорит весь процесс.', '按此比例缩短耗时，这些方案都无法使工作流提前结束。')}</p>
    <ol id="options"></ol>
    <div class="tools" id="options-pages">
     <button id="options-back" type="button">${t('Previous', 'Назад', '上一页')}</button>
     <span id="options-count" role="status"></span>
     <button id="options-next" type="button">${t('Next', 'Далее', '下一页')}</button>
    </div>
   </div>
  </dialog>
  <div id="panel">
   <div class="controls">
    <label for="target">${t('Job or step', 'Задача или шаг', '任务或步骤')}<select id="target"></select></label>
    <div class="slider"><label for="cut">${t('Reduce duration by', 'Сократить время на', '耗时缩短')}<span id="amount">50%</span></label><input id="cut" type="range" min="0" max="100" step="1" value="50"></div>
   </div>
   <div class="quick-picks">
    <div id="presets"><button data-case="mac">macOS</button><button data-case="windows">Windows</button><button data-case="step">Test serve</button></div>
    <button type="button" id="compare-options" aria-haspopup="dialog">${t('Compare changes', 'Сравнить варианты', '比较优化方案')} <span aria-hidden="true">↕</span></button>
   </div>
   <div id="periods" role="group" aria-label="${t('Select a set of Vite runs', 'Выберите серию запусков Vite', '选择一组 Vite 运行')}">
    <button id="early" type="button" aria-controls="bars"><span>${t('First 11 runs', 'Первые 11', '前 11 次')}</span><small></small></button>
    <button id="later" type="button" aria-controls="bars"><span>${t('Next 13 runs', 'Следующие 13', '后 13 次')}</span><small></small></button>
   </div>
   <div class="metrics" aria-live="polite" aria-atomic="true">
     <div><span>${t('Median saved', 'Медиана', '节省中位数')}</span><strong id="median"></strong></div>
     <div><span>${t('Runs improved', 'С выигрышем', '提前结束次数')}</span><strong id="hits"></strong></div>
     <div><span>${t('Savings range', 'Диапазон', '节省范围')}</span><strong id="range"></strong></div>
   </div>
   <div class="axis"><span>${label}</span><span>${t('Pick a run below', 'Выберите запуск', '选择下方的一次运行')}</span></div>
   <div class="plot"><div id="bars" role="group" aria-label="${label}"></div></div>
   <div class="detail">
    <div class="choice"><strong id="attempt"></strong><span id="result"></span></div>
    <div class="links"><a id="source">GitHub ↗</a><a id="replay">${t('Replay', 'Разобрать', '单次分析')} ↗</a></div>
   </div>
  </div>
  <div class="sub"><p id="assumption">${t('Estimates keep start delays and dependency gaps fixed.', 'Прогноз сохраняет задержки старта и паузы после зависимостей.', '计算时保留原始启动延迟和前置任务结束后的等待时间。')}</p><button id="png">PNG ↓</button><button id="csv">CSV ↓</button></div>
  <details id="work">
   <summary>${t('What sets the finish? See critical jobs and runner minutes', 'От чего зависит финиш? Критические задачи и минуты раннеров', '哪些任务决定 CI 何时结束？查看关键任务和运行器分钟数')}</summary>
   <div class="work-head">
    <div><h3 id="work-title"></h3><div id="work-target"></div></div>
    <div class="tools">
     <a id="work-link" hidden target="_blank" rel="noopener noreferrer">${t('Vite link without weights', 'Ссылка на пример без весов', '分享 Vite 示例（不含权重）')} ↗</a>
     <button id="work-prev" type="button" aria-label="${t('Previous run', 'Предыдущий запуск', '上一次运行')}">←</button>
     <button id="work-next" type="button" aria-label="${t('Next run', 'Следующий запуск', '下一次运行')}">→</button>
    </div>
   </div>
   <div id="work-stats" aria-live="polite" aria-atomic="true">
    <div><span>${t('CI finish', 'Время CI', 'CI 总耗时')}</span><strong id="work-time"></strong><small id="work-saved"></small></div>
    <div><span>${t('Runner minutes', 'Минуты раннеров', '运行器分钟数')}</span><strong id="work-minutes"></strong><small id="work-cut"></small></div>
   </div>
   <p>${t('Zero slack means a delay to that job would delay CI. Several jobs can tie. The list shows critical and shortened jobs, before → after.', 'Нулевой запас означает, что при задержке этой задачи финиш CI тоже сдвинется. В списке критические и сокращённые задачи. Слева от стрелки исходные данные, справа прогноз.', '如果一个任务的时间余量为零，该任务延迟就会推迟整个流程的结束时间。可能有多个这样的任务。下方列出关键任务和缩短了耗时的任务，箭头左侧是原始值，右侧是预计值。')}</p>
   <div id="work-units">
    <div class="work-options"><label><input id="work-weighted" type="checkbox"> ${t('Weight saved minutes', 'Задать вес сэкономленных минут', '为节省的分钟设置权重')}</label><button type="button" id="work-reset" hidden>${t('Reset weights', 'Сбросить веса', '重置权重')}</button></div>
    <div id="work-help" hidden>${t('Each minute saved counts as one unit by default. Change the weights below for this run only. Use 0 for free runners. Weights stay in this tab. Range 0–9999.999.', 'По умолчанию одна сэкономленная минута даёт одну единицу. Измените веса ниже для этого запуска. Укажите 0 для бесплатных раннеров. Веса остаются в этой вкладке. Диапазон от 0 до 9999,999.', '每节省一分钟默认计 1 个单位。可在下方为这次运行设置权重，取值范围为 0 到 9999.999。免费运行器可填 0。权重只保存在当前标签页。')}</div>
    <div id="work-total" role="status" hidden></div>
   </div>
   <div class="work-options">
    <label><input id="work-all" type="checkbox"> ${t('Show all jobs', 'Показать все задачи', '显示全部任务')}</label>
    <span id="work-count"></span>
   </div>
   <ul id="work-list" tabindex="-1" aria-labelledby="work-title"></ul>
   <div id="work-pages" hidden class="tools">
    <button id="work-back" type="button">${t('Previous jobs', 'Назад', '上一组任务')}</button>
    <button id="work-more" type="button">${t('Next jobs', 'Дальше', '下一组任务')}</button>
   </div>
   <p class="work-note">${t('Job durations round up to whole minutes separately, before and after the cut. Gaps are excluded. This model has no billing data. Standard GitHub-hosted runners are free in public repositories.', 'Длительность каждой задачи округляется вверх до целых минут отдельно до и после сокращения. Паузы исключены. Модель не получает данные о списаниях. В публичных репозиториях стандартные раннеры GitHub бесплатны.', '优化前后分别将每个任务的耗时向上取整到整分钟，再求和。任务间的等待时间不计入。模型没有读取账单。公共仓库可免费使用 GitHub 托管的标准运行器。')} <a href="https://docs.github.com/en/billing/reference/actions-runner-pricing">${t('Rounding', 'Округление', '取整规则')} ↗</a> · <a href="https://docs.github.com/en/billing/concepts/product-billing/github-actions">${t('Billing', 'Тарифы', '计费说明')} ↗</a></p>
  </details>
  <details id="data"><summary>${t('See all timings', 'Все значения', '查看全部数据')}</summary>
   <div class="scroll" role="region" aria-label="${t('Detailed timings', 'Подробные замеры', '各次运行的耗时明细')}" tabindex="0">
   <table><caption>${t('Timings in seconds. Cuts are rounded down per job.', 'Время в секундах. Сокращения округлены вниз для каждой задачи.', '时间单位为秒。每个任务减少的秒数分别向下取整。')}</caption>
    <thead><tr>${columns.map((l) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
    <tbody id="rows"></tbody>
   </table></div>
  </details>
  <details><summary>${t('What counts toward the result?', 'Что входит в расчёт?', '如何计算结果？')}</summary>
    <p>${t('Job names must be unique in every run. Step targets include every exact match across jobs. Each run contributes one value to the median, even if the saving is zero.', 'Название задачи должно быть уникальным в каждом запуске. Для шага учитываются все точные совпадения во всех задачах. В медиану входит результат каждого запуска, включая нулевой выигрыш.', '要按任务比较，同名任务在每次运行中必须只出现一次。按步骤比较时，计算所有任务中名称完全匹配的步骤。计算中位数时，每次运行都算一个样本，包括节省时间为零的运行。')}</p>
    <p>${t('Numbers follow input order. The CSV contains numbers only. Reload to clear your runs.', 'Нумерация соответствует порядку загрузки. CSV содержит только числа. Перезагрузка страницы очищает ваши данные.', '编号按导入顺序排列。CSV 只包含数值。重新加载页面即可清除导入的数据。')}</p>
  </details>
 </section>
 ${body}
</main>
<footer><span>Runbend / MIT</span><a href="${project}/issues/new?template=timing.yml">${t('Report a surprising result', 'Сообщить о неожиданном результате', '反馈与预期不符的结果')} ↗</a><a href="${project}">GitHub ↗</a></footer>
<script type="application/json" id="fixtures">${examples}</script>
<script>${code}</script>
</body>
<!--${notices.replaceAll('--', '==')}-->
</html>`;
    await writeFile(`${out}/${path}index.html`, html);
  }
}
