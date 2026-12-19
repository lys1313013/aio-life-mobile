const { test, expect } = require('./support/test');
const spacing = require('../../src/styles/spacing.json');
const ok = data => ({ json: { code: 0, message: null, data } });
const rows = [
  ['星云 Pro', 'AI'], ['蓝鲸云盘', 'cloud'], ['森林课堂', 'study'], ['晨间咖啡', 'lifestyle'],
  ['模拟家庭影音会员年度套餐（多设备共享超长名称）', 'video'], ['星河音乐', 'music'], ['城市书房', 'reading'],
].map(([name, category], index) => ({
  id: String(index + 1), name, category, isPinned: 1, status: 'active', autoRenew: index % 4 === 0 ? 1 : 0,
  expiryDate: '2027-0' + (index + 1) + '-15',
}));

test.use({ hasTouch: true });
async function setup(page, apiMock, withGoals = false) {
  await page.clock.install({ time: new Date('2026-12-16T04:00:00Z') });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-layout-fixture'));
  const state = { count: rows.length, fail: false, pending: Promise.withResolvers(), reads: 0 };
  const cards = [{ cardKey: 'section.membership', title: '会员', group: 'section', isEnabled: 1, sortOrder: 0 }];
  if (withGoals) cards.push({ cardKey: 'section.goal', title: '目标', group: 'section', isEnabled: 1, sortOrder: 1 });
  apiMock({
    'GET /api/user/info': ok({ id: 'member-layout', nickname: '模拟用户' }),
    'GET /api/menu/all': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: { 'section.membership': { icon: 'lucide:crown', iconColor: '#8b72c4' } } }),
    'GET /api/message/unread-count': ok(0),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/home/cards': ok(cards),
    'GET /api/quick-nav/candidates': ok([{ path: '/membership' }, { path: '/task-center/goal' }]),
    'GET /api/dashboard/tasks': ok([]),
    'GET /api/goals': ok([1, 2, 3].map(i => ({ id: String(i), title: '模拟目标 ' + i, isPinned: 1, type: 1, status: 'in_progress' }))),
    'GET /api/membership/list': async () => {
      state.reads++;
      await state.pending.promise;
      return state.fail ? { json: { code: 1, message: '模拟刷新失败', data: null } } : ok(rows.slice(0, state.count));
    },
    'GET /api/membership/providers': ok([]),
    'GET /api/membership/7': ok({ ...rows[6], provider: '模拟书房', startDate: '2026-01-01', billingCycle: 'month', monthlyAmount: 20, price: 20 }),
  });
  return state;
}

async function swipeUp(page, target) {
  const box = await target.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.92;
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x, y: y - box.height * 0.88 * i / 6 }],
      });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页会员首屏四行，竖滑和刷新保持卡片高度 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page, apiMock);
    const card = page.getByLabel('会员首页卡片', { exact: true });
    const list = card.locator('.business-scroll');
    const top = card.locator('.member-fade-top'), bottom = card.locator('.member-fade-bottom');
    const last = card.getByRole('button', { name: '编辑城市书房' });
    const refresh = card.getByRole('button', { name: '刷新会员', exact: true });
    const shot = name => card.screenshot({ path: info.outputPath(name + '.png') });
    try {
      await page.goto('/#/pages/home/index');
      await expect(card.locator('.business-skeleton')).toHaveCount(4);
      const initial = await card.boundingBox();
      await shot('loading');
      state.pending.resolve();
      await expect(card.locator('.business-row')).toHaveCount(rows.length);
      await expect(card.locator('.member-dots, uni-swiper')).toHaveCount(0);
      await expect(top).toHaveCount(0);
      await expect(bottom).toBeVisible();
      await expect(last).not.toBeInViewport();
      expect(await card.boundingBox()).toEqual(initial);
      const viewport = await list.boundingBox();
      const boxes = await card.locator('.business-row').evaluateAll(items => items.map(el => el.getBoundingClientRect().toJSON()));
      const titleCenter = initial.y + spacing.hairline + spacing.compactRowMin / 2;
      expect(boxes[0].top).toBeCloseTo(titleCenter + spacing.controlMin / 2, 0);
      for (const selector of ['.heading-text', '.action-plus']) {
        const content = await card.locator(selector).boundingBox();
        expect(content.y + content.height / 2).toBeCloseTo(titleCenter, 0);
      }
      expect(boxes[3].bottom).toBeCloseTo(viewport.y + viewport.height, 0);
      expect(boxes[0].height).toBeGreaterThanOrEqual(spacing.controlMin);
      const buttons = ['查看全部会员', '新增会员'].map(name => card.getByRole('button', { name, exact: true }));
      const targets = await Promise.all(buttons.map(button => button.boundingBox()));
      for (const button of targets) {
        expect(button.height).toBeGreaterThanOrEqual(spacing.controlMin);
        expect(button.width).toBeGreaterThanOrEqual(spacing.controlMin);
        expect(button.y + button.height).toBeLessThanOrEqual(boxes[0].top);
      }
      for (const button of buttons) {
        const edgesReachable = await button.evaluate(el => {
          const { x, y, width, bottom } = el.getBoundingClientRect();
          return [y + 0.5, bottom - 0.5].every(py => el.contains(document.elementFromPoint(x + width / 2, py)));
        });
        expect(edgesReachable).toBe(true);
      }
      await shot('first');
      await page.mouse.move(viewport.x + viewport.width / 2, viewport.y + viewport.height / 2);
      await page.mouse.wheel(0, Math.round(boxes[0].height * 1.5));
      await expect(top).toBeVisible();
      await expect(bottom).toBeVisible();
      await shot('middle');
      await page.mouse.wheel(0, viewport.height * 2);
      await expect(bottom).toHaveCount(0);
      await expect(top).toBeVisible();
      await expect(last).toBeInViewport({ ratio: 0.99 });
      expect(await card.boundingBox()).toEqual(initial);
      expect(await Promise.all(buttons.map(button => button.boundingBox()))).toEqual(targets);
      await shot('bottom');
      expect(state.reads).toBe(1);
      await expect(page).toHaveURL(/#\/pages\/home\/index$/);

      state.pending = Promise.withResolvers();
      await refresh.click();
      await expect(card.getByRole('status', { name: '正在加载会员' })).toBeVisible();
      await expect(last).toBeInViewport({ ratio: 0.99 });
      expect(await card.boundingBox()).toEqual(initial);
      await shot('refresh');
      state.fail = true;
      state.pending.resolve();
      const retry = card.getByRole('button', { name: '重试会员：模拟刷新失败' });
      await expect(retry).toBeVisible();
      await shot('failed');
      state.fail = false;
      await retry.click();
      await expect(retry).toHaveCount(0);
      await expect(last).toBeInViewport({ ratio: 0.99 });
      state.count = 4;
      await refresh.click();
      await expect(card.locator('.business-row')).toHaveCount(4);
      await expect(card.locator('.member-fade')).toHaveCount(0);
      expect(await card.boundingBox()).toEqual(initial);
      await shot('four');
      state.count = 1;
      await refresh.click();
      await expect(card.locator('.business-row')).toHaveCount(1);
      await expect(card.locator('.member-fade')).toHaveCount(0);
      await shot('single');
      state.count = 0;
      await refresh.click();
      await expect(card).toHaveCount(0);
    } finally { state.pending.resolve(); }
  });
}

for (const count of [4, rows.length]) {
  test(`会员列表有 ${count} 条时在底部继续上滑可滚动首页`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 410 });
    const state = await setup(page, apiMock, true);
    state.count = count;
    state.pending.resolve();
    await page.goto('/#/pages/home/index');
    const card = page.getByLabel('会员首页卡片', { exact: true });
    const list = card.locator('.business-scroll');
    const lastGoal = page.getByText('模拟目标 3', { exact: true });
    await expect(lastGoal).toBeVisible();
    await expect(list.locator('.business-row')).toHaveCount(count);
    const start = (await card.boundingBox()).y;
    if (count > 4) {
      await swipeUp(page, list);
      await expect(card.locator('.member-fade-top')).toBeVisible();
      await expect(card.locator('.member-fade-bottom')).toHaveCount(0);
      await expect(card.getByRole('button', { name: '编辑城市书房' })).toBeInViewport({ ratio: 0.99 });
      expect((await card.boundingBox()).y).toEqual(start);
    }
    await expect(lastGoal).not.toBeInViewport();
    await swipeUp(page, list);
    await expect.poll(async () => (await card.boundingBox()).y).toBeLessThan(start - 40);
    await expect(lastGoal).toBeInViewport({ ratio: 0.99 });
    expect(state.reads).toBe(1);
    await expect(page).toHaveURL(/#\/pages\/home\/index$/);
  });
}

test('会员列表上滑后可点开末条编辑', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 410 });
  const state = await setup(page, apiMock);
  state.pending.resolve();
  await page.goto('/#/pages/home/index');
  const card = page.getByLabel('会员首页卡片', { exact: true });
  const last = card.getByRole('button', { name: '编辑城市书房' });
  await expect(card.locator('.member-fade-bottom')).toBeVisible();
  await swipeUp(page, card.locator('.business-scroll'));
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await last.tap();
  await expect(page).toHaveURL(/member\/edit\?id=7$/);
});
