import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const fileJSON = (data, name = 'snapshots.json') => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
});
export async function verifySeries(page, audit) {
  const sample = JSON.parse(
    await readFile(new URL('../docs/series/vite.json', import.meta.url), 'utf8'),
  );
  const text = (id) => page.locator(`#${id}`).textContent();
  const bin = fileURLToPath(new URL('../dist/runbend.mjs', import.meta.url));
  const bundledCSV = (args, input = '') =>
    execFileSync(process.execPath, [bin, '--series', ...args, '--csv'], { encoding: 'utf8', input });
  const publicCSV = bundledCSV(['--demo', '--step', 'Test serve']);
  const laterCSV = bundledCSV([
    fileURLToPath(new URL('../docs/series/vite-later.json', import.meta.url)),
    '--step',
    'Test serve',
  ]);
  const files = page.locator('#files');
  const practiceFile = async () => {
    const ready = page.waitForEvent('download');
    await page.locator('#pair').press('Enter');
    const archive = await ready;
    assert.equal(archive.suggestedFilename(), 'vite-pair.json');
    const contents = JSON.parse(await readFile(await archive.path(), 'utf8'));
    assert.deepEqual(contents, sample.slice(0, 2));
    return fileJSON(contents, archive.suggestedFilename());
  };
  const csv = async () => {
    const ready = page.waitForEvent('download');
    await page.locator('#csv').click();
    return readFile(await (await ready).path(), 'utf8');
  };
  for (const path of ['', 'ru/', 'zh/']) {
    const url = new URL(`../dist/site/series/${path}index.html`, import.meta.url);
    await page.goto(`${url.href}#work`);
    await page.locator('#work-list li').first().waitFor();
    assert.equal(await text('work-title'), '#34840');
    assert.equal(await text('work-time'), '4:30 → 4:30');
    assert.equal(await text('work-minutes'), '23 → 21');
    const inputs = page.locator('.job-weight input');
    await page.locator('#work-weighted').check();
    await inputs.fill('2,5');
    assert.match(await text('work-total'), /· 5$/);
    await page.locator('#work-next').press('Enter');
    assert.equal(await text('work-title'), '#34842');
    assert.equal(await text('work-minutes'), '24 → 22');
    const linked = await page.locator('#work-link').getAttribute('href');
    assert.match(
      linked,
      /^https:\/\/chidori31\.github\.io\/runbend\/series\/(?:(?:ru|zh)\/)?#work-34842-mac-50$/,
    );
    const languages = page.locator('nav a[hreflang]');
    assert.equal(await languages.count(), 2);
    assert.deepEqual(await languages.evaluateAll((links) => links.map((a) => a.hash)), [
      '#work-34842-mac-50',
      '#work-34842-mac-50',
    ]);
    assert.equal(await inputs.inputValue(), '1');
    await page.locator('#work-prev').press('Enter');
    assert.equal(await inputs.inputValue(), '2,5');
    await inputs.fill('2e5');
    assert.equal(await inputs.getAttribute('aria-invalid'), 'true');
    assert.match(await text('work-total'), /4$/);
    await page.locator('#work-reset').click();
    assert.equal(await inputs.inputValue(), '1');
    await audit();
    await page.locator('#work-all').check();
    assert.equal(await page.locator('#work-list li').count(), 9);
    await page.locator('#work summary').click();
    await page.goto(url.href);
    const icon = await page.locator('link[rel="icon"]').getAttribute('href');
    assert.match(icon, /^data:image\/svg\+xml,/);
    await page.locator('#lab').waitFor();
    assert.match(await text('median'), /^52/);
    assert.equal(await text('hits'), '9 / 11');
    assert.equal(await page.locator('#bars button').count(), 11);
    for (const width of [320, 680, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await audit();
    }
    const compare = page.locator('#compare-options');
    const dialog = page.locator('#alternatives');
    const first = page.locator('#options button').first();
    await compare.press('Enter');
    assert.equal(await first.locator('bdi').textContent(), 'Test serve');
    assert.equal(await text('options-count'), '1–5 / 31');
    assert.equal(await page.locator('#options-warning').isVisible(), false);
    await page.locator('#options-order').selectOption('median');
    assert.match(await first.locator('bdi').textContent(), /macos-latest/);
    await page.locator('#options-kind').selectOption('job');
    await page.locator('#options-next').press('Enter');
    assert.equal(await text('options-count'), '6–9 / 9');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'compare-options');
    assert.equal(await text('hits'), '9 / 11');
    await page.locator('#presets [data-case=windows]').click();
    assert.equal(await text('hits'), '2 / 11');
    await page.locator('#bars button').nth(5).focus();
    await page.keyboard.press('Enter');
    assert.equal(await text('attempt'), '#34840');
    assert.match(await page.locator('#source').getAttribute('href'), /52250114404\/attempts\/1$/);
    await page.locator('a[data-case=step]').click();
    assert.match(await text('median'), /^40/);
    assert.equal(await text('hits'), '11 / 11');
    assert.match(await page.locator('#replay').getAttribute('href'), /step=Test\+serve/);
    const exported = await csv();
    assert.match(exported, /6,34840,50,270,6,163,239,31/);
    assert.equal(exported, publicCSV);
    await page.locator('#later').press('Enter');
    assert.equal(await text('attempt'), '#34863');
    assert.equal(await text('hits'), '13 / 13');
    assert.match(await text('median'), /^39/);
    assert.match(await text('early'), /40/);
    assert.equal(await page.locator('#target option:checked').textContent(), 'Test serve');
    const laterExport = await csv();
    assert.match(laterExport, /3,34863,50,267,6,150,232,35/);
    assert.equal(laterExport.replace(/^(\d+,)\d+,/gm, '$1,'), laterCSV);
    await page.locator('#presets [data-case=mac]').click();
    assert.equal(await text('hits'), '10 / 13');
    assert.match(await text('median'), /^47/);
    await page.locator('#work summary').click();
    await page.locator('#work-list li').first().waitFor();
    assert.equal(await text('work-time'), '4:27 → 3:29');
    assert.match(await text('work-list'), /node-20, ubuntu-latest/);
    assert.deepEqual(await languages.evaluateAll((links) => links.map((a) => a.hash)), [
      '#work-34863-mac-50',
      '#work-34863-mac-50',
    ]);
    await audit();
    await page.locator('#work summary').click();
    await page.locator('#target').selectOption({ label: 'Set node version to 20' });
    assert.equal(await page.locator('#early').isDisabled(), true);
    await page.locator('#presets [data-case=step]').click();
    await page.locator('#cut').press('ArrowRight');
    await page.locator('#early').press('Enter');
    assert.equal(await text('hits'), '11 / 11');
    assert.equal(await text('amount'), '51%');
    assert.equal(await page.locator('#target option:checked').textContent(), 'Test serve');
    await page.locator('#cut').press('Home');
    assert.equal(await text('hits'), '0 / 11');
    await page.locator('#cut').press('End');
    assert.equal(await text('amount'), '100%');
    const label = '=private_<i id="injected">label</i>';
    const items = sample.slice(0, 2).map((s, i) => fileJSON({ ...s, title: label }, `local-${i}.json`));
    await files.setInputFiles(items);
    await page.locator('#restore').waitFor();
    assert.equal(await page.locator('#periods').isVisible(), false);
    await page.locator('#work summary').click();
    await page.locator('#work-list li').first().waitFor();
    assert.ok((await text('work-title')).includes(label));
    assert.equal(await page.locator('#work-link').getAttribute('href'), null);
    assert.deepEqual(await languages.evaluateAll((links) => links.map((a) => a.hash)), ['', '']);
    assert.equal(await page.locator('#work-weighted').isChecked(), false);
    assert.equal(await page.locator('#work-all').isChecked(), false);
    await page.locator('#work summary').click();
    const png = page.waitForEvent('download');
    await page.locator('#png').click();
    const bytes = await readFile(await (await png).path());
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.equal(bytes.readUInt32BE(20), 630);
    assert.match((await png).suggestedFilename(), /^runbend-job-50\.png$/);
    assert.equal(await page.locator('#injected').count(), 0);
    assert.equal(await page.locator('#bars button').count(), 2);
    assert.equal(await page.locator('#source').getAttribute('href'), null);
    assert.equal(await page.locator('#replay').getAttribute('href'), null);
    const localCSV = await csv();
    const job = await page.locator('#target option:checked').textContent();
    assert.equal(localCSV, bundledCSV(['-', '--job', job], JSON.stringify(sample.slice(0, 2))));
    assert.doesNotMatch(localCSV, /private|vite|Build&Test|=|<|>/i);
    assert.equal(localCSV.trim().split('\n').length, 3);
    assert.match(localCSV, /1,,50,/);
    assert.ok(!(await page.evaluate(() => location.href)).includes('private'));
    // Saving the example after a private import still returns the public Vite pair.
    await page.locator('#start summary').click();
    await practiceFile();
    await page.locator('#start summary').click();
    await files.setInputFiles(fileJSON([sample[0], sample[0]]));
    await page.locator('#feedback').waitFor();
    await files.setInputFiles(fileJSON([sample[0], { ...sample[1], masked: true }]));
    await page
      .locator('#feedback')
      .filter({ hasText: /Masked names|Имена в копии|替换后的名称/ })
      .waitFor();
    assert.equal(await page.locator('#bars button').count(), 2);
    const group = Array.from({ length: 40 }, (_, i) => ({
      format: 'runbend/v1',
      title: `Local ${i}`,
      model: 'manual',
      jobs: [{ id: 'a', name: 'test', start: 0, duration: 5000000 + i }],
    }));
    await files.setInputFiles(fileJSON(group));
    await page.waitForFunction(() => document.querySelectorAll('#bars button').length === 40);
    await page.setViewportSize({ width: 320, height: 780 });
    await audit();
    await compare.click();
    assert.equal(await page.locator('#options-warning').isVisible(), true);
    assert.equal(await page.locator('#options-kind option[value=step]').isDisabled(), true);
    assert.match(await first.textContent(), /40 \/ 40/);
    await audit();
    await page.locator('#options-close').click();
    await page.locator('#restore').click();
    await page.locator('#story').waitFor();
    assert.equal(await page.locator('#bars button').count(), 11);
    assert.ok(!(await page.locator('body').textContent()).includes('private_<i'));
    await page.goto(`${url.href}#step`);
    await page.waitForFunction(() => document.querySelector('#hits').textContent === '11 / 11');
    assert.match(await text('median'), /^40/);
    // Changing languages should preserve a public selection without carrying private state.
    await page.locator('#bars button').nth(3).press('Enter');
    await page.locator('#cut').press('ArrowRight');
    const before = [await text('attempt'), await text('amount'), await text('hits')];
    const destination = await languages.first().getAttribute('hreflang');
    await languages.first().click();
    await page.locator(`html[lang="${destination}"] #lab`).waitFor();
    assert.deepEqual([await text('attempt'), await text('amount'), await text('hits')], before);
    assert.equal(await page.locator('#target option:checked').textContent(), 'Test serve');
    await page.goto(`${url.href}#start`);
    await page.locator('#pair').waitFor();
    await audit();
    await files.setInputFiles(fileJSON({}));
    await page.locator('#feedback').waitFor();
    assert.ok(
      await page.locator('#feedback').evaluate((node) => {
        const { top, bottom } = node.getBoundingClientRect();
        return top >= -1 && bottom <= innerHeight + 1;
      }),
    );
    assert.equal(await page.locator('#bars button').count(), 11);
    const pair = await practiceFile();
    const picker = page.waitForEvent('filechooser');
    await page.locator('#choose').press('Enter');
    await (await picker).setFiles(pair);
    await page.locator('#restore').waitFor();
    assert.equal(await page.locator('#pair').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'target');
    await page.locator('#target').selectOption({ label: 'Test serve' });
    assert.equal(await text('median'), path === 'ru/' ? '39,5 с' : path === 'zh/' ? '39.5 秒' : '39.5s');
    assert.equal(await csv(), bundledCSV(['-', '--step', 'Test serve'], pair.buffer));
    await files.setInputFiles(fileJSON(sample));
    await page.waitForFunction(() => document.querySelectorAll('#bars button').length === 11);
    await compare.click();
    await page.locator('#options-kind').selectOption('step');
    await first.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'target');
    assert.equal(await page.locator('#target option:checked').textContent(), 'Test serve');
    assert.equal(await text('hits'), '11 / 11');
    assert.equal(await csv(), bundledCSV(['-', '--step', 'Test serve'], JSON.stringify(sample)));
    await page.locator('#cut').press('Home');
    await compare.click();
    assert.equal(await page.locator('#options-zero').isVisible(), true);
    await page.locator('#options-close').click();
    await page.locator('#options li').first().waitFor({ state: 'detached' });
    await page.goto(`${url.href}#work-34863-mac-50`);
    // Navigating to a fragment in the same tab cannot discard a local import.
    assert.equal(await page.locator('#periods').isVisible(), false);
    await page.locator('#restore').click();
    await page.locator('#work-list li').first().waitFor();
    assert.equal(await text('work-title'), '#34863');
    await page.locator('#cut').press('Home');
    assert.equal(await text('work-time'), '4:27 → 4:27');
    await page.locator('#story a[href="#work-34863-mac-50"]').click();
    assert.equal(await text('work-time'), '4:27 → 3:29');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'work-prev');
  }
  process.stdout.write(
    'Series passed all three languages, offline uploads, chart, estimates, CSV and axe checks.\n',
  );
}
