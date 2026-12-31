const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');
const themes = require('../../src/theme.json');
const { pullDown } = require('./gestures');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./support/test');

test.use({ hasTouch: true });
const records = [
  { id: '9223372036854775801', name: '模拟 ChatGPT', category: 'AI', providerIconKey: 'chatgpt', providerIconColor: '#000000', status: 'active', remainingDays: 30 },
  { id: '9223372036854775802', name: '模拟迅雷', category: 'video', providerIconKey: 'xunlei', providerIconColor: '#4086FF', status: 'expiring', remainingDays: 3 },
  { id: '9223372036854775803', name: '模拟网易云音乐', category: 'music', providerIconKey: 'netease_music', providerIconColor: '#FE2E0B', status: 'active', remainingDays: 100 },
  { id: '9223372036854775804', name: '模拟京东 Plus', category: 'shopping', providerIconKey: 'jd', providerIconColor: '#FF0804', status: 'active', remainingDays: 180 },
  { id: '9223372036854775805', name: '模拟 Kimi', category: 'AI', providerIconKey: 'kimi', providerIconColor: '#1783FF', status: 'expired', remainingDays: -30 },
  { id: '9223372036854775806', name: '模拟爱奇艺', category: 'video', providerIconKey: 'iqiyi', providerIconColor: '#18D675', status: 'expired', remainingDays: -20 },
  { id: '9223372036854775807', name: '模拟学习会员', category: 'study', providerIconKey: null, providerIconColor: null, status: 'expired', remainingDays: -10 },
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
  const fulfill = (route, data) => route.fulfill({ json: { code: 0, message: null, data } });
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
    return fulfill(route, { activeCount: 3, expiringCount: 1, renewingCount: 0, expiredCount: 3, expiringThisMonthCount: 1, renewingThisMonthCount: 0, monthlyAmount: 1240 });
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
const orderButton = page => page.getByRole('button', { name: '调整订阅顺序', exact: true });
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
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1240.00', '4']);
  await expect(statusTags(page)).toHaveText(['生效中 3', '即将到期 1', '即将续费 0']);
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
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1150.00', '1']);
  await expect(statusTags(page)).toHaveText(['生效中 1', '即将到期 0', '即将续费 0']);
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
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 1', '即将续费 0']);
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
  await expect(page.locator('.member-page-active .metric-number')).toHaveText(['¥1240.00', '4']);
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
    await expect(page.locator('.member-page-active .metric-number')).toHaveText(['¥1240.00', '4']);
    await page.screenshot({ path: 'artifacts/member-filters/pull-refresh.png' });
  } finally { refreshGate.resolve(); }
  await expect(spinner).toHaveCount(0);
  await expiredSwitch(page).click();
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(7);
  expect(await names(page)).toEqual(['全部 7', 'AI 2', '视频 2', '音乐 1', '购物 1', '学习 1']);
  await tabs(page).last().click();
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(1);
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥0.00', '1']);
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 0', '即将续费 0']);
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
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1240.00', '0']);
  await touchSwipe(page, page.locator('.category-pager'), -240);
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true');
  state.fail = true;
  await page.reload();
  await expect(page.getByText('模拟会员加载失败', { exact: true })).toBeVisible();
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1240.00', '—']);
  state.fail = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByText('暂无会员', { exact: true })).toBeVisible();
});

const rgb = hex => 'rgb(' + hex.slice(1).match(/../g).map(part => parseInt(part, 16)).join(', ') + ')';

async function expectReadableDates(cards, screenshot) {
  // 光晕叠在表面色上，取日期文字左边空隙的实际像素测对比度。
  const ratios = await cards.locator('.expiry-row .member-secondary').evaluateAll(async (labels, png) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const scale = image.width / innerWidth;
    const light = color => Array.from(color).slice(0, 3).map(value => value / 255)
      .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0.05);
    return labels.map(label => {
      const { x, y, height } = label.getBoundingClientRect();
      const bg = light(context.getImageData((x - 2) * scale, (y + height / 2) * scale, 1, 1).data);
      const fg = light(getComputedStyle(label).color.match(/[\d.]+/g));
      return Math.max(bg, fg) / Math.min(bg, fg);
    });
  }, screenshot.toString('base64'));
  expect(ratios).toHaveLength(4);
  for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
}

for (const width of [320, 360, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`订阅分类布局 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const palette = themes[theme];
    const root = page.locator('.mobile-page').filter({ has: page.locator('.member-page') });
    const activeCards = page.locator('.member-page-active .member-card');
    const firstCard = activeCards.first();
    const overview = summary(page);
    const checkOverview = async () => {
      await expect(overview).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(overview).toHaveCSS('background-image', 'none');
      const metrics = overview.locator('.metric-card');
      await expect(metrics).toHaveCount(2);
      for (const metric of await metrics.all()) {
        await expect(metric).toHaveCSS('background-color', rgb(palette.surfaceColor));
        await expect(metric).toHaveCSS('background-image', 'none');
      }
    };
    const layout = () => activeCards.evaluateAll(cards => cards.map(card => {
      const { x, y, width, height } = card.getBoundingClientRect();
      return { x, y, width, height };
    }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let skeleton;
    await prepare(page, async () => {
      await expect(page.getByRole('status', { name: '正在加载订阅', exact: true })).toBeVisible();
      await expect(overview.getByRole('status', { name: '正在加载数量', exact: true })).toBeVisible();
      await expect(root).toHaveCSS('background-color', rgb(palette.backgroundColor));
      await expect(root).toHaveCSS('background-image', 'none');
      await checkOverview();
      await expect(firstCard).toHaveCSS('background-color', rgb(palette.surfaceColor));
      await expect(firstCard.locator('.skeleton-logo')).toHaveCSS('background-color', rgb(palette.skeletonColor));
      await expect(page.locator('.member-page-active .skeleton-logo')).toHaveCount(4);
      await expect(summary(page).locator('.metric-skeleton')).toHaveCount(2);
      await expect(statusTags(page)).toHaveText(['生效中 –', '即将到期 –', '即将续费 –']);
      expect(await names(page)).toEqual(['全部 —']);
      await waitForMotion(page);
      skeleton = await layout();
      await page.screenshot({ path: `artifacts/member-filters/${width}-${theme}-loading.png`, fullPage: true });
    }, { pinned: [0, 1, 6] });
    await expect(firstCard.locator('.member-title')).toHaveCSS('color', rgb(palette.navigationColor));
    await expect(activeCards.locator('.member-identity')).toHaveText(records.slice(0, 4).map(row => row.name));
    await checkOverview();
    await waitForMotion(page);
    expect(await layout()).toEqual(skeleton);
    for (const included of [false, true]) {
      if (included) await expiredSwitch(page).click();
      await expect(activeCards).toHaveCount(included ? 7 : 4);
      if (included) await expect(activeCards.locator('.member-provider')).toHaveText([records[6].provider]);
      const pinnedCards = activeCards.filter({ has: page.getByRole('img', { name: '已固定到首页' }) });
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
      await expect(overview.locator('.metric-label')).toHaveText(['月均', '数量']);
      await expect(overview.locator('.metric-number')).toHaveText(['¥1240.00', included ? '7' : '4']);
      await expect(statusTags(page)).toHaveText(['生效中 3', '即将到期 1', '即将续费 0']);
      const [monthly, quantity] = await overview.locator('.metric-card').evaluateAll(cards => cards.map(card => ({
        ...card.getBoundingClientRect().toJSON(),
        number: card.querySelector('.metric-number').getBoundingClientRect().toJSON(),
      })));
      expect(monthly.x).toBeCloseTo(summaryBox.x, 0);
      expect(quantity.right).toBeCloseTo(summaryBox.x + summaryBox.width, 0);
      expect(quantity.x - monthly.right).toBeCloseTo(spacing.section, 0);
      expect(quantity.width).toBeCloseTo(monthly.width, 0);
      expect(quantity.height).toBeCloseTo(monthly.height, 0);
      expect(quantity.number.y).toBeCloseTo(monthly.number.y, 0);
      for (const metric of [monthly, quantity]) expect(metric.number.x - metric.x).toBeCloseTo(spacing.card, 0);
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
      const order = await stableBox(orderButton(page));
      expect(order.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(order.height).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(order.y + order.height / 2).toBeCloseTo(switchBox.y + switchBox.height / 2, 0);
      expect(order.x).toBeGreaterThanOrEqual(switchBox.x + switchBox.width);
      expect(order.x + order.width).toBeCloseTo(summaryBox.x + summaryBox.width, 0);
      expect(order.x + order.width).toBeLessThanOrEqual(width);
      if (width === 320) {
        expect(lastTag.y + lastTag.height).toBeLessThanOrEqual(switchBox.y);
      } else {
        expect(lastTag.y + lastTag.height / 2).toBeCloseTo(switchBox.y + switchBox.height / 2, 0);
        expect(lastTag.x + lastTag.width).toBeLessThan(switchBox.x);
      }
      // 主色随列表到达，截图前单独等图标加载完成或显示分类图标。
      await expect.poll(() => activeCards.evaluateAll(nodes =>
        nodes.every(node => node.querySelector('.membership-logo-image img')?.naturalWidth > 0 ||
          !!node.querySelector('.membership-logo .category-icon')))).toBe(true);
      const cards = await activeCards.evaluateAll(nodes => nodes.map(card => {
        const box = card.getBoundingClientRect();
        const style = getComputedStyle(card);
        const title = card.querySelector('.member-title');
        const monthly = card.querySelector('.monthly-price');
        const logo = card.querySelector('.membership-logo');
        const graphic = logo.querySelector('.membership-logo-image, .category-icon');
        const icon = graphic.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height,
          name: title.textContent.trim(), surface: style.backgroundColor, image: style.backgroundImage, blur: style.backdropFilter,
          iconSize: [icon.width, icon.height], iconInset: icon.x - box.x,
          logoBackgrounds: [graphic, logo, logo.parentElement].map(node => getComputedStyle(node).backgroundColor),
          titleSize: parseFloat(getComputedStyle(title).fontSize), monthlySize: parseFloat(getComputedStyle(monthly).fontSize),
          logos: card.querySelectorAll('.membership-logo').length,
          overflow: card.scrollWidth > card.clientWidth,
          expiry: card.querySelector('.expiry-row').getBoundingClientRect().y - box.y,
          price: card.querySelector('.member-price').getBoundingClientRect().y - box.y };
      }));
      for (const card of cards) {
        expect([card.surface, card.blur]).toEqual([rgb(palette.surfaceColor), 'none']);
        const row = records.find(row => row.name === card.name);
        const color = row.providerIconColor === '#000000' ? palette.secondaryTextColor : row.providerIconColor || row.color;
        expect(card.image).toContain('radial-gradient');
        expect(card.image).toContain(rgb(color).slice(4, -1));
        expect(card.logos).toBe(1);
        // 品牌图和缺省分类图标都占满原有位置，页面不额外绘制底色。
        expect(card.iconSize).toEqual([spacing.controlMin, spacing.controlMin]);
        expect(card.iconInset).toBeCloseTo(spacing.card, 0);
        expect(card.logoBackgrounds).toEqual(Array(3).fill('rgba(0, 0, 0, 0)'));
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
      const screenshot = await page.screenshot({ path: `artifacts/member-filters/${width}-${theme}-${included ? 'included' : 'active'}.png`, fullPage: true });
      if (!included) await expectReadableDates(activeCards, screenshot);
    }
    expect(errors).toEqual([]);
  });
}

test('窄屏订阅概览完整显示五位数月均，未设置颜色的订阅沿用主题表面色', async ({ page, apiMock }) => {
  const row = { ...records[0], color: null, providerIconKey: null, providerIconColor: null, price: 148148.04, billingCycle: 'year', monthlyAmount: 12345.67 };
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': ok([row]),
    'GET /api/membership/stats': ok({ activeCount: 1, expiringCount: 0, renewingCount: 0, expiredCount: 0, expiringThisMonthCount: 0, renewingThisMonthCount: 0, monthlyAmount: row.monthlyAmount }),
  });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-amount-fixture'));
  await page.goto('/#/pages/member/index');
  const overview = summary(page);
  const amount = overview.locator('.metric-number').first();
  await expect(amount).toHaveText('¥12345.67');
  await expect(amount).toBeVisible();
  await waitForMotion(page);
  const value = await stableBox(amount);
  const cell = await stableBox(overview.locator('.metric-card').first());
  expect(value.height).toBeCloseTo(await amount.evaluate(node => parseFloat(getComputedStyle(node).lineHeight)), 0);
  expect(value.x + value.width).toBeLessThanOrEqual(cell.x + cell.width - spacing.card);
  expect(await amount.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  const card = page.locator('.member-page-active .member-card');
  await expect(card).toHaveCSS('background-color', rgb(themes.light.surfaceColor));
  await expect(card).toHaveCSS('background-image', 'none');
  await expect(card.locator('.monthly-price')).toHaveText('月均 ¥12345.67');
  await page.screenshot({ path: 'artifacts/member-filters/320-large-amount.png' });
});

async function openManyMembers(page, apiMock, width, height) {
  const members = Array.from({ length: 76 }, (_, i) => ({
    ...records[i % 4], id: String(i + 1), name: '模拟订阅' + i, providerIconKey: null, providerIconColor: null,
  }));
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': ok(members),
    'GET /api/membership/stats': ok({ activeCount: 57, expiringCount: 19, renewingCount: 0, expiredCount: 0, expiringThisMonthCount: 19, renewingThisMonthCount: 0, monthlyAmount: 23560 }),
  });
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-batch-fixture'));
  await page.goto('/#/pages/member/index');
}

test('订阅统计局部重试不重载列表，迟到的全部统计不覆盖分类的完整合计', async ({ page, apiMock }) => {
  const rows = Array.from({ length: 22 }, (_, i) => ({
    ...records[i === 21 ? 1 : 0], id: String(i + 1), name: '模拟订阅' + i, providerIconKey: null, providerIconColor: null, monthlyAmount: 10.01,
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
      return ok({ activeCount: 21, expiringCount: 1, renewingCount: 0, expiredCount: 0, expiringThisMonthCount: 1, renewingThisMonthCount: 0, monthlyAmount: 220.22 });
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
    await expect(metrics).toHaveText('22');
    await expect(cards).toHaveCount(20);
    await error.getByRole('button', { name: '重试', exact: true }).click();
    await expect(summary(page).locator('.metric-skeleton')).toHaveCount(1);
    await tabs(page).nth(1).click();
    await expect(metrics).toHaveText(['¥210.21', '21']);
    await expect(statusTags(page)).toHaveText(['生效中 21', '即将到期 0', '即将续费 0']);
    await expect(cards).toHaveCount(20);
    await waitForMemberPager(page);
    await page.screenshot({ path: 'artifacts/member-filters/320-category.png' });
  } finally { retry.resolve(); }
  await expect(page.locator('.member-stats').getByText('¥220.22', { exact: true })).toHaveCount(1);
  await expect(metrics).toHaveText(['¥210.21', '21']);
  await tabs(page).first().click();
  await expect(metrics).toHaveText(['¥220.22', '22']);
  await expect(statusTags(page)).toHaveText(['生效中 21', '即将到期 1', '即将续费 0']);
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
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥570.00', '19']);
  await expect(statusTags(page)).toHaveText(['生效中 19', '即将到期 0', '即将续费 0']);
  await expect(page.locator('.category-pager-page:has(.member-card)')).toHaveCount(2);
  await page.getByRole('button', { name: '全部', exact: true }).click();
  await waitForMemberPager(page);
  await expect(cards).toHaveCount(60);
  expect(await top()).toBe(saved);
  await scroll.hover();
  await page.mouse.wheel(0, 30000);
  await expect(cards).toHaveCount(76);
});

test('自动续费和手动到期分组，今天及跨月续费只展示一次提醒', async ({ page, apiMock }) => {
  const rows = [
    { ...records[0], status: 'renewing', expiryDate: '2026-12-31', remainingDays: '0' },
    { ...records[1], status: 'expiring', expiryDate: '2026-12-31', remainingDays: '0' },
    { ...records[2], status: 'renewing', autoRenew: 1, category: 'AI', expiryDate: '2027-01-04', remainingDays: '4' },
  ];
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': ok(rows),
    ...Object.fromEntries(rows.map(({ providerIconKey, providerIconColor }) => [
      'GET /api/membership/provider-icons/' + providerIconKey,
      {
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${providerIconColor}"/></svg>`,
      },
    ])),
    'GET /api/membership/stats': ok({ activeCount: 0, expiringCount: 1, renewingCount: 2, expiredCount: 0,
      expiringThisMonthCount: 1, renewingThisMonthCount: 1, monthlyAmount: 1210 }),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-renewal-fixture'));
  await page.goto('/#/pages/member/index');
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 1', '即将续费 2']);
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1210.00', '3']);
  const cards = page.locator('.member-page-active .member-card');
  await expect(cards.locator('.member-status')).toHaveText(['即将续费', '即将到期', '即将续费']);
  await expect(cards.locator('.remaining-days')).toHaveText(['今日续费', '剩 0 天', '4 天后续费']);
  await expect(cards.getByText('自动续费', { exact: true })).toHaveCount(0);
  await expect(cards.locator('.expiry-row .member-secondary')).toHaveText(['2026-12-31', '2026-12-31 到期', '2027-01-04']);
  await expect(cards.getByText('2027-01-04', { exact: true })).toBeVisible();
  await waitForMotion(page);
  await page.screenshot({ path: 'artifacts/member-filters/renewal.png' });
  const active = page.locator('.member-page-active');
  const group = active.getByRole('group', { name: '订阅状态筛选' });
  const renewing = group.getByRole('button', { name: '即将续费 2' });
  await renewing.tap();
  await expect(renewing).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.locator('.member-status')).toHaveText(['即将续费', '即将续费']);
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1210.00', '2']);
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 1', '即将续费 2']);
  await page.screenshot({ path: 'artifacts/member-filters/status-selected.png' });
  await group.getByRole('button', { name: '即将到期 1' }).tap();
  await expect(cards.locator('.member-status')).toHaveText(['即将到期']);
  await expect(renewing).toHaveAttribute('aria-pressed', 'false');
  await tabs(page).nth(1).click();
  await expect(statusTags(page)).toHaveText(['生效中 0', '即将到期 0', '即将续费 2']);
  await expect(summary(page).locator('.metric-number')).toHaveText(['¥1180.00', '0']);
  await waitForMemberPager(page);
  await expect(active.getByText('没有符合条件的订阅')).toBeVisible();
  await expect(orderButton(page)).toBeDisabled();
  await group.getByRole('button', { name: '即将到期 0', pressed: true }).tap();
  await expect(cards).toHaveCount(2);
  await expect(group.getByRole('button', { pressed: true })).toHaveCount(0);
  await orderButton(page).click();
  const panel = page.getByRole('dialog', { name: '调整订阅顺序', exact: true });
  await expect(panel.getByText('2027-01-04 预计续费', { exact: true })).toBeVisible();
});
