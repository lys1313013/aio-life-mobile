const { expectAnnouncementOnly } = require('./support/loading');
const { exerciseTypes: exerciseDirectory } = require('./support/exercise-types');
const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { pullDown } = require('./gestures');
const { selectCalendarDate } = require('./calendar');
const spacing = require('../../src/styles/spacing.json');

const today = '2026-12-12';
const earlier = '2026-12-10';
const historical = '2026-11-30';
const running = '9223372036854775806';
const squat = '82';
const statPath = '/api/exerciseRecord/statistics/summary';
const recordsPath = '/api/exerciseRecord/query';
const types = [{ id: running, dictLabel: '跑步', icon: 'mdi:run', isEnabled: 1 }, { id: squat, dictLabel: '深蹲', icon: 'lucide:dumbbell', isEnabled: 1 }];
const record = (id, exerciseDate, exerciseTypeId, exerciseCount, description) => ({
  id, exerciseDate, exerciseTypeId, exerciseCount, description,
});
const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const standardRows = [
  record('100', today, running, 5, '当天模拟跑步'),
  record('99', earlier, squat, 30, '前日深蹲'),
  record('98', earlier, running, 4, '前日第二段跑步'),
  record('97', earlier, running, 3, '前日第一段跑步及用于检查明细布局的长备注，保留数量对齐和完整的格子触控区'),
  record('96', historical, squat, 20, '上个月模拟深蹲'),
  record('95', historical, running, 12, '上个月第二段跑步'),
  record('94', historical, running, 9, '上个月第一段跑步'),
];
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { release, promise };
}

async function prepare(page, apiMock, initialRows = standardRows, date = today) {
  await page.clock.setFixedTime(new Date(date + 'T12:00:00+08:00'));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'exercise-calendar-fixture'));
  const rows = [...initialRows];
  const state = { queries: [], types, pages: null, typesHold: null, typesFail: false, stats: 0, statsHold: null, detailHold: null, detailFail: null, emptyDetailDate: null };
  function filter(query) {
    const start = query.get('startDate'), end = query.get('endDate'), type = query.get('exerciseTypeId');
    return rows.filter(row => (!start || row.exerciseDate >= start) && (!end || row.exerciseDate <= end)
      && (!type || row.exerciseTypeId === type || state.types.some(t => t.id === row.exerciseTypeId && t.parentId === type)));
  }
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/exerciseRecord/types': async request => {
      if (state.typesHold) await state.typesHold.promise;
      if (state.typesFail) return fail('模拟运动类型加载失败');
      expect(new URL(request.url()).search).toBe('');
      if (state.directory) return state.directory();
      return ok(exerciseDirectory(state.types));
    },
    ['GET ' + statPath]: async request => {
      state.stats++;
      const hold = state.statsHold;
      if (hold) await hold.promise;
      const groups = new Map();
      for (const item of filter(new URL(request.url()).searchParams)) {
        const key = item.exerciseDate + '_' + item.exerciseTypeId;
        let point = groups.get(key);
        if (!point) {
          point = { exerciseDate: item.exerciseDate, exerciseTypeId: item.exerciseTypeId, exerciseCount: 0, recordCount: 0 };
          groups.set(key, point);
        }
        point.exerciseCount += item.exerciseCount ?? 0;
        point.recordCount++;
      }
      return ok([...groups.values()]);
    },
    ['GET ' + recordsPath]: async request => {
      const params = new URL(request.url()).searchParams;
      const pageNumber = Number(params.get('page'));
      const size = Number(params.get('pageSize'));
      const start = params.get('startDate') || '';
      const end = params.get('endDate') || '';
      const date = start === end ? start : '';
      const type = params.get('exerciseTypeId') || '';
      expect(size).toBe(20);
      if (date) state.queries.push({ date, page: pageNumber, type });
      const hold = state.detailHold;
      if (hold?.date === date) await hold.promise;
      if (state.detailFail?.date === date && state.detailFail.page === pageNumber) return fail('模拟明细查询失败');
      if (state.emptyDetailDate === date) return ok({ items: [], total: null });
      if (state.pages) return state.pages({ date, type, page: pageNumber });
      const matching = filter(params);
      return ok({ items: matching.slice((pageNumber - 1) * size, pageNumber * size), total: matching.length });
    },
    'PUT /api/exerciseRecord/9223372036854775803': request => {
      expect(request.postDataJSON()).toEqual({ exerciseCount: 6 });
      rows.find(row => row.id === '9223372036854775803').exerciseCount = 6;
      return ok(true);
    },
    'POST /api/exerciseRecord': request => {
      const entry = request.postDataJSON();
      expect(entry).toMatchObject({ exerciseTypeId: running, exerciseDate: today, exerciseCount: 8, description: '新增当天运动' });
      rows.unshift({ id: '9223372036854775807', ...entry });
      return ok(true);
    },
    'POST /api/exerciseRecord/deleteBatch': request => {
      expect(request.postDataJSON()).toEqual({ idList: ['9223372036854775807'] });
      rows.splice(rows.findIndex(item => item.id === '9223372036854775807'), 1);
      return ok(true);
    },
  });
  return state;
}
const calendar = page => page.getByRole('region', { name: '运动日历', exact: true });
const detail = (page, date) => page.getByRole('dialog', { name: date + ' 运动明细', exact: true });
const tile = (card, date, count, type = '') => card.getByRole('button', {
  name: date + (count ? '，' + count + ' 条运动记录，' + type : '，无运动记录'), exact: true,
});
const open = page => page.goto('/#/pages/records/exercise');
async function swipeFrom(target, dx, dy = 0, cancel = false) {
  const page = target.page();
  const box = await stableBox(target);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const fraction of [0.2, 0.5, 0.8, 1]) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * fraction, y: y + dy * fraction }] });
    }
    await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}
async function close(popup) {
  await popup.getByRole('button', { name: '关闭运动明细', exact: true }).tap();
  await expect(popup).toHaveCount(0);
}

test.use({ hasTouch: true, timezoneId: 'Asia/Shanghai' });

test('运动日卡显示星期、跨年年份和当天合计，零值保留，单条不重复合计', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  const quantities = [12, 12, 12, 12, 14, 10];
  const rows = quantities.map((quantity, index) => record(String(90 - index), '2026-12-21', '81', quantity, ''));
  rows.push(record('80', '2025-12-21', '81', 0, '模拟历史记录'));
  const state = await prepare(page, apiMock, rows, '2026-12-22');
  state.types = [{ id: '81', dictLabel: '俯卧撑', icon: 'svg:push-up', isEnabled: 1 }];
  await open(page);
  await expect(page.locator('.record-date')).toHaveText(['12月21日 周一', '2025年12月21日 周日']);
  const group = page.locator('.record-group').first();
  await expect(group.locator('.record-total')).toHaveText('72');
  await expect(group.locator('.record-quantity')).toHaveText(quantities.map(String));
  const history = page.locator('.record-group').nth(1);
  await expect(history.locator('.record-quantity')).toHaveText('0');
  await expect(history.locator('.record-total')).toHaveCount(0);
  const [total, quantity] = await Promise.all([stableBox(group.locator('.record-total')), stableBox(group.locator('.record-quantity').first())]);
  expect(total.y + total.height).toBeLessThan(quantity.y);
  const [bar, value] = await Promise.all([stableBox(group.locator('.bar').first()), stableBox(group.locator('.bar-label').first())]);
  expect(bar.x + bar.width / 2).toBeCloseTo(value.x + value.width / 2, 0);
});

for (const [width, theme] of [[320, 'light'], [375, 'light'], [390, 'dark']]) {
  test(`全宽运动卡片六组和七组一行显示，插画与数字分列 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    const samples = [
      { date: '2026-11-25', icon: 'svg:pull-up', name: '正握引体向上', color: '#354fff', values: [4, 5, 6, 4, 5, 4] },
      { date: '2026-10-28', icon: 'svg:push-up', name: '俯卧撑', color: '#1677da', values: [9, 15, 7, 15, 15, 15, 15] },
      { date: '2026-10-27', icon: 'mdi:walk', name: '散步', color: '#91be38', values: [25] },
    ];
    const state = await prepare(page, apiMock, samples.flatMap((sample, i) =>
      sample.values.map((value, j) => record(String(i * 100 + j + 1), sample.date, String(i + 1), value, ''))));
    state.types = samples.map(({ name, icon, color }, i) => ({ id: String(i + 1), dictLabel: name, icon, color, isEnabled: 1 }));
    await open(page);
    const region = page.locator('.record-region');
    await expect(region.locator('.record-metric')).toHaveText(['28', '91', '25']);
    await region.scrollIntoViewIfNeeded();
    for (const [index, { values }] of samples.entries()) {
      const group = region.locator('.record-group').nth(index);
      const art = await stableBox(group.locator('.illustration .category-icon-image'));
      const title = await stableBox(group.locator('.title'));
      const amount = await stableBox(group.locator('.amount'));
      expect(art.width).toBeGreaterThanOrEqual(72);
      expect(art.x).toBeGreaterThan(Math.max(title.x + title.width, amount.x + amount.width));
      if (values.length === 1) {
        await expect(group.locator('.chart-line')).toHaveCount(0);
        continue;
      }
      await expect(group.locator('.bar-label')).toHaveText(values.map(String));
      const bounds = await stableBox(group.locator('.record-chart'));
      const labels = await group.locator('.bar-label').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      expect(new Set(labels.map(box => box.y)).size).toBe(1);
      expect(labels[0].left).toBeGreaterThanOrEqual(bounds.x);
      expect(labels.at(-1).right).toBeLessThanOrEqual(bounds.x + bounds.width);
    }
    await region.screenshot({ path: info.outputPath('single-line.png') });
  });
}

test('运动卡片二十组横滑查看末组，保留单行和逐组编辑', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 820 });
  const values = Array.from({ length: 20 }, (_, i) => i === 0 ? null : i === 1 ? 0 : i + 1);
  await prepare(page, apiMock, values.map((value, i) => record(String(i + 1), today, squat, value, '')));
  await open(page);
  const group = page.locator('.record-group');
  const labels = group.locator('.bar-label');
  await expect(labels).toHaveText(values.map(value => value == null ? '—' : String(value)));
  await expect(group.locator('.chart-line')).toHaveCount(1);
  await group.scrollIntoViewIfNeeded();
  const viewport = group.locator('.record-chart');
  const last = labels.filter({ hasText: /^20$/ });
  const line = await stableBox(group.locator('.chart-line'));
  const bounds = await stableBox(viewport);
  expect(line.width).toBeGreaterThan(bounds.width);
  await expect(last).not.toBeInViewport();
  await swipeFrom(viewport, -120);
  await expect(labels.first()).not.toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '删除运动', exact: true })).toHaveCount(0);
  // 等触屏惯性结束，再继续横滑。每段手势都应让末组向左移动。
  let end = await stableBox(last);
  while (end.x + end.width > bounds.x + bounds.width) {
    await swipeFrom(viewport, -120);
    const next = await stableBox(last);
    expect(next.x).toBeLessThan(end.x);
    end = next;
  }
  await expect(last).toBeInViewport({ ratio: 1 });
  const tops = await labels.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
  await group.screenshot({ path: info.outputPath('last-set.png') });
  await last.tap();
  await expect(page.getByRole('dialog', { name: '编辑运动记录' }).getByRole('spinbutton', { name: '运动数量' })).toHaveValue('20');
});

test('删除首组后分组明细保留同日的其余记录', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await prepare(page, apiMock, [
    record('9223372036854775807', today, squat, 9, ''),
    record('11', today, squat, 15, ''),
    record('10', earlier, squat, 25, ''),
  ]);
  await open(page);
  await page.getByRole('button', { name: '查看分组：深蹲 ' + today }).tap();
  const dialog = page.getByRole('dialog', { name: '深蹲 分组明细' });
  await swipeFrom(dialog.getByRole('button', { name: /第1组/ }), -100);
  await dialog.getByRole('button', { name: '删除运动', exact: true }).tap();
  await page.getByRole('dialog', { name: '删除运动', exact: true }).getByRole('button', { name: '确定', exact: true }).tap();
  await expect(dialog.locator('.record-quantity')).toHaveText(['15']);
  await expect(dialog.getByRole('button', { name: /第1组/ })).toBeVisible();
  await dialog.getByRole('button', { name: '关闭', exact: true }).tap();
  await expect(page.locator('.record-metric')).toHaveText(['15', '25']);
  await expect(page.locator('.record-chart')).toHaveCount(0);
});

for (const [width, theme] of [[320, 'light'], [390, 'light'], [390, 'dark'], [768, 'dark'], [1440, 'light']]) {
  test(`运动分组柱图逐组编辑和删除 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    const rows = [3, 4, 3, 4, 4, 10, 31].map((value, index) =>
      record(index === 4 ? '9223372036854775807' : String(9223372036854775800n + BigInt(index)), today, index < 5 ? running : squat, value, ''));
    rows.push(record('9', earlier, '83', 25, ''));
    const state = await prepare(page, apiMock, rows);
    state.types = [
      { id: running, dictLabel: '正握引体向上', icon: 'svg:pull-up', color: '#5852da', isEnabled: 1 },
      { id: squat, dictLabel: '健腹轮', icon: 'svg:ab-wheel', color: '#1373cf', isEnabled: 1 },
      { id: '83', dictLabel: '跑步', icon: 'mdi:run', color: '#148169', extraData: '{"measureInMinutes":true}', isEnabled: 1 },
    ];
    await open(page);
    const day = page.locator('.record-group').first();
    await expect(day.locator('.record-total')).toHaveText(['18', '41']);
    await expect(day.locator('.bar-label')).toHaveText(['3', '4', '3', '4', '4', '10', '31']);
    await expect(page.locator('.record-metric')).toHaveText(['18', '41', '25']);
    await expect(page.locator('.record-region')).not.toContainText(/次|分钟/);
    await day.scrollIntoViewIfNeeded();
    const illustration = await stableBox(day.locator('.illustration .category-icon-image').first());
    expect(illustration.width).toBeGreaterThanOrEqual(width >= spacing.tabBarTabletMinSide ? 80 : 60);
    const bars = day.locator('.bar');
    const [three, four, ten, thirtyOne] = await Promise.all([0, 1, 5, 6].map(i => stableBox(bars.nth(i))));
    expect(three.height / four.height).toBeCloseTo(3 / 4, 2);
    expect(ten.height / thirtyOne.height).toBeCloseTo(10 / 31, 2);
    await day.screenshot({ path: info.outputPath('grouped.png') });
    // 两个连续的 4 不能命中同一条记录。
    await day.locator('.bar-label').nth(3).tap();
    const editor = page.getByRole('dialog', { name: '编辑运动记录' });
    await editor.getByRole('spinbutton', { name: '运动数量' }).fill('6');
    await editor.getByRole('button', { name: '保存', exact: true }).tap();
    await expect(editor).toHaveCount(0);
    await expect(day.locator('.bar-label')).toHaveText(['3', '4', '3', '6', '4', '10', '31']);
    await day.getByText('正握引体向上', { exact: true }).tap();
    const detail = page.getByRole('dialog', { name: '正握引体向上 分组明细' });
    await expect(detail.locator('.record-quantity')).toHaveText(['3', '4', '3', '6', '4']);
    await detail.getByRole('button', { name: /第5组/ }).press('Delete');
    await detail.getByRole('button', { name: '删除运动', exact: true }).click();
    await page.getByRole('dialog', { name: '删除运动', exact: true }).getByRole('button', { name: '确定', exact: true }).click();
    await expect(day.locator('.record-total')).toHaveText(['16', '41']);
    await expect(detail.locator('.record-quantity')).toHaveText(['3', '4', '3', '6']);
    await detail.getByRole('button', { name: '关闭', exact: true }).tap();
    await expect(detail).toHaveCount(0);
  });
}

test('停用运动目录重试后按名称展示历史统计，新增只提供启用项', async ({ page, apiMock }) => {
  const state = await prepare(page, apiMock, [standardRows[0]]);
  const calls = [];
  const disabled = { ...types[0], isEnabled: 0, dictLabel: '反向屈腿卷腹' };
  state.directory = () => {
    calls.push('types');
    if (calls.length === 1) return fail('模拟运动目录失败');
    return ok(exerciseDirectory([{...disabled, id: '83', dictLabel: '停用项目'}, disabled, types[1]]));
  };
  await open(page);
  await expect(page.getByRole('alert')).toContainText('模拟运动目录失败');
  await page.getByRole('button', { name: '重试', exact: true }).click();
  const monthly = page.getByRole('figure', { name: '每月运动次数', exact: true });
  await expect(monthly.getByRole('button', { name: disabled.dictLabel, exact: true })).toBeVisible();
  await expect(monthly).not.toContainText(running);
  expect(calls).toEqual(['types','types']);
  await expect(page.getByRole('figure', { name: '运动类型分布' })).toContainText(disabled.dictLabel);
  await expect(page.getByRole('button', { name: '每日运动量类型', exact: true })).toContainText(disabled.dictLabel);
  await expect(page.locator('.record-type .title')).toHaveText(disabled.dictLabel);
  await page.getByRole('button', { name: '新增运动', exact: true }).click();
  const field = page.getByRole('button', { name: '选择运动类型', exact: true });
  await expect(field).toContainText('深蹲');
  await field.click();
  const picker = page.getByRole('dialog', { name: '选择运动', exact: true });
  await expect(picker.getByRole('button', { name: '模拟分组 / 深蹲', exact: true })).toBeVisible();
  await expect(picker.getByRole('button', { name: '模拟分组 / ' + disabled.dictLabel, exact: true })).toHaveCount(0);
});

test('运动类型加载失败可重试，统计返回空结果后才展示空态', async ({ page, apiMock }) => {
  const state = await prepare(page, apiMock, []);
  state.typesFail = true;
  await open(page);
  await expect(page.getByRole('alert')).toContainText('模拟运动类型加载失败');
  await expect(page.locator('.metric-skeleton')).toHaveCount(0);
  await expect(page.getByText('暂无数据', { exact: true })).toHaveCount(0);
  state.typesFail = false;
  const pending = gate();
  state.typesHold = pending;
  try {
    await page.getByRole('button', { name: '重试', exact: true }).click();
    await expect(page.locator('.metric-skeleton')).toHaveCount(2);
    await expect(page.getByRole('status', { name: '正在加载图表' })).toHaveCount(3);
  } finally { pending.release(); }
  await expect(page.locator('.metric-number')).toHaveText(['0', '0']);
  await expect(calendar(page).getByText('运动 0 天', { exact: true })).toBeVisible();
  await expect(page.getByText('暂无数据', { exact: true })).toHaveCount(3);
  expect(state.stats).toBe(1);
});

test('六周窄屏按类型排两行，三种不换行，五种后显示剩余类型数', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 850 });
  const categories = ['mdi:table-tennis', 'svg:push-up', 'mdi:run', 'svg:pull-up', 'mdi:bike', 'mdi:yoga', 'mdi:jump-rope']
    .map((icon, i) => ({ id: String(81 + i), dictLabel: '运动' + i, icon, isEnabled: 1 }));
  const rows = [];
  const days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
  days.forEach((date, i) => {
    for (let j = i; j >= 0; j--) rows.push(record(String(rows.length + 1), date, categories[j].id, 20 - j, ''));
  });
  rows.push(record('99', days[6], categories[0].id, 2, '同类型第二条'));
  const state = await prepare(page, apiMock, rows, days[6]);
  state.types = categories;
  await open(page);
  const card = calendar(page);
  await expect(card.getByText('运动 7 天', { exact: true })).toBeVisible();
  const layouts = [[1], [2], [3], [2, 2], [3, 2], [3, 2], [3, 2]];
  for (const [index, date] of days.entries()) {
    const labels = categories.slice(0, index + 1).map(type => type.dictLabel).join('、');
    const day = tile(card, date, index === 6 ? 8 : index + 1, labels);
    const lines = day.locator('.exercise-calendar-activity-icon');
    await expect(lines).toHaveCount(layouts[index].length);
    for (const [j, amount] of layouts[index].entries()) {
      await expect(lines.nth(j).locator('uni-image')).toHaveCount(amount);
    }
    await expect(day.locator('.exercise-calendar-small')).toHaveText(index >= 5 ? ['+' + (index - 4)] : []);
    const bounds = await stableBox(day);
    for (const line of await lines.all()) {
      const box = await stableBox(line);
      expect(box.x).toBeGreaterThanOrEqual(bounds.x);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
  }
  await card.screenshot({ path: info.outputPath('exercise-calendar-multiple.png') });
  await card.getByText('+2', { exact: true }).tap();
  await expect(detail(page, days[6]).locator('.exercise-day-row')).toHaveCount(8);
});

for (const width of [390, 768, 1440]) for (const color of ['light', 'dark']) {
  test(`月历图标与日期浮层 ${width} ${color}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: color });
    const state = await prepare(page, apiMock);
    const pendingTypes = gate();
    state.typesHold = pendingTypes;
    const pendingStats = gate();
    const pendingDetail = { ...gate(), date: earlier };
    state.statsHold = pendingStats;
    state.detailHold = pendingDetail;
    const card = calendar(page);
    const popup = detail(page, earlier);
    const following = page.getByRole('figure', { name: '每月运动次数', exact: true });
    try {
      await open(page);
      await expect(page.locator('.metric-skeleton')).toHaveCount(2);
      await expect(card.getByRole('status', { name: '正在加载运动日历' })).toBeVisible();
      await expect(page.getByRole('status', { name: '正在加载图表' })).toHaveCount(3);
      const recordsLoading = page.getByRole('status', { name: '正在加载运动记录', exact: true });
      await expect(recordsLoading).toBeVisible();
      await expect(recordsLoading.locator('.preview-card')).toHaveCount(2);
      await expect(recordsLoading.locator('.preview-bar')).toHaveCount(8);
      await expect(page.getByText('暂无数据', { exact: true })).toHaveCount(0);
      expect(state.stats).toBe(0);
      await page.screenshot({ path: info.outputPath('exercise-before-types.png') });
      pendingTypes.release();
      await expect(page.locator('.record-quantity')).toHaveCount(standardRows.length);
      await expect(recordsLoading).toHaveCount(0);
      await expect(card.locator('.exercise-calendar-grid')).toHaveAttribute('aria-busy', 'true');
      const loadingCard = await stableBox(card);
      const loadingChart = await stableBox(following);
      const gridWidth = (await stableBox(card.locator('.exercise-calendar-grid'))).width;
      expect(gridWidth).toBeCloseTo(loadingCard.width - 2 * spacing.card, 0);
      pendingStats.release();
      await expect(card.getByText('运动 2 天', { exact: true })).toBeVisible();
      await expect(card).not.toContainText('条记录');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(card).not.toContainText('当天模拟跑步');
      expect(state.queries).toEqual([]);
      expect((await stableBox(card)).height).toBeCloseTo(loadingCard.height, 0);
      expect((await stableBox(following)).y).toBeCloseTo(loadingChart.y, 0);

      const todayTile = tile(card, today, 1, '跑步');
      const earlierTile = tile(card, earlier, 3, '深蹲、跑步');
      await expect(todayTile).toHaveAttribute('aria-current', 'date');
      await expect(todayTile).toHaveAttribute('aria-expanded', 'false');
      await expect(todayTile.locator('.exercise-calendar-activity-icon uni-image')).toBeVisible();
      await expect(earlierTile.locator('.exercise-calendar-activity-icon uni-image')).toHaveCount(2);
      await expect(earlierTile.locator('.exercise-calendar-square')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(tile(card, '2026-12-09', 0).locator('.exercise-calendar-activity-icon')).toHaveCount(0);
      expect((await stableBox(todayTile)).width).toBeGreaterThanOrEqual(44);
      await expect(card.getByRole('button', { name: '2026-12-13，未来日期', exact: true })).toBeDisabled();
      await expect(card.getByRole('button', { name: '运动日历下个月', exact: true })).toBeDisabled();
      expect(await card.evaluate(node => getComputedStyle(node).backgroundColor)).toBe(color === 'dark' ? 'rgb(28, 30, 34)' : 'rgb(255, 255, 255)');
      await card.screenshot({ path: info.outputPath('exercise-calendar.png') });

      if (width === 1440) await earlierTile.press('Enter');
      else await earlierTile.tap();
      await expect(popup.getByRole('status', { name: '正在加载当天运动明细' })).toBeVisible();
      const loadingPopup = await stableBox(popup);
      pendingDetail.release();
      await expect(popup).toContainText('前日第一段跑步');
      await expect(popup.locator('.exercise-day-row')).toHaveCount(3);
      await expect(popup.getByText('深蹲', { exact: true })).toHaveCSS('color', color === 'dark' ? 'rgb(238, 238, 239)' : 'rgb(39, 39, 42)');
      const anchor = await stableBox(earlierTile);
      const panel = await stableBox(popup);
      expect(Math.min(Math.abs(panel.y - anchor.y - anchor.height), Math.abs(anchor.y - panel.y - panel.height))).toBeCloseTo(spacing.detail, 0);
      expect(panel.height).toBeGreaterThanOrEqual(loadingPopup.height);
      expect((await stableBox(following)).y).toBeCloseTo(loadingChart.y, 0);
      await page.screenshot({ path: info.outputPath('exercise-calendar-popover.png') });
      if (width === 1440) {
        await expect(popup).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(popup).toHaveCount(0);
        await expect(earlierTile).toBeFocused();
      } else if (width === 768) {
        await page.mouse.click(4, 4);
        await expect(popup).toHaveCount(0);
      } else await close(popup);

      await tile(card, '2026-12-09', 0).tap();
      const empty = detail(page, '2026-12-09');
      await expect(empty).toContainText('当天没有运动记录');
      await close(empty);
      const previous = card.getByRole('button', { name: '运动日历上个月', exact: true });
      await previous.tap();
      await expect(card.getByText('2026年11月', { exact: true })).toBeVisible();
      // 跑步有两条记录合计 21，超过深蹲单条 20，切月不预取明细。
      const priorTile = tile(card, historical, 3, '跑步、深蹲');
      await expect(priorTile).toHaveAttribute('aria-expanded', 'false');
      expect(state.queries.map(entry => entry.date)).toEqual([earlier]);
      await priorTile.tap();
      const prior = detail(page, historical);
      await expect(prior).toContainText('上个月模拟深蹲');
      await close(prior);
      await previous.tap();
      await expect(card.getByText('运动 0 天', { exact: true })).toBeVisible();
      await expect(card.locator('.exercise-calendar-activity-icon')).toHaveCount(0);
      expect(state.stats).toBe(1);
      expect(state.queries.map(entry => entry.date)).toEqual([earlier, historical]);
    } finally {
      pendingTypes.release();
      pendingStats.release();
      pendingDetail.release();
    }
  });
}

test('运动日历鼠标拖动跟手呈现相邻月，五周到六周始终等高', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await prepare(page, apiMock, [...standardRows, record('93', '2026-11-29', running, 1, '周日跑步')]);
  await open(page);
  const card = calendar(page);
  const current = tile(card, earlier, 3, '深蹲、跑步');
  const start = await stableBox(current);
  const before = await stableBox(card);
  const dx = 150;
  const x = start.x + start.width / 2, y = start.y + start.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 5 });
  await expect(card).toHaveAttribute('data-phase', 'dragging');
  await expect(card.getByText('2026年12月', { exact: true })).toBeVisible();
  const preview = card.locator('.exercise-calendar-preview');
  await expect(preview).toHaveAttribute('aria-hidden', 'true');
  await expect(preview.locator('#exercise-day-2026-11-29 .exercise-calendar-activity-icon')).toBeInViewport();
  const sunday = await preview.getByText('日', { exact: true }).boundingBox();
  const date = await preview.locator('#exercise-day-2026-11-29').boundingBox();
  expect(sunday.x + sunday.width / 2).toBeCloseTo(date.x + date.width / 2, 0);
  const pane = await preview.elementHandle();
  expect((await current.boundingBox()).x - start.x).toBeCloseTo(dx, 0);
  expect((await card.boundingBox()).height).toBeCloseTo(before.height, 0);
  await card.screenshot({ path: info.outputPath('exercise-calendar-drag.png') });
  await page.mouse.up();
  await expect(card.getByText('2026年11月', { exact: true })).toBeVisible();
  await expect(card).toHaveAttribute('data-phase', 'idle');
  expect(await pane.evaluate(el => el.isConnected && el.getAttribute('aria-hidden') === 'false')).toBe(true);
  expect((await stableBox(card)).height).toBeCloseTo(before.height, 0);
  await expect(tile(card, historical, 3, '跑步、深蹲')).toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.queries).toEqual([]);
  expect(state.stats).toBe(1);
});

test('四周的二月与五周的一月等高，日期行均分可用高度', async ({ page, apiMock }) => {
  await prepare(page, apiMock, standardRows, '2027-02-28');
  await open(page);
  const card = calendar(page);
  const rows = card.locator('.exercise-calendar-row');
  await expect(rows).toHaveCount(4);
  const before = await stableBox(card);
  const february = await stableBox(rows.first());
  await card.getByRole('button', { name: '运动日历上个月', exact: true }).tap();
  await expect(card.getByText('2027年1月', { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(5);
  expect((await stableBox(card)).height).toBeCloseTo(before.height, 0);
  expect((await stableBox(rows.first())).height * 5).toBeCloseTo(february.height * 4, 0);
});

test('日历左右滑跨年切月，短滑、取消和纵向滚动不切月也不打开明细', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const state = await prepare(page, apiMock, standardRows, '2027-01-01');
  const card = calendar(page);
  const january = tile(card, '2027-01-01', 0);
  const december = tile(card, earlier, 3, '深蹲、跑步');
  await open(page);
  await expect(january).toBeVisible();
  await swipeFrom(january, -100);
  await expect(january).toBeVisible();
  await swipeFrom(january, 90);
  await expect(card.getByText('2026年12月', { exact: true })).toBeVisible();
  await expect(card.getByText('运动 2 天', { exact: true })).toBeVisible();
  await swipeFrom(december, 28);
  await expect(card).toHaveAttribute('data-phase', 'idle');
  await expect(december).toBeVisible();
  await swipeFrom(december, 110, 0, true);
  await expect(card).toHaveAttribute('data-phase', 'idle');
  await expect(december).toBeVisible();
  await swipeFrom(december, -110);
  await expect(january).toBeVisible();
  await card.hover();
  await page.mouse.wheel(-100, 0);
  await expect(december).toBeVisible();
  expect(state.stats).toBe(1);
  expect(state.queries).toEqual([]);
  await december.tap();
  const popup = detail(page, earlier);
  await expect(popup).toContainText('前日深蹲');
  await close(popup);
  const before = await stableBox(card);
  await swipeFrom(december, 20, -95);
  await expect.poll(async () => (await card.boundingBox()).y).toBeLessThan(before.y);
  await expect(december).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.queries.map(entry => entry.date)).toEqual([earlier]);
});

test('浮层关闭后丢弃晚到明细，触底失败只重试当天失败页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const lots = Array.from({ length: 22 }, (_, index) => record(String(500 - index), earlier, running, index, `模拟第 ${index + 1} 条`));
  const state = await prepare(page, apiMock, [standardRows[0], ...lots]);
  const pending = { ...gate(), date: earlier };
  const card = calendar(page);
  const older = detail(page, earlier);
  const current = detail(page, today);
  try {
    await open(page);
    await expect(tile(card, today, 1, '跑步')).toBeVisible();
    state.detailHold = pending;
    await tile(card, earlier, 22, '跑步').tap();
    await expect(older.getByRole('status', { name: '正在加载当天运动明细' })).toBeVisible();
    const lateResponse = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === recordsPath && url.searchParams.get('startDate') === earlier;
    });
    await close(older);
    await tile(card, today, 1, '跑步').tap();
    await expect(current).toContainText('当天模拟跑步');
    state.detailHold = null;
    pending.release();
    await (await lateResponse).finished();
    await expect(current).toContainText('当天模拟跑步');
    await close(current);
    await tile(card, earlier, 22, '跑步').tap();
    const list = older.locator('.modal-scroll');
    await expect(list.locator('.exercise-day-row')).toHaveCount(20);
    state.detailFail = { date: earlier, page: 2 };
    await list.hover();
    await page.mouse.wheel(0, 3000);
    await expect(list.getByRole('alert')).toContainText('模拟明细查询失败');
    await expect(list.locator('.exercise-day-row')).toHaveCount(20);
    state.detailFail = null;
    await list.getByRole('button', { name: '重试加载', exact: true }).tap();
    await expect(list.locator('.exercise-day-row')).toHaveCount(22);
    await list.hover();
    await page.mouse.wheel(0, 3000);
    await expect(list.getByText('模拟第 22 条', { exact: true })).toBeInViewport();
    expect(state.queries.filter(entry => entry.date === earlier).map(entry => entry.page)).toEqual([1, 1, 2, 2]);
  } finally {
    pending.release();
  }
});

test('筛选同步到图标与浮层，下拉刷新及增删更新月历', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const state = await prepare(page, apiMock);
  const card = calendar(page);
  await open(page);
  await expect(tile(card, earlier, 3, '深蹲、跑步')).toBeVisible();
  await page.getByRole('button', { name: '筛选运动记录', exact: true }).tap();
  const filters = page.getByRole('dialog', { name: '筛选', exact: true });
  await filters.getByRole('button', { name: '运动类型', exact: true }).tap();
  await page.getByRole('dialog', { name: '选择运动类型' }).getByRole('button', { name: '模拟分组 / 跑步', exact: true }).click();
  await filters.getByRole('button', { name: '确定', exact: true }).tap();
  await expect(card.getByText('运动 2 天', { exact: true })).toBeVisible();
  await tile(card, earlier, 2, '跑步').tap();
  const previous = detail(page, earlier);
  await expect(previous).toContainText('前日第二段跑步');
  await expect(previous).not.toContainText('前日深蹲');
  expect(state.queries).toContainEqual({ date: earlier, page: 1, type: running });
  await close(previous);

  const pending = gate();
  state.statsHold = pending;
  try {
    const before = await stableBox(card);
    await pullDown(page, '.mobile-page-scroll');
    await expectAnnouncementOnly(page.getByRole('status', { name: '正在更新统计', exact: true }));
    await expect(tile(card, today, 1, '跑步')).toBeVisible();
    expect((await stableBox(card)).height).toBeCloseTo(before.height, 0);
  } finally {
    state.statsHold = null;
    pending.release();
  }
  await expect(page.getByRole('status', { name: '正在更新统计', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: '新增运动', exact: true }).tap();
  const add = page.getByRole('dialog', { name: '新增运动记录', exact: true });
  await add.getByRole('spinbutton', { name: '运动数量' }).fill('8');
  await add.getByRole('textbox', { name: '备注' }).fill('新增当天运动');
  await add.getByRole('button', { name: '保存', exact: true }).tap();
  await expect(add).toHaveCount(0);
  await expect(page.locator('.record-group').first().locator('.record-total')).toHaveText('13');
  await tile(card, today, 2, '跑步').tap();
  const current = detail(page, today);
  await expect(current).toContainText('新增当天运动');
  await close(current);
  await page.getByRole('button', { name: '批量选择', exact: true }).tap();
  await page.locator('.record-row').filter({ hasText: '新增当天运动' }).getByRole('checkbox').tap();
  await page.getByRole('button', { name: '删除所选 1 条记录', exact: true }).tap();
  await page.getByRole('dialog').getByRole('button', { name: '确定', exact: true }).tap();
  await tile(card, today, 1, '跑步').tap();
  await expect(page.locator('.record-group').first().locator('.record-total')).toHaveCount(0);
  await expect(current).toContainText('当天模拟跑步');
  await expect(current).not.toContainText('新增当天运动');
  await close(current);
  await page.getByRole('button', { name: '筛选运动记录', exact: true }).tap();
  await selectCalendarDate(page, filters.locator('.calendar-trigger[aria-label="结束日期"]'), earlier);
  await filters.getByRole('button', { name: '确定', exact: true }).tap();
  await expect(card.getByText('运动 1 天', { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: today + '，筛选范围外', exact: true })).toBeDisabled();
  await expect(tile(card, earlier, 2, '跑步')).toHaveAttribute('aria-expanded', 'false');
});

test('窄屏跨年月和打开浮层后首次失败可重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  const state = await prepare(page, apiMock, standardRows, '2027-01-01');
  const card = calendar(page);
  await open(page);
  await expect(card.getByText('2027年1月', { exact: true })).toBeVisible();
  expect((await stableBox(tile(card, '2027-01-01', 0))).width).toBeGreaterThanOrEqual(44);
  state.detailFail = { date: today, page: 1 };
  await card.getByRole('button', { name: '运动日历上个月', exact: true }).tap();
  await expect(card.getByText('2026年12月', { exact: true })).toBeVisible();
  await tile(card, today, 1, '跑步').tap();
  const current = detail(page, today);
  await expect(current.getByRole('alert')).toContainText('模拟明细查询失败');
  state.detailFail = null;
  await current.getByRole('button', { name: '重试', exact: true }).tap();
  await expect(current).toContainText('当天模拟跑步');
  await close(current);
  state.emptyDetailDate = today;
  await tile(card, today, 1, '跑步').tap();
  await expect(current).toContainText('当天没有运动记录');
  await expect(current.getByText('1 条记录', { exact: true })).toHaveCount(0);
  await close(current);
  await card.getByRole('button', { name: '运动日历下个月', exact: true }).tap();
  await expect(card.getByText('2027年1月', { exact: true })).toBeVisible();
  await tile(card, '2027-01-01', 0).tap();
  await expect(detail(page, '2027-01-01')).toContainText('当天没有运动记录');
});

test('同名运动筛选按 ID 更新记录、统计、日历和新增默认类型，关闭草稿保持原状', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await prepare(page, apiMock);
  state.types = types.map(type => ({ ...type, dictLabel: '同名训练' }));
  await open(page);
  await expect(page.locator('.record-quantity')).toHaveCount(standardRows.length);
  const filters = page.getByRole('dialog', { name: '筛选', exact: true });
  const trigger = page.getByRole('button', { name: '筛选运动记录', exact: true });
  const picker = page.getByRole('dialog', { name: '选择运动类型', exact: true });
  async function selectSecond() {
    await trigger.click();
    const field = filters.getByRole('button', { name: '运动类型', exact: true });
    await expect(field).toContainText('全部类型');
    await field.click();
    const options = picker.getByRole('button', { name: '模拟分组 / 同名训练', exact: true });
    await expect(options).toHaveCount(2);
    await options.nth(1).click();
    await expect(picker).toHaveCount(0);
  }
  await selectSecond();
  await filters.getByRole('button', { name: '关闭筛选' }).click();
  await expect(filters).toHaveCount(0);
  expect(state.stats).toBe(1);
  await selectSecond();
  const statistics = page.waitForRequest(request => new URL(request.url()).pathname === statPath);
  const records = page.waitForRequest(request => new URL(request.url()).pathname === recordsPath);
  await filters.getByRole('button', { name: '确定', exact: true }).click();
  for (const request of await Promise.all([statistics, records])) {
    expect(new URL(request.url()).searchParams.get('exerciseTypeId')).toBe(squat);
  }
  await expect(page.locator('.record-header')).toHaveCount(2);
  await page.getByRole('button', { name: '每日运动量类型', exact: true }).click();
  const chart = page.getByRole('dialog', { name: '选择每日运动量类型', exact: true });
  await expect(chart.getByRole('button', { name: '同名训练' })).toHaveCount(1);
  await expect(chart.getByRole('button', { name: '同名训练' })).toHaveAttribute('aria-pressed', 'true');
  await chart.getByRole('button', { name: '关闭', exact: true }).click();
  await tile(calendar(page), earlier, 1, '同名训练').tap();
  await expect(detail(page, earlier)).toContainText('前日深蹲');
  expect(state.queries).toEqual([{ date: earlier, page: 1, type: squat }]);
  await close(detail(page, earlier));
  await page.getByRole('button', { name: '新增运动', exact: true }).click();
  await page.getByRole('button', { name: '选择运动类型', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '选择运动', exact: true })
    .getByRole('button', { name: '同名训练' }).nth(1)).toHaveAttribute('aria-pressed', 'true');
});

test('运动列表和当天明细的未知总数短页继续、失败只手动重试、重复 ID 更新到空页停止', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const first = record('81', earlier, running, 9, '旧的运动描述');
  const second = record('82', earlier, running, 3, '第二条跑步');
  const state = await prepare(page, apiMock, [first, second]);
  const main = [], day = [];
  state.pages = ({ date, page }) => {
    const calls = date ? day : main;
    calls.push(page);
    if (page === 2 && calls.length === 2) return fail('模拟短页失败');
    return ok({ items: page === 1 ? [first] : page === 2 ? [{ ...first, description: '新的运动描述' }, second] : [], total: null });
  };
  await open(page);
  await expect(page.locator('.record-header')).toHaveCount(1);
  await expect(page.locator('.record-total')).toHaveText('12');
  await expect(page.locator('.record-progress')).toHaveText('已加载 1 / 2 条');
  await expect(page.locator('.bar-label')).toHaveText('9');
  await tile(calendar(page), earlier, 2, '跑步').tap();
  const popup = detail(page, earlier);
  await expect(popup.getByRole('alert')).toContainText('模拟短页失败');
  await expect(popup).toContainText('旧的运动描述');
  expect(day).toEqual([1, 2]);
  await popup.getByRole('button', { name: '重试加载' }).click();
  await expect(popup).toContainText('第二条跑步');
  await expect(popup).toContainText('新的运动描述');
  await expect(popup).not.toContainText('旧的运动描述');
  await expect.poll(() => day).toEqual([1, 2, 2, 3]);
  await close(popup);
  await waitForMotion(page);
  const scroll = page.locator('.mobile-page-scroll .uni-scroll-view[style]').first();
  const wheel = async bottom => {
    await scroll.hover();
    await page.mouse.wheel(0, bottom ? 20000 : -600);
    await expect.poll(() => scroll.evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight < 60)).toBe(bottom);
  };
  // 首次触底后 LoadMore 会新增一行，核对新出现的按钮确实在视口内。
  await scroll.hover();
  await page.mouse.wheel(0, 20000);
  await expect(page.getByRole('alert')).toContainText('模拟短页失败');
  await expect(page.getByRole('button', { name: '重试加载' })).toBeInViewport();
  await wheel(false);
  await wheel(true);
  expect(main).toEqual([1, 2]);
  await page.getByRole('button', { name: '重试加载' }).click();
  await expect(page.locator('.bar-label')).toHaveText(['9', '3']);
  await expect(page.locator('.record-progress')).toHaveCount(0);
  await expect(page.locator('.record-region')).toContainText('新的运动描述');
  await expect(page.locator('.record-total')).toHaveText('12');
  await expect(page.locator('.record-region')).not.toContainText('旧的运动描述');
  await wheel(false);
  await wheel(true);
  await expect.poll(() => main).toEqual([1, 2, 2, 3]);
  await wheel(false);
  await wheel(true);
  expect(main).toEqual([1, 2, 2, 3]);
  expect(state.stats).toBe(1);
});

for (const [width,colorScheme] of [[390,'light'],[768,'dark']]) {
  test('运动整组筛选覆盖统计和日历明细，快捷入口与别名只选二级 ' + width, async ({ page,apiMock }, info) => {
    await page.setViewportSize({width,height:880});
    await page.emulateMedia({colorScheme});
    const state = await prepare(page,apiMock,[...standardRows, record('93',earlier,'95',3,'前日快走')]);
    const walk = '9223372036854775101', legs = '9223372036854775102';
    const groups = [
      '走跑与户外','腿臀训练','骑行与有氧','球类与飞盘','操课与舞蹈','传统健身与舒展',
      '全身训练','胸部训练','背部训练','肩臂训练','腹部与核心','其他运动',
    ].map((dictLabel,i) => ({ id: String(BigInt(walk) + BigInt(i)),dictLabel }));
    state.types = [
      {id:'95',parentId:walk,dictLabel:'健走',extraData:'{"aliases":["快走"]}'},
      {id:'98',parentId:walk,dictLabel:'越野跑',isEnabled:0,recentRank:1},
      {...types[0],parentId:walk,recentRank:2}, {...types[1],parentId:legs,frequentRank:1},
      ...groups.slice(2).map((item,i) => ({id:String(300+i),dictLabel:'运动'+i,parentId:item.id})),
    ];
    state.directory = () => ok([...groups,...state.types]);
    await open(page);
    await page.getByRole('button',{name:'筛选运动记录',exact:true}).click();
    const sheet = page.getByRole('dialog',{name:'筛选',exact:true});
    const field = sheet.getByRole('button',{name:'运动类型',exact:true});
    await field.click();
    const picker = page.getByRole('dialog',{name:'选择运动类型',exact:true});
    await expect(picker.getByRole('button',{name:'走跑与户外 / 越野跑'})).toBeVisible();
    await picker.getByRole('button',{name:'全部走跑与户外'}).click();
    await expect(field).toContainText('走跑与户外');
    const summary = page.waitForRequest(req => new URL(req.url()).pathname === statPath);
    await sheet.getByRole('button',{name:'确定',exact:true}).click();
    expect(new URL((await summary).url()).searchParams.get('exerciseTypeId')).toBe(walk);
    await expect(page.locator('.metrics')).not.toContainText('运动量');
    await tile(calendar(page),earlier,3,'跑步、健走').click();
    const day=detail(page,earlier);
    await expect(day).toContainText('前日第二段跑步');
    await expect(day).toContainText('前日快走');
    await expect(day).not.toContainText('前日深蹲');
    expect(state.queries).toContainEqual({date:earlier,page:1,type:walk});
    await close(day);
    await page.getByRole('button',{name:'新增运动',exact:true}).click();
    const selected=page.getByRole('button',{name:'选择运动类型',exact:true});
    await expect(selected.locator('.exercise-type-value')).toHaveText('跑步');
    await selected.click();
    const add=page.getByRole('dialog',{name:'选择运动',exact:true});
    await expect(add.getByRole('button',{name:'全部走跑与户外'})).toHaveCount(0);
    await expect(add.getByText('越野跑')).toHaveCount(0);
    await expect(add.getByRole('button',{name:'最近 · 跑步'})).toBeVisible();
    await expect(add.getByRole('button',{name:'常用 · 深蹲'})).toBeVisible();
    await expect(add.getByRole('group',{name:'运动分组'}).getByRole('button')).toHaveCount(12);
    await waitForMotion(page);
    await add.screenshot({path:info.outputPath('exercise-groups.png')});
    await add.getByRole('button',{name:'常用 · 深蹲'}).tap();
    await expect(selected.locator('.exercise-type-value')).toHaveText('深蹲');
    await selected.click();
    await add.getByRole('button',{name:'最近 · 跑步'}).tap();
    await expect(selected.locator('.exercise-type-value')).toHaveText('跑步');
    await selected.click();
    await add.getByRole('button',{name:'腿臀训练',exact:true}).click();
    await expect(add.getByRole('button',{name:'腿臀训练 / 深蹲'})).toBeVisible();
    await add.getByRole('textbox',{name:'搜索运动',exact:true}).fill('快走');
    await add.getByRole('button',{name:'走跑与户外 / 健走'}).click();
    await expect(selected.locator('.exercise-type-value')).toHaveText('健走');
  });
}
