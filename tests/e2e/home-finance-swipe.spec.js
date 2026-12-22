const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { selectOption } = require('./support/select-option');
const { calendarFixture } = require('./fixtures-finance-calendar');
const spacing = require('../../src/styles/spacing.json');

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
      calls.push([data.granularity, data.date]);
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

async function touch(page, target, dx, { dy = 0, startRatio = 0.5, cancel = false, inspect } = {}) {
  const box = await stableBox(target);
  const x = box.x + box.width * startRatio, y = box.y + box.height / 2;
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

function period(offset = 0) {
  const today = new Date(Date.now() + 8 * 3600000);
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 1));
  const year = String(date.getUTCFullYear());
  return { year, month: date.toISOString().slice(0, 7), title: year + '年' + (date.getUTCMonth() + 1) + '月' };
}
const grid = (card, date) => card.locator('.calendar-pane[data-date="' + date + '"]');

test('支出日周视图跟手翻月，年月与格子同步，顶部仍可独立拖选粒度', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const now = period(), previous = period(-1), earlier = period(-2);
  const { card, calls } = await openCalendar(page, apiMock, data => {
    if (data.date === previous.month) data.amount = data.buckets[0].amount = 83;
    return ok(data);
  });
  const viewport = chart(card);
  const box = await stableBox(viewport);
  const first = grid(card, now.month);
  const pill = card.locator('.calendar-tab-selected');
  const label = card.locator('.calendar-date-picker');
  const title = await stableBox(label);
  await selected(card, '日');
  await touch(page, viewport, -110, { inspect: async () => {
    await expect(viewport).toHaveAttribute('data-phase', 'dragging');
    const shifted = box.x - (await first.boundingBox()).x;
    expect(shifted).toBeGreaterThan(0);
    expect(shifted).toBeLessThan(55);
    await expect(card.locator('.calendar-pane')).toHaveCount(1);
  } });
  await selected(card, '日');
  await touch(page, viewport, 18);
  await selected(card, '日');
  await touch(page, viewport, 6, { dy: -58 });
  await selected(card, '日');
  await touch(page, viewport, box.width * 0.8, { startRatio: 0.1, cancel: true, inspect: async () => {
    await expect(label.locator('.calendar-date')).toHaveText(previous.title);
    await expect(card.locator('.calendar-total')).toHaveText('—');
    expect(calls).toEqual([['day', now.month]]);
  } });
  await selected(card, '日');
  await expect(label).toHaveText(now.title);
  await expect(card.locator('.calendar-total')).toHaveText('2,345.67');
  const before = await pill.boundingBox();
  await touch(page, viewport, 130, { inspect: async () => {
    await expect(viewport).toHaveAttribute('data-phase', 'dragging');
    await expect.poll(async () => Math.abs((await first.boundingBox()).x - box.x - 130)).toBeLessThan(2);
    expect((await pill.boundingBox()).x).toBeCloseTo(before.x, 0);
    const preview = grid(card, previous.month);
    await expect(preview).toBeInViewport();
    await expect(preview).toHaveAttribute('data-mode', 'day');
    await expect(preview).toHaveAttribute('aria-hidden', 'true');
    await expect(preview.locator('.calendar-amount').first()).toHaveText('');
    const progress = 130 / ((await first.boundingBox()).x - (await preview.boundingBox()).x);
    const track = await label.locator('.calendar-date-track').boundingBox();
    expect((track.x - title.x) / spacing.card).toBeCloseTo(progress, 2);
    const current = await label.getByText(now.title, { exact: true }).boundingBox();
    expect(current.x).toBeGreaterThanOrEqual(title.x);
    expect(current.x + current.width).toBeLessThanOrEqual(title.x + title.width);
    await expect(label.locator('.calendar-date-layer').filter({ hasText: previous.title })).toHaveCSS('opacity', '0');
    await card.screenshot({ path: info.outputPath('calendar-drag.png') });
    expect(calls).toEqual([['day', now.month]]);
  } });
  await selected(card, '日');
  await expect(label).toHaveText(previous.title);
  await expect(card.locator('.calendar-total')).toHaveText('83.00');
  await expect(card.locator('.calendar-amount').first()).toHaveText('83');
  await tab(card, '周').click();
  await selected(card, '周');
  await touch(page, viewport, 130, { inspect: async () => {
    const preview = grid(card, earlier.month);
    await expect(preview).toHaveAttribute('data-mode', 'week');
    await expect(preview.locator('.calendar-cell-label').first()).toContainText('～');
  } });
  await selected(card, '周');
  await expect(label).toHaveText(earlier.title);
  await touch(page, viewport, -128);
  await selected(card, '周');
  await expect(label).toHaveText(previous.title);
  const week = await stableBox(tab(card, '周')), year = await stableBox(tab(card, '年'));
  await touch(page, tab(card, '周'), year.x - week.x, { inspect: async () => {
    expect((await pill.boundingBox()).x).toBeGreaterThan(week.x + week.width);
  } });
  await selected(card, '年');
  await expect(card.locator('.calendar-date-controls')).toHaveCount(0);
  await touch(page, viewport, 124);
  await selected(card, '年');
  await tab(card, '月').click();
  await selected(card, '月');
  await touch(page, viewport, 124);
  await selected(card, '月');
  const lastYear = String(Number(previous.year) - 1);
  await expect(label).toHaveText(lastYear + '年');
  await expect(card.locator('.calendar-cell')).toHaveCount(12);
  expect(calls).toEqual([['day', now.month], ['day', previous.month], ['week', previous.month],
    ['week', earlier.month], ['year', null], ['month', previous.year], ['month', lastYear]]);
  await expect(page).toHaveURL(/pages\/home\/index/);
  expect((await stableBox(viewport)).height).toBe(box.height);
  await card.screenshot({ path: info.outputPath('calendar-month.png') });
  await card.locator('.calendar-cell').first().click();
  await expect(page.getByRole('region', { name: '支出明细', exact: true })).toContainText('暂无支出记录');
  await expect(page).toHaveURL(new RegExp('granularity=month&date=' + lastYear + '&bucket=' + lastYear + '-01-01'));
});

test('支出连续翻月隔离慢响应，回滑复用缓存，失败回退后原位重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const now = period(), slow = period(-1), earlier = period(-2), oldest = period(-3);
  let release, fail = true;
  const gate = new Promise(resolve => { release = resolve; });
  const { card, calls } = await openCalendar(page, apiMock, async data => {
    if (data.date === slow.month) await gate;
    if (data.date === earlier.month) data.amount = data.buckets[0].amount = 76;
    if (data.date === oldest.month && fail) return { json: { code: 1, message: '模拟翻月失败', data: null } };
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
    await swipe(140);
    await expect(card.getByRole('status')).toBeVisible();
    await expect(grid(card, slow.month)).toBeInViewport();
    await expect(card.locator('.calendar-date')).toHaveText(slow.title);
    await expect(card.locator('.calendar-total')).toHaveText('—');
    await swipe(140);
    await selected(card, '日');
    const late = page.waitForResponse(response => response.url().includes('date=' + slow.month));
    release();
    await (await late).finished();
    await expect(card.locator('.calendar-date')).toHaveText(earlier.title);
    await expect(card.locator('.calendar-total')).toHaveText('76.00');
    await swipe(140);
    await expect(card.getByRole('alert')).toContainText('模拟翻月失败');
    await selected(card, '日');
    await expect(card.locator('.calendar-date')).toHaveText(earlier.title);
    await expect(card.locator('.calendar-amount').first()).toHaveText('76');
    fail = false;
    await card.getByRole('button', { name: '重试', exact: true }).click();
    await selected(card, '日');
    await expect(card.locator('.calendar-date')).toHaveText(oldest.title);
    await touch(page, viewport, -(await stableBox(viewport)).width * 0.8, { startRatio: 0.9, inspect: async () => {
      await expect(grid(card, earlier.month).locator('.calendar-amount').first()).toHaveText('76');
      await expect(card.locator('.calendar-date')).toHaveText(earlier.title);
      await expect(card.locator('.calendar-total')).toHaveText('76.00');
    } });
    await selected(card, '日');
    await expect(card.locator('.calendar-date')).toHaveText(earlier.title);
    await expect(card.locator('.calendar-total')).toHaveText('76.00');
    expect(calls).toEqual([now, slow, earlier, oldest, oldest].map(item => ['day', item.month]));
  } finally { release(); }
});

test('翻月失败后切周沿用屏幕月份，直接选择和跨年翻月保持周视图', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const now = period(), previous = period(-1), year = String(Number(now.year) - 1);
  const { card, calls } = await openCalendar(page, apiMock, data => {
    if (data.granularity === 'day' && data.date === previous.month) return { json: { code: 1, message: '模拟翻月失败', data: null } };
    return ok(data);
  });
  const date = card.locator('.calendar-date');
  await card.getByRole('button', { name: '上一时间段', exact: true }).click();
  await expect(card.getByRole('alert')).toHaveText('模拟翻月失败');
  await expect(date).toHaveText(now.title);
  await tab(card, '周').click();
  await selected(card, '周');
  await expect(date).toHaveText(now.title);
  await card.getByRole('button', { name: '选择月份', exact: true }).click();
  const calendar = page.getByRole('dialog', { name: '选择月份日历', exact: true });
  await calendar.getByRole('button', { name: '上一年', exact: true }).click();
  await calendar.getByRole('button', { name: '12月', exact: true }).click();
  await expect(calendar).toHaveCount(0);
  await selected(card, '周');
  await expect(date).toHaveText(year + '年12月');
  await touch(page, chart(card), -130);
  await selected(card, '周');
  await expect(date).toHaveText(now.year + '年1月');
  await expect(grid(card, now.year + '-01')).toBeInViewport();
  const expected = [['day', now.month], ['day', previous.month], ['week', now.month], ['week', year + '-12']];
  if (now.month !== now.year + '-01') expected.push(['week', now.year + '-01']);
  expect(calls).toEqual(expected);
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
  await selected(card, '年');
  await tab(card, '年').press('ArrowLeft');
  await selected(card, '月');
  await expect(tab(card, '月')).toBeFocused();
  await card.screenshot({ path: info.outputPath('calendar-dark-month.png') });
  const now = period();
  expect(calls).toEqual([['day', now.month], ['year', null], ['month', now.year]]);
  await viewport.hover();
  await page.mouse.wheel(-88, 0);
  await expect(card.locator('.calendar-date')).toHaveText((Number(now.year) - 1) + '年');
  await selected(card, '月');
  const previous = String(Number(now.year) - 2);
  await selectOption(page, card, '选择年份', previous);
  await selected(card, '月');
  await tab(card, '月').press('ArrowLeft');
  await selected(card, '周');
  await expect(card.locator('.calendar-date')).toHaveText(previous + '年1月');
  await card.getByRole('button', { name: '下一时间段' }).click();
  await expect(card.locator('.calendar-date')).toHaveText(previous + '年2月');
});

test('支出日历箭头和年份选择让日期与数据同向滑动，连续点击可回到本年', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, calls } = await openCalendar(page, apiMock);
  const now = period(), previous = period(-1);
  const back = card.getByRole('button', { name: '上一时间段', exact: true });
  const next = card.getByRole('button', { name: '下一时间段', exact: true });
  const date = card.locator('.calendar-date-picker');
  // 记录两条轨道实际启动的 CSS 过渡，不依赖测试机能否在某一帧完成截图。
  await card.evaluate(root => {
    root.turns = [];
    root.addEventListener('transitionrun', event => {
      const element = event.target;
      if (event.propertyName !== 'transform' || !element.matches('.calendar-date-track, .calendar-track')) return;
      root.turns.push({
        label: element.matches('.calendar-date-track'),
        direction: Math.sign(parseFloat(element.style.transform.split('(')[1])),
        timing: getComputedStyle(element).transition,
      });
    });
  });
  async function transitioned(direction, title, mode) {
    await selected(card, mode);
    await expect(date).toHaveText(title);
    const motion = await card.evaluate(root => root.turns.splice(0));
    expect(motion.map(item => item.label).sort()).toEqual([false, true]);
    expect(motion.map(item => item.direction)).toEqual([direction, direction]);
    expect(motion[0].timing).toBe(motion[1].timing);
    await expect(card.locator('.calendar-pane')).toHaveCount(1);
  }
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await back.click();
  await transitioned(1, previous.title, '日');
  await next.click();
  await transitioned(-1, now.title, '日');
  await tab(card, '月').click();
  await selected(card, '月');
  const last = String(Number(now.year) - 1), earlier = String(Number(now.year) - 3);
  await back.click();
  await transitioned(1, last + '年', '月');
  await selectOption(page, card, '选择年份', earlier);
  await transitioned(1, earlier + '年', '月');
  await next.click();
  await next.click();
  await next.click();
  await selected(card, '月');
  await expect(date).toHaveText(now.year + '年');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(card.locator('.calendar-pane')).toHaveCount(1);
  expect(calls).toEqual([['day', now.month], ['day', previous.month], ['month', now.year], ['month', last],
    ['month', earlier], ['month', String(Number(now.year) - 2)]]);
});
