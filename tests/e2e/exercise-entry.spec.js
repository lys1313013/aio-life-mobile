const { exerciseTypes: exerciseDirectory } = require('./support/exercise-types');
const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { setup } = require('./qa-domains-fixtures');
const { roles } = require('../../src/styles/typography.json');

test.use({ hasTouch: true, timezoneId: 'Asia/Shanghai' });

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`运动弹窗触摸录入 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date('2026-10-19T12:00:00+08:00'));
    // 模拟微信运行时忽略 sv-SE，回退到 Mon Oct 19 2026 的日期格式。
    await page.addInitScript(() => {
      Date.prototype.toLocaleDateString = function () { return this.toDateString(); };
    });
    await setup(page);
    const typeId = '9223372036854775806';
    const jumpId = '9223372036854775807';
    const rows = Array.from({ length: 20 }, (_, index) => ({
      id: String(1000 + index), exerciseTypeId: typeId,
      exerciseDate: '2026-10-01', exerciseCount: 20, description: '模拟运动记录',
    }));
    await page.route('**/api/exerciseRecord/types', route => route.fulfill({ json: {
      code: 0, message: null, data: exerciseDirectory([
        { id: typeId, isEnabled: 1, dictLabel: '跑步', icon: 'mdi:run' },
        { id: jumpId, isEnabled: 1, dictLabel: '跳绳', icon: 'mdi:jump-rope', color: '#18a058' },
        ...['深蹲', '仰卧起坐', '正握引体向上', '健腹轮', '俯卧撑', '平板支撑', '哑铃弯举', '划船', '游泳'].map(
          (dictLabel, i) => ({ id: String(i + 1), isEnabled: 1, dictLabel }),
        ),
      ]),
    } }));
    await page.route('**/api/exerciseRecord/query?*', route => route.fulfill({ json: {
      code: 0, data: { items: rows, total: rows.length },
    } }));
    await page.route('**/api/exerciseRecord/statistics/summary?*', route => route.fulfill({ json: { code: 0, data: [{ exerciseTypeId: typeId, exerciseDate: '2026-10-01', exerciseCount: 400, recordCount: 20 }] } }));
    const writes = [];
    await page.route('**/api/exerciseRecord', async route => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: { code: 0, data: true } });
    });
    await page.goto('/#/pages/records/exercise');
    await expect(page.locator('.record-header')).toHaveCount(1);
    await expect(page.locator('.chart-entry')).toHaveCount(rows.length);
    // 在列表已滚动时打开，覆盖真实用户从列表底部新增的入口。
    await page.locator('.mobile-page-scroll').hover();
    await page.mouse.wheel(0, 100000);
    const scroll = page.locator('.mobile-page-scroll > .uni-scroll-view > .uni-scroll-view');
    await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await page.getByRole('button', { name: '新增运动', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: '新增运动记录', exact: true });
    await expect(dialog).toBeVisible();
    const date = dialog.locator('.calendar-trigger[aria-label="运动日期"]');
    await expect(date.locator('.form-field-picker-value')).toHaveText('2026-10-19');
    await expect(page.locator('.mobile-page-scroll [role="dialog"]')).toHaveCount(0);
    const scrollTop = await scroll.evaluate(el => el.scrollTop);
    const count = dialog.getByRole('spinbutton', { name: '运动数量' });
    await count.tap();
    await expect(count).toBeFocused();
    await page.keyboard.type('30');
    const description = dialog.getByRole('textbox', { name: '备注' });
    await description.tap();
    await expect(description).toBeFocused();
    await page.keyboard.insertText('模拟触摸录入');
    const type = dialog.getByRole('button', { name: '选择运动类型' });
    const picker = page.getByRole('dialog', { name: '选择运动', exact: true });
    await type.tap();
    const search = picker.getByRole('textbox', { name: '搜索运动' });
    // 用标题行盒核对居中，内部 span 的字形高度随系统字体变化。
    const title = picker.locator('.picker-title');
    const close = picker.getByRole('button', { name: '关闭', exact: true });
    await expect(title).toBeVisible();
    await expect(title).toHaveText('运动');
    await expect(title).toHaveCSS('font-size', roles.title.size + 'px');
    await expect(title).toHaveCSS('font-weight', String(roles.title.weight));
    await expect(title).toHaveCSS('line-height', roles.title.lineHeight + 'px');
    await expect(close.locator('.glass-lens')).toBeVisible();
    await waitForMotion(page);
    const bar = picker.locator('.picker-search');
    await expect(bar).toHaveCSS('border-radius', (await bar.boundingBox()).height / 2 + 'px');
    const [heading, dismiss, input] = await Promise.all([title, close, search].map(item => item.boundingBox()));
    expect(heading.x + heading.width).toBeLessThanOrEqual(dismiss.x + 1);
    expect(heading.y + heading.height / 2).toBeCloseTo(dismiss.y + dismiss.height / 2, 0);
    expect(input.y).toBeGreaterThanOrEqual(dismiss.y + dismiss.height);
    const jump = picker.getByRole('button', { name: '模拟分组 / 跳绳', exact: true });
    const squat = picker.getByRole('button', { name: '模拟分组 / 深蹲', exact: true });
    await expect(squat).toBeVisible();
    await expect(squat.locator('img')).toHaveCount(0);
    await expect(jump.locator('img')).toBeVisible();
    const originalIcon = await jump.locator('img').getAttribute('src');
    await search.fill('跳');
    await jump.tap();
    await expect(picker).toHaveCount(0);
    await expect(type).toContainText('跳绳');
    await expect(type.locator(`img[src="${originalIcon}"]`)).toBeVisible();
    await type.tap();
    await expect(search).toHaveValue('');
    await expect(jump).toHaveAttribute('aria-pressed', 'true');
    await expect(jump.locator('img')).toHaveAttribute('src', originalIcon);
    await expect(picker.getByRole('button', { name: '跑步' })).toHaveAttribute('aria-pressed', 'false');
    await waitForMotion(page);
    await picker.screenshot({ path: info.outputPath('exercise-picker.png') });
    await page.touchscreen.tap(10, 10);
    await expect(picker).toHaveCount(0);
    await expect(type).toContainText('跳绳');
    await date.tap();
    await page.getByRole('dialog', { name: '运动日期日历', exact: true }).getByRole('button', { name: '2026-10-19', exact: true }).tap();
    await expect(dialog).toBeVisible();
    expect(await scroll.evaluate(el => el.scrollTop)).toBe(scrollTop);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('exercise-entry.png') });
    await dialog.getByRole('button', { name: '保存', exact: true }).tap();
    await expect(dialog).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ exerciseTypeId: jumpId, exerciseDate: '2026-10-19', exerciseCount: 30, description: '模拟触摸录入' });
  });
}
