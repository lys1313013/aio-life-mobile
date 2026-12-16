const { expect } = require('./test');
const spacing = require('../../../src/styles/spacing.json');

// 异步内容、字体度量或弹窗测高完成后布局可能再动一帧；位置断言须等两次读数一致。
async function stableBox(locator, options = {}) {
  const tolerance = options.tolerance ?? 0.5;
  const timeout = options.timeout ?? 5000;
  let previous = null;
  let settled = null;
  await expect.poll(async () => {
    const box = await locator.boundingBox();
    const stable = Boolean(box) && Boolean(previous)
      && Math.abs(box.x - previous.x) <= tolerance
      && Math.abs(box.y - previous.y) <= tolerance
      && Math.abs(box.width - previous.width) <= tolerance
      && Math.abs(box.height - previous.height) <= tolerance;
    previous = box;
    settled = box;
    return stable;
  }, { timeout, message: options.message || '布局尚未稳定，无法测量位置' }).toBe(true);
  return settled;
}

// 页面级表单和设置列表应共用导航栏的左右边界，旋转和分屏后也要重新对齐。
async function expectPageAlignment(scope, content, action) {
  const { width } = content.page().viewportSize();
  const inset = spacing.page + Math.max(0, (width - spacing.contentMax) / 2);
  const row = await stableBox(content);
  expect(row.x).toBeCloseTo(inset, 0);
  expect(row.x + row.width).toBeCloseTo(width - inset, 0);
  const back = scope.getByRole('button', { name: '返回', exact: true });
  await expect.poll(async () => (await back.boundingBox())?.x).toBeCloseTo(inset, 0);
  const end = await action.boundingBox();
  expect(end.x + end.width).toBeCloseTo(width - inset, 0);
  return row;
}

module.exports = { stableBox, expectPageAlignment };
