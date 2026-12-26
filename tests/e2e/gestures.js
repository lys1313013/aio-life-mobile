const { expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

async function pullDown(page, selector) {
  const scroller = page.locator(selector).last().locator('.uni-scroll-view[style]').first();
  await scroller.evaluate(el => {
    el.scrollTop = 0;
    const point = y => new Touch({ identifier: 1, target: el, clientX: 160, clientY: y, pageX: 160, pageY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [point(140)], changedTouches: [point(140)] }));
    for (const y of [155, 180, 220, 280]) el.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [point(y)], changedTouches: [point(y)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [point(280)] }));
  });
}

async function scrollPageToBottom(page) {
  const scroller = page.locator('.mobile-page-scroll .uni-scroll-view[style]').first();
  await waitForMotion(page);
  await scroller.hover();
  // 每次都离开底部再触底，不能用失败提示或新增条目渲染后的高度判断上一次滚动。
  if (await scroller.evaluate(el => el.scrollTop > 0)) {
    await page.mouse.wheel(0, -20000);
    await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBe(0);
  }
  const bottomBeforeLoad = await scroller.evaluate(el => el.scrollHeight - el.clientHeight);
  expect(bottomBeforeLoad).toBeGreaterThan(0);
  await page.mouse.wheel(0, 20000);
  await expect.poll(() => scroller.evaluate((el, previous) =>
    Math.min(previous, el.scrollHeight - el.clientHeight) - el.scrollTop, bottomBeforeLoad,
  )).toBeLessThan(1);
}
module.exports = { pullDown, scrollPageToBottom };
