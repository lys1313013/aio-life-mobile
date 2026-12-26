const { test, expect } = require('./support/test');
const { deviceStatistics } = require('./support/device-statistics');

const ok = data => ({ json: { code: 0, message: null, data } });
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}

const cases = [
  {
    title: '设备',
    route: '/#/pages/goods/devices',
    endpoint: '/api/device/query',
    activeClass: '.device-page-active',
    rowClass: '.goods-card',
    search: '搜索设备',
    row: (number, target) => ({
      id: String(number), type: target ? '82' : '81', status: '1',
      name: '模拟设备 ' + number, spec: target ? '仅后页命中' : '配置', purchasePrice: 10,
    }),
    fixtures: rows => ({
      'GET /api/device/statistics': request => {
        const term = new URL(request.url()).searchParams.get('keyword') || '';
        return ok(deviceStatistics(rows, term));
      },
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '81', dictLabel: '电脑' }, { id: '82', dictLabel: '手机' }] }),
      'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
    }),
  },
  {
    title: '视频',
    route: '/#/pages/records/video',
    endpoint: '/api/b-video/query',
    activeClass: '.video-page-active',
    rowClass: '.video-card',
    search: '搜索视频',
    row: (number, target) => ({
      id: String(number), title: '模拟视频 ' + number, status: 'in_progress',
      ownerName: target ? '仅后页命中' : '讲师', durationSeconds: 30, coverState: 'NONE',
    }),
    fixtures: rows => ({
      'GET /api/b-video/getStatusCount': ok({ in_progress: rows.length }),
      'GET /api/b-video/statistics': ok({ studiedSeconds: 0, unstudiedSeconds: 30 * rows.length }),
    }),
  },
];

for (const flow of cases) {
  test(`${flow.title}触底去重、保留失败页、末页停止并搜索后页内容`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'paged-lists-fixture'));
    const rows = Array.from({ length: 32 }, (_, index) => flow.row(index + 1, index === 31));
    const pending = gate();
    const queries = [];
    let failNext = true;
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      ...flow.fixtures(rows),
      ['GET ' + flow.endpoint]: async request => {
        const params = new URL(request.url()).searchParams;
        const number = Number(params.get('page'));
        const keyword = params.get('keyword') || '';
        queries.push({ number, keyword });
        expect(Number(params.get('pageSize'))).toBe(30);
        if (keyword) return ok({ items: [rows.at(-1)], total: 1 });
        if (number === 2 && failNext) {
          await pending.promise;
          return { json: { code: 1, message: '模拟第 2 页失败', data: null } };
        }
        // 在并发变化的分页中，第 30 条可能出现在相邻两页。
        return ok({ items: number === 1 ? rows.slice(0, 30) : rows.slice(29), total: rows.length });
      },
    });

    const active = page.locator(flow.activeClass);
    const cards = active.locator(flow.rowClass);
    const scroll = page.locator('.category-pager-scroll:has(' + flow.activeClass + ') .uni-scroll-view').last();
    const scrollTop = () => scroll.evaluate(el => el.scrollTop);

    async function scrollToBottom() {
      await scroll.hover();
      await page.mouse.wheel(0, 60_000);
      await expect.poll(() => scroll.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(5);
    }
    async function leaveBottom() {
      await scroll.hover();
      const previous = await scrollTop();
      await page.mouse.wheel(0, -500);
      await expect.poll(scrollTop).toBeLessThan(previous - 250);
    }
    try {
      await page.goto(flow.route);
      await expect(cards).toHaveCount(30);
      await expect(cards.first()).toBeVisible();
      expect(queries.map(query => query.number)).toEqual([1]);
      if (flow.title === '设备') {
        await expect(active.locator('.metrics')).toContainText('320.00');
        await expect(page.getByRole('button', { name: '手机', exact: true })).toBeVisible();
      }
      // 首次触底后会插入加载状态，滚动位置与新增的尾部会相差该状态高度。
      await scroll.hover();
      await page.mouse.wheel(0, 60_000);
      await expect.poll(scrollTop).toBeGreaterThan(0);
      await expect.poll(() => queries.map(query => query.number)).toEqual([1, 2]);
      await expect(active.getByRole('status', { name: '正在加载更多', exact: true })).toBeVisible();
      await leaveBottom();
      await scrollToBottom();
      expect(queries.map(query => query.number)).toEqual([1, 2]);
      pending.release();
      await expect(active.getByText('模拟第 2 页失败', { exact: true })).toBeVisible();
      await expect(cards).toHaveCount(30);
      await leaveBottom();
      await scrollToBottom();
      expect(queries.map(query => query.number)).toEqual([1, 2]);
      failNext = false;
      await active.getByRole('button', { name: '重试加载', exact: true }).click();
      await expect(cards).toHaveCount(32);
      await expect(active.getByRole('button', { name: '重试加载', exact: true })).toHaveCount(0);
      await leaveBottom();
      await scrollToBottom();
      expect(queries.map(query => query.number)).toEqual([1, 2, 2]);

      await page.reload();
      await expect(cards).toHaveCount(30);
      expect(queries.map(query => query.number)).toEqual([1, 2, 2, 1]);
      await page.getByRole('button', { name: '展开搜索', exact: true }).click();
      await page.locator('[aria-label="' + flow.search + '"] input').fill('仅后页命中');
      await expect(cards).toHaveCount(1);
      await expect(cards.first()).toContainText('32');
      expect(queries.at(-1)).toEqual({ number: 1, keyword: '仅后页命中' });
    } finally { pending.release(); }
  });
}

test('视频连续追加后回收远处卡片，返回顶部恢复原内容且不重复分页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'video-list-fixture'));
  const flow = cases.find(item => item.title === '视频');
  const rows = Array.from({ length: 90 }, (_, i) => flow.row(i + 1, false));
  const queries = [];
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    ...flow.fixtures(rows),
    'GET /api/b-video/query': request => {
      const params = new URL(request.url()).searchParams;
      const number = Number(params.get('page')), size = Number(params.get('pageSize'));
      queries.push(number);
      return ok({ items: rows.slice((number - 1) * size, number * size), total: rows.length });
    },
  });
  await page.goto(flow.route);
  const active = page.locator(flow.activeClass);
  const scroll = page.locator('.category-pager-scroll:has(.video-page-active) .uni-scroll-view').last();
  const first = active.getByText('模拟视频 1', { exact: true });
  const last = active.getByText('模拟视频 90', { exact: true });
  await expect(first).toBeInViewport();
  const height = () => scroll.evaluate(element => element.scrollHeight);
  for (const number of [2, 3]) {
    const previous = await height();
    await scroll.hover();
    await page.mouse.wheel(0, 60_000);
    await expect.poll(() => queries.at(-1)).toBe(number);
    await expect.poll(height).toBeGreaterThan(previous + 500);
  }
  await page.mouse.wheel(0, 60_000);
  await expect(last).toBeInViewport();
  await expect(first).toHaveCount(0);
  const total = await height();
  await page.mouse.wheel(0, -60_000);
  await expect(first).toBeInViewport();
  await expect(last).toHaveCount(0);
  expect(Math.abs(await height() - total)).toBeLessThan(2);
  expect(queries).toEqual([1, 2, 3]);
});
