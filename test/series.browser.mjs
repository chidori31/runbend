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
  for (const path of ['', 'ru/']) {
    const url = new URL(`../dist/site/series/${path}index.html`, import.meta.url);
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
    await page.locator('#cut').press('Home');
    assert.equal(await text('hits'), '0 / 11');
    await page.locator('#cut').press('End');
    assert.equal(await text('amount'), '100%');
    const label = '=private_<i id="injected">label</i>';
    const items = sample.slice(0, 2).map((s, i) => fileJSON({ ...s, title: label }, `local-${i}.json`));
    await files.setInputFiles(items);
    await page.locator('#restore').waitFor();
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
      .filter({ hasText: /Masked names|Имена в копии/ })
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
    await page.locator('#restore').click();
    await page.locator('#story').waitFor();
    assert.equal(await page.locator('#bars button').count(), 11);
    assert.ok(!(await page.locator('body').textContent()).includes('private_<i'));
    await page.goto(`${url.href}#step`);
    await page.waitForFunction(() => document.querySelector('#hits').textContent === '11 / 11');
    assert.match(await text('median'), /^40/);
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
    assert.equal(await text('median'), path ? '39,5 с' : '39.5s');
    assert.equal(await csv(), bundledCSV(['-', '--step', 'Test serve'], pair.buffer));
  }
  process.stdout.write(
    'Series passed both languages, offline uploads, chart, estimates, CSV and axe checks.\n',
  );
}
