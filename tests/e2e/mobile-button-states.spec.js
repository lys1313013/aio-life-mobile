const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { setup, id } = require('./qa-records-fixtures.js');
const spacing = require('../../src/styles/spacing.json');

for (const width of [320, 390, 480, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`按钮按下、禁用与保存加载保持背景及尺寸 ${width} ${theme}`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: 900 });
    // 应用浅色也在系统暗色下检查，避免框架媒体查询覆盖应用主题。
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.addInitScript(value => localStorage.setItem('aio-life-mobile.theme.v1', value), theme);
    const state = await setup(page, baseURL);
    await page.goto('/#/pages/records/notes?kind=think');
    await page.getByRole('button', { name: '编辑闪念', exact: true }).filter({ hasText: state.thoughts[0].content }).click();
    const dialog = page.getByRole('dialog', { name: '编辑闪念', exact: true });
    await expect(dialog).toBeVisible();
    await waitForMotion(page);
    for (const name of ['固定到首页', '取消固定到首页']) {
      const pin = dialog.getByRole('button', { name, exact: true });
      await expect(pin.locator('.category-icon-image')).toBeVisible();
      await expect(pin.locator('.glass-lens')).toHaveCount(0);
      await expect(pin).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await pin.click();
    }
    // 玻璃实际绘制在内层。保留透光、弧面反光，避免重新叠加白色上边框。
    for (const name of ['取消', '保存']) {
      const lens = dialog.getByRole('button', { name, exact: true }).locator('.glass-lens');
      await expect(lens).toHaveCSS('background-color', /^rgba\(/);
      await expect(lens).toHaveCSS('backdrop-filter', /blur\(/);
      await expect(lens).toHaveCSS('background-image', /radial-gradient/);
      await expect(lens).toHaveCSS('box-shadow', /inset/);
      await expect(lens).toHaveCSS('border-top-width', '0px');
    }
    const save = dialog.getByRole('button', { name: '保存', exact: true });
    const remark = dialog.getByRole('button', { name: '收起备注', exact: true });
    const [saveBox, remarkBox] = await Promise.all([stableBox(save), stableBox(remark)]);
    expect(remarkBox.y).toBeCloseTo(saveBox.y, 0);
    const visibility = dialog.getByRole('button', { name: /^(显示|隐藏)内容$/ });
    const idle = await visibility.evaluate(node => {
      const style = getComputedStyle(node);
      return { opacity: style.opacity, transform: style.transform, background: style.backgroundColor };
    });
    const visibilityBox = await visibility.boundingBox();
    await page.mouse.move(visibilityBox.x + visibilityBox.width / 2, visibilityBox.y + visibilityBox.height / 2);
    await page.mouse.down();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(visibility).not.toHaveClass(/button-hover|[\w-]+-pressed/);
    expect(await visibility.evaluate(node => {
      const style = getComputedStyle(node);
      return { opacity: style.opacity, transform: style.transform, background: style.backgroundColor };
    })).toEqual(idle);
    await expect(visibility).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.up();
    await expect(dialog.getByRole('button', { name: '显示内容' })).toBeVisible();
    await dialog.getByRole('textbox', { name: '内容', exact: true }).fill('模拟按钮状态回归');

    // 避免 uni-app 的原生 input 包装影响 Playwright 主世界的隐式角色解析。
    const buttons = page.locator('[role="dialog"][aria-label="编辑闪念"] .mobile-button');
    const snapshot = () => buttons.evaluateAll(elements => elements.map(el => {
      const rect = el.getBoundingClientRect();
      return { background: getComputedStyle(el).backgroundColor, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }));
    const before = await snapshot();
    let releaseSave, releaseRead;
    const savePending = new Promise(resolve => { releaseSave = resolve; });
    const readPending = new Promise(resolve => { releaseRead = resolve; });
    let rereading = false;
    await page.route(`**/api/thought/${id}`, async route => {
      await savePending;
      Object.assign(state.thoughts[0], route.request().postDataJSON());
      await route.fulfill({ json: { code: 0, data: true } });
    });
    await page.route('**/api/thought/query*', async route => {
      rereading = true;
      await readPending;
      await route.fulfill({ json: { code: 1, message: '模拟读取失败' } });
    });
    await save.click();
    await expect(save).toBeDisabled();
    await expect(dialog.locator('.mobile-button-loading')).toBeVisible();
    expect(await snapshot()).toEqual(before);
    for (const name of ['删除闪念', '显示内容', '固定到首页', '取消']) {
      await expect(dialog.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    await page.screenshot({ path: info.outputPath('saving.png') });
    releaseSave();
    await expect.poll(() => rereading).toBe(true);
    await expect(save).toBeVisible();
    expect(await snapshot()).toEqual(before);
    releaseRead();
    await expect(dialog.getByRole('alert')).toHaveText('模拟读取失败');
    const retry = dialog.getByRole('button', { name: '重新读取', exact: true });
    await expect(retry).toBeEnabled();
    expect((await stableBox(retry)).width).toBeCloseTo(saveBox.width, 0);
    const bounds = await dialog.boundingBox();
    for (const button of await buttons.all()) {
      const rect = await button.boundingBox();
      expect(rect.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(rect.height).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(rect.x).toBeGreaterThanOrEqual(bounds.x);
      expect(rect.x + rect.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    }
    await expect(visibility).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.screenshot({ path: info.outputPath('retry.png') });
  });
}
