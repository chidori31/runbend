import { createHash } from 'node:crypto';
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';
import { website } from '../src/report.ts';
import { publishNote } from './field-note.mjs';
import { publishSeries } from './series.mjs';

const utf = (path) => readFile(path, 'utf8');
const { version } = JSON.parse(await utf('package.json'));
const shared = {
  bundle: true,
  charset: 'utf8',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
};
const web = await build({
  ...shared,
  platform: 'browser',
  format: 'iife',
  entryPoints: ['src/ui/app.ts'],
  target: 'es2022',
  write: false,
});
const script = web.outputFiles[0].text.replace(/\r\n/g, '\n');
const hash = createHash('sha256').update(script).digest('base64');
const { code: styles } = await transform(
  `${await utf('src/ui/style.css')}\n${await utf('src/ui/layout.css')}`,
  { loader: 'css', minify: true },
);
const font = async (family) =>
  (
    await readFile(`node_modules/@fontsource-variable/${family}/files/${family}-latin-wght-normal.woff2`)
  ).toString('base64');
const css = styles
  .replace('GEIST_SANS', await font('geist'))
  .replace('GEIST_MONO', await font('geist-mono'));
const notices = `${await utf('LICENSE')}\n${await utf('THIRD_PARTY_NOTICES.md')}`;
const icon = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23121416'/%3E%3Cpath fill='none' stroke='%23c4f768' stroke-width='4' d='M4 8h14l4 4-4 4H8M3 16h2M4 24h9l5-5m4 0 5 5'/%3E%3C/svg%3E">`;
const viewer = (await utf('src/ui/index.html'))
  .replace('<!--__ICON__-->', icon)
  .replace('__HASH__', hash)
  .replace('/*__STYLE__*/', () => css)
  .replace('/*__SCRIPT__*/', () => script)
  .replace('</html>', () => `<!--\n${notices.replaceAll('--', '==')}\n-->\n</html>`);
await mkdir('dist/site', { recursive: true });
await writeFile('dist/site/index.html', viewer);
await writeFile('dist/site/.nojekyll', '');
await copyFile('src/input/sample.json', 'dist/site/vite.json');
await publishNote(notices);
await publishSeries(notices, icon);
try {
  await copyFile('docs/preview.png', 'dist/site/preview.png');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
// Only list public pages. Scenario links and imported runs stay out of the sitemap.
const paths = [
  '',
  '98-seconds/',
  '98-seconds/ru/',
  'series/',
  'series/ru/',
  'series/zh/',
  'rank/',
  'rank/ru/',
  'rank/zh/',
];
const entries = [];
for (const path of paths) {
  const url = website + path;
  const html = await utf(`dist/site/${path}index.html`);
  if (!html.includes(`<link rel="canonical" href="${url}">`)) {
    throw new Error(`Missing canonical URL for ${url}`);
  }
  entries.push(`  <url><loc>${url}</loc></url>`);
}
await writeFile(
  'dist/site/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`,
);
// Public IndexNow verification for /runbend/. The build makes no submissions.
const ownership = '67b0c0ecd99844d1bf78053226d5fb31';
await writeFile(`dist/site/${ownership}.txt`, ownership);

// Resolve the same YAML ESM entry point as the viewer. Keep Node built-ins native.
await build({
  ...shared,
  platform: 'neutral',
  external: ['node:*'],
  format: 'esm',
  target: 'node22',
  entryPoints: ['src/bin.ts'],
  outfile: 'dist/runbend.mjs',
  banner: {
    js: `#!/usr/bin/env node\n/*! Runbend v${version}, MIT. Third-party notices included in the embedded viewer. */`,
  },
  define: { __VIEWER__: JSON.stringify(viewer), __VERSION__: JSON.stringify(version) },
});
await chmod('dist/runbend.mjs', 0o755);
process.stdout.write(
  `Runbend v${version} · interactive HTML ${Math.ceil(Buffer.byteLength(viewer) / 1024)} KiB · Node CLI bundled\n`,
);
