const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');
const { pullDown } = require('./gestures');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./support/test');

test.use({ hasTouch: true });
const records = [
  { id: '9223372036854775801', name: '模拟 ChatGPT', category: 'AI', providerIconKey: 'chatgpt', status: 'active', remainingDays: 30 },
  { id: '9223372036854775802', name: '模拟迅雷', category: 'video', providerIconKey: 'xunlei', status: 'expiring', remainingDays: 3 },
  { id: '9223372036854775803', name: '模拟网易云音乐', category: 'music', providerIconKey: 'netease_music', status: 'active', remainingDays: 100 },
  { id: '9223372036854775804', name: '模拟京东 Plus', category: 'shopping', providerIconKey: 'jd', status: 'active', remainingDays: 180 },
  { id: '9223372036854775805', name: '模拟 Kimi', category: 'AI', providerIconKey: 'kimi', status: 'expired', remainingDays: -30 },
  { id: '9223372036854775806', name: '模拟爱奇艺', category: 'video', providerIconKey: 'iqiyi', status: 'expired', remainingDays: -20 },
  { id: '9223372036854775807', name: '模拟学习会员', category: 'study', status: 'expired', remainingDays: -10 },
].map((row, index) => ({
  ...row, remainingDays: String(row.remainingDays), isPinned: 0, provider: row.name, startDate: '2026-10-01',
  expiryDate: new Date(Date.UTC(2026, 11, 20 + row.remainingDays)).toISOString().slice(0, 10),
  price: 30, monthlyAmount: 30, billingCycle: 'month', autoRenew: index === 0 ? 1 : 0,
  color: ['#13c2c2', '#1677ff', '#f5222d', '#eb2f96', '#722ed1', '#52c41a', '#faad14'][index],
}));
records[0].price = 1140;
records[0].monthlyAmount = 1150;
records[6].name = '模拟学习会员：很长的订阅名称用于检查卡片高度一致';
records[6].provider = '模拟很长的平台名称用于检查副标题截断与对齐';

async function prepare(page, onLoading, { menuAfterStats = false, pinned = [] } = {}) {
  let release;
  const gate = onLoading ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
  const state = { members: records.map(row => ({ ...row })), reads: 0, fail: false, writes: [] };
  for (const index of pinned) state.members[index].isPinned = 1;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'membership-filter-fixture'));
  const fulfill = (route, data) => route.fulfill({ json: { code: 0, data } });
  await page.route('**/api/auth/secondary-lock/menus', route => fulfill(route, []));
  const initialStats = menuAfterStats && page.waitForResponse('**/api/membership/stats');
  await page.route('**/api/menu/visuals?client=mobile', async route => {
    if (initialStats) await (await initialStats).finished();
    await fulfill(route, { menus: [], cards: {}, bindingRequiredPaths: [] });
  });
  await page.route('**/api/quick-nav/candidates?client=mobile', route => fulfill(route, [{ menuId: 'member', path: '/membership', title: '订阅' }]));
  await page.route('**/api/menu/preferences?client=mobile', route => fulfill(route, { menus: [{ id: 'member', title: '订阅', children: [] }], hiddenMenuIds: [] }));
  await page.route('**/api/membership/list', async route => {
    state.reads++;
    await gate;
    return state.fail ? route.fulfill({ json: { code: 1, message: '模拟会员加载失败' } }) : fulfill(route, state.members);
  });
  await page.route('**/api/membership/stats', async route => {
    await gate;
    return fulfill(route, { activeCount: 3, expiringCount: 1, expiredCount: 3, expiringThisMonthCount: 1, monthlyAmount: 1240 });
  });
  await page.route('**/api/membership/providers', route => fulfill(route, []));
  await page.route('**/api/membership/provider-icons/*', route => {
    const url = new URL(route.request().url());
    const key = url.pathname.split('/').at(-1);
    const suffix = url.searchParams.get('dark') === 'true' && ['chatgpt', 'kimi'].includes(key) ? '_dark' : '';
    const icon = path.resolve(__dirname, '../../../aio-life-server/src/main/resources/static/membership-icons', key + suffix + '.png');
    return fs.existsSync(icon) ? route.fulfill({ path: icon, contentType: 'image/png' }) : route.fulfill({ status: 404 });
  });
  await page.route('**/api/membership', route => {
    const body = route.request().postDataJSON();
    state.writes.push(body);
    const saved = { ...state.members.find(row => row.id === body.id), ...body, status: 'expired', remainingDays: '-1' };
    state.members = state.members.map(row => row.id === saved.id ? saved : row);
    return fulfill(route, saved);
  });
  await page.goto('/#/pages/member/index');
  if (onLoading) {
    try { await onLoading(); } finally { release(); }
  }
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(4);
  return state;
}

async function waitForMemberPager(page) {
  await expect.poll(async () => {
    const active = await page.locator('.category-pager-active').boundingBox();
    const pager = await page.locator('.category-pager').boundingBox();
    return Math.abs(active.x - pager.x);
  }).toBeLessThan(1);
}

async function touchSwipe(page, target, dx, dy = 0, { cancel = false, onDrag } = {}) {
  await waitForMotion(page);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  const viewport = page.viewportSize();
  const x = dx < 0 ? Math.min(box.x + box.width - 18, viewport.width - 24) : Math.max(box.x + 18, 24);
  const y = box.y + Math.min(box.height / 2, 60);
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 6; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6 }] });
    }
    if (onDrag) await onDrag();
    await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
    await expect(page.locator('.category-glass-lens.category-indicator-tracking')).toHaveCount(0);
  } finally { await client.detach(); }
}
const categories = page => page.getByRole('group', { name: '会员分类', exact: true });
const tabs = page => categories(page).getByRole('button');
const lens = page => categories(page).locator('.category-glass-overlay .category-glass-lens');
const expiredSwitch = page => page.getByRole('switch', { name: '包含过期', exact: true });
const summary = page => page.locator('.member-page-active .member-summary');
const statusTags = page => page.locator('.member-page-active .status-tag');
const names = page => tabs(page).evaluateAll(buttons => buttons.map(button =>
  [button.getAttribute('aria-label'), button.querySelector('.category-tab-count').textContent.trim()].join(' ')));

test('订阅分类真实横滑、首尾停止与编辑防误触', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await prepare(page);
  const surface = page.locator('.category-pager');
  await expect(expiredSwitch(page)).toHaveAttribute('aria-checked', 'false');
  expect(await names(page)).toEqual(['全部 4', 'AI 1', '视频 1', '音乐 1', '购物 1']);
  // 超过半页的有效横滑不依赖快速手势惯性，避免繁忙机器上的事件延迟改变结果。
  await waitForMemberPager(page);
  const start = await stableBox(lens(page));
  const summaryStart = await stableBox(summary(page));
  const next = await tabs(page).nth(1).boundingBox();
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1240.00', '1']);
  await expect(statusTags(page)).toHaveText(['生效中 3', '即将到期 1']);
  await touchSwipe(page, page.locator('.member-page-active .member-card').first(), -240, 0, {
    onDrag: async () => {
      const current = await stableBox(lens(page));
      expect(current.x).toBeGreaterThan(start.x);
      expect(current.x).toBeLessThan(next.x + spacing.detail);
      const moving = await stableBox(summary(page));
      expect(moving.x).toBeLessThan(summaryStart.x);
      expect((await stableBox(statusTags(page).first())).x).toBeCloseTo(moving.x, 0);
      expect((await stableBox(page.locator('.member-page-active .member-card').first())).x).toBeCloseTo(moving.x, 0);
      await page.screenshot({ path: 'artifacts/member-filters/summary-swipe.png' });
      await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true');
    },
  });
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await lens(page).boundingBox()).x).toBeCloseTo(next.x + spacing.detail, 0);
  await expect(page.getByRole('button', { name: '编辑订阅：模拟 ChatGPT', exact: true })).toBeVisible();
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1150.00', '0']);
  await expect(statusTags(page)).toHaveText(['生效中 1', '即将到期 0']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const reads = state.reads;
  await waitForMemberPager(page);
  await touchSwipe(page, surface, 25);
  await waitForMemberPager(page);
  await touchSwipe(page, surface, 5, -60);
  await waitForMemberPager(page);
  await touchSwipe(page, surface, -240, 0, { cancel: true });
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await waitForMemberPager(page);
  await touchSwipe(page, surface, -240);
  await expect(tabs(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '编辑订阅：模拟迅雷', exact: true })).toBeVisible();
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥30.00', '1']);
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 1']);
  await waitForMemberPager(page);
  await touchSwipe(page, surface, 240);
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  expect(state.reads).toBe(reads);
  await page.locator('.member-page-active .member-card').click();
  const dialog = page.getByRole('region', { name: '编辑订阅', exact: true });
  await expect(dialog).toBeVisible();
  await touchSwipe(page, dialog, -240);
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await tabs(page).first().click();
  await waitForMemberPager(page);
  await touchSwipe(page, surface, 240);
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true');
  await tabs(page).nth(3).click();
  await waitForMemberPager(page);
  await touchSwipe(page, surface, -240);
  await expect(tabs(page).last()).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => {
    const selected = await tabs(page).last().boundingBox();
    const bar = await page.locator('.pager-tabs .horizontal-native').boundingBox();
    return selected.x >= bar.x - 1 && selected.x + selected.width <= bar.x + bar.width + 1;
  }).toBe(true);
  await waitForMemberPager(page);
  await touchSwipe(page, surface, -240);
  await expect(tabs(page).last()).toHaveAttribute('aria-pressed', 'true');
});

test('下拉刷新单一提示、包含过期与分类联动、保存后退回全部、空态和失败重试', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await prepare(page, undefined, { menuAfterStats: true });
  await expect(page.locator('.member-page-active .metric-number')).toHaveText(['¥1240.00', '1']);
  // 挂起两个接口，在同一刷新帧检查原生提示和保留的页面内容。
  let refreshGate = Promise.withResolvers();
  await page.route('**/api/membership/{list,stats}', async route => {
    await refreshGate.promise;
    await route.fallback();
  });
  const spinner = page.locator('.uni-scroll-view-refresh__spinner');
  try {
    await pullDown(page, '.category-pager-scroll:has(.category-pager-active)');
    await expect(page.locator('.member-page-active .member-stats')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.member-page-active .member-list')).toHaveAttribute('aria-busy', 'true');
    await expect(spinner).toHaveCount(1);
    await expect(spinner).toBeVisible();
    await expect(page.locator('.member-page .loading-spinner')).toHaveCount(0);
    await expect(page.locator('.member-page-active .member-card')).toHaveCount(4);
    await expect(page.locator('.member-page-active .metric-number')).toHaveText(['¥1240.00', '1']);
    await page.screenshot({ path: 'artifacts/member-filters/pull-refresh.png' });
  } finally { refreshGate.resolve(); }
  await expect(spinner).toHaveCount(0);
  await expiredSwitch(page).click();
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(7);
  expect(await names(page)).toEqual(['全部 7', 'AI 2', '视频 2', '音乐 1', '购物 1', '学习 1']);
  await tabs(page).last().click();
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(1);
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥0.00', '0']);
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 0']);
  await expiredSwitch(page).click();
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(4);
  await tabs(page).nth(1).click();
  await page.locator('.member-page-active .member-card').click();
  const pin = page.getByRole('switch', { name: '固定到首页' });
  await expect(pin).toHaveAttribute('aria-checked', 'false');
  await pin.click();
  refreshGate = Promise.withResolvers();
  try {
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('region', { name: '编辑订阅', exact: true })).toBeHidden();
    await waitForMotion(page);
    await expect(page.locator('.member-page-active .member-list')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.member-page-active .member-status')).toHaveText('生效中');
    await expect(page.locator('.member-page .loading-spinner')).toHaveCount(0);
    await page.screenshot({ path: 'artifacts/member-filters/return-refresh.png' });
  } finally { refreshGate.resolve(); }
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(3);
  expect(state.writes.at(-1).id).toBe(records[0].id);
  expect(state.writes.at(-1).isPinned).toBe(1);
  await expiredSwitch(page).click();
  await expect(page.locator('.member-page-active .member-title').first()).toHaveText(records[0].name);
  await tabs(page).nth(1).click();
  await expect(page.locator('.member-page-active .member-title')).toHaveText([records[0].name, records[4].name]);
  state.members = records.filter(row => row.status === 'expired');
  await page.reload();
  await expect(page.getByText('暂无生效中的会员', { exact: true })).toBeVisible();
  expect(await names(page)).toEqual(['全部 0']);
  await expiredSwitch(page).click();
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(3);
  state.members = [];
  await page.reload();
  await expect(page.getByText('暂无会员', { exact: true })).toBeVisible();
  await touchSwipe(page, page.locator('.category-pager'), -240);
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true');
  state.fail = true;
  await page.reload();
  await expect(page.getByText('模拟会员加载失败', { exact: true })).toBeVisible();
  state.fail = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByText('暂无会员', { exact: true })).toBeVisible();
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`订阅分类布局 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let skeleton;
    await prepare(page, async () => {
      await expect(page.locator('.member-page-active .skeleton-logo')).toHaveCount(4);
      await expect(summary(page).locator('.metric-skeleton')).toHaveCount(2);
      await expect(statusTags(page)).toHaveText(['生效中 —', '即将到期 —']);
      expect(await names(page)).toEqual(['全部 —']);
      skeleton = await page.locator('.member-page-active .member-card').evaluateAll(cards => cards.map(card => ({ height: card.getBoundingClientRect().height, top: card.getBoundingClientRect().top })));
      await page.screenshot({ path: `artifacts/member-filters/${width}-${theme}-loading.png`, fullPage: true });
    }, { pinned: [0, 1, 6] });
    const loaded = await page.locator('.member-page-active .member-card').evaluateAll(cards => cards.map(card => ({ height: card.getBoundingClientRect().height, top: card.getBoundingClientRect().top })));
    for (let i = 0; i < loaded.length; i++) {
      expect(Math.abs(loaded[i].height - skeleton[i].height)).toBeLessThan(1);
      expect(Math.abs(loaded[i].top - skeleton[i].top)).toBeLessThan(1);
    }
    for (const included of [false, true]) {
      if (included) await expiredSwitch(page).click();
      await expect(page.locator('.member-page-active .member-card')).toHaveCount(included ? 7 : 4);
      const pinnedCards = page.locator('.member-page-active .member-card').filter({ has: page.getByRole('img', { name: '已固定到首页' }) });
      await expect(pinnedCards).toHaveCount(included ? 3 : 2);
      for (const card of await pinnedCards.all()) {
        const pin = await card.getByRole('img', { name: '已固定到首页' }).boundingBox();
        const heading = await card.locator('.card-heading').boundingBox();
        const status = await card.locator('.member-status').boundingBox();
        expect(pin.x + pin.width).toBeCloseTo(heading.x + heading.width, 0);
        expect(pin.y - heading.y).toBeCloseTo(spacing.detail, 0);
        expect(pin.x - status.x - status.width).toBeGreaterThanOrEqual(spacing.detail);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
      const switchBox = await expiredSwitch(page).boundingBox();
      const summaryBox = await stableBox(summary(page));
      await expect(summary(page).locator('.metric-label')).toHaveText(['当前月均', '本月到期']);
      await expect(statusTags(page)).toHaveText(['生效中 3', '即将到期 1']);
      const metrics = await summary(page).locator('.metric-card').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      expect(metrics).toHaveLength(2);
      expect(metrics[0].width).toBeCloseTo(metrics[1].width, 0);
      expect(metrics[1].x - metrics[0].right).toBeCloseTo(spacing.section, 0);
      expect(metrics[0].y).toBeCloseTo(metrics[1].y, 0);
      const firstTab = await stableBox(tabs(page).first());
      const selected = await stableBox(lens(page));
      await expect(page.locator('.pager-tabs .category-glass-frame')).toHaveCount(0);
      expect(firstTab.height).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(firstTab.x).toBeCloseTo(summaryBox.x, 0);
      expect(summaryBox.y).toBeGreaterThanOrEqual(firstTab.y + firstTab.height);
      expect(selected.x).toBeCloseTo(firstTab.x + spacing.detail, 0);
      expect(selected.height).toBe(spacing.compactRowMin - spacing.detail);
      expect(switchBox.height).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(switchBox.y).toBeGreaterThanOrEqual(summaryBox.y + summaryBox.height);
      const lastTag = await stableBox(statusTags(page).last());
      expect(lastTag.y + lastTag.height / 2).toBeCloseTo(switchBox.y + switchBox.height / 2, 0);
      expect(lastTag.x + lastTag.width).toBeLessThan(switchBox.x);
      expect(Math.abs(switchBox.x + switchBox.width - summaryBox.x - summaryBox.width)).toBeLessThan(1);
      expect(switchBox.x + switchBox.width).toBeLessThanOrEqual(width);
      const cards = await page.locator('.member-page-active .member-card').evaluateAll(nodes => nodes.map(card => {
        const box = card.getBoundingClientRect();
        const title = card.querySelector('.member-title');
        const monthly = card.querySelector('.monthly-price');
        return { x: box.x, y: box.y, width: box.width, height: box.height,
          titleSize: parseFloat(getComputedStyle(title).fontSize), monthlySize: parseFloat(getComputedStyle(monthly).fontSize),
          logos: card.querySelectorAll('.membership-logo').length,
          overflow: card.scrollWidth > card.clientWidth,
          expiry: card.querySelector('.expiry-row').getBoundingClientRect().y - box.y,
          price: card.querySelector('.member-price').getBoundingClientRect().y - box.y };
      }));
      for (const card of cards) {
        expect(card.logos).toBe(1);
        expect(card.overflow).toBe(false);
        expect(card.monthlySize).toBeLessThan(card.titleSize);
        expect(Math.abs(card.height - cards[0].height)).toBeLessThan(1);
        expect(Math.abs(card.width - cards[0].width)).toBeLessThan(1);
        expect(Math.abs(card.expiry - cards[0].expiry)).toBeLessThan(1);
        expect(Math.abs(card.price - cards[0].price)).toBeLessThan(1);
      }
      if (width < 700) expect(cards[1].y).toBeGreaterThan(cards[0].y);
      else {
        expect(cards[1].y).toBe(cards[0].y);
        expect(cards[1].x).toBeGreaterThan(cards[0].x);
        expect(cards[2].y).toBeGreaterThan(cards[0].y);
      }
      await expect(page.locator('.member-page-active').getByText('自动续费', { exact: true })).toBeVisible();
      await expect(page.locator('.member-page-active .monthly-price').filter({ hasText: '1150.00' })).toHaveCount(1);
      await page.screenshot({ path: `artifacts/member-filters/${width}-${theme}-${included ? 'included' : 'active'}.png`, fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}

async function openManyMembers(page, apiMock, width, height) {
  const members = Array.from({ length: 76 }, (_, i) => ({
    ...records[i % 4], id: String(i + 1), name: '模拟订阅' + i, providerIconKey: null,
  }));
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': ok(members),
    'GET /api/membership/stats': ok({ activeCount: 57, expiringCount: 19, expiredCount: 0, expiringThisMonthCount: 19, monthlyAmount: 23560 }),
  });
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-batch-fixture'));
  await page.goto('/#/pages/member/index');
}

test('订阅统计局部重试不重载列表，迟到的全部统计不覆盖分类的完整合计', async ({ page, apiMock }) => {
  const rows = Array.from({ length: 22 }, (_, i) => ({
    ...records[i === 21 ? 1 : 0], id: String(i + 1), name: '模拟订阅' + i, providerIconKey: null, monthlyAmount: 10.01,
  }));
  const ok = data => ({ json: { code: 0, message: null, data } });
  const retry = Promise.withResolvers();
  let listReads = 0, statsReads = 0;
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': () => { listReads++; return ok(rows); },
    'GET /api/membership/stats': async () => {
      if (++statsReads === 1) return { json: { code: 1, message: '模拟订阅统计失败', data: null } };
      await retry.promise;
      return ok({ activeCount: 21, expiringCount: 1, expiredCount: 0, expiringThisMonthCount: 1, monthlyAmount: 220.22 });
    },
  });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-stats-fixture'));
  const cards = page.locator('.member-page-active .member-card');
  const metrics = summary(page).locator('.metric-number');
  try {
    await page.goto('/#/pages/member/index');
    const error = page.getByRole('alert');
    await expect(error).toContainText('模拟订阅统计失败');
    await expect(cards).toHaveCount(20);
    await error.getByRole('button', { name: '重试', exact: true }).click();
    await expect(summary(page).locator('.metric-skeleton')).toHaveCount(2);
    await tabs(page).nth(1).click();
    await expect(metrics).toHaveText(['¥210.21', '0']);
    await expect(statusTags(page)).toHaveText(['生效中 21', '即将到期 0']);
    await expect(cards).toHaveCount(20);
    await waitForMemberPager(page);
    await page.screenshot({ path: 'artifacts/member-filters/320-category.png' });
  } finally { retry.resolve(); }
  await expect(page.locator('.member-stats').getByText('¥220.22', { exact: true })).toHaveCount(1);
  await expect(metrics).toHaveText(['¥210.21', '0']);
  await tabs(page).first().click();
  await expect(metrics).toHaveText(['¥220.22', '1']);
  await expect(statusTags(page)).toHaveText(['生效中 21', '即将到期 1']);
  expect([listReads, statsReads]).toEqual([1, 2]);
});

test('双列首批不足一屏时自动补齐，窗口缩小后仍可触底', async ({ page, apiMock }) => {
  await openManyMembers(page, apiMock, 390, 2160);
  const scroll = page.locator('.category-pager-scroll:has(.category-pager-active)');
  const cards = scroll.locator('.member-card');
  await expect(cards).toHaveCount(20);
  await page.setViewportSize({ width: 1440, height: 2160 });
  await expect(cards).toHaveCount(40);
  await page.setViewportSize({ width: 768, height: 1024 });
  await waitForMemberPager(page);
  await scroll.hover();
  await page.mouse.wheel(0, 30000);
  await expect(cards).toHaveCount(60);
});

test('长订阅列表分批展开，跨分类返回保持展开数量和滚动位置', async ({ page, apiMock }) => {
  await openManyMembers(page, apiMock, 390, 844);
  const cards = page.locator('.member-page-active .member-card');
  const scroll = page.locator('.category-pager-scroll:has(.category-pager-active)');
  const top = () => scroll.locator('.uni-scroll-view[style]').evaluate(el => el.scrollTop);
  await expect(cards).toHaveCount(20);
  await expect(page.getByRole('button', { name: '全部', exact: true })).toContainText('76');
  await waitForMemberPager(page);
  await scroll.hover();
  await page.mouse.wheel(0, 30000);
  await expect(cards).toHaveCount(40);
  await page.mouse.wheel(0, 30000);
  await expect(cards).toHaveCount(60);
  const saved = await top();
  expect(saved).toBeGreaterThan(0);
  await expect(summary(page)).not.toBeInViewport();
  await expect(statusTags(page).first()).not.toBeInViewport();
  await expect(categories(page)).toBeInViewport();
  await page.getByRole('button', { name: '购物', exact: true }).click();
  await expect(cards).toHaveCount(19);
  await expect(page.locator('.category-pager-frame')).toHaveCount(5);
  await waitForMemberPager(page);
  await expect(summary(page)).toBeInViewport({ ratio: 1 });
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥570.00', '0']);
  await expect(statusTags(page)).toHaveText(['生效中 19', '即将到期 0']);
  await expect(page.locator('.category-pager-page:has(.member-card)')).toHaveCount(2);
  await page.getByRole('button', { name: '全部', exact: true }).click();
  await waitForMemberPager(page);
  await expect(cards).toHaveCount(60);
  expect(await top()).toBe(saved);
  await scroll.hover();
  await page.mouse.wheel(0, 30000);
  await expect(cards).toHaveCount(76);
});
