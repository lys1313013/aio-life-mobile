const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { selectOption } = require('./support/select-option');
const { calendarFixture } = require('./fixtures-finance-calendar');

const ok = data => ({ json: { code: 0, message: null, data } });
const tab = (card, label) => card.getByRole('button', { name: '支出：' + label, exact: true });
const chart = card => card.locator('.calendar-chart');

async function openCalendar(page, apiMock, handle = ok) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'calendar-swipe-fixture'));
  const calls = [];
  const menu = { path: '/finance-management/expense', meta: { menuId: 'expense' } };
  apiMock({
    'GET /api/user/info': ok({ id: '134', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: { 'section.expense': { icon: 'ant-design:wallet-filled', iconColor: '#de7653' } } }),
    'GET /api/menu/all': ok([menu]),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/dashboard/tasks': ok([]),
    'GET /api/quick-nav/candidates': ok([menu]),
    'GET /api/home/cards': ok([{ cardKey: 'section.expense', title: '支出', group: 'section', isEnabled: 1, sortOrder: 0 }]),
    'GET /api/home/sections/expense/calendar': request => {
      const data = calendarFixture(new URL(request.url()), 'expense');
      calls.push(data.granularity);
      return handle(data);
    },
    'GET /api/expense/query': ok({ items: [], total: 0, totalAmount: '0.00' }),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [] }),
  });
  await page.goto('/#/pages/home/index');
  const card = page.getByLabel('支出首页卡片', { exact: true });
  await expect(card.locator('.calendar-total')).toHaveText('2,345.67');
  await waitForMotion(page);
  return { card, calls };
}

async function touch(page, target, dx, { dy = 0, cancel = false, inspect } = {}) {
  const box = await stableBox(target);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 5; i++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 5, y: y + dy * i / 5 }] });
    }
    if (inspect) await inspect();
    await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}
async function selected(card, label) {
  await expect(chart(card)).toHaveAttribute('data-phase', 'idle');
  await expect(tab(card, label)).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  const button = await stableBox(tab(card, label));
  await expect.poll(async () => {
    const pill = await card.locator('.calendar-tab-selected').boundingBox();
    return Math.abs(pill.x + pill.width / 2 - button.x - button.width / 2);
  }).toBeLessThan(1);
}

test('支出日历触屏跟手、首尾阻尼、取消、滑块跨档和明细点击互不干扰', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, calls } = await openCalendar(page, apiMock);
  const viewport = chart(card);
  const box = await stableBox(viewport);
  const first = card.locator('[data-mode="day"]');
  const pill = card.locator('.calendar-tab-selected');
  await selected(card, '日');
  await touch(page, viewport, 110, { inspect: async () => {
    await expect(viewport).toHaveAttribute('data-phase', 'dragging');
    const shifted = (await first.boundingBox()).x - box.x;
    expect(shifted).toBeGreaterThan(0);
    expect(shifted).toBeLessThan(55);
  } });
  await selected(card, '日');
  await touch(page, viewport, -18);
  await selected(card, '日');
  await touch(page, viewport, 6, { dy: -58 });
  await selected(card, '日');
  await touch(page, viewport, -130, { cancel: true });
  await selected(card, '日');
  const before = await pill.boundingBox();
  await touch(page, viewport, -130, { inspect: async () => {
    await expect(viewport).toHaveAttribute('data-phase', 'dragging');
    await expect.poll(async () => Math.abs((await first.boundingBox()).x - box.x + 130)).toBeLessThan(2);
    const lens = await pill.boundingBox();
    expect(lens.x).toBeGreaterThan(before.x + 10);
    expect(lens.x).toBeLessThan((await tab(card, '周').boundingBox()).x);
    const preview = card.locator('[data-mode="week"]');
    await expect(preview).toBeInViewport();
    await expect(card.locator('[data-mode="month"], [data-mode="year"]')).toHaveCount(0);
    await expect(preview).toHaveAttribute('aria-hidden', 'true');
    await expect(preview.locator('.calendar-cell-label').first()).toContainText('～');
    await card.screenshot({ path: info.outputPath('calendar-drag.png') });
    expect(calls).toEqual(['day']);
  } });
  await selected(card, '周');
  const week = await stableBox(tab(card, '周')), year = await stableBox(tab(card, '年'));
  await touch(page, tab(card, '周'), year.x - week.x);
  await selected(card, '年');
  await expect(card.locator('.calendar-date-controls')).toHaveCount(0);
  await touch(page, viewport, -120);
  await selected(card, '年');
  await touch(page, viewport, 124);
  await selected(card, '月');
  await expect(card.locator('.calendar-cell')).toHaveCount(12);
  expect(calls).toEqual(['day', 'week', 'year', 'month']);
  await expect(page).toHaveURL(/pages\/home\/index/);
  expect((await stableBox(viewport)).height).toBe(box.height);
  await card.screenshot({ path: info.outputPath('calendar-month.png') });
  await card.locator('.calendar-cell').first().click();
  await expect(page.getByRole('region', { name: '支出明细', exact: true })).toContainText('暂无支出记录');
  await expect(page).toHaveURL(/granularity=month/);
});

test('支出日历滑入慢响应后可继续切换，回滑复用缓存，失败回退后原位重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  let release, fail = true;
  const gate = new Promise(resolve => { release = resolve; });
  const { card, calls } = await openCalendar(page, apiMock, async data => {
    if (data.granularity === 'week') await gate;
    if (data.granularity === 'year' && fail) return { json: { code: 1, message: '模拟年统计失败', data: null } };
    return ok(data);
  });
  const viewport = chart(card);
  const swipe = async dx => {
    const box = await stableBox(viewport);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 6 });
    await expect(viewport).toHaveAttribute('data-phase', 'dragging');
    await page.mouse.up();
    await expect(viewport).toHaveAttribute('data-phase', 'idle');
  };
  try {
    await swipe(-140);
    await expect(card.getByRole('status')).toBeVisible();
    await expect(card.locator('[data-mode="week"]')).toBeInViewport();
    await swipe(-140);
    await selected(card, '月');
    const late = page.waitForResponse(response => response.url().includes('granularity=week'));
    release();
    await (await late).finished();
    await expect(card.locator('.calendar-cell')).toHaveCount(12);
    await swipe(-140);
    await expect(card.getByRole('alert')).toContainText('模拟年统计失败');
    await selected(card, '月');
    await expect(card.locator('.calendar-amount').first()).toHaveText('2,345.67');
    fail = false;
    await card.getByRole('button', { name: '重试', exact: true }).click();
    await selected(card, '年');
    await touch(page, viewport, 128, { inspect: async () => {
      await expect(card.locator('[data-mode="month"] .calendar-amount').first()).toHaveText('2,345.67');
    } });
    await selected(card, '月');
    expect(calls).toEqual(['day', 'week', 'month', 'year', 'year']);
  } finally { release(); }
});

test('支出年列表纵滑保留位置，横滑取消不丢位置，触控板与键盘均可切换', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  const { card, calls } = await openCalendar(page, apiMock, data => {
    if (data.granularity === 'year') {
      data.buckets = Array.from({ length: 24 }, (_, i) => ({
        key: (2000 + i) + '-01-01', label: (2000 + i) + '年', future: false,
        startDate: (2000 + i) + '-01-01', endDate: (2001 + i) + '-01-01', amount: i === 0 ? data.amount : 0,
      }));
    }
    return ok(data);
  });
  await tab(card, '日').press('End');
  await selected(card, '年');
  await expect(tab(card, '年')).toBeFocused();
  const viewport = chart(card);
  await touch(page, viewport, 3, { dy: -72 });
  const first = card.getByText('2000年', { exact: true });
  await expect(first).not.toBeInViewport();
  const scrolled = await stableBox(first);
  await touch(page, viewport, 115, { cancel: true });
  await selected(card, '年');
  expect((await stableBox(first)).y).toBeCloseTo(scrolled.y, 0);
  await viewport.hover();
  await page.mouse.wheel(-88, 0);
  await selected(card, '月');
  await expect(tab(card, '月')).toBeFocused();
  await card.screenshot({ path: info.outputPath('calendar-dark-month.png') });
  expect(calls).toEqual(['day', 'year', 'month']);
  const previous = String(Number((await card.locator('.calendar-date').innerText()).slice(0, 4)) - 1);
  await selectOption(page, card, '选择年份', previous);
  await touch(page, viewport, 120);
  await selected(card, '周');
  await expect(card.locator('.calendar-date')).toHaveText(previous + '年1月');
  await card.getByRole('button', { name: '下一时间段' }).click();
  await expect(card.locator('.calendar-date')).toHaveText(previous + '年2月');
});
