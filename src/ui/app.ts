import { compareMarkdown } from '../compare.ts';
import { fetchRun } from '../input/github.ts';
import { fileLimit, parseJSON, read } from '../input/read.ts';
import { markdown, parseTime } from '../report.ts';
import { card } from './card.ts';
import { comparison } from './compare.ts';
import { get, html, render } from './html.ts';
import { combine, dialog, exportPanel, header, loader, method, page, sharedRun, stage } from './page.ts';
import { readScenario, type Scenario, scenarioLink } from './share.ts';
import { example, Session } from './state.ts';
import { chart, explanation, metrics } from './timeline.ts';

const modal = get<HTMLDialogElement>('#modal');
const root = get('#app');
const toast = get('#toast');
let pending: AbortController | undefined;
let timer = 0;

const seed = JSON.parse(get('#seed').textContent ?? '{}');
const invitations = new WeakMap<HTMLFormElement, Scenario>();
const planSize = new ResizeObserver(updatePlanTabStop);
let s = seed.run ? new Session(read(seed.run), 'local', seed.experiment, seed.pinned) : example();
let original: Session | undefined;
render(get('#nav'), header());
render(root, page(s));
watchPlan();

function updatePlanTabStop() {
  const list = root.querySelector<HTMLElement>('.plan-list');
  if (!list) return;
  if (list.scrollHeight > list.clientHeight) list.tabIndex = 0;
  else list.removeAttribute('tabindex');
}

function watchPlan() {
  planSize.disconnect();
  const list = root.querySelector<HTMLElement>('.plan-list');
  if (!list) return;
  updatePlanTabStop();
  planSize.observe(list);
  list.onfocus = () => {
    if (list.matches(':focus-visible')) list.scrollIntoView({ block: 'nearest' });
  };
}

function notify(message: string) {
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

function show(content: ReturnType<typeof html>, focus?: string) {
  pending?.abort();
  render(modal, content);
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  if (focus) get(focus, modal).focus();
}

function load(next: Session, fromLink = false, back?: Session) {
  const switching = Boolean(back || original);
  original = back;
  s = next;
  if (!fromLink && /^#(demo|run)=/.test(location.hash) && location.protocol === 'https:') {
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (modal.open) modal.close();
  render(root, page(s, Boolean(original)));
  watchPlan();
  window.scrollTo(0, 0);
  if (switching) {
    const heading = get('h1', root);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function updateComparison() {
  get('#pin').setAttribute('aria-expanded', String(Boolean(s.pinned)));
  get('#pin span').textContent = s.pinned ? 'Unpin' : 'Pin result';
  get('#review-pin').hidden = !s.pinned;
  render(get('#comparison'), comparison(s));
}

function refresh(focus?: string) {
  const previous = get('#chart').scrollTop;
  s.update();
  render(get('#metrics'), metrics(s));
  updateComparison();
  render(get('#stage'), stage(s));
  watchPlan();
  get('#chart').scrollTop = previous;
  if (focus) document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}

function adjust(percent: number) {
  s.percent = percent;
  s.update();
  const range = get<HTMLInputElement>('#cut');
  range.style.setProperty('--pct', `${percent}%`);
  range.value = String(percent);
  get('#percent').textContent = `${percent}%`;
  render(get('#metrics'), metrics(s));
  if (s.pinned) updateComparison();
  render(get('#chart'), chart(s));
  render(get('#insight'), explanation(s));
}

function exportFile(type: string, content: string | Blob) {
  const blob =
    content instanceof Blob
      ? content
      : new Blob([content], {
          type: type === 'html' ? 'text/html;charset=utf-8' : 'application/json',
        });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  // Only a copy we made here earns this suffix. Imported flags can be hand-edited.
  a.download = `runbend${original ? '-masked' : ''}.${type}`;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  modal.close();
}

function standalone() {
  const doc = document.documentElement.cloneNode(true) as HTMLElement;
  for (const id of ['#app', '#nav', '#modal', '#toast']) get(id, doc).replaceChildren();
  get('#modal', doc).removeAttribute('open');
  get('#toast', doc).hidden = true;
  get('#seed', doc).textContent = JSON.stringify({
    run: s.graph.run,
    experiment: s.result.experiment,
    pinned: s.pinned?.experiment,
  }).replaceAll('<', '\\u003c');
  return `<!doctype html>\n${doc.outerHTML}`;
}

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    if (modal.open) modal.close();
    notify(`${label} copied`);
  } catch {
    show(
      dialog(
        `Copy ${label.toLowerCase()}`,
        html`<textarea id="markdown" aria-label="${label}" rows="8" readonly>${text}</textarea>`,
      ),
    );
    get<HTMLTextAreaElement>('#markdown').select();
  }
}

function inspect() {
  const details = get<HTMLDetailsElement>('#details');
  details.open = true;
  details.scrollIntoView({ block: 'nearest' });
  get('summary', details).focus({ preventScroll: true });
}

function inputError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Cannot complete that action.';
  const field = modal.open ? modal.querySelector('.dialog-error') : undefined;
  if (field) field.textContent = message;
  else notify(message);
}

modal.addEventListener('close', () => pending?.abort());
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLElement>('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const value = Number(button.dataset.value);
  try {
    switch (action) {
      case 'load':
      case 'url':
        show(loader(), '#url');
        break;
      case 'local':
        show(loader(true), '#jobs-file');
        break;
      case 'method':
        show(method());
        break;
      case 'export':
        show(exportPanel(s, Boolean(original)));
        break;
      case 'mask':
        if (!original) load(s.masked(), false, s);
        break;
      case 'restore':
        if (original) load(original);
        break;
      case 'combine':
        show(combine(s));
        break;
      case 'locks':
        s.deadline = parseTime(get<HTMLInputElement>('#deadline').value);
        show(combine(s, true));
        break;
      case 'close':
        modal.close();
        break;
      case 'example':
        load(example());
        break;
      case 'pin':
        if (s.pinned) s.unpin();
        else s.pin();
        updateComparison();
        break;
      case 'swap':
        s = s.swap();
        refresh('#swap');
        break;
      case 'review-pin':
        // The metrics themselves can be sticky and already in view on a phone.
        get('#simulation').scrollIntoView({ block: 'start' });
        get('#swap').focus({ preventScroll: true });
        break;
      case 'copy':
        void copy(
          s.pinned ? compareMarkdown(s.graph, s.pinned, s.result) : markdown(s.graph, s.result),
          'Markdown report',
        );
        break;
      case 'link': {
        const url = scenarioLink(s);
        if (url) void copy(url, 'Scenario link');
        break;
      }
      case 'json':
        exportFile('json', JSON.stringify(s.graph.run, null, 2));
        break;
      case 'html':
        exportFile('html', standalone());
        break;
      case 'png': {
        const session = s;
        void card(session)
          .then((blob) => {
            if (s === session && modal.open) exportFile('png', blob);
          })
          .catch(inputError);
        break;
      }
      case 'details':
        inspect();
        break;
      case 'clear-filter':
        s.critical = false;
        s.search = '';
        refresh();
        break;
      case 'critical':
        s.critical = !s.critical;
        refresh('#critical');
        break;
      case 'pick': {
        s.select(s.graph.nodes[value].job.id, event.shiftKey);
        refresh(`[data-action="pick"][data-value="${value}"]`);
        if (window.matchMedia('(max-width: 930px)').matches) {
          get('.controls').scrollIntoView({ block: 'nearest' });
        }
        break;
      }
      case 'single':
        s.select(s.selected);
        refresh();
        break;
      case 'idea-job':
      case 'idea-step':
        s.critical = false;
        s.search = '';
        if (action === 'idea-job') {
          s.percent = 50;
          s.select(s.graph.nodes[value].job.id);
        } else s.chooseStep(s.groups[value].name);
        refresh('#cut');
        get('#metrics').scrollIntoView({ block: 'start' });
        get('.lane.active')?.scrollIntoView({ block: 'nearest' });
        break;
      case 'reset':
        s = s.reset();
        refresh('#cut');
        break;
      case 'percent':
        adjust(value);
        break;
      case 'experiment':
      case 'target':
        s.mode = action;
        s.critical = false;
        refresh(`#mode-${action}`);
        break;
      case 'shift':
        s.deadline = Math.max(
          0,
          Math.min(s.graph.baseline, parseTime(get<HTMLInputElement>('#deadline').value) + value),
        );
        refresh(`[data-action="shift"][data-value="${value}"]`);
        break;
      case 'earliest':
        s.deadline = s.result.plan?.earliest ?? s.deadline;
        refresh('#deadline');
        break;
    }
  } catch (error) {
    inputError(error);
  }
});

document.addEventListener('input', (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement)) return;
  if (field.id === 'cut') adjust(field.valueAsNumber);
  if (field.id === 'filter') {
    s.search = field.value;
    render(get('#chart'), chart(s));
    get('#chart').scrollTop = 0;
  }
});

document.addEventListener('change', (event) => {
  const field = event.target;
  if (field instanceof HTMLSelectElement && field.id === 'scope') {
    s.step = s.choices[Number(field.value)]?.[0];
    s.allSteps = false;
    refresh('#scope');
  } else if (field instanceof HTMLSelectElement && field.id === 'cap') {
    try {
      s.deadline = parseTime(get<HTMLInputElement>('#deadline').value);
    } catch {
      field.value = String(s.cap);
      get('#goal-error').textContent = 'Enter a valid finish time first.';
      return;
    }
    s.cap = Number(field.value);
    refresh('#cap');
  } else if (field instanceof HTMLInputElement && field.id === 'all-steps') {
    s.allSteps = field.checked;
    refresh('#all-steps');
  }
});

async function readFile(file: File, max: number) {
  if (file.size > max) throw new Error(`${file.name} exceeds the ${max / 1024 / 1024} MiB file limit.`);
  return file.text();
}

async function importRun(form: HTMLFormElement) {
  const request = new AbortController();
  pending?.abort();
  pending = request;
  const submit = get<HTMLButtonElement>('[type="submit"]', form);
  const saved = submit.textContent;
  get('.dialog-error', form).textContent = '';
  submit.disabled = true;
  submit.textContent = 'Reading run…';
  try {
    let next: Session;
    const invite = invitations.get(form);
    if (form.id === 'url-form' || invite) {
      const url = invite?.source ?? get<HTMLInputElement>('#url').value;
      next = new Session(
        await fetchRun(url, { signal: request.signal }),
        'public',
        invite?.experiment,
        invite?.pinned,
      );
    } else {
      const jobs = get<HTMLInputElement>('#jobs-file').files?.[0];
      const yaml = get<HTMLInputElement>('#yaml-file').files?.[0];
      if (!jobs) throw new Error('Choose a JSON file.');
      const workflow = yaml ? await readFile(yaml, 1024 * 1024) : undefined;
      const raw = parseJSON(await readFile(jobs, fileLimit));
      next = new Session(read(raw, { workflow }));
    }
    if (!request.signal.aborted && modal.open) load(next, Boolean(invite));
  } catch (error) {
    if (!request.signal.aborted && modal.open) inputError(error);
  } finally {
    if (pending === request) pending = undefined;
    submit.disabled = false;
    submit.textContent = saved;
  }
}

document.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'goal') {
    try {
      s.deadline = parseTime(get<HTMLInputElement>('#deadline').value);
      refresh('#deadline');
    } catch (error) {
      get('#goal-error').textContent = error instanceof Error ? error.message : 'Invalid time.';
    }
  } else if (form.id === 'locks') {
    s.locked = new FormData(form).getAll('job').map(String);
    modal.close();
    refresh('#deadline');
  } else if (form.id === 'combine') {
    const ids = new FormData(form).getAll('job').map(String);
    if (!ids.length) return inputError(new Error('Choose at least one job.'));
    s.select(ids[0]);
    s.ids = ids;
    modal.close();
    refresh('#cut');
  } else if (form.id === 'file-form' || form.id === 'url-form' || invitations.has(form)) {
    void importRun(form);
  }
});

function openScenario() {
  try {
    const scenario = readScenario(location.hash);
    if (!scenario) return;
    if (scenario.source === 'vite') {
      load(example(scenario.experiment, scenario.pinned), true);
    } else {
      show(sharedRun(scenario));
      invitations.set(get<HTMLFormElement>('#shared-form'), scenario);
    }
  } catch (error) {
    inputError(error);
  }
}

// Exported offline reports always open the embedded run. A URL fragment cannot
// override the file or trigger any request to a remote repository.
if (!seed.run) {
  openScenario();
  window.addEventListener('hashchange', openScenario);
}
