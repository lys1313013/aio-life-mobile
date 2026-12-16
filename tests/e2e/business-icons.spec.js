const { test, expect } = require('./support/test');
const { setup } = require('./qa-records-fixtures.js');
const catalog = require('../../src/services/icons/business-icons.json');

const names = ['svg:ab-wheel', 'svg:uphill-walk', 'mdi:hiking', 'svg:plank', 'svg:push-up', 'svg:sit-up', 'svg:pull-up', 'svg:chin-up', 'svg:bench-press', 'svg:barbell-curl', 'svg:reverse-crunch', 'mdi:swim'];
const labels = ['健腹轮', '爬坡', '登山', '平板支撑', '俯卧撑', '仰卧起坐', '引体向上', '反手引体向上', '卧推', '杠铃弯举', '反向卷腹', '游泳'];

async function loadedImages(locator, count) {
  await expect(locator).toHaveCount(count);
  await expect.poll(() => locator.evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`本地运动图标：首页、记录和分类 ${width} ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page);
    const categories = names.map((icon, i) => ({ id: String(81 + i), dictType: 'exercise_type', dictLabel: labels[i], dictValue: String(i), sortOrder: i, icon, color: '#5b8ff9', isEnabled: 1 }));
    const externalIcons = [];
    page.on('request', request => { if (/iconify/.test(request.url())) externalIcons.push(request.url()); });
    let saved;
    await page.route('**/api/**', async route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      let data;
      if (path.endsWith('/getByDictType')) data = { dictDetailList: categories };
      else if (path === '/api/userDictType/dictTypeEnum') data = [{ value: 'exercise_type', label: '运动分类' }];
      else if (path === '/api/userDictData/query') data = { items: categories, total: categories.length };
      else if (path === '/api/userDictData' && request.method() === 'PUT') {
        saved = request.postDataJSON();
        Object.assign(categories.find(item => item.id === saved.id), saved);
        data = true;
      } else if (path === '/api/exerciseRecord/dashboardSummary') data = { hasMore: false, days: [{ date: '2026-10-01', items: categories.map(type => ({ exerciseTypeId: type.id, typeLabel: type.dictLabel, icon: type.icon, color: type.color, count: 20, trend: [] })) }] };
      else return route.fallback();
      await route.fulfill({ json: { code: 0, data } });
    });
    state.exercise = categories.slice(0, 5).map((type, i) => ({ id: String(101 + i), exerciseTypeId: type.id, exerciseDate: '2026-10-01', exerciseCount: 20 }));
    await page.reload();
    await loadedImages(page.locator('.exercise-main .category-icon-image img'), categories.length);
    await page.locator('.exercise-main').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('home.png') });

    await page.goto('/#/pages/records/exercise');
    await loadedImages(page.locator('.record-type .category-icon-image img'), state.exercise.length);
    await expect(page.locator('.record-type .category-icon-dot')).toHaveCount(0);
    await page.locator('.record-header').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('exercise.png') });

    await page.goto('/#/pages/records/categories');
    await loadedImages(page.locator('.category-row > .category-icon .category-icon-image img'), categories.length);
    await expect(page.locator('.category-row .category-icon-dot')).toHaveCount(0);
    for (const [label, icon] of [['爬坡', 'svg:uphill-walk'], ['登山', 'mdi:hiking']]) {
      const row = page.locator('.category-row').filter({ hasText: label });
      const src = await row.locator(':scope > .category-icon .category-icon-image img').getAttribute('src');
      expect(Buffer.from(src.split(',')[1], 'base64').toString()).toContain(catalog.icons[icon].body.replaceAll('currentColor', '#5b8ff9'));
    }
    await page.screenshot({ path: testInfo.outputPath('categories.png') });
    await page.getByRole('button', { name: '编辑分类', exact: true }).first().click();
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible();
    // 已保存的 svg 名称可回显、预览、更新，不能退化成圆点。
    await expect(dialog.getByRole('button', { name: '选择图标 svg:ab-wheel', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByRole('button', { name: '选择图标 svg:uphill-walk', exact: true })).toBeVisible();
    await loadedImages(dialog.locator('.appearance-current .category-icon-image img'), 1);
    await dialog.getByRole('button', { name: '选择图标 svg:push-up', exact: true }).click();
    await expect.poll(async () => {
      const src = await dialog.locator('.appearance-current .category-icon-image img').getAttribute('src');
      return Buffer.from(src.split(',')[1], 'base64').toString().includes(catalog.icons['svg:push-up'].body.replaceAll('currentColor', '#5b8ff9'));
    }).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('editor.png') });
    await page.locator('[aria-label="保存"]').click();
    await expect(dialog).toHaveCount(0);
    expect(saved.icon).toBe('svg:push-up');
    expect(saved.id).toBe('81');
    expect(externalIcons).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
