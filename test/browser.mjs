import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { verifyRanking } from './rank.browser.mjs';
import { verifySeries } from './series.browser.mjs';

const channel = process.env.PLAYWRIGHT_CHANNEL;
const browser = await chromium.launch({ channel: channel || undefined });
const axe = await readFile(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (req) => {
    if (req.url().startsWith('http')) external.push(req.url());
  });
  const action = (name) => page.locator(`[data-action="${name}"]`).first().click();
  const text = (selector) => page.locator(selector).innerText();
  const here = new URL('../dist/site/index.html', import.meta.url).href;
  const seriesUrl = 'https://chidori31.github.io/runbend/series/';
  const staticPage = await browser.newPage({
    javaScriptEnabled: false,
    offline: true,
    viewport: { width: 320, height: 720 },
  });
  staticPage.setDefaultTimeout(5000);
  staticPage.on('request', (req) => {
    if (req.url().startsWith('http')) external.push(req.url());
  });
  await staticPage.goto(here);
  assert.match(await staticPage.locator('h1').innerText(), /GitHub Actions/);
  assert.match(await staticPage.locator('main').innerText(), /98 seconds/);
  assert.equal(await staticPage.getByRole('link', { name: /11 Vite/ }).getAttribute('href'), seriesUrl);
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await staticPage.close();
  const audit = async () => {
    if (!(await page.evaluate(() => Boolean(window.axe)))) await page.evaluate(axe);
    const violations = await page.evaluate(async () => {
      const results = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      return results.violations.map((v) => [v.id, v.nodes.slice(0, 4).map((n) => n.target)]);
    });
    assert.deepEqual(violations, []);
  };
  const upload = async (content) => {
    await action('load');
    await action('local');
    await page
      .locator('#jobs-file')
      .setInputFiles({ name: 'run.json', mimeType: 'application/json', buffer: Buffer.from(content) });
    await page.locator('#file-form button[type=submit]').click();
  };
  const widths = async () => {
    for (const width of [320, 375, 430, 700, 768, 931, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const issues = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth) issues.push('horizontal overflow');
        const axis = [...document.querySelectorAll('.scale span, .axis-end')]
          .map((e) => {
            const r = new Range();
            r.selectNodeContents(e);
            return r.getBoundingClientRect();
          })
          .filter((r) => r.width > 0);
        if (axis.some((r, i) => i > 0 && r.left < axis[i - 1].right)) issues.push('overlapping ticks');
        return issues;
      });
      assert.deepEqual(issues, [], `layout at ${width}px: ${issues.join(', ')}`);
    }
  };
  const download = async (kind, base = 'runbend') => {
    await action('export');
    const capture = page.waitForEvent('download');
    await action(kind);
    const item = await capture;
    assert.equal(item.suggestedFilename(), `${base}.${kind}`);
    const path = resolve('test-results', item.suggestedFilename());
    await item.saveAs(path);
    return path;
  };

  for (const language of ['', 'ru/']) {
    await page.goto(new URL(`98-seconds/${language}index.html`, here).href);
    await page.evaluate(() => document.fonts.ready);
    await widths();
    await audit();
    const active = page.locator('.result:visible');
    assert.equal(await active.locator('dd').first().innerText(), '6:16');
    for (const [option, finish, cut, saved] of [
      ['original', '6:16', 0, 0],
      ['windows', '6:16', 98, 0],
      ['mac', '3:38', 177, 158],
      ['both', '3:19', 275, 177],
    ]) {
      await page.locator(`label[for="${option}"]`).click();
      const values = await active.locator('dd').allInnerTexts();
      assert.deepEqual(
        [values[0], Number.parseInt(values[1], 10), Number.parseInt(values[2], 10)],
        [finish, cut, saved],
      );
      assert.match(
        await active.locator('a').getAttribute('href'),
        /^https:\/\/chidori31\.github\.io\/runbend\/#demo=vite&job=/,
      );
    }
  }
  await page.goto(here);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('.lane').count(), 9);
  assert.equal(await text('.saved-metric strong'), '2m 38s');
  assert.equal(await page.locator('footer a[href$="/series/"]').getAttribute('href'), seriesUrl);
  await action('load');
  for (const mode of ['url', 'local']) {
    await action(mode);
    const bridge = page.getByRole('link', { name: /Compare 2–40 snapshots/ });
    assert.equal(await bridge.getAttribute('href'), seriesUrl);
    assert.equal(await bridge.getAttribute('target'), '_blank');
    assert.match((await bridge.getAttribute('rel')) ?? '', /noreferrer/);
  }
  await action('close');
  await widths();
  await audit();
  await page.goto(`${here}#demo=vite&job=161260266313&cut=50`);
  await page.locator('#insight').getByText(/macOS/).waitFor();
  assert.equal(await text('.saved-metric strong'), '0s');
  await action('export');
  await page.locator('[data-action="link"]').waitFor();
  await audit();
  // Clipboard permission may be unavailable in standalone HTML.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await action('link');
  assert.equal(
    await page.locator('#markdown').inputValue(),
    'https://chidori31.github.io/runbend/#demo=vite&job=161260266313&cut=50',
  );
  await action('close');
  await page.locator('#pin').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#pin').getAttribute('aria-expanded'), 'true');
  await page.locator('.lane-pick').filter({ hasText: 'macOS' }).click();
  assert.match(await text('#comparison'), /B finishes 2m 38s earlier/);
  await action('swap');
  assert.match(await text('#comparison'), /B finishes 2m 38s later/);
  assert.equal(await text('.saved-metric strong'), '0s');
  await action('swap');
  await page.locator('#cut').press('End');
  assert.match(await text('#comparison'), /B cuts 4m 16s more job time/);
  await page.locator('.preset').nth(2).click();
  await action('copy');
  assert.match(await page.locator('#markdown').inputValue(), /Runbend comparison/);
  await action('close');
  await action('export');
  await action('link');
  const pair = new URL(await page.locator('#markdown').inputValue());
  assert.equal(pair.hash, '#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50');
  await action('close');
  await action('pin');
  assert.equal(await page.locator('#comparison table').count(), 0);
  await page.goto(`${here}${pair.hash}`);
  await page.locator('#comparison table').waitFor();
  await widths();
  await audit();
  await page.setViewportSize({ width: 320, height: 670 });
  await action('review-pin');
  assert.ok(await page.locator('#swap').evaluate((el) => el === document.activeElement));
  const swap = await page.locator('#swap').boundingBox();
  const ribbon = await page.locator('#metrics').boundingBox();
  assert.ok(swap && ribbon && swap.y >= ribbon.y + ribbon.height && swap.y + swap.height <= 670);
  await audit();
  const pairImage = await readFile(await download('png'));
  assert.equal(pairImage.readUInt32BE(16), 1280);
  const pairFile = await download('html');
  await page.goto(pathToFileURL(pairFile).href);
  assert.match(await text('#comparison'), /B finishes 2m 38s earlier/);
  await action('export');
  assert.equal(await page.locator('[data-action="link"]').count(), 0);
  await action('close');
  await action('reset');
  assert.equal(await page.locator('#comparison table').count(), 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${here}#demo=vite&target=4m`);
  await page.locator('.plan-summary').waitFor();
  assert.equal(await text('.plan-summary strong'), '2m 16s');
  assert.equal(await page.locator('.plan-list').getAttribute('tabindex'), null);
  await page.locator('#deadline').fill('1s');
  await page.locator('#deadline').press('Enter');
  assert.equal(await page.locator('#cap').inputValue(), '50');
  assert.match(await text('.plan-summary.warn'), /higher cap/);
  await page.locator('#cap').selectOption('100');
  assert.doesNotMatch(await text('.plan-summary.warn'), /higher cap/);
  assert.match(await text('.plan-summary.warn'), /later finish/);
  await page.getByRole('button', { name: 'Solve for 15s' }).press('Enter');
  assert.equal(await page.locator('#deadline').inputValue(), '0:15');
  assert.match(await text('.plan-summary'), /minimum total cut/);
  const plan = page.locator('.plan-list');
  await page.locator('.locks').press('Tab');
  assert.equal(await plan.getAttribute('tabindex'), '0');
  assert.equal(await plan.evaluate((list) => document.activeElement === list), true);
  await page.keyboard.press('End');
  await page.waitForFunction(() => {
    const list = document.querySelector('.plan-list');
    return list.scrollTop > 0 && list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
  });
  await audit();
  await page.keyboard.press('Shift+Tab');
  assert.equal(
    await page.locator('.locks').evaluate((button) => document.activeElement === button),
    true,
  );
  await page.goto(`${here}#run=vitejs/vite/52150544006/1&job=161260266313&cut=50`);
  await page.locator('#shared-form').waitFor();
  assert.match(await text('#shared-form'), /vitejs\/vite\/actions\/runs\/52150544006\/attempts\/1/);
  assert.deepEqual(external, []);
  await audit();
  await action('close');
  await action('example');
  await page.locator('#cut').press('Home');
  assert.equal(await text('.saved-metric strong'), '0s');
  await page.locator('#cut').press('End');
  assert.equal(await text('.saved-metric strong'), '2m 38s');
  assert.equal(await text('.work-metric strong'), '5m 54s');
  await page.locator('.preset').nth(2).click();
  await page.locator('#scope').selectOption('0');
  await page.locator('#all-steps').check();
  assert.equal(await text('.work-metric strong'), '2m 52s');
  assert.equal(await text('.saved-metric strong'), '51s');
  await action('critical');
  assert.equal(await page.locator('.lane').count(), 3);
  await action('critical');
  await page.locator('.lane-pick').nth(2).click();
  assert.equal(await text('.saved-metric strong'), '0s');
  await page
    .locator('.lane-pick')
    .nth(3)
    .click({ modifiers: ['Shift'] });
  assert.equal(await text('.saved-metric strong'), '2m 57s');
  await action('combine');
  await page.locator('.job-list input:checked').first().uncheck();
  await page.locator('#combine button[type=submit]').click();
  await action('reset');
  await action('target');
  assert.match(await text('.plan-summary'), /2m 16s/);
  await action('locks');
  await page.locator('#locks input').first().check();
  await page.locator('#locks button[type=submit]').click();
  assert.equal(await page.locator('.plan-list>div').count(), 1);
  await page.locator('#deadline').fill('bad');
  await page.locator('#deadline').press('Enter');
  assert.match(await text('#goal-error'), /whole seconds/);
  await page.locator('#deadline').fill('3m');
  await page.locator('#goal button[type=submit]').click();
  assert.match(await text('.plan-summary'), /out of reach/);
  await action('earliest');
  assert.match(await text('.plan-summary'), /minimum total cut/);
  await audit();
  const png = await readFile(await download('png'));
  assert.equal(png.readUInt32BE(16), 1280);
  assert.equal(png.readUInt32BE(20), 640);
  const json = await download('json');
  const snapshot = JSON.parse(await readFile(json, 'utf8'));
  assert.equal(snapshot.jobs.length, 9);
  const html = await download('html');
  const time = await text('.run-metric');
  await page.goto(`${pathToFileURL(html).href}#demo=vite&job=161260266313&cut=50`);
  assert.deepEqual(errors, []);
  assert.equal(await text('.run-metric'), time);
  assert.match(await text('.locks'), /1 fixed/);

  await action('load');
  await page.locator('#url').fill('https://example.org/');
  await page.locator('#url-form button[type=submit]').click();
  await page.getByText('Paste a GitHub Actions run URL', { exact: false }).waitFor();
  await page.keyboard.press('Escape');
  await upload('{');
  await page.getByText('Invalid JSON.', { exact: false }).waitFor();
  await page.keyboard.press('Escape');
  await upload(await readFile(new URL('../examples/cancelled-before-start.json', import.meta.url)));
  await page.locator('#modal').waitFor({ state: 'hidden' });
  const stopped = page.getByRole('button', { name: /Tests on macOS with Node 26 · 15:02/ });
  assert.match((await stopped.getAttribute('title')) ?? '', /Tests on macos-latest/);
  await stopped.click();
  assert.match(await text('#insight'), /No recorded job time/);
  await audit();
  assert.equal(await text('.saved-metric strong'), '0s');
  await page.locator('#details summary').click();
  assert.match(await text('#details'), /cancelled.*902s.*fixed/i);
  await page.locator('#details summary').click();
  await action('target');
  await page.locator('#cap').selectOption('100');
  await page.locator('#deadline').fill('10m');
  await page.locator('#deadline').press('Enter');
  assert.match(await text('.plan-summary'), /15m 2s/);
  const localWait = JSON.parse(await readFile(await download('json'), 'utf8'));
  const mark = localWait.jobs.find((job) => job.id === '162572162547');
  assert.deepEqual([mark.start, mark.duration, mark.needs], [902, 0, []]);
  const unsafe = '</script><img src=x onerror=alert(1)> & " $&';
  const big = {
    format: 'runbend/v1',
    title: unsafe,
    model: 'manual',
    jobs: Array.from({ length: 18 }, (_, i) => ({
      id: `j${i}`,
      name: `Job ${i} ${unsafe}`,
      start: i * 10,
      duration: 7680 + i * 300,
    })),
  };
  await upload(JSON.stringify(big));
  await page.locator('#modal').waitFor({ state: 'hidden' });
  assert.equal(await text('h1'), unsafe);
  assert.equal(await page.locator('img').count(), 0);
  await action('export');
  assert.equal(await page.locator('[data-action="link"]').count(), 0);
  await action('close');
  await page.locator('#filter').fill('Job 12 ');
  assert.equal(await page.locator('.lane').count(), 1);
  await page.locator('#filter').clear();
  await action('pin');
  await page.locator('.lane-pick').nth(2).click();
  assert.equal(await page.locator('img').count(), 0);
  await audit();
  await widths();
  const withData = await download('html');
  await page.goto(pathToFileURL(withData).href);
  assert.deepEqual(errors, []);
  assert.equal(await text('h1'), unsafe);
  assert.equal(await page.locator('img').count(), 0);
  assert.match(await text('#comparison'), /onerror=alert/);
  // Start with an HTML file that contains original names in its embedded seed.
  await action('export');
  await page.locator('[data-action="mask"]').press('Enter');
  assert.equal(await text('h1'), 'Masked run');
  assert.doesNotMatch(await text('#app'), /onerror=alert/);
  await widths();
  await audit();
  await action('export');
  assert.equal(await page.locator('[data-action="link"],[data-action="mask"]').count(), 0);
  await action('close');
  const copy = await readFile(await download('json', 'runbend-masked'), 'utf8');
  assert.equal(JSON.parse(copy).masked, true);
  assert.doesNotMatch(copy, /onerror=alert/);
  const maskedFile = await download('html', 'runbend-masked');
  assert.doesNotMatch(await readFile(maskedFile, 'utf8'), /onerror=alert/);
  await action('restore');
  assert.equal(await text('h1'), unsafe);
  assert.match(await text('#comparison'), /onerror=alert/);
  await page.goto(pathToFileURL(maskedFile).href);
  assert.equal(await text('h1'), 'Masked run');
  assert.equal(await page.locator('[data-action="restore"]').count(), 0);
  assert.match(await text('#comparison'), /Job 3/);
  await action('example');
  assert.equal(await page.locator('#comparison table').count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.lane-pick').nth(3).click();
  assert.ok(
    await page.locator('#cut').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1),
  );
  assert.ok(await page.locator('.saved-metric').evaluate((el) => el.getBoundingClientRect().top >= -1));
  await audit();
  await verifySeries(page, audit);
  await verifyRanking(page, audit);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  process.stdout.write(
    'Offline viewer passed scenarios, sharing, local files, HTML/JSON exports, responsive layout and axe checks.\n',
  );
} finally {
  await browser.close();
}
