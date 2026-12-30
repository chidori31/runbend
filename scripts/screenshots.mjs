import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  args: ['--disable-lcd-text'],
});
try {
  await mkdir('docs', { recursive: true });
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1280, height: 910 },
    deviceScaleFactor: 1.5,
  });
  await page.goto(new URL('../dist/site/index.html', import.meta.url).href);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.lane.active').waitFor();
  const height =
    Math.ceil(
      (await page.locator('#stage').boundingBox()).y +
        (await page.locator('#stage').boundingBox()).height,
    ) + 16;
  await page.screenshot({ path: 'docs/demo.png', clip: { x: 0, y: 0, width: 1280, height } });
  await page.locator('[data-action="export"]').click();
  const download = page.waitForEvent('download');
  await page.locator('[data-action="png"]').click();
  await (await download).saveAs('docs/preview.png');
  await page.goto(
    new URL(
      '../dist/site/index.html#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50',
      import.meta.url,
    ).href,
  );
  await page.locator('#comparison table').waitFor();
  await page.locator('[data-action="export"]').click();
  const pair = page.waitForEvent('download');
  await page.locator('[data-action="png"]').click();
  await (await pair).saveAs('docs/compare.png');
  for (const lang of ['en', 'ru', 'zh']) {
    const path = lang === 'en' ? '' : `${lang}/`;
    await page.goto(new URL(`../dist/site/series/${path}index.html`, import.meta.url).href);
    const chart = page.waitForEvent('download');
    await page.locator('#png').click();
    await (await chart).saveAs(`docs/series/${lang}.png`);
  }
  await mkdir('docs/rank', { recursive: true });
  for (const lang of ['en', 'ru', 'zh']) {
    const path = lang === 'en' ? '' : `${lang}/`;
    await page.goto(new URL(`../dist/site/rank/${path}index.html`, import.meta.url).href);
    const chart = page.waitForEvent('download');
    await page.locator('#png').click();
    await (await chart).saveAs(`docs/rank/${lang}.png`);
  }
} finally {
  await browser.close();
}
