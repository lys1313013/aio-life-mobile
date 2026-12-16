const { test, expect } = require('./support/test');
const { setup } = require('./qa-records-fixtures');
const { roles } = require('../../src/styles/typography.json');

async function expectRole(locator, role, checkLineHeight = true) {
  const style = roles[role];
  await expect(locator.first()).toBeVisible();
  for (const element of await locator.all()) {
    await expect(element).toHaveCSS('font-size', `${style.size}px`);
    await expect(element).toHaveCSS('font-weight', String(style.weight));
    if (checkLineHeight) await expect(element).toHaveCSS('line-height', `${style.lineHeight}px`);
  }
}

for (const width of [390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`统一排版实际渲染 ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      await setup(page);

      // 普通表单与图表文字必须直接消费语义角色，不能依赖 view 继承。
      await page.goto('/#/pages/records/exercise');
      await expectRole(page.locator('.chart-y-tick'), 'caption');
      await expectRole(page.locator('.chart-x-label'), 'caption');
      // 运动图表隐藏底部数值，改为在图表上展示极值标签。
      await expectRole(page.locator('.chart-extreme-label'), 'chart-label');
      await page.getByRole('button', { name: '筛选运动记录', exact: true }).click();
      const filter = page.getByRole('dialog', { name: '快捷筛选', exact: true });
      await expectRole(filter.locator('.form-field-label'), 'label');
      await expectRole(filter.locator('.form-field-picker-value'), 'body');
      await filter.getByRole('button', { name: '关闭筛选', exact: true }).click();
      await expect(filter).toBeHidden();

      // 设备编辑页的表单字段和操作文字直接应用对应的排版角色。
      await page.goto('/#/pages/goods/devices');
      await page.getByRole('button', { name: '新增设备', exact: true }).click();
      const dialog = page.getByRole('region', { name: '新增', exact: true });
      await expectRole(dialog.locator('.device-type-value'), 'body');
      await expectRole(dialog.locator('.form-actions-primary .mobile-button-label'), 'title');
      await expectRole(dialog.locator('.form-field-label'), 'label');
      await expectRole(dialog.locator('.form-field-picker-value'), 'body');
      await expectRole(dialog.locator('.form-field-input'), 'body');
      await expectRole(dialog.locator('.mobile-button:not(.mobile-button-icon)'), 'body', false);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
