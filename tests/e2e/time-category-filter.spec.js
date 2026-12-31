const { test, expect } = require('./support/test');

const date = '2026-11-12';
const ok = data => ({ json: { code: 0, message: null, data } });
const categories = [
  { id: '1', name: '学习' },
  { id: '9223372036854775806', parentId: '1', name: '阅读' },
  { id: '12', parentId: '1', name: '复习' },
  { id: '2', name: '休闲' },
  { id: '9223372036854775807', parentId: '2', name: '阅读' },
  { id: '22', parentId: '2', name: '电影' },
  { id: '3', name: '运动' },
  { id: '31', parentId: '3', name: '力量训练与拉伸恢复' },
].map(item => ({ ...item, isEnabled: item.id === '31' ? 0 : 1, isTrackTime: 1, icon: 'lucide:book-open', color: '#4e7ee3' }));
const records = [
  { id: '51', categoryId: categories[1].id, title: '模拟专业阅读', startMinute: 480, endMinute: 539 },
  { id: '52', categoryId: categories[2].id, title: '模拟温习', startMinute: 540, endMinute: 569 },
  { id: '53', categoryId: categories[4].id, title: '模拟休闲阅读', startMinute: 700, endMinute: 744 },
  { id: '54', categoryId: '31', title: '历史训练', startMinute: 780, endMinute: 809 },
].map(row => ({ ...row, date }));

test('时间看板从日历切换所在周，显示范围和两期汇总同步更新', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(date + 'T18:00:00'));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'time-filter-fixture'));
  const rows = [
    { id: '1', categoryId: '3', date: '2026-10-29', startMinute: 600, endMinute: 629 },
    { id: '2', categoryId: '3', date: '2026-11-05', startMinute: 600, endMinute: 659 },
    { id: '3', categoryId: '3', date, startMinute: 600, endMinute: 719 },
  ];
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/timeTrackerCategory/all': ok(categories.filter(item => item.id === '3')),
    'GET /api/timeRecord/queryByDateRange': request => {
      const q = new URL(request.url()).searchParams;
      return ok(rows.filter(row => row.date >= q.get('startDate') && row.date <= q.get('endDate')));
    },
  });
  await page.goto('/#/pages/time/dashboard');
  await expect(page.locator('.time-dashboard-value')).toHaveText('2h');
  await page.getByRole('button', { name: '选择日期', exact: true }).click();
  const calendar = page.getByRole('dialog', { name: '选择日期日历', exact: true });
  await calendar.getByRole('button', { name: '2026-11-05', exact: true }).click();
  await expect(calendar).toBeHidden();
  await expect(page.locator('.time-dashboard-range')).toHaveText('2026-11-02 — 2026-11-08');
  await expect(page.locator('.time-dashboard-value')).toHaveText('1h');
  await expect(page.locator('.summary-diff')).toHaveText('↑ 30m');
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`时迹和时间看板按路径搜索分类，同名多选仅确认后应用 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date(date + 'T18:00:00'));
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'time-filter-fixture'));
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/timeTrackerCategory/all': ok(categories),
      'GET /api/timeRecord/query': req => ok(new URL(req.url()).searchParams.get('date') === date ? records : []),
      'GET /api/timeRecord/queryByDateRange': req => {
        const query = new URL(req.url()).searchParams;
        return ok(records.filter(row => row.date >= query.get('startDate') && row.date <= query.get('endDate')));
      },
    });

    for (const route of ['index', 'dashboard']) await test.step(route, async () => {
      const tab = route === 'index';
      await page.goto('/#/pages/time/' + route);
      if (tab) await page.getByRole('button', { name: '卡片视图', exact: true }).click();
      const results = page.locator(tab ? '.record-card' : '.time-dashboard-name');
      const fullCount = tab ? records.length : categories.filter(item => item.isEnabled).length;
      await expect(results).toHaveCount(fullCount);
      if (tab) {
        const historical = results.filter({ hasText: '历史训练' });
        await expect(historical.locator('.record-card-category')).toHaveText('运动 / 力量训练与拉伸恢复');
      }
      const trigger = page.getByRole('button', { name: '筛选分类', exact: true });
      const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
      const action = name => sheet.getByRole('button', { name, exact: true });
      const choice = name => action((tab ? '筛选 ' : '') + name);
      const search = sheet.getByRole('textbox', { name: '搜索分类', exact: true });
      await trigger.click();
      await expect(search).toBeVisible();
      await expect(choice('运动 / 力量训练与拉伸恢复')).toHaveText('力量训练与拉伸恢复');
      await expect(action('确定')).toBeInViewport({ ratio: 1 });
      await sheet.screenshot({ path: info.outputPath(route + '-groups.png') });
      await search.fill('阅读');
      await expect(choice('学习 / 复习')).toHaveCount(0);
      await choice('休闲 / 阅读').click();
      await expect(choice('学习 / 阅读')).toHaveAttribute('aria-pressed', 'false');
      await expect(choice('休闲 / 阅读')).toHaveAttribute('aria-pressed', 'true');
      await expect(results).toHaveCount(fullCount);
      await sheet.screenshot({ path: info.outputPath(route + '-search.png') });
      await search.fill('没有这个分类');
      await expect(sheet.getByText('未找到匹配的分类')).toBeVisible();
      await action('确定').click();
      await expect(sheet).toBeHidden();
      await expect(results).toHaveCount(1);
      await expect(results.first()).toContainText(tab ? '模拟休闲阅读' : '休闲 / 阅读');

      await trigger.click();
      await expect(search).toHaveValue('');
      await action('重置').click();
      await action('关闭筛选').click();
      await expect(sheet).toBeHidden();
      await expect(results).toHaveCount(1);
      await trigger.click();
      await expect(choice('休闲 / 阅读')).toHaveAttribute('aria-pressed', 'true');
      await search.fill('学习');
      await expect(choice('学习 / 阅读')).toBeVisible();
      await choice('学习').click();
      await action('确定').click();
      await expect(sheet).toBeHidden();
      await expect(results).toHaveCount(tab ? 3 : 4);
      await trigger.click();
      await action('重置').click();
      await action('确定').click();
      await expect(sheet).toBeHidden();
      await expect(results).toHaveCount(fullCount);
    });
  });
}
