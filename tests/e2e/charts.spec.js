const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { roles } = require('../../src/styles/typography.json');
const fs = require('node:fs');
const { calendarFixture } = require('./fixtures-finance-calendar');
test.use({ hasTouch: true });
const date = new Date('2026-12-22T15:00:00');
const day = offset => { const d = new Date(date); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const names = ['交通', '运动', '项目', '社交', '阅读', '工作', '休息'];
const colors = ['#2f54eb', '#13c2c2', '#eb2f96', '#fa8c16', '#722ed1', '#1677ff', '#ffa500'];
const categories = names.map((name, i) => ({ id: String(i + 1), name, color: colors[i] }));
function trendRecords() {
  return Array.from({ length: 10 }, (_, d) => {
    let start = 0;
    return categories.map((category, i) => {
      const duration = (i + 1) * 15 + d % 3 * 8;
      const row = { id: `${d + 1}${i + 1}`, date: day(-d), categoryId: category.id, startMinute: start, endMinute: start + duration - 1, title: category.name };
      start += duration;
      return row;
    });
  }).flat();
}
async function openTime(page, apiMock, mode = '日', records = trendRecords(), options = {}) {
  await page.clock.setFixedTime(date);
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'chart-fixture'));
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '图表模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/timeTrackerCategory/all': ok(options.categories ?? categories),
    'GET /api/timeRecord/query': request => ok(records.filter(row => row.date === new URL(request.url()).searchParams.get('date'))),
    'GET /api/timeRecord/queryByDateRange': async request => {
      const params = new URL(request.url()).searchParams;
      if (params.get('startDate') === '2026-10-19') await options.weekTrend;
      return ok(records.filter(row => row.date >= params.get('startDate') && row.date <= params.get('endDate')));
    },
  });
  await page.goto('/#/pages/time/index');
  await page.getByRole('button', { name: mode + '视图', exact: true }).click();
  const name = { 日: '近 10 天', 周: '近 10 周 · 记录日均', 月: '近 10 个月 · 记录日均' }[mode];
  return page.getByRole('figure', { name, exact: true });
}
async function painted(canvas) {
  return canvas.evaluate(node => {
    const pixels = node.getContext('2d').getImageData(0, 0, node.width, node.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 0 && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 50) count++;
    return count;
  });
}
async function expectTrendOverview(chart, names) {
  await expect(chart.locator('.chart-trend-legend .chart-value-label')).toHaveText(names);
  await expect(chart.locator('.chart-trend-legend')).toHaveText(names.join(''));
  await expect(chart.locator('.mini-chart-values, .chart-selected-label, .chart-value-number, .chart-unit')).toHaveCount(0);
  await expect(chart.getByRole('tooltip')).toHaveCount(0);
}
async function expectTrendTooltip(chart, date, amounts) {
  const tip = chart.getByRole('tooltip');
  await expect(tip.locator('.chart-tooltip-date')).toHaveText(date);
  await expect(tip.locator('.chart-category-amount')).toHaveText(amounts);
  await expect(chart.locator('.chart-unit, .chart-selected-label, .mini-chart-values')).toHaveCount(0);
  const box = await stableBox(tip);
  const viewport = await chart.locator('.mini-chart-viewport').boundingBox();
  const guide = await chart.locator('.chart-trend-guide').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(viewport.x);
  expect(box.y).toBeGreaterThanOrEqual(viewport.y);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.x + viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.y + viewport.height);
  expect(box.x + box.width < guide.x || box.x > guide.x + guide.width).toBe(true);
  return guide;
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`统一折线图左侧刻度、前五分类和触摸选择 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const chart = await openTime(page, apiMock);
    await expect(chart.locator('.chart-y-tick').first()).toBeVisible();
    await expect.poll(() => painted(chart.locator('.aio-chart-canvas canvas'))).toBeGreaterThan(500);
    await expectTrendOverview(chart, ['休息', '工作', '阅读', '社交', '项目']);
    await expect(chart.getByRole('button')).toHaveCount(0);
    await expect(chart.locator('.mini-chart-scale')).toHaveCount(0);
    await expect(chart.locator('.mini-chart-header')).toHaveText('近 10 天');
    await expect(chart.locator('.chart-trend-point')).toHaveCount(5);
    const ticks = await chart.locator('.chart-y-tick').evaluateAll(items => items.map(item => ({ value: Number(item.textContent), box: item.getBoundingClientRect().toJSON() })));
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    const axis = await chart.locator('.chart-y-axis').boundingBox();
    for (let i = 0; i < ticks.length; i++) {
      expect(ticks[i].box.x + ticks[i].box.width).toBeLessThanOrEqual(axis.x + axis.width);
      if (i) { expect(ticks[i].value).toBeGreaterThan(ticks[i-1].value); expect(ticks[i].box.y).toBeLessThan(ticks[i-1].box.y); }
    }
    const plot = chart.getByRole('slider');
    await plot.scrollIntoViewIfNeeded();
    const before = await stableBox(chart);
    await plot.tap({ position: { x: axis.width, y: 60 } });
    await expect(plot).toHaveAttribute('aria-valuenow', '0');
    await expectTrendTooltip(chart, '2026年12月13日', ['1h45m', '1h30m', '1h15m', '1h', '45m']);
    await plot.press('ArrowRight');
    await expect(plot).toHaveAttribute('aria-valuenow', '1');
    const guide = await expectTrendTooltip(chart, '2026年12月14日', ['2h1m', '1h46m', '1h31m', '1h16m', '1h1m']);
    await expect(plot).toHaveAttribute('aria-valuetext', /2026年12月14日 休息2h1m/);
    for (const point of await chart.locator('.chart-trend-point').all()) {
      const box = await point.boundingBox();
      expect(box.x + box.width / 2).toBeCloseTo(guide.x, 0);
    }
    expect((await stableBox(chart)).height).toBeCloseTo(before.height, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) await chart.screenshot({ path: `artifacts/chart-validation/screenshots/time-${width}-${theme}-tip.png` });
    await plot.press('Escape');
    await expect(chart.getByRole('tooltip')).toHaveCount(0);
    await expect(chart.locator('.chart-trend-guide')).toHaveCount(0);
    await plot.blur();
    fs.mkdirSync('artifacts/chart-validation/screenshots', { recursive: true });
    await chart.screenshot({ path: `artifacts/chart-validation/screenshots/time-${width}-${theme}.png` });
    expect(errors).toEqual([]);
  });
}
// 每期只记录两天。周、月读数按有记录的天数计算，横轴使用每期开始日期。
function averageRecords(mode) {
  const minutes = [
    [438, 315, 101, 72, 38], [484, 380, 76, 88, 60], [465, 272, 154, 65, 28],
    [467, 516, 82, 76, 46], [500, 284, 65, 92, 124], [470, 254, 117, 52, 56],
    [482, 300, 128, 140, 90], [520, 368, 41, 83, 50], [454, 249, 92, 74, 145],
    [426, 286, 124, 62, 105],
  ];
  return minutes.flatMap((row, i) => [0, 1].flatMap(offset => {
    const date = mode === '周' ? day(-7 * i - offset) : `2026-${String(12 - i).padStart(2, '0')}-${22 - offset}`;
    let start = 0;
    return row.map((value, index) => {
      const category = categories[categories.length - 1 - index];
      const duration = value + (offset ? -5 : 5);
      const record = { id: `1${i}${offset}${index}`, categoryId: category.id, date, startMinute: start, endMinute: start + duration - 1, title: category.name };
      start += duration;
      return record;
    });
  }));
}
for (const mode of ['周', '月']) for (const theme of ['light', 'dark']) {
  test(`时迹${mode}趋势的等距刻度、日期和日均时长 ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: theme === 'light' ? 390 : 320, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const chart = await openTime(page, apiMock, mode, averageRecords(mode));
    await expect(chart.locator('.chart-x-label')).toHaveText(mode === '周'
      ? ['10/19', '11/9', '11/30', '12/21'] : ['3月', '6月', '9月', '12月']);
    await expectTrendOverview(chart, ['休息', '工作', '阅读', '社交', '项目']);
    await expect(chart.locator('.mini-chart-header')).toHaveText((mode === '周' ? '近 10 周' : '近 10 个月') + '日均时长');
    const values = await chart.locator('.chart-trend-item').evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    for (let i = 1; i < values.length; i++) {
      expect(values[i].top).toBeCloseTo(values[0].top, 0);
      expect(values[i].left).toBeGreaterThan(values[i - 1].right);
    }
    await chart.scrollIntoViewIfNeeded();
    await chart.screenshot({ path: `artifacts/chart-validation/screenshots/time-${mode}-${theme}.png` });
    const plot = chart.getByRole('slider');
    const bounds = await stableBox(plot);
    await plot.tap({ position: { x: bounds.width - 10, y: bounds.height / 2 } });
    await expectTrendTooltip(chart, mode === '周' ? '12/21 – 12/27' : '2026年12月', ['7h18m', '5h15m', '1h41m', '1h12m', '38m']);
    await chart.screenshot({ path: `artifacts/chart-validation/screenshots/time-${mode}-${theme}-tip.png` });
    await plot.press('ArrowLeft');
    await expectTrendTooltip(chart, mode === '周' ? '12/14 – 12/20' : '2026年11月', ['8h4m', '6h20m', '1h16m', '1h28m', '1h']);
  });
}
test('周趋势从占位到图表高度稳定，窄屏筛选保留分类路径与分钟刻度', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const parent = { id: '8', name: '学习', color: '#1677ff' };
  const subjects = ['听力', '口语', '阅读', '写作', '复习'].map((name, index) => ({ ...categories[index], name, parentId: parent.id }));
  const records = subjects.map((item, index) => ({
    id: String(index + 1), categoryId: item.id, date: day(0), title: item.name,
    startMinute: index * 60, endMinute: index * 60 + 49 - index * 10,
  }));
  const pending = Promise.withResolvers();
  const chart = await openTime(page, apiMock, '周', records, { categories: [parent, ...subjects], weekTrend: pending.promise });
  const placeholder = page.locator('.time-statistics').getByRole('status', { name: '正在加载时迹趋势' });
  const distribution = page.getByRole('figure', { name: '时间分布', exact: true });
  let height, nextTop;
  try {
    height = (await stableBox(placeholder)).height;
    nextTop = (await stableBox(distribution)).y;
  } finally { pending.resolve(); }
  await expectTrendOverview(chart, ['学习']);
  await expect(chart.getByRole('slider')).toHaveAttribute('aria-valuetext', /学习2h30m/);
  expect((await stableBox(chart)).height).toBeCloseTo(height, 0);
  expect((await stableBox(distribution)).y).toBeCloseTo(nextTop, 0);
  await page.getByRole('button', { name: '筛选分类' }).click();
  const dialog = page.getByRole('dialog', { name: '筛选', exact: true });
  await dialog.getByRole('button', { name: '筛选 学习', exact: true }).click();
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(chart.locator('.chart-y-tick').first()).toHaveText('0m');
  await expectTrendOverview(chart, subjects.map(item => '学习 / ' + item.name));
  const legend = chart.locator('.chart-trend-legend');
  await stableBox(legend);
  const boxes = await legend.evaluate(el => Array.from(el.querySelectorAll('.chart-value-label'), node => node.getBoundingClientRect().toJSON()));
  for (const box of boxes) expect(box.height).toBeCloseTo(roles.caption.lineHeight, 0);
  const rows = boxes.map(box => box.top);
  expect(rows.slice(0, 3)).toEqual([rows[0], rows[0], rows[0]]);
  expect(rows[3]).toBeGreaterThan(rows[0]);
  expect(rows[4]).toBe(rows[3]);
  expect(await legend.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await chart.screenshot({ path: 'artifacts/chart-validation/screenshots/time-filtered.png' });
  const plot = chart.getByRole('slider');
  const bounds = await stableBox(plot);
  await plot.tap({ position: { x: bounds.width - 10, y: bounds.height / 2 } });
  await expectTrendTooltip(chart, '12/21 – 12/27', ['50m', '40m', '30m', '20m', '10m']);
  await plot.tap({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expectTrendTooltip(chart, '11/16 – 11/22', Array(5).fill('0m'));
  await expect(chart.getByRole('tooltip').locator('.chart-trend-tip-name')).toHaveText(subjects.map(item => item.name));
  expect(await chart.getByRole('tooltip').evaluate(el => Array.from(el.querySelectorAll('.chart-trend-tip-name'))
    .every(node => node.scrollWidth <= node.clientWidth))).toBe(true);
  await chart.screenshot({ path: 'artifacts/chart-validation/screenshots/time-filtered-tip.png' });
  await expect(chart.getByRole('tooltip')).toHaveCount(0);
  await expect(chart.locator('.chart-trend-guide')).toHaveCount(0);
});
test('图表引擎加载失败可重试，空记录仍展示空状态', async ({ page, apiMock }) => {
  let failures = 0;
  // 从周切到日可能再次加载引擎，带 retry 参数的请求也应保持失败，直到手动重试。
  const pattern = url => url.pathname.includes('chart-engine-runtime') && url.pathname.endsWith('.js');
  await page.route(pattern, route => { failures++; return route.abort(); });
  const chart = await openTime(page, apiMock);
  await expect(chart.getByText('图表加载失败', { exact: true })).toBeVisible();
  expect(failures).toBeGreaterThan(0);
  await page.unroute(pattern);
  await chart.getByRole('button', { name: '重试图表', exact: true }).click();
  await expect(chart.locator('.chart-y-tick').first()).toBeVisible();
  await expect.poll(() => painted(chart.locator('.aio-chart-canvas canvas'))).toBeGreaterThan(500);
  await page.route(url => url.pathname === '/api/timeRecord/queryByDateRange', route => route.fulfill({ json: { code: 0, message: null, data: [] } }));
  await page.reload();
  await page.getByRole('button', { name: '日视图', exact: true }).click();
  await expect(page.locator('.time-statistics').getByText('暂无记录', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.time-statistics .aio-chart-canvas')).toHaveCount(0);
});
test('图表上的纵向滚动不会误选日期', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const chart = await openTime(page, apiMock);
  const plot = chart.getByRole('slider');
  await expect(chart.locator('.chart-y-tick').first()).toBeVisible();
  await plot.scrollIntoViewIfNeeded();
  const before = await plot.getAttribute('aria-valuenow');
  const box = await plot.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 3, y: box.y + 80 }] });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width / 3, y: box.y + 80 - i * 10 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(plot).toHaveAttribute('aria-valuenow', before);
  await expect(chart.getByRole('tooltip')).toHaveCount(0);
  await expect(chart.locator('.chart-trend-guide')).toHaveCount(0);
  await cdp.detach();
});
for (const kind of ['全零', '单点', '负结余']) {
  test(`财务日历 ${kind} 的金额和格子有效`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'chart-finance-fixture'));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const access = ['/finance-management/dashboard', '/finance-management/income', '/finance-management/expense'];
    const income = kind === '全零' ? 0 : 100;
    const expense = kind === '全零' ? 0 : kind === '负结余' ? 200 : 50;
    const balance = income - expense;
    apiMock({
      'GET /api/user/info': { json: { code: 0, data: { id: '1', nickname: '日历模拟用户' } } },
      'GET /api/home/cards': { json: { code: 0, data: [{ cardKey: 'section.finance', title: '收支', group: 'section', isEnabled: 1, sortOrder: 0 }] } },
      'GET /api/dashboard/tasks': { json: { code: 0, data: [] } },
      'GET /api/menu/all': { json: { code: 0, data: access.map((path, index) => ({ path, meta: { menuId: 'finance-' + index } })) } },
      'GET /api/quick-nav/candidates': { json: { code: 0, data: access.map(path => ({ path })) } },
      'GET /api/auth/secondary-lock/menus': { json: { code: 0, data: [] } },
      'GET /api/menu/visuals': { json: { code: 0, data: { menus: [], cards: {} } } },
      'GET /api/home/sections/finance/calendar': request => {
        const data = calendarFixture(new URL(request.url()), 'finance', kind === '全零' ? 0 : 1);
        Object.assign(data, { income, expense, balance, amount: balance });
        data.buckets.forEach((bucket, index) => Object.assign(bucket, {
          income: index ? 0 : income, expense: index ? 0 : expense,
          balance: index ? 0 : balance, amount: index ? 0 : balance,
        }));
        return { json: { code: 0, data } };
      },
    });
    await page.goto('/#/pages/home/index');
    const card = page.locator('[aria-label="收支首页卡片"]');
    await expect(card).toHaveAttribute('aria-busy', 'false');
    await expect(card.getByRole('button', { name: '查看收入', exact: true })).toContainText(income.toFixed(2));
    await expect(card.getByRole('button', { name: '查看支出', exact: true })).toContainText(expense.toFixed(2));
    await expect(card.getByRole('button', { name: '查看结余', exact: true })).toContainText(balance.toFixed(2));
    const amounts = card.locator('.calendar-amount');
    await expect(amounts.first()).toHaveText(balance ? balance.toFixed(2) : '—');
    if (kind === '全零') expect((await amounts.allTextContents()).every(value => value === '—')).toBe(true);
    else expect((await amounts.allTextContents()).filter(value => value !== '—')).toEqual([balance.toFixed(2)]);
    const boxes = await card.locator('.calendar-cell').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every(box => Number.isFinite(box.width) && box.width > 0 && box.height > 0)).toBe(true);
    expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}
