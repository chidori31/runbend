import { reference } from '../input/url.ts';
import { assumption, models, project, summary, website } from '../report.ts';
import { comparison } from './compare.ts';
import { controls, ideas } from './controls.ts';
import { html } from './html.ts';
import { icon, mark } from './icons.ts';
import type { Scenario } from './share.ts';
import type { Session } from './state.ts';
import { metrics, timeline } from './timeline.ts';

export function header() {
  return html`<div class="wrap nav">
    <div class="brand">${mark()}Runbend<span>GitHub Actions simulator</span></div>
    <div class="nav-links">
      <button class="plain" data-action="method">${icon('info', 16)}<span>How it works</span></button>
      <a class="btn star" href="${project}" target="_blank" rel="noopener noreferrer">${icon('star', 16)}GitHub</a>
      <button type="button" class="btn primary" data-action="load">${icon('add', 17)}Load run</button>
    </div>
  </div>`;
}

export function stage(s: Session) {
  return html`<div class="board">${timeline(s)}${controls(s)}</div>`;
}

export function page(s: Session, preview = false) {
  const { run, nodes } = s.graph;
  const ref = run.source ? reference(run.source) : undefined;
  const [owner, repo] = ref?.repo.split('/') ?? [];
  const count = nodes.reduce((total, n) => total + n.parents.length, 0);
  return html`<div class="run-head">
    <div class="run-meta">
      <div class="run-name">
        <h1>${ref ? html`<span>${owner}</span><span class="slash">/</span>${repo}` : run.title}</h1>
        ${s.origin === 'demo' && html`<span class="badge">Example run</span>`}
      </div>
      <div class="metadata">
        <span>${icon('branch', 14)}${ref ? run.title : 'Local snapshot'}</span>
        ${run.source && ref && html`<i>·</i><a href="${run.source}" target="_blank" rel="noopener noreferrer">#${ref.id}${icon('external', 12)}</a>`}
        <i>·</i><button type="button" data-action="details" class="model ${run.model === 'partial' || run.model === 'fixed' ? 'caution' : ''}">${models[run.model]}${icon('info', 13)}</button>
      </div>
    </div>
    <div class="actions">
      <button class="btn" type="button" data-action="pin" id="pin" aria-expanded="${String(Boolean(s.pinned))}" aria-controls="comparison" title="Keep one result for comparison">${icon('pin', 16)}<span>${s.pinned ? 'Unpin' : 'Pin result'}</span></button>
      <button class="btn" type="button" data-action="copy" id="copy">${icon('copy', 15)}Copy report</button>
      <button type="button" class="btn" data-action="export" title="Save an interactive HTML report or timing snapshot">${icon('download', 16)}Export</button>
    </div>
  </div>
  ${
    preview &&
    html`<div class="notice">${icon('info')}<span>You're reviewing a copy. Timings and dependencies are still visible. Copy or export only after checking them.</span>
    <button class="text-btn" type="button" data-action="restore">Back to original</button></div>`
  }
  ${
    (run.model === 'fixed' || run.model === 'partial') &&
    html`<div class="notice">${icon('info')}<span>${run.model === 'fixed' ? 'Jobs keep their original start times.' : 'Some dependencies are unknown. Estimates use the links that could be matched.'}</span>
    <button class="text-btn" data-action="details">Inspect model</button></div>`
  }
  <div id="simulation">
    <section id="metrics" aria-label="Time comparison" aria-live="polite">${metrics(s)}</section>
    <div id="comparison">${comparison(s)}</div>
    <div id="stage">${stage(s)}</div>
  </div>
  <details id="details"><summary>${icon('branch')}Timing model <span>${count} links · ${run.skipped} skipped${run.notes.length ? ` · ${run.notes.length} notes` : ''}</span>${icon('down')}</summary>
    <div class="details-body"><p>${models[run.model]}. ${assumption} The finish is the last timed job. All cuts are rounded down to whole seconds.</p>
      ${run.notes.map((note) => html`<p>${note}</p>`)}
      <div class="dependencies">${s.order.map((i) => {
        const { job, parents, gap } = nodes[i];
        const head = parents
          .slice(0, 8)
          .map((p) => nodes[p].job.name)
          .join(', ');
        const rest = parents.length > 8 ? ` and ${parents.length - 8} more` : '';
        return html`<div><b>${job.name}</b><span>${parents.length ? `After ${head}${rest} + ${gap}s` : `Fixed start at +${gap}s`}</span></div>`;
      })}</div>
    </div>
  </details>
  ${ideas(s)}
  <footer>
    <span>${icon('pulse', 17)}Computed in your browser</span>
    <div><button data-action="example">Example</button><button data-action="method">Method</button>
      <a href="${website}series/" target="_blank" rel="noopener noreferrer">Compare runs</a>
      <a href="${project}/blob/main/docs/cli.md" target="_blank" rel="noreferrer">CLI</a>
      <a href="${project}/issues" target="_blank" rel="noreferrer">Feedback ${icon('external', 12)}</a>
    </div>
  </footer>`;
}

export function dialog(title: string, body: ReturnType<typeof html>) {
  return html`<div class="dialog-body"><header><h2 id="dialog-title">${title}</h2>
    <button class="square" type="button" data-action="close" aria-label="Close dialog">${icon('close', 18)}</button>
  </header>${body}</div>`;
}

export function loader(local = false) {
  return dialog(
    'Load a workflow run',
    html`
    <div class="switch" role="group" aria-label="Data source">
      <button type="button" data-action="url" aria-pressed="${local ? 'false' : 'true'}">${icon('link')}Public URL</button>
      <button type="button" data-action="local" aria-pressed="${local ? 'true' : 'false'}">${icon('file')}Local file</button>
    </div>
    ${
      local
        ? html`<form id="file-form">
      <label>Jobs JSON or Runbend snapshot<input type="file" id="jobs-file" accept=".json,application/json" required/></label>
      <label>Workflow YAML <small>Optional for jobs JSON</small><input type="file" id="yaml-file" accept=".yaml,.yml"/></label>
      <p>Files stay in this tab. Without a workflow, raw jobs use fixed starts. Snapshots include dependencies.</p>
      <details><summary>Export a run with GitHub CLI</summary>
        <p>Replace OWNER, REPO, ID and the attempt number. Use the workflow YAML at the matching revision.</p>
        <code>gh api --paginate --slurp repos/OWNER/REPO/actions/runs/ID/attempts/1/jobs &gt; jobs.json</code>
      </details>
      <div class="dialog-error" role="alert"></div><button class="btn primary" type="submit">Import files ${icon('arrow')}</button>
    </form>`
        : html`<form id="url-form">
      <label>GitHub Actions run URL<input id="url" type="url" placeholder="https://github.com/owner/repo/actions/runs/…" required autocomplete="off" spellcheck="false"/></label>
      <p>Use a completed public run. Your browser requests timing data and workflow YAML directly from GitHub. No token needed.</p>
      <p>Want to see which change helps most often? <a href="${website}rank/" target="_blank" rel="noopener noreferrer">Compare up to 5 public runs from one link ${icon('external', 13)}</a></p>
      <p>For a private repository, use <button type="button" data-action="local" class="text-btn">local files</button> or the <a href="${project}/blob/main/docs/cli.md" target="_blank" rel="noreferrer">CLI</a>.</p>
      <div class="dialog-error" role="alert"></div><button class="btn primary" type="submit">Analyze run ${icon('arrow')}</button>
    </form>`
    }
    <div class="more-runs">
      <button class="text-btn" type="button" data-action="example">Open the Vite example</button>
      <a href="${website}series/" target="_blank" rel="noopener noreferrer">Compare 2–40 snapshots ${icon('external', 13)}</a>
    </div>`,
  );
}

export function method() {
  return dialog(
    'How Runbend works',
    html`<div class="guide-copy">
    <h3>Try a shorter job</h3>
    <p>Choose a timeline row, then shorten the job or a step. Shift-click more rows to test a group. The dashed line marks the new finish. Diamonds mark jobs with no slack left.</p>
    <h3>Why the two savings differ</h3>
    <p>Total job time adds the work of every runner. Elapsed time follows the last job to finish. A parallel branch can take over when you speed up a slow job.</p>
    <h3>Compare two changes</h3>
    <p>Pin the first result as A, then try another job, step or target as B. Both start from the recorded run. Swap them to edit A. The report, PNG, scenario link and interactive HTML keep both alternatives. Unpin to return to a single result.</p>
    <h3>Work backwards from a deadline</h3>
    <p>Target time finds a plan with the smallest sum of job cuts under your cap. A second has the same weight in any job. Several equally good plans can exist.</p>
    <h3>What stays fixed</h3>
    <p>GitHub job names are matched to <code>needs</code> in the workflow at the reported head SHA. Root starts and the gap after the latest parent stay fixed. Queues, cache effects, approval delays and runner capacity can change in a real run.</p>
    <a href="${project}/blob/main/docs/solver.md" target="_blank" rel="noreferrer">Read the solver notes ${icon('external', 14)}</a>
  </div>`,
  );
}

export function sharedRun(scenario: Scenario) {
  return dialog(
    'Replay a shared scenario',
    html`<form id="shared-form">
      ${scenario.pinned && html`<p>Pinned A · ${summary({ experiment: scenario.pinned })}</p>`}
      <p>${scenario.pinned && 'Current B · '}${summary(scenario)}</p>
      <code>${scenario.source}</code>
      <p>Load the public attempt and workflow definition directly from GitHub. No token is sent. The run may expire.</p>
      <div class="dialog-error" role="alert"></div>
      <button class="btn primary" type="submit">Load from GitHub ${icon('arrow')}</button>
    </form>`,
  );
}

export function exportPanel(s: Session, preview = false) {
  return dialog(
    'Export this run',
    html`<div class="guide-copy">
    ${s.pinned && html`<p>Both A and B are included in the comparison. The JSON snapshot contains only the recorded timings.</p>`}
    ${
      !preview &&
      html`<button class="btn" type="button" data-action="mask">${icon('focus')}Preview without names</button>
    <p>Downloads include names by default. Preview a copy with numbered jobs and steps, no run link and no original notes.</p>`
    }
    ${
      s.origin !== 'local'
        ? html`<button class="btn" type="button" data-action="link">${icon('link')}Copy scenario link</button>
    <p>${s.origin === 'demo' ? 'Open this exact Vite experiment with the built-in timings.' : 'Includes the public attempt and your settings, including any selected step name. Viewers choose whether to load it from GitHub.'}</p>`
        : preview &&
          html`<p>This copy uses numbered jobs and steps for one run only. Review timings and dependencies before sharing.</p>`
    }
    <button class="btn" type="button" data-action="png">${icon('chart')}PNG comparison</button>
    <p>Save a 1280 × 640 chart for a pull request or discussion.</p>
    <button class="btn primary" type="button" data-action="html">${icon('download')}Interactive HTML</button>
    <p>Open ${s.pinned ? 'both experiments' : 'the current experiment'} offline in a browser.</p>
    <button class="btn" type="button" data-action="json">${icon('file')}Timing snapshot</button>
    <p>Reuse these timings in the CLI or viewer. Excludes scenario changes.</p>
    <div class="dialog-error" role="alert"></div></div>`,
  );
}

export function combine(s: Session, locks = false) {
  const checked = locks ? s.locked : s.ids;
  return dialog(
    locks ? 'Keep jobs fixed' : 'Combine jobs',
    html`<form id="${locks ? 'locks' : 'combine'}">
    <p>${locks ? 'Keep the duration of checked jobs unchanged. They can still start earlier if a dependency finishes sooner.' : 'Apply the same percentage to every selected job.'}</p>
    <div class="job-list">${s.order.map((i) => {
      const j = s.graph.nodes[i].job;
      return html`<label class="check"><input type="checkbox" name="job" value="${j.id}" ${checked.includes(j.id) ? 'checked' : ''}/>${j.name}</label>`;
    })}</div>
    <div class="dialog-error" role="alert"></div><button class="btn primary" type="submit">${locks ? 'Update plan' : 'Apply to jobs'}</button>
  </form>`,
  );
}
