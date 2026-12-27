const { exerciseTypes: exerciseDirectory } = require('./support/exercise-types');
const { test, expect } = require('./support/test');

const ok = data => ({ json: { code: 0, message: null, data } });
const note = i => ({
  title: '模拟笔记' + i, content: '模拟正文' + i, updateTime: '2026-12-01 12:00:00',
  createTime: '2026-12-01 11:00:00', favorite: false, isPinned: 0, hiddenContent: false,
});
const scenarios = [
  ['笔记', 'notes?kind=memo', '/memo/query', '模拟正文', note],
  ['闪念', 'notes?kind=think', '/thought/query', '模拟正文', note],
  ['活动', 'activity', '/event-records', '模拟活动', i => ({
    title: '模拟活动' + i, participants: '模拟同伴', venue: '模拟场地', eventType: '1', eventDate: '2026-12-01', files: [],
  })],
  ['反馈', 'feedback', '/feedback/my', '模拟反馈', i => ({
    title: '模拟反馈' + i, summary: '模拟摘要', createTime: '2026-12-01 12:00:00',
    feedbackType: 'BUG', status: 'PENDING', commentCount: 0,
  })],
  ['运动', 'exercise', '/exerciseRecord/query', '模拟运动', i => ({
    exerciseTypeId: '81', exerciseDate: new Date(Date.UTC(2026, 9, 20 - i)).toISOString().slice(0, 10),
    exerciseCount: 1, description: '模拟运动' + i,
  })],
];

for (const [name, route, path, label, entry] of scenarios) {
  test(name + '连续翻页后回收屏外卡片，返回时复原首条和滚动高度', async ({ page, apiMock }) => {
    const size = route === 'exercise' ? 20 : 30;
    const pages = route === 'exercise' ? 5 : 4;
    const items = Array.from({ length: size * pages }, (_, index) => ({ id: String(index + 1), ...entry(index + 1) }));
    const calls = [];
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-records'));
    const routes = {
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      ['GET /api' + path]: request => {
        const params = new URL(request.url()).searchParams;
        expect(Number(params.get('pageSize'))).toBe(size);
        const number = Number(params.get('page'));
        calls.push(number);
        return ok({ items: items.slice((number - 1) * size, number * size), total: items.length });
      },
    };
    if (route === 'activity') routes['GET /api/sysDictType/getByDictType'] = ok({ dictDetailList: [{ value: '1', label: '演出' }] });
    if (route === 'exercise') {
      routes['GET /api/exerciseRecord/types'] = ok(exerciseDirectory([{ id: '81', dictLabel: '跑步', icon: 'mdi:run', isEnabled: 1 }]));
      routes['GET /api/exerciseRecord/statistics/summary'] = ok(items.map(({ exerciseDate, exerciseTypeId, exerciseCount }) =>
        ({ exerciseDate, exerciseTypeId, exerciseCount, recordCount: 1 })));
    }
    apiMock(routes);
    await page.goto('/#/pages/records/' + route);
    const view = page.locator('.mobile-page-scroll');
    const scroll = view.locator('.uni-scroll-view[style]').first();
    const height = () => scroll.evaluate(el => el.scrollHeight);
    const row = number => view.getByText(label + number, { exact: true });
    await expect(row(1)).toBeVisible();
    await view.hover();
    for (let number = 2; number <= pages; number++) {
      const previous = await height();
      await page.mouse.wheel(0, 80000);
      await expect.poll(height).toBeGreaterThan(previous);
    }
    await page.mouse.wheel(0, 80000);
    await expect(row(items.length)).toBeInViewport();
    await expect(row(1)).toHaveCount(0);
    const endHeight = await height();
    await page.mouse.wheel(0, -80000);
    await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(0);
    // 运动记录排在月历和统计图之后，回到页顶时尚未进入渲染范围。
    if (route === 'exercise') {
      const select = view.getByRole('button', { name: '批量选择', exact: true });
      await select.scrollIntoViewIfNeeded();
      await expect(row(1)).toBeInViewport();
      await select.click();
      const option = index => view.getByRole('checkbox', { name: '选择记录：跑步 ' + items[index].exerciseDate });
      await option(0).click();
      await page.mouse.wheel(0, 80000);
      await expect(option(items.length - 1)).toBeInViewport();
      await option(items.length - 1).click();
      const cancel = view.getByRole('button', { name: '退出批量选择' });
      await cancel.scrollIntoViewIfNeeded();
      await expect(option(0)).toHaveAttribute('aria-checked', 'true');
      await expect(view.getByRole('button', { name: '删除所选 2 条记录' })).toBeVisible();
      await cancel.click();
    }
    await expect(row(1)).toBeInViewport();
    await expect(row(items.length)).toHaveCount(0);
    await expect.poll(height).toBe(endHeight);
    expect(calls).toEqual(Array.from({ length: pages }, (_, index) => index + 1));
  });
}
