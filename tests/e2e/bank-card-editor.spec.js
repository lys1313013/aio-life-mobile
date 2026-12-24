const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const banks = Array.from({ length: 3000 }, (_, n) => ({ id: String(90071992547409930n + BigInt(n)), name: `模拟银行${n}`, code: `BANK${n}`, isEnabled: 1 }));
banks.push({ id: 'disabled', name: '模拟停用银行', code: 'OFF', isEnabled: 0 });
banks.push({ id: 'long', name: '模拟某省某市农村商业银行股份有限公司', code: 'LONG', isEnabled: 1 });
async function prepare(page, baseURL) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'bank-editor-fixture'));
  for (const [path, data] of Object.entries({
    '/user/info': { id: '1', nickname: '模拟用户', roles: ['admin'] },
    '/menu/visuals?client=mobile': { menus: [], cards: {}, bindingRequiredPaths: [] },
    '/auth/secondary-lock/menus': [], '/bank-cards': [], '/bank-cards/banks': banks, '/bank-cards/tags': [],
  })) await page.route(`${baseURL}/api${path}`, route => route.fulfill({ json: { code: 0, data } }));
  await page.goto('/#/pages/finance/cards');
  await expect(page.getByText('暂无储蓄卡', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '新增银行卡', exact: true }).click();
  return page.locator('.record-edit-page');
}
test('三千家银行搜索、触底追加、停用、自定义及保存失败恢复', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let payload;
  const dialog = await prepare(page, baseURL);
  // 新增的精确替身只处理本次模拟提交。
  await page.route(`${baseURL}/api/bank-cards`, route => {
    payload = route.request().postDataJSON();
    return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
  });
  const input = dialog.getByRole('searchbox', { name: '银行', exact: true });
  await input.click();
  await expect(dialog.locator('.bank-option')).toHaveCount(40);
  await expect(dialog.locator('.mobile-page-scroll .uni-scroll-view[style]').first()).toHaveCSS('scrollbar-width', 'none');
  await expect(dialog.locator('.bank-results-scroll .uni-scroll-view[style]')).toHaveCSS('scrollbar-width', 'none');
  await dialog.locator('.bank-results-scroll').hover();
  await page.mouse.wheel(0, 2200);
  await expect(dialog.locator('.bank-option')).toHaveCount(80);
  await input.fill('bank2999');
  await dialog.getByRole('button', { name: '选择模拟银行2999', exact: true }).click();
  await expect(input).toHaveValue('模拟银行2999');
  await expect(dialog.getByRole('button', { name: '选择公共卡面', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByText('模拟保存失败', { exact: true })).toBeVisible();
  expect(payload.bankId).toBe(banks[2999].id);
  expect(payload.customBankName).toBeNull();
  await input.fill('停用');
  await expect(dialog.getByRole('button', { name: '选择模拟停用银行', exact: true })).toBeDisabled();
  await input.fill('未收录测试银行');
  await expect(dialog.getByText('未找到匹配银行')).toBeVisible();
  await dialog.getByRole('button', { name: '使用自定义银行', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '选择公共卡面', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  expect(payload.bankId).toBeNull();
  expect(payload.customBankName).toBe('未收录测试银行');
});
for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`银行卡编辑布局 ${width} ${theme}`, async ({ page, baseURL }) => {
    const viewportHeight = 900;
    await page.setViewportSize({ width, height: viewportHeight });
    await page.emulateMedia({ colorScheme: theme });
    const dialog = await prepare(page, baseURL);
    const surface = theme === 'dark' ? 'rgb(39, 42, 48)' : 'rgb(242, 244, 247)';
    // 公共字段和自绘银行搜索框都由外层控件绘制底色与边框。
    for (const field of [dialog.locator('.form-field-input').first(), dialog.locator('.bank-input-row')]) {
      await expect(field).toHaveCSS('background-color', surface);
      await expect(field).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
      await expect(field).toHaveCSS('border-radius', '12px');
    }
    const input = dialog.getByRole('searchbox', { name: '银行', exact: true });
    await input.fill('LONG');
    await dialog.getByRole('button', { name: '选择' + banks.at(-1).name, exact: true }).click();
    await expect(dialog.locator('.draft-bank-name')).toHaveText(banks.at(-1).name);
    await expect(page).toHaveURL(/finance\/card-edit/);
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeInViewport();
    const bounds = await stableBox(dialog);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewportHeight + 1);
    const field = await input.boundingBox();
    const preview = await dialog.locator('.draft-face').boundingBox();
    expect(field.y).toBeLessThan(preview.y);
    expect(preview.height).toBeGreaterThan(150);
    expect(preview.height).toBeLessThan(180);
    expect(bounds.height).toBeGreaterThanOrEqual(viewportHeight - 1);
    for (const button of await dialog.getByRole('button').all()) {
      if (!(await button.isVisible())) continue;
      const box = await button.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
    }
    await page.screenshot({ path: `artifacts/bank-card-editor/${width}-${theme}.png`, fullPage: true });
    await input.fill('模拟银行29');
    await expect(dialog.getByRole('button', { name: '选择模拟银行29', exact: true })).toBeVisible();
    await page.screenshot({ path: `artifacts/bank-card-editor/${width}-${theme}-search.png`, fullPage: true });
  });
}
