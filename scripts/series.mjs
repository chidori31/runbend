import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';
import { series } from '../src/core/series.ts';
import { read } from '../src/input/read.ts';
import { project, website } from '../src/report.ts';

const dir = 'docs/series';
const out = 'dist/site/series';
const get = (path) => readFile(`${dir}/${path}`, 'utf8');
const dest = `${website}series/`;

export async function publishSeries(notices, icon) {
  const runs = JSON.parse(await get('vite.json'));
  const window = JSON.parse(await get('window.json'));
  const numbers = window.filter((r) => r[4]).map((r) => r[0]);
  const snapshot = JSON.stringify({ runs, numbers }).replaceAll('<', '\\u003c');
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
  await mkdir(`${out}/ru`, { recursive: true });
  await copyFile(`${dir}/vite.json`, `${out}/vite.json`);
  for (const language of ['en', 'ru'])
    await copyFile(`${dir}/${language}.png`, `${out}/${language}.png`);
  for (const lang of ['en', 'ru']) {
    const ru = lang === 'ru';
    const path = ru ? 'ru/' : '';
    const t = (en, rus) => (ru ? rus : en);
    const heading = t('Would the same CI fix work again?', 'Повторится ли выигрыш в CI?');
    const intro = t(
      'On one Vite run, halving the macOS job would save 158 seconds. Across the next 11 comparable runs the median was 52 seconds. Twice, it saved nothing.',
      'В одном запуске Vite сокращение задачи macOS вдвое дало бы выигрыш в 158 секунд. В следующих 11 сопоставимых запусках медиана составила 52 секунды. Дважды выигрыш был нулевым.',
    );
    const body = await get(`${lang}.html`);
    const label = t('Seconds saved', 'Выигрыш в секундах');
    const unit = t('s', ' с');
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
<link rel="alternate" hreflang="en" href="${dest}">
<link rel="alternate" hreflang="ru" href="${dest}ru/">
<meta property="og:url" content="${dest}${path}">
<meta property="og:type" content="article">
<meta property="og:title" content="${heading} · Runbend">
<meta property="og:description" content="${intro}">
<meta property="og:image" content="${dest}${lang}.png">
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
 <nav>${ru ? '<a id="language" lang="en" href="../">English</a>' : '<a id="language" lang="ru" href="ru/">По-русски</a>'}<a href="${project}">GitHub ↗</a></nav>
</header>
<main>
 <div id="intro">
  <div class="kicker"><span>${t('Field note', 'Разбор')} 02</span><b>/</b>vitejs/vite<b>/</b>CI</div>
  <h1>${heading}</h1>
  <p class="lead">${intro}</p>
 </div>
 <noscript><h2>macOS · −50% · ${label}</h2><ol>${plain}</ol></noscript>
 <section id="lab" hidden aria-labelledby="sample">
  <div class="top">
   <h2 id="sample"></h2>
   <div class="tools">
     <button hidden id="restore">${t('Back to Vite', 'Пример Vite')}</button>
     <button id="open"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${t('Open snapshots', 'Открыть снимки')}</button>
     <input id="files" type="file" multiple hidden accept=".json,application/json" aria-label="${t('Select snapshots', 'Выбрать снимки')}">
   </div>
  </div>
  <details id="start">
   <summary>${t('How do I get snapshots?', 'Где взять снимки?')}</summary>
   <div class="guide">
    <div class="practice">
     <h3>${t('Try two Vite runs', 'Попробуйте на двух запусках Vite')}</h3>
     <p>${t('Save the example and open that one JSON file here. It contains runs #34831 and #34832.', 'Сохраните пример и откройте здесь один файл JSON. Внутри два запуска, № 34831 и № 34832.')}</p>
     <button id="pair" type="button">${t('Save example JSON', 'Скачать пример JSON')} ↓</button>
     <p>${t('Select the', 'Выберите шаг')} <strong>Test serve</strong> ${t('step at 50%. Expect savings of 39s and 40s, with a median of 39.5s.', 'и оставьте 50 %. Прогноз выигрыша составит 39 и 40 с, медиана — 39,5 с.')}</p>
    </div>
    <div class="own">
     <h3>${t('Bring your own runs', 'Добавьте свои запуски')}</h3>
     <ol>
      <li>${t('Open the', 'Откройте')} <a href="${website}" target="_blank" rel="noopener noreferrer">${t('single-run viewer', 'анализ одного запуска')} ↗</a>. ${t('Choose', 'Нажмите')} <strong>Load run</strong>, ${t('paste a completed public GitHub Actions run URL and choose', 'вставьте ссылку на завершённый публичный запуск GitHub Actions и нажмите')} <strong>Analyze run</strong>.</li>
      <li>${t('Choose', 'Выберите')} <strong>Export → Timing snapshot</strong>. ${t('Save each run under a different name. Repeat for another run of the same workflow.', 'Дайте файлу уникальное имя. Повторите для другого запуска того же процесса CI.')}</li>
      <li>${t('Return here and select all the snapshots together. Check the dependency models before comparing results.', 'Вернитесь сюда и выберите все снимки сразу. Перед сравнением проверьте модели зависимостей.')}</li>
     </ol>
     <p><a href="${project}/blob/main/docs/cli.md#try-your-own-runs">${t('Use the CLI', 'Сохранить через CLI')}</a> · <a href="${project}/blob/main/docs/cli.md#private-projects">${t('Private repositories', 'Закрытые репозитории')}</a></p>
    </div>
   </div>
   <div class="use-snapshots">
    <p>${t('Select 2–40 runbend/v1 snapshots, up to 16 MiB total. Separate files and JSON arrays both work. Your files stay in this tab.', 'Выберите 2–40 снимков runbend/v1 общим размером до 16 МиБ. Подойдут отдельные файлы и массивы JSON. Данные останутся в этой вкладке.')}</p>
    <button id="choose" type="button">${t('Choose files', 'Выбрать файлы')}</button>
   </div>
  </details>
  <p role="alert" id="feedback"></p>
  <div id="panel">
   <div class="controls">
    <label for="target">${t('Job or step', 'Задача или шаг')}<select id="target"></select></label>
    <div class="slider"><label for="cut">${t('Reduce duration by', 'Сократить время на')}<span id="amount">50%</span></label><input id="cut" type="range" min="0" max="100" step="1" value="50"></div>
   </div>
   <div id="presets"><button data-case="mac">macOS</button><button data-case="windows">Windows</button><button data-case="step">Test serve</button></div>
   <div class="metrics" aria-live="polite" aria-atomic="true">
     <div><span>${t('Median saved', 'Медиана')}</span><strong id="median"></strong></div>
     <div><span>${t('Runs improved', 'С выигрышем')}</span><strong id="hits"></strong></div>
     <div><span>${t('Savings range', 'Диапазон')}</span><strong id="range"></strong></div>
   </div>
   <div class="axis"><span>${label}</span><span>${t('Pick a run below', 'Выберите запуск')}</span></div>
   <div class="plot"><div id="bars" role="group" aria-label="${label}"></div></div>
   <div class="detail">
    <div class="choice"><strong id="attempt"></strong><span id="result"></span></div>
    <div class="links"><a id="source">GitHub ↗</a><a id="replay">${t('Replay', 'Разобрать')} ↗</a></div>
   </div>
  </div>
  <div class="sub"><p id="assumption">${t('Estimates keep start delays and dependency gaps fixed.', 'Прогноз сохраняет задержки старта и паузы после зависимостей.')}</p><button id="png">PNG ↓</button><button id="csv">CSV ↓</button></div>
  <details id="work">
   <summary>${t('What sets the finish? See critical jobs and runner minutes', 'От чего зависит финиш? Критические задачи и минуты раннеров')}</summary>
   <div class="work-head">
    <div><h3 id="work-title"></h3><div id="work-target"></div></div>
    <div class="tools">
     <a id="work-link" hidden target="_blank" rel="noopener noreferrer">${t('Vite link without weights', 'Ссылка на пример без весов')} ↗</a>
     <button id="work-prev" type="button" aria-label="${t('Previous run', 'Предыдущий запуск')}">←</button>
     <button id="work-next" type="button" aria-label="${t('Next run', 'Следующий запуск')}">→</button>
    </div>
   </div>
   <div id="work-stats" aria-live="polite" aria-atomic="true">
    <div><span>${t('CI finish', 'Время CI')}</span><strong id="work-time"></strong><small id="work-saved"></small></div>
    <div><span>${t('Runner minutes', 'Минуты раннеров')}</span><strong id="work-minutes"></strong><small id="work-cut"></small></div>
   </div>
   <p>${t('Zero slack means a delay to that job would delay CI. Several jobs can tie. The list shows critical and shortened jobs, before → after.', 'Нулевой запас означает, что при задержке этой задачи финиш CI тоже сдвинется. В списке критические и сокращённые задачи. Слева от стрелки исходные данные, справа прогноз.')}</p>
   <div id="work-units">
    <div class="work-options"><label><input id="work-weighted" type="checkbox"> ${t('Weight saved minutes', 'Задать вес сэкономленных минут')}</label><button type="button" id="work-reset" hidden>${t('Reset weights', 'Сбросить веса')}</button></div>
    <div id="work-help" hidden>${t('Each minute saved counts as one unit by default. Change the weights below for this run only. Use 0 for free runners. Weights stay in this tab. Range 0–9999.999.', 'По умолчанию одна сэкономленная минута даёт одну единицу. Измените веса ниже для этого запуска. Укажите 0 для бесплатных раннеров. Веса остаются в этой вкладке. Диапазон от 0 до 9999,999.')}</div>
    <div id="work-total" role="status" hidden></div>
   </div>
   <div class="work-options">
    <label><input id="work-all" type="checkbox"> ${t('Show all jobs', 'Показать все задачи')}</label>
    <span id="work-count"></span>
   </div>
   <ul id="work-list" tabindex="-1" aria-labelledby="work-title"></ul>
   <div id="work-pages" hidden class="tools">
    <button id="work-back" type="button">${t('Previous jobs', 'Назад')}</button>
    <button id="work-more" type="button">${t('Next jobs', 'Дальше')}</button>
   </div>
   <p class="work-note">${t('Job durations round up to whole minutes separately, before and after the cut. Gaps are excluded. This model has no billing data. Standard GitHub-hosted runners are free in public repositories.', 'Длительность каждой задачи округляется вверх до целых минут отдельно до и после сокращения. Паузы исключены. Модель не получает данные о списаниях. В публичных репозиториях стандартные раннеры GitHub бесплатны.')} <a href="https://docs.github.com/en/billing/reference/actions-runner-pricing">${t('Rounding', 'Округление')} ↗</a> · <a href="https://docs.github.com/en/billing/concepts/product-billing/github-actions">${t('Billing', 'Тарифы')} ↗</a></p>
  </details>
  <details id="data"><summary>${t('See all timings', 'Все значения')}</summary>
   <div class="scroll" role="region" aria-label="${t('Detailed timings', 'Подробные замеры')}" tabindex="0">
   <table><caption>${t('Timings in seconds. Cuts are rounded down per job.', 'Время в секундах. Сокращения округлены вниз для каждой задачи.')}</caption>
    <thead><tr>${(ru ? ['Запуск', 'Исходное время', 'Задач в расчёте', 'Убрано работы', 'Прогноз', 'Выигрыш'] : ['Run', 'Observed', 'Jobs targeted', 'Work cut', 'Projected', 'Saved']).map((l) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
    <tbody id="rows"></tbody>
   </table></div>
  </details>
  <details><summary>${t('What counts toward the result?', 'Что входит в расчёт?')}</summary>
    <p>${t('Job names must be unique in every run. Step targets include every exact match across jobs. Each run contributes one value to the median, even if the saving is zero.', 'Название задачи должно быть уникальным в каждом запуске. Для шага учитываются все точные совпадения во всех задачах. В медиану входит результат каждого запуска, включая нулевой выигрыш.')}</p>
    <p>${t('Numbers follow input order. The CSV contains numbers only. Reload to clear your runs.', 'Нумерация соответствует порядку загрузки. CSV содержит только числа. Перезагрузка страницы очищает ваши данные.')}</p>
  </details>
 </section>
 ${body}
</main>
<footer><span>Runbend / MIT</span><a href="${project}/issues/new?template=timing.yml">${t('Report a surprising result', 'Сообщить о неожиданном результате')} ↗</a><a href="${project}">GitHub ↗</a></footer>
<script type="application/json" id="fixtures">${snapshot}</script>
<script>${code}</script>
</body>
<!--${notices.replaceAll('--', '==')}-->
</html>`;
    await writeFile(`${out}/${path}index.html`, html);
  }
}
