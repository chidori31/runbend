import { stepCuts } from '../core/replay.ts';
import { clock, compact, duration } from '../report.ts';
import { html } from './html.ts';
import { icon } from './icons.ts';
import type { Session } from './state.ts';
import { explanation } from './timeline.ts';

function localControls(s: Session) {
  const multiple = s.ids.length > 1;
  const count = s.step ? stepCuts(s.graph, s.step, s.percent).size : 0;
  const title = multiple ? `${s.ids.length} jobs selected` : s.job.name;
  return html`<div class="tweak">
    <div class="selected-title">
      <div class="small-label">${multiple ? 'Selected jobs' : 'Selected job'}</div>
      <h3 title="${title}">${title}</h3>
      ${multiple && html`<button type="button" class="text-btn" data-action="single">Use only ${compact(s.job.name)}</button>`}
    </div>
    ${
      !multiple &&
      html`<label class="picker">
      <select id="scope" aria-label="Choose a job or step to shorten">
        <option value="-1">Entire job · ${duration(s.job.duration)}</option>
        ${s.choices.map(([name, time], i) => html`<option value="${i}" ${name === s.step ? 'selected' : ''}>${name} · ${duration(time)}</option>`)}
      </select>${icon('down')}
    </label>`
    }
    ${count > 1 && html`<label class="check"><input id="all-steps" type="checkbox" ${s.allSteps ? 'checked' : ''}/> Apply to all ${count} matching jobs</label>`}
    <div class="slider-label"><label for="cut">Cut duration by</label><output id="percent" for="cut">${s.percent}%</output></div>
    <input id="cut" type="range" min="0" max="100" step="1" value="${s.percent}" style="--pct:${s.percent}%" />
    <div class="presets">${[0, 25, 50, 75, 100].map((n) => html`<button type="button" class="preset" data-action="percent" data-value="${n}">${n}%</button>`)}</div>
  </div>
  <div class="insight" id="insight">${explanation(s)}</div>
  <div class="append">
    <button class="text-btn" data-action="combine" type="button">${icon('add', 14)}Combine jobs</button>
    <button class="muted-btn" data-action="reset" type="button">${icon('reset', 14)}Reset</button>
  </div>`;
}

function goalControls(s: Session) {
  const { plan, projection } = s.result;
  if (!plan) throw new Error('Missing target plan.');
  const rows = s.graph.nodes
    .map(({ job }, i) => ({ job, time: projection.times[i] }))
    .filter((r) => r.time.cut > 0)
    .sort((a, b) => b.time.cut - a.time.cut);
  return html`<div class="tweak goal">
    <label class="small-label" for="deadline">Finish by</label>
    <form id="goal">
      <button class="square" type="button" aria-label="Decrease target by 15 seconds" data-action="shift" data-value="-15">${icon('minus')}</button>
      <input id="deadline" aria-describedby="goal-error" type="text" inputmode="text" value="${clock(s.deadline)}" maxlength="16" spellcheck="false"/>
      <button class="square" type="button" aria-label="Increase target by 15 seconds" data-action="shift" data-value="15">${icon('add')}</button>
      <button class="btn primary" type="submit">Solve</button>
    </form>
    <div id="goal-error" role="alert"></div>
    <div class="cap">
      <label for="cap">Max cut per job</label>
      <label class="picker small">
        <select id="cap" aria-label="Maximum cut per job">
          ${[...new Set([10, 25, 50, 75, 100, s.cap])].sort((a, b) => a - b).map((n) => html`<option value="${n}" ${n === s.cap ? 'selected' : ''}>${n}%</option>`)}
        </select>${icon('down', 14)}
      </label>
    </div>
    <button class="text-btn locks" type="button" data-action="locks">${icon('focus', 14)}${s.locked.length ? `${s.locked.length} fixed · Edit job limits` : 'Keep jobs fixed'}</button>
    ${
      plan.feasible
        ? html`<div class="plan-summary"><strong>${duration(projection.workSaved)}</strong> minimum total cut
      <p>${rows.length ? `One optimal plan across ${rows.length} ${rows.length === 1 ? 'job' : 'jobs'}. Fixed gaps are preserved.` : 'The observed run already meets your target.'}</p>
    </div>`
        : html`<div class="plan-summary warn"><strong>Target out of reach</strong>
      <p>Even cutting every eligible job by ${s.cap}% only gets to ${duration(plan.earliest)}. ${s.cap < 100 ? 'Try a higher cap or a later finish.' : 'Try a later finish.'}</p>
      <button class="text-btn" type="button" data-action="earliest">Solve for ${duration(plan.earliest)} ${icon('arrow', 14)}</button>
    </div>`
    }
    ${
      plan.feasible &&
      rows.length > 0 &&
      html`<div class="plan-list" role="region" aria-label="Planned cuts by job">${rows.map(
        ({ job, time }) => html`<div>
      <span title="${job.name}">${compact(job.name)}</span><b>−${duration(time.cut)}</b>
    </div>`,
      )}</div>`
    }
    <p class="hint">The solver minimizes total seconds removed from jobs. Actual engineering effort varies.</p>
  </div>`;
}

export function controls(s: Session) {
  return html`<aside class="panel controls" aria-label="Experiment controls">
    <div class="switch" role="group" aria-label="Experiment mode">
      <button id="mode-experiment" type="button" data-action="experiment" aria-pressed="${s.mode === 'experiment' ? 'true' : 'false'}">${icon('bolt', 15)}What if</button>
      <button id="mode-target" type="button" data-action="target" aria-pressed="${s.mode === 'target' ? 'true' : 'false'}">${icon('target', 16)}Target time</button>
    </div>
    ${s.mode === 'experiment' ? localControls(s) : goalControls(s)}
    <button id="review-pin" class="text-btn" type="button" data-action="review-pin" ${!s.pinned && 'hidden'}>Review A and B ↑</button>
  </aside>`;
}

export function ideas(s: Session) {
  const jobRows = s.suggestions.slice(0, 5).map(({ job, cut, saved }) => ({
    name: compact(job.name),
    sub: duration(job.duration),
    cut,
    saved,
    action: 'idea-job',
    value: s.graph.index.get(job.id),
  }));
  const stepRows = s.groups.slice(0, 5).map(({ name, count, cut, saved }, index) => ({
    name,
    sub: `${count} jobs`,
    cut,
    saved,
    action: 'idea-step',
    value: index,
  }));
  function table(title: string, entries: typeof jobRows) {
    return html`<div class="ideas-table">
      <div class="idea-header"><h3>${title}</h3><span>Job time cut</span><span>Run saved</span><i></i></div>
      ${entries.map(
        (
          row,
        ) => html`<button data-action="${row.action}" data-value="${row.value}" type="button" title="Try ${row.name} at 50%">
        <span><span class="ellipsis">${row.name}</span><small>${row.sub}</small></span>
        <span>${duration(row.cut)}</span><span class="${row.saved ? 'lime' : ''}">${duration(row.saved)}</span>${icon('arrow', 15)}
      </button>`,
      )}
    </div>`;
  }
  return html`<section class="ideas">
    <div><h2>Where would 50% help most?</h2>
      <p>Each row starts from the original run. Select one to try it above.</p>
    </div>
    <div class="idea-grid ${!stepRows.length ? 'solo' : ''}">${table('Individual jobs', jobRows)}${stepRows.length > 0 && table('Repeated steps', stepRows)}</div>
  </section>`;
}
