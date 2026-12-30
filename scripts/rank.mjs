import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';
import { project, website } from '../src/report.ts';
import { translator } from '../src/series/language.ts';

const dest = `${website}rank/`;
const dir = 'dist/site/rank';

export async function publishRanking({ notices, icon, languages, snapshot, font }) {
  const bundle = await build({
    entryPoints: ['src/rank/app.ts'],
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    bundle: true,
    minify: true,
    write: false,
    charset: 'utf8',
    legalComments: 'none',
  });
  const js = bundle.outputFiles[0].text.replace(/\r\n/g, '\n');
  const hash = createHash('sha256').update(js).digest('base64');
  const { code } = await transform(await readFile('src/rank/style.css', 'utf8'), {
    loader: 'css',
    minify: true,
  });
  const css = code
    .replace('SANS_LATIN', await font('latin'))
    .replace('SANS_CYRILLIC', await font('cyrillic'));
  const alternates = languages
    .map((l) => `<link rel="alternate" hreflang="${l.lang}" href="${dest}${l.path}">`)
    .join('\n');
  for (const { lang, path, key } of languages) {
    const t = translator(lang);
    const title = t(
      'Which CI change saves time most often?',
      'Что ускорить в CI в первую очередь?',
      '优先优化哪一项 CI 任务？',
    );
    const lead = t(
      'Shorten one job or shared step at a time. See how often the whole workflow would finish earlier.',
      'Сократите время одной задачи или общего шага и посмотрите, как часто весь процесс завершился бы раньше.',
      '逐一缩短任务或同名步骤的耗时，看看整个工作流有多少次能提前结束。',
    );
    const nav = languages
      .filter((l) => l.lang !== lang)
      .map(
        (l) =>
          `<a lang="${l.lang}" hreflang="${l.lang}" href="${path ? '../' : ''}${l.path}">${l.name}</a>`,
      )
      .join('');
    const series = `${website}series/${path}`;
    const median = t('Median saved', 'Медиана', '节省中位数');
    const wins = t('Faster runs', 'С выигрышем', '提前结束');
    const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src https://api.github.com; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
${icon}
<title>${title} · Runbend</title>
<meta name="description" content="${lead}">
<link rel="canonical" href="${dest}${path}">
${alternates}
<meta property="og:url" content="${dest}${path}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title} · Runbend">
<meta property="og:description" content="${lead}">
<meta property="og:image" content="${dest}${key}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${t('Halving Test serve in 11 Vite runs saves a projected 40 seconds at the median.', 'Прогноз сокращения Test serve вдвое на 11 запусках Vite. Медианный выигрыш 40 секунд.', '将 Test serve 耗时减半，Vite 的 11 次运行预计节省时间的中位数为 40 秒。')}">
<meta name="twitter:card" content="summary_large_image">
<style>${css}</style>
</head>
<body>
<header>
 <a class="brand" href="${website}"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#141619"/><path fill="none" stroke="#c4f768" stroke-width="3.5" d="M5 8h13l4 4-4 4H9M4 16h2M5 24h9l5-5m4 0 5 5"/></svg>Runbend</a>
 <nav>${nav}<a href="${project}">GitHub ↗</a></nav>
</header>
<main>
 <div class="heading">
  <h1>${title}</h1>
  <p>${lead}</p>
 </div>
 <noscript><p>${t('On 11 Vite runs, halving Test serve saves 31–46s each. Enable JavaScript to compare your own runs.', 'На 11 запусках Vite сокращение Test serve вдвое даёт выигрыш от 31 до 46 секунд. Для анализа своих запусков нужен JavaScript.', '在 Vite 的 11 次运行中，将 Test serve 耗时减半预计每次可节省 31 至 46 秒。请启用 JavaScript 来分析自己的工作流。')}</p></noscript>
 <form id="lookup" autocomplete="off" novalidate hidden>
   <div class="field">
    <label for="url">${t('Public GitHub Actions run', 'Публичный запуск GitHub Actions', '公开的 GitHub Actions 运行链接')}</label>
    <button id="example" type="button" class="link">${t('Fill with a sample link', 'Подставить пример', '填入示例链接')}</button>
   </div>
   <div class="search">
    <input id="url" type="url" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="2048" placeholder="https://github.com/owner/repo/actions/runs/…" aria-describedby="hint" required>
    <button type="submit" id="compare">${t('Compare runs', 'Сравнить запуски', '比较运行')} <span aria-hidden="true">→</span></button>
    <button id="cancel" type="button" hidden>${t('Cancel', 'Отмена', '取消')}</button>
   </div>
   <div class="support">
    <span id="hint">${t('Use a run that passed on the first try. Up to 5 runs and 20 anonymous GitHub API requests.', 'Вставьте ссылку на запуск, успешный с первой попытки. До 5 запусков и 20 анонимных запросов к API GitHub.', '请粘贴首次尝试即成功的运行链接。最多比较 5 次运行，向 GitHub API 发送至多 20 个匿名请求。')}</span>
    <a href="${series}#start">${t('Use local files', 'Открыть локальные файлы', '使用本地文件')} ↗</a>
   </div>
   <p role="status" id="status"></p>
 </form>
 <section id="report" hidden aria-labelledby="sample">
  <div class="bar">
   <div class="summary"><span id="origin"></span><h2 tabindex="-1" id="sample"></h2></div>
   <button id="demo" hidden>${t('Restore Vite example', 'Вернуть пример Vite', '恢复 Vite 示例')}</button>
  </div>
  <p id="provenance"></p>
  <div class="layout">
   <div class="panel">
    <div class="controls">
     <div class="cuts" role="group" aria-labelledby="cut-label"><span id="cut-label">${t('Shorten by', 'Сократить на', '缩短')}</span>
       <div class="choices">${[25, 50, 75].map((n) => `<button data-cut="${n}" aria-pressed="${n === 50}">${n}%</button>`).join('')}</div>
     </div>
     <select id="kind" aria-label="${t('Change type', 'Тип изменения', '优化对象')}">
      <option value="all">${t('Jobs and steps', 'Задачи и шаги', '任务和步骤')}</option>
      <option value="job">${t('Jobs only', 'Только задачи', '仅任务')}</option>
      <option value="step">${t('Steps only', 'Только шаги', '仅步骤')}</option>
     </select>
    </div>
    <div class="sort">
     <span id="order">${t('Sort by', 'Сортировка', '排序方式')}</span>
     <div class="choices" role="group" aria-labelledby="order">
      <button data-sort="wins" aria-pressed="true">${t('Most often', 'По частоте', '生效次数')}</button>
      <button data-sort="median" aria-pressed="false">${t('Largest median', 'По медиане', '节省中位数')}</button>
     </div>
    </div>
    <div class="labels"><span>${t('One change', 'Изменение', '单项优化')}</span><span>${t('Faster runs', 'С выигрышем', '提前次数')}</span><span>${t('Median', 'Медиана', '中位数')}</span></div>
    <span hidden id="columns">${t('The figures show faster runs and median time saved.', 'Числа показывают количество ускоренных запусков и медиану выигрыша.', '两个数值分别为提前结束的次数和节省时间的中位数。')}</span>
    <ol id="names"></ol>
    <p id="empty" hidden>${t('No timed step has the same name in all runs. Try jobs.', 'Нет шага с одинаковым именем и замерами во всех запусках. Попробуйте задачи.', '没有在所有运行中都计时的同名步骤，请查看任务。')}</p>
    <div class="pages" id="pages">
     <button id="prev">← ${t('Previous', 'Назад', '上一页')}</button><span id="count" role="status"></span><button id="next">${t('Next', 'Далее', '下一页')} →</button>
    </div>
   </div>
   <section id="detail" class="panel" aria-labelledby="selection">
    <div role="status" class="top">
     <span id="type"></span>
     <h3 id="selection" tabindex="-1"></h3>
     <dl><div><dt>${wins}</dt><dd id="hits"></dd></div><div><dt>${median}</dt><dd id="median"></dd></div></dl>
    </div>
    <div class="legend"><span>${t('Run', 'Запуск', '运行')}</span><span>${t('Projected time saved', 'Прогноз выигрыша', '预计节省的时间')}</span></div>
    <ul id="savings"></ul>
    <p id="affected"></p>
    <button class="link" id="back">↑ ${t('Back to changes', 'К списку изменений', '返回优化列表')}</button>
   </section>
  </div>
  <div class="downloads">
   <button id="csv">${t('Selected change', 'Выбранный вариант', '所选方案')} ↓ CSV</button>
   <button id="png"></button>
   <button id="json">${t('All snapshots', 'Все снимки', '全部快照')} ↓ JSON</button>
   <a href="${series}#start">${t('Open JSON in the offline viewer', 'Открыть JSON в локальном режиме', '离线查看 JSON')} ↗</a>
  </div>
  <p role="alert" id="image-error"></p>
 </section>
 <details>
  <summary>${t('How are runs chosen?', 'Как отобраны запуски?', '如何选取运行记录？')}</summary>
  <p>${t('The example uses a fixed sample of 11 public Vite runs.', 'В примере 11 заранее отобранных публичных запусков Vite.', '示例使用 11 次预先选定的公开 Vite 运行。')} <a href="${project}/tree/main/docs/series">${t('Sample and method', 'Данные и методика', '样本及方法')} ↗</a></p>
  <p>${t('For your link, Runbend requests up to 20 successes through that date for the same workflow and event. Pushes must match the branch. Pull requests can span branches. It checks the linked run and up to five earlier first-attempt successes, newest first. The first 2–5 with matching job names and dependencies are shown in run order.', 'По ссылке Runbend запрашивает до 20 успешных запусков того же процесса по такому же событию до указанного запуска включительно. Для push нужна та же ветка, для pull request ветки могут отличаться. Проверяется исходный запуск и до пяти предыдущих, успешных с первой попытки, начиная со свежих. В сводке первые 2–5 запусков с одинаковыми именами и зависимостями задач в порядке номеров.', '对于你提供的链接，Runbend 查询截至该次运行为止，同一工作流、同一触发事件的最多 20 次成功运行。推送必须来自同一分支，拉取请求可来自不同分支。按照从新到旧的顺序，检查指定的运行及最多五次更早且首次尝试即成功的运行。取任务名称和依赖关系匹配的前 2 至 5 次，按运行编号排列。')}</p>
  <p>${t('Only the Compare button starts a lookup. It reads public metadata, job timings and workflow YAML directly from api.github.com. No logs, sign-in or stored results. Reloading or switching language clears the analysis. Snapshot files include names, times and source URLs.', 'Запрос начинается только по кнопке сравнения. Браузер читает общедоступные метаданные, тайминги задач и YAML напрямую с api.github.com. Журналы не запрашиваются, вход не требуется. При перезагрузке или смене языка расчёт сбрасывается. Файлы снимков содержат имена, время и ссылки на исходные запуски.', '只有点击比较按钮才会直接从 api.github.com 读取公开的元数据、任务时间和工作流 YAML。不读取日志，无需登录。刷新或切换语言会清空结果。快照含名称、时间和来源链接。')}</p>
 </details>
 <details>
  <summary>${t('What do the estimates mean?', 'Что означают прогнозы?', '如何解读估算结果？')}</summary>
  <p>${t('Each row tests one alternative. An exact step name includes every match in each job, summed before rounding the cut down to seconds. A tie on faster runs breaks on the median and vice versa, then on the smallest saving. The median includes zeros.', 'Каждая строка — отдельный сценарий. Для шага суммируются все точные совпадения имени внутри задачи, затем сокращение округляется вниз до секунд. При равенстве по частоте сравниваются медианы и наоборот, затем минимальный выигрыш. В расчёт медианы входят нули.', '每行代表一种方案。同一任务内名称完全相同的步骤先合计耗时，再将减少的时间向下取整到秒。次数相同时按中位数排序，反之亦然。若仍相同则比较最小节省时间。中位数包含零。')}</p>
  <p>${t('Start gaps stay fixed. Runner contention, cache changes, engineering effort and costs are outside this model. Timings can include a deployment after tests. Check each run before drawing conclusions.', 'Паузы между задачами сохраняются. Модель не учитывает конкуренцию за раннеры, состояние кеша, трудозатраты и стоимость. Время может включать публикацию после тестов. Перед выводами проверьте отдельные запуски.', '任务间的等待时间保持不变。估算未计入运行器争用、缓存变化、开发工作量和费用。时长可能包含测试后的部署，请逐次核对。')}</p>
 </details>
</main>
<footer><span>Runbend / MIT</span><a href="${project}/issues/new?template=timing.yml">${t('Report a surprising result', 'Сообщить о неожиданном результате', '反馈与预期不符的结果')} ↗</a><a href="${project}">GitHub ↗</a></footer>
<script type="application/json" id="fixtures">${snapshot}</script>
<script>${js}</script>
</body>
<!--${notices.replaceAll('--', '==')}-->
</html>`;
    await mkdir(`${dir}/${path}`, { recursive: true });
    await copyFile(`docs/rank/${key}.png`, `${dir}/${key}.png`);
    await writeFile(`${dir}/${path}index.html`, html);
  }
}
