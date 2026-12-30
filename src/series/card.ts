import type { Summary, Target } from '../core/series.ts';
import { t } from './dom.ts';

// Never include local job, step, repository or file names in the share image.
export async function seriesCard(
  data: Summary,
  target: Target,
  percent: number,
  source: 'vite' | 'files' | 'public',
) {
  const ru = document.documentElement.lang === 'ru';
  const unit = t('s', ' с', ' 秒');
  const ink = '#f5f6f7',
    muted = '#c1c6cd',
    lime = '#bef675',
    violet = '#c6b5ff';
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas required');
  await document.fonts.ready;
  const rect = (x: number, y: number, w: number, h: number, c: string, r = 0) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = c;
    ctx.fill();
  };
  const text = (
    s: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    weight = 550,
    limit = 1100,
    alignment: CanvasTextAlign = 'left',
  ) => {
    ctx.font = `${weight} ${size}px Geist, sans-serif`;
    const finalSize = Math.min(size, (size * limit) / Math.max(1, ctx.measureText(s).width));
    ctx.font = `${weight} ${finalSize}px Geist, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = alignment;
    ctx.fillText(s, x, y);
  };
  const kind = target.kind === 'job' ? t('Job', 'Задача', '任务') : t('Step', 'Шаг', '步骤');
  const label =
    source !== 'vite'
      ? kind
      : target.name
          .replace(/^Build&Test: node-26, macos-latest$/, 'macOS · Build&Test')
          .replace(/^Build&Test: node-26, windows-latest$/, 'Windows · Build&Test');
  const n = data.rows.length;
  rect(0, 0, 1200, 630, '#141619');
  rect(50, 34, 39, 39, lime, 10);
  ctx.strokeStyle = '#141619';
  ctx.lineWidth = 4;
  ctx.stroke(new Path2D('M57 44h19l5 5-5 5H65M57 54h3M57 63h10l6-6m4 0 5 6'));
  text('Runbend', 103, 64, 31, ink, 710);
  text(
    source === 'public'
      ? t('Public runs', 'Публичные запуски', '公开运行记录')
      : source === 'files'
        ? t('Local runs', 'Локальные запуски', '本地运行记录')
        : 'vitejs/vite   /   CI',
    1150,
    62,
    24,
    muted,
    580,
    640,
    'right',
  );
  text(`${label}    −${percent}%`, 49, 139, 49, ink, 680);
  rect(50, 165, 1100, 1, '#41474c');
  const metric = (x: number, heading: string, value: string, color = ink) => {
    text(heading, x, 204, 21, muted, 500, 329);
    text(value, x, 267, 54, color, 670, 329);
  };
  metric(
    50,
    t('Median time saved', 'Медианный выигрыш', '节省时间的中位数'),
    `${String(data.median).replace('.', ru ? ',' : '.')}${unit}`,
    lime,
  );
  metric(432, t('Runs improved', 'Запуски с выигрышем', '提前结束的次数'), `${data.improved} / ${n}`);
  metric(817, t('Savings range', 'Диапазон', '节省时间的范围'), `${data.low}–${data.high}${unit}`);
  text(
    t(
      'Projected seconds saved per run',
      'Прогноз выигрыша в секундах по запускам',
      '每次运行预计节省的时间（秒）',
    ),
    50,
    321,
    20,
    muted,
    500,
  );
  rect(50, 512, 1100, 1, '#545a61');
  const width = 1100 / n;
  const bar = Math.min(width * 0.68, 101);
  for (const [i, row] of data.rows.entries()) {
    const x = 50 + (i + 0.5) * width;
    const h = Math.max(2, Math.round((126 * row.saved) / Math.max(1, data.high)));
    const top = 512 - h;
    const color = row.saved === 0 ? violet : lime;
    rect(x - bar / 2, top, bar, h, color, Math.min(7, h / 2));
    const label = String(row.saved);
    if (label.length * 13 > width - 3) {
      ctx.save();
      ctx.translate(x, top - 8);
      ctx.rotate(-Math.PI / 2);
      text(label, 0, 6, 16, ink, 550, 51);
      ctx.restore();
    } else text(label, x, top - 10, 23, ink, 600, width - 2, 'center');
    text(String(i + 1), x, 541, 18, muted, 500, width - 3, 'center');
  }
  rect(50, 562, 1100, 1, '#41474c');
  text(
    t(
      'Simulation with observed delays held fixed',
      'Прогноз с сохранением задержек запуска',
      '模拟时保留原有的启动延迟和等待时间',
    ),
    50,
    603,
    19,
    muted,
    470,
    654,
  );
  text('github.com/chidori31/runbend', 1150, 603, 21, lime, 580, 410, 'right');
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG unavailable'))), 'image/png'),
  );
}
