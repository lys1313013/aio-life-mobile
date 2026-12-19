// 原生 map 的 iconPath 只能使用图片。复用 H5 图形和透明点击区，聚合数量交给原生 label。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { compile } from 'sass';

const path = file => fileURLToPath(new URL('../src/' + file, import.meta.url));
const { controlMin: size } = JSON.parse(readFileSync(path('styles/spacing.json'), 'utf8'));
const base = 'pages/life-footprints/';
const { css } = compile(path(base + 'map-dots.scss'));
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 2 });
  for (const name of ['dot', 'active', 'cluster']) {
    const cluster = name === 'cluster' ? ' footprint-map-cluster' : '';
    await page.setContent(`<style>${css}</style><div class="footprint-map-hit">
      <span class="footprint-map-dot${cluster}" data-active="${name === 'active'}"></span>
    </div>`);
    await page.screenshot({ path: path(base + 'static/' + name + '.png'), omitBackground: true });
  }
} finally {
  await browser.close();
}
