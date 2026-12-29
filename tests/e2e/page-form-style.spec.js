const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { expectSavePill } = require('./support/save-pill');
const spacing = require('../../src/styles/spacing.json');

const routes = [
  'tasks/goal-edit', 'tasks/task-edit', 'goods/device-edit', 'goods/wardrobe-edit', 'goods/household-edit', 'finance/card-edit',
  'finance/expense-edit', 'finance/expense-tags',
  'records/read-edit', 'records/movie-edit', 'records/video-edit', 'records/honor-edit',
  'relationship/person-edit', 'life-footprints/edit', 'body-profile/edit', 'records/activity-edit', 'personality/cbti-edit',
];
const ok = data => ({ json: { code: 0, message: null, data } });

for (const route of routes) for (const theme of ['light', 'dark']) {
  test(`独立表单的输入框和底部操作 ${route} ${theme}`, async ({ page, apiMock }) => {
    const personality = route === 'personality/cbti-edit';
    const plainActions = personality || route === 'records/activity-edit';
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'page-form-fixture'));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: personality ? ['admin'] : ['user'] }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '81', dictLabel: '模拟电脑' }] }),
      'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ label: route === 'records/activity-edit' ? '演出' : '使用中', value: '1' }] }),
      'GET /api/cbti/questions': ok({
        questions: [], hiddenQuestions: [],
        dimensionDefs: Array.from({ length: 15 }, (_, i) => ({ code: 'D' + i, name: '维度' + (i + 1), modelName: '模拟模型' })),
      }),
      'GET /api/tasks/projects': ok({ items: [], total: 0 }),
      'GET /api/wardrobe/categories': ok([]),
      'GET /api/bank-cards/banks': ok([]),
      'GET /api/bank-cards/tags': ok([]),
      'GET /api/expense/tags': ok([]),
      'GET /api/expense/tags/summary': ok([]),
      'GET /api/honorCategories': ok([]),
      'GET /api/life-footprints/map/config': ok({ searchEnabled: false, tencent: null }),
      'GET /api/system/regions': ok([]),
      'GET /api/body-profile': ok({}),
    });
    await page.goto('/#/pages/' + route);
    if (route === 'finance/expense-tags') await page.getByRole('button', { name: '新增标签', exact: true }).click();
    const fields = page.locator('.form-field-input, .device-type, .category-trigger, [aria-label="选择分类"].choice, .bank-input-row, .read-link-row, .date-controls');
    const actions = page.locator('.form-actions-primary');
    const cancel = actions.getByRole('button', { name: '取消', exact: true });
    const save = actions.getByRole('button', { name: route === 'records/movie-edit' ? '加入想看' : '保存', exact: true });
    await expect(save).toBeEnabled();
    await expect(fields.first()).toBeVisible();
    if (route === 'records/activity-edit') {
      await page.getByRole('button', { name: '更多信息', exact: true }).click();
      await expect(page.getByRole('textbox', { name: '评价', exact: true })).toBeVisible();
    }
    const surfaces = await fields.evaluateAll(nodes => [...new Set(nodes.map(node => {
      const css = getComputedStyle(node);
      return [css.backgroundColor, css.borderTopColor, css.borderRadius].join('/');
    }))]);
    const background = theme === 'dark' ? 'rgb(39, 42, 48)' : 'rgb(242, 244, 247)';
    expect(surfaces).toEqual([background + '/rgba(0, 0, 0, 0)/12px']);
    if (plainActions) {
      await expect(cancel).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(save).toHaveCSS('background-color', theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
      await expect(save.locator('.mobile-button-label')).toHaveCSS('color', theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
    } else {
      await expect(cancel.locator('.mobile-button-pill-quiet')).toBeVisible();
      await expectSavePill(save, theme === 'dark');
    }
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
      await waitForMotion(page);
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeInViewport({ ratio: 1 });
      await expect(cancel).toBeInViewport({ ratio: 1 });
      const [left, right] = await Promise.all([cancel.boundingBox(), save.boundingBox()]);
      expect(left).toMatchObject({ y: right.y, width: right.width, height: right.height });
      expect(left.x + left.width).toBeLessThan(right.x);
      expect(right.width).toBeGreaterThanOrEqual(plainActions ? spacing.controlMin : spacing.modalActionMin + spacing.overlayBlock);
      expect(right.height).toBeGreaterThanOrEqual(spacing.controlMin);
      await page.screenshot({ path: `artifacts/edit-scope/${route.replace('/', '-')}-${width}-${theme}.png` });
    }
    if (route === 'goods/wardrobe-edit') {
      await page.setViewportSize({ width: 440, height: 956 });
      const next = theme === 'light' ? 'dark' : 'light';
      await page.emulateMedia({ colorScheme: next });
      await expectSavePill(save, next === 'dark');
      await expect(cancel.locator('.mobile-button-pill-quiet')).toHaveCSS('background-color',
        next === 'dark' ? 'rgb(41, 43, 48)' : 'rgb(252, 252, 252)');
      const [left, right] = await Promise.all([cancel.boundingBox(), save.boundingBox()]);
      expect(right).toMatchObject({ y: left.y, width: spacing.modalActionMin + spacing.overlayBlock, height: spacing.controlMin });
      expect(right.x - left.x - left.width).toBeCloseTo(spacing.inline, 0);
      await page.screenshot({ path: `artifacts/edit-scope/goods-wardrobe-edit-440-${next}.png` });
    }
  });
}
