const { expect } = require('./test');
const { stableBox } = require('./geometry');
const spacing = require('../../../src/styles/spacing.json');

async function expectRowActions(menu, labels) {
  const buttons = menu.getByRole('button');
  await expect(buttons).toHaveText(labels);
  await expect(menu.page().locator('.row-menu-backdrop')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(menu.getByRole('button', { name: '取消', exact: true })).toHaveCount(0);
  // 等 H5 的本地图标解码完成，避免截图只拍到文字。
  const icons = buttons.locator('.category-icon-image img');
  await expect.poll(() => icons.evaluateAll(nodes => nodes.filter(img => img.naturalWidth > 0).length)).toBe(labels.length);
  const box = await stableBox(menu);
  expect(box.height).toBeCloseTo(spacing.controlMin * labels.length + spacing.detail * 2, 0);
  const positions = await buttons.locator('.row-menu-text').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
  expect(new Set(positions).size).toBe(1);
  return box;
}

module.exports = { expectRowActions };
