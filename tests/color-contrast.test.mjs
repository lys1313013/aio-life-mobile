import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

async function load(path) {
  const { code } = await transform(await readFile(path, 'utf8'), { loader: 'ts', format: 'esm' });
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
}
const { contrastingText, readableTextColor, luminance, rgb } = await load('src/services/color-contrast.ts');
const { cardColors } = await load('src/pages/finance/services/card-display.ts');

test('银行卡和时迹按底色选择黑白前景，覆盖明暗临界值和默认卡面', () => {
  assert.equal(contrastingText('#FFBF21'), '#000000');
  assert.equal(contrastingText('#334766'), '#ffffff');
  assert.equal(contrastingText('#757575'), '#ffffff');
  assert.equal(contrastingText('#767676'), '#000000');
  for (const background of [...cardColors, '#FFFFFF', '#000000', '#00ff00', '#ff00ff', '#64748b', '#757575', '#767676']) {
    const ink = contrastingText(background);
    const levels = [background, ink].map(hex => luminance(rgb(hex)) + 0.05);
    assert.ok(Math.max(...levels) / Math.min(...levels) >= 4.5, background + ' / ' + ink);
  }
});

test('时迹文字只在需要时调整明暗，保留原有颜色的通道顺序', () => {
  assert.equal(readableTextColor('#722ed1', '#ffffff'), '#722ed1');
  assert.equal(readableTextColor('#faad14', '#1c1e22'), '#faad14');
  for (const [color, surface] of [['#faad14', '#ffffff'], ['#003080', '#1c1e22']]) {
    const text = readableTextColor(color, surface);
    const levels = [surface, text].map(hex => luminance(rgb(hex)) + 0.05);
    assert.ok(Math.max(...levels) / Math.min(...levels) >= 4.5);
    const [r, g, b] = rgb(text);
    assert.ok(color === '#faad14' ? r > g && g > b : r < g && g < b);
  }
});
