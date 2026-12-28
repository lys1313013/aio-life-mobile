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

// 相邻页被设为 inert，命中测试不能代表其实际绘制。直接采样截图左右两端的背景色。
async function expectSwipeEdges(surface, screenshot, offset) {
  const { color, edges } = await surface.evaluate(async (node, { png, offset }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const y = Math.round((node.getBoundingClientRect().top + offset) * image.width / innerWidth);
    const edges = [0, image.width - 1].map(x => {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return `rgb(${r}, ${g}, ${b})`;
    });
    return { color: getComputedStyle(node).backgroundColor, edges };
  }, { png: screenshot.toString('base64'), offset });
  expect(edges, '横滑途中当前页与相邻页应画到屏幕两端').toEqual([color, color]);
}

module.exports = { stableBox, expectPageAlignment, expectSwipeEdges };
