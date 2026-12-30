import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function verifyRanking(page, audit) {
  const loc = (selector) => page.locator(selector);
  const click = (selector) => loc(selector).click();
  const value = (selector) => loc(selector).textContent();
  for (const path of ['', 'ru/', 'zh/']) {
    const url = new URL(`../dist/site/rank/${path}index.html`, import.meta.url);
    await page.goto(url.href);
    await loc('#report').waitFor();
    assert.equal(await value('#selection'), 'Test serve');
    assert.equal(await value('#hits'), '11 / 11');
    assert.match(await value('#median'), /^40/);
    assert.equal(await loc('#savings li').count(), 11);
    await click('#example');
    assert.equal(
      await loc('#url').inputValue(),
      'https://github.com/chidori31/runbend/actions/runs/52854067007',
    );
    await loc('#url').fill('https://github.com/owner/repo');
    await click('#compare');
    await loc('#status.error').waitFor();
    assert.equal(await value('#selection'), 'Test serve');
    assert.equal(await loc('#url').getAttribute('aria-invalid'), 'true');
    await click('[data-sort=median]');
    assert.match(await value('#selection'), /macos/);
    assert.equal(await value('#hits'), '9 / 11');
    assert.match(await value('#median'), /^52/);
    assert.equal(await loc('#savings .zero').count(), 2);
    await loc('#kind').selectOption('step');
    await click('[data-cut="25"]');
    assert.equal(await value('#selection'), 'Test serve');
    await click('#next');
    assert.equal(await loc('#names button:focus').count(), 1);
    await click('#prev');
    await click('[data-cut="50"]');
    for (const width of [320, 810, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await audit();
  }
  const image = page.waitForEvent('download');
  await click('#png');
  const png = await readFile(await (await image).path());
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  for (const ext of ['csv', 'json']) {
    const event = page.waitForEvent('download');
    await click(`#${ext}`);
    const bytes = await readFile(await (await event).path(), 'utf8');
    if (ext === 'csv') assert.equal(bytes.trim().split('\n').length, 12);
    else {
      const runs = JSON.parse(bytes);
      assert.equal(runs.length, 11);
      assert.ok(runs.every((r) => r.format === 'runbend/v1'));
    }
  }
}
