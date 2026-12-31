const { test, expect } = require('./support/test');
const { openAppearance } = require('./support/category-field');
const { waitForMotion } = require('./support/motion');
const { setup } = require('./qa-records-fixtures.js');
const catalog = require('../../src/services/icons/business-icons.json');

const names = ['svg:ab-wheel', 'svg:exercise-uphill-walk', 'mdi:hiking', 'svg:plank', 'svg:push-up', 'svg:sit-up', 'svg:pull-up', 'svg:chin-up', 'svg:bench-press', 'svg:barbell-curl', 'svg:reverse-crunch', 'mdi:swim'];
const labels = ['健腹轮', '爬坡', '登山', '平板支撑', '俯卧撑', '仰卧起坐', '引体向上', '反手引体向上', '卧推', '杠铃弯举', '反向卷腹', '游泳'];

async function loadedImages(locator, count) {
  await expect(locator).toHaveCount(count);
  // uni-app 的 input 包装节点会干扰 evaluateAll 在页面上下文中重算角色选择器。
  const images = await locator.all();
  await expect.poll(() => Promise.all(images.map(image => image.evaluate(img => img.complete && img.naturalWidth > 0))))
    .toEqual(Array(count).fill(true));
}

async function expectIcon(image, name, color) {
  await expect.poll(async () => {
    const src = await image.getAttribute('src');
    return Buffer.from(src.split(',')[1], 'base64').toString().includes(catalog.icons[name].body.replaceAll('currentColor', color));
  }).toBe(true);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`本地运动图标：首页、记录和分类 ${width} ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page);
    const root = { id:'9007199254741199',dictType:'exercise_type',dictLabel:'训练动作',isEnabled:1 };
    const categories = names.map((icon, i) => ({ parentId: root.id,id: String(81 + i), dictType: 'exercise_type', dictLabel: labels[i], dictValue: String(i), sortOrder: i, icon, color: '#5b8ff9', isEnabled: 1 }));
    const externalIcons = [];
    page.on('request', request => { if (/iconify/.test(request.url())) externalIcons.push(request.url()); });
    let saved;
    await page.route('**/api/**', async route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      let data;
      if (path.endsWith('/getByDictType')) data = { dictDetailList: [root,...categories] };
      else if (path === '/api/exerciseRecord/types') data = [root,...categories];
      else if (path === '/api/userDictType/dictTypeEnum') data = [{ value: 'exercise_type', label: '运动分类',maxLevel:2 }];
      else if (path === '/api/userDictData/query') data = new URL(request.url()).searchParams.get('parentId') === root.id ? { items: categories, total: categories.length } : {items:[root],total:1};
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
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('exercise.png') });

    await page.goto('/#/pages/records/categories?dictType=exercise_type');
    await expect(page.getByRole('button', { name: '查看分类训练动作', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await loadedImages(page.locator('.exercise-tile .exercise-tile-art .category-icon-image img'), categories.length);
    await expect(page.locator('.exercise-tile .category-icon-dot')).toHaveCount(0);
    for (const [label, icon] of [['爬坡', 'svg:exercise-uphill-walk'], ['登山', 'mdi:hiking']]) {
      const row = page.locator('.exercise-tile').filter({ hasText: label });
      const src = await row.locator('.exercise-tile-art .category-icon-image img').getAttribute('src');
      expect(Buffer.from(src.split(',')[1], 'base64').toString()).toContain(catalog.icons[icon].body.replaceAll('currentColor', '#5b8ff9'));
    }
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('categories.png') });
    await page.getByRole('button', { name: '查看分类健腹轮', exact: true }).click();
    const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
    await expect(editor).toBeVisible();
    const field = editor.getByRole('button', { name: '图标和颜色', exact: true });
    await expect(field).toContainText('健腹轮');
    const images = field.locator('.category-icon-image img');
    await loadedImages(images, 2); // 左侧分类预览、右侧展开箭头。
    await expectIcon(images.first(), 'svg:ab-wheel', categories[0].color);
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('category-edit.png') });
    const dialog = await openAppearance(page, editor);
    // 已保存的 svg 名称可回显、预览、更新，不能退化成圆点。
    await expect(dialog.getByRole('button', { name: '选择图标 svg:ab-wheel', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByRole('button', { name: '选择图标 svg:uphill-walk', exact: true })).toBeVisible();
    await loadedImages(dialog.locator('.appearance-current .category-icon-image img'), 1);
    const search = dialog.getByRole('textbox', { name: '搜索图标', exact: true });
    await search.fill('爬坡');
    await expect(dialog.getByRole('button', { name: '选择图标 svg:uphill-walk', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: '选择图标 svg:exercise-uphill-walk', exact: true }).click();
    await expect(dialog.locator('.appearance-name')).toHaveText('爬坡·斜坡行走');
    await expectIcon(dialog.locator('.appearance-current img'), 'svg:exercise-uphill-walk', categories[0].color);
    await search.fill('');
    await dialog.getByRole('button', { name: '清除图标', exact: true }).click();
    await expect(dialog.locator('.appearance-current')).toHaveText('无图标');
    // 个人分类可只设置颜色。清空图形后保留已选颜色的圆点。
    await expect(dialog.locator('.appearance-current .category-icon-image')).toHaveCount(0);
    await expect(dialog.locator('.appearance-current .category-icon-dot')).toBeVisible();
    await expect(dialog.locator('.appearance-current .category-icon-dot')).toHaveCSS('background-color', 'rgb(91, 143, 249)');
    await dialog.getByRole('button', { name: '选择图标 svg:push-up', exact: true }).click();
    await expectIcon(dialog.locator('.appearance-current .category-icon-image img'), 'svg:push-up', '#5b8ff9');
    await page.screenshot({ path: testInfo.outputPath('editor.png') });
    for (const value of ['#000000', '#ffffff']) {
      const swatch = dialog.getByRole('button', { name: '选择颜色 ' + value, exact: true });
      await swatch.click();
      await expect(swatch).toHaveAttribute('aria-pressed', 'true');
      await expectIcon(dialog.locator('.appearance-current .category-icon-image img'), 'svg:push-up', value);
      if (value === (theme === 'dark' ? '#000000' : '#ffffff')) {
        await expect(swatch.locator('.appearance-swatch')).toHaveCSS('border-top-width', '1px');
        await expect(dialog.locator('.appearance-current .category-icon')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await page.screenshot({ path: testInfo.outputPath('monochrome.png') });
      }
    }
    const color = dialog.getByRole('button', { name: '选择颜色 #22c55e', exact: true });
    await color.click();
    await expect(color).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: '自定义图标与颜色值', exact: true }).click();
    const colorField = dialog.getByRole('textbox', { name: '颜色值', exact: true });
    await expect(colorField).toHaveValue('#22c55e');
    await expect(dialog.getByRole('textbox', { name: '图标代码', exact: true })).toHaveValue('svg:push-up');
    await colorField.scrollIntoViewIfNeeded();
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('category-appearance.png') });
    await dialog.getByRole('button', { name: '确定', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(field).toContainText('俯卧撑');
    await expectIcon(images.first(), 'svg:push-up', '#22c55e');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(saved.icon).toBe('svg:push-up');
    expect(saved.color).toBe('#22c55e');
    expect(saved.id).toBe('81');
    expect(externalIcons).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
