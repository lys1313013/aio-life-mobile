const { expect } = require('./test');
const { waitForMotion } = require('./motion');
const { stableBox } = require('./geometry');

async function selectOption(page, scope, label, value) {
  const field = scope.locator('uni-picker[aria-label="' + label + '"]');
  await field.click();
  const menu = page.locator('.uni-picker-select:visible');
  const wheel = page.locator('.uni-picker-content:visible .uni-picker-view-group');
  await expect(menu.or(wheel)).toBeVisible();
  if (await menu.isVisible()) {
    await menu.getByText(value, { exact: true }).click();
  } else {
    const indicator = wheel.locator('.uni-picker-view-indicator');
    const option = wheel.getByText(value, { exact: true });
    await waitForMotion(page);
    const offset = async () => (await option.boundingBox()).y - (await indicator.boundingBox()).y;
    const height = (await stableBox(indicator)).height;
    const steps = Math.round(await offset() / height);
    await wheel.hover();
    for (let i = 0; i < Math.abs(steps); i++) {
      await page.mouse.wheel(0, Math.sign(steps) * height);
      await expect.poll(async () => Math.abs(await offset() - (steps - (i + 1) * Math.sign(steps)) * height)).toBeLessThan(1);
    }
    await page.locator('.uni-picker-action-confirm:visible').click();
  }
  // H5 可能把整列候选项保留在 picker 的隐藏节点中，只核对关闭后的回显。
  await expect(menu.or(wheel)).toHaveCount(0);
  await expect(field).toContainText(value, { useInnerText: true });
}

module.exports = { selectOption };
