const { test, expect } = require('./support/test');
const { capturePageMotion, waitForMotion } = require('./support/motion');
const { expectSwipeEdges, stableBox } = require('./support/geometry');
const { expectAnnouncementOnly } = require('./support/loading');
const { touchFrom } = require('./support/filter-drag');
const { expectSavePill } = require('./support/save-pill');
const spacing = require('../../src/styles/spacing.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const root = '/api/daily-status-records';
const byName = (page, name) => page.getByRole('button', { name, exact: true });
const day = (page, number) => page.locator('.calendar .date').filter({ has: page.locator('.number').getByText(String(number), { exact: true }) });
const token = 'aio-life-mobile.access-token.v1';

async function setup(page, apiMock, options = {}) {
  await page.clock.install({ time: new Date(2026, 11, 26, 12) });
  await page.setViewportSize({ width: options.width || 390, height: options.height || 844 });
  await page.emulateMedia({ colorScheme: options.dark ? 'dark' : 'light' });
  await page.addInitScript(key => localStorage.setItem(key, 'daily-status-fixture'), token);
  const records = new Map(), history = new Map(), writes = [];
  const text = ['上班', '出差', '休息', '徒步', '居家', '请假'];
  const keys = ['work', 'flight', 'rest', 'walk', 'home', 'leave'];
  let sequence = 0;
  function remember(row) {
    const { statusText, stickerKey } = row;
    history.delete(statusText);
    history.set(statusText, { statusText, stickerKey });
    return row;
  }
  function insert(statusDate, statusText, stickerKey) {
    const id = String(9100000000000000n + BigInt(++sequence));
    const item = { id, statusText, stickerKey, statusDate };
    records.set(statusDate, item);
    return remember(item);
  }
  if (!options.empty) {
    [0,0,1,1,2,3,4,0,0,5,0,2,2,1,1,4,0,0,3,2,0,0,4,2,5,1].forEach((idx, i) =>
      insert('2026-12-' + String(i+1).padStart(2, '0'), text[idx], keys[idx]));
  }
  if (options.adjacent) {
    insert('2026-11-20', '居家', 'home');
    insert('2027-01-04', '出差', 'flight');
    insert('2027-01-05', '上班', 'work');
  }
  const rows = (start, end) => [...records.values()].filter(row => row.statusDate >= start && row.statusDate <= end);
  const handlers = {
    'GET /api/user/info': ok({ id: '7', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/auth/secondary-lock/unlocks': ok({}),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/menu/all': ok([{ path: '/record/daily-status', meta: { title: '每日状态', menuId: '1514' } }]),
    ['GET ' + root]: async request => {
      const query = new URL(request.url()).searchParams;
      const result = rows(query.get('startDate'), query.get('endDate'));
      if (options.readYear) await options.readYear(query.get('startDate'));
      if (options.gate) await options.gate;
      return ok(result);
    },
    ['GET ' + root + '/options']: async request => {
      const query = new URL(request.url()).searchParams;
      const size = Number(query.get('pageSize'));
      const number = Number(query.get('page'));
      if (options.readHistory) return options.readHistory(number, size);
      if (options.historyGate) await options.historyGate;
      const offset = (number - 1) * size;
      return ok({ items: [...history.values()].reverse().slice(offset, offset+size), total: history.size });
    },
    ['POST ' + root]: async request => {
      const body = request.postDataJSON();
      writes.push(body);
      if (options.saveGate) await options.saveGate;
      return ok(insert(body.statusDate, body.statusText, body.stickerKey));
    },
    ['POST ' + root + '/batch']: request => {
      const body = request.postDataJSON();
      writes.push(body);
      const skippedCount = rows(body.startDate, body.endDate).length;
      for (const d = new Date(body.startDate); d <= new Date(body.endDate); d.setUTCDate(d.getUTCDate()+1)) {
        const date = d.toISOString().slice(0, 10);
        if (!records.has(date)) insert(date, body.statusText, body.stickerKey);
      }
      const result = rows(body.startDate, body.endDate);
      return ok({ insertedCount: result.length - skippedCount, skippedCount, records: result });
    },
  };
  for (const row of records.values()) {
    handlers['PUT ' + root + '/' + row.id] = req => {
      const body = req.postDataJSON();
      writes.push(body);
      return ok(remember(Object.assign(row,body)));
    };
    handlers['DELETE ' + root + '/' + row.id] = () => {
      records.delete(row.statusDate);
      return ok(null);
    };
  }
  apiMock(handlers);
  await page.goto('/#/pages/daily-status/index');
  return { writes, records };
}
async function shot(page, info, name) {
  await expect.poll(() => page.locator('.status-sticker img').evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
}

test('空周日期居中，纯文字保持紧凑，贴纸只撑高所在周', async ({ page, apiMock }, info) => {
  await setup(page, apiMock, { empty: true, width: 400, height: 890 });
  const stickerDay = day(page, 12);
  const textDay = day(page, 23);
  await expect(stickerDay).toBeEnabled();
  const empty = await stableBox(stickerDay);
  const number = await stableBox(stickerDay.locator('.number'));
  expect(empty.width).toBeGreaterThanOrEqual(spacing.controlMin);
  expect(empty.height).toBeGreaterThanOrEqual(spacing.controlMin);
  expect(empty.height).toBeLessThanOrEqual(spacing.controlMin + spacing.card * 2);
  expect(number.y + number.height / 2).toBeCloseTo(empty.y + empty.height / 2, 0);
  await shot(page, info, 'empty-month');

  await textDay.click();
  await page.locator('.field input').fill('调休');
  await byName(page, '保存').click();
  await expect(textDay).toContainText('调休');
  expect((await stableBox(textDay)).height).toBe(empty.height);

  await stickerDay.click();
  await byName(page, '日常').click();
  await byName(page, '居家').click();
  await byName(page, '保存').click();
  await expect(stickerDay).toContainText('居家');
  await expect(stickerDay.locator('.status-sticker')).toBeVisible();
  const filled = await stableBox(stickerDay);
  const label = await stableBox(stickerDay.locator('.word'));
  expect(filled.height).toBeGreaterThan(empty.height);
  expect(label.y + label.height).toBeLessThanOrEqual(filled.y + filled.height);
  const neighbor = await stableBox(day(page, 11).locator('.number'));
  expect((await stableBox(stickerDay.locator('.number'))).y).toBe(neighbor.y);
  expect((await stableBox(day(page, 14))).height).toBe(empty.height);
  await shot(page, info, 'sparse-month');
});

test('每日状态保存始终可点，空白提示，连续点击只写入一次，未修改直接关闭', async ({ page, apiMock }) => {
  const pending = Promise.withResolvers();
  const { writes } = await setup(page, apiMock, { empty: true, saveGate: pending.promise });
  const editor = page.getByRole('dialog', { name: '12月27日', exact: true });
  const save = byName(editor, '保存');
  try {
    await day(page, 27).click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.locator('uni-toast')).toHaveText('请输入状态或选择贴纸');
    await expect(editor).toBeVisible();
    expect(writes).toHaveLength(0);
    await byName(editor, '居家').click();
    await expect(editor.locator('.field input')).toHaveValue('居家');
    await save.dblclick();
    await expect(save).toHaveAttribute('aria-busy', 'true');
    await expect(save).toHaveCSS('opacity', '1');
  } finally { pending.resolve(); }
  await expect(day(page, 27)).toContainText('居家');
  await day(page, 27).click();
  await expect(save).toBeEnabled();
  await expect(save).toHaveCSS('opacity', '1');
  await save.click();
  await expect(editor).toHaveCount(0);
  expect(writes).toEqual([{ statusDate: '2026-12-27', statusText: '居家', stickerKey: 'home' }]);
});

test('每日状态从空白录入，图标建议、历史复用和跨年批量', async ({ page, apiMock }, info) => {
  const { writes, records } = await setup(page, apiMock, { empty: true });
  const click = name => byName(page, name).click();
  const field = page.locator('.field input');
  await day(page, 30).click();
  await expect(field).toBeVisible();
  await expect(field).not.toBeFocused();
  await expect(page.locator('.sticker-button')).toHaveCount(12);
  await shot(page, info, 'daily');
  await click('休息');
  await expect(field).toHaveValue('休息');
  await click('居家');
  await expect(field).toHaveValue('居家');
  await field.fill('  在家办公  ');
  await click('工作');
  await click('远程');
  await expect(field).toHaveValue('  在家办公  ');
  await click('保存');
  await expect(day(page,30)).toContainText('在家办公');
  expect(writes).toEqual([{ statusDate: '2026-12-30', statusText: '在家办公', stickerKey: 'remote' }]);
  await day(page,29).click();
  await click('在家办公');
  await expect(field).toHaveValue('在家办公');
  await click('移除贴纸');
  await expect(field).toHaveValue('在家办公');
  await click('取消');
  await expect(field).toHaveCount(0);
  expect(writes).toHaveLength(1);
  await click('批量');
  await day(page,29).click();
  await click('下个月');
  await day(page,1).click();
  await expect(page.getByText('可填 3 天 · 跳过 1 天')).toBeVisible();
  await click('在家办公');
  await shot(page, info, 'batch');
  await click('保存');
  await expect(day(page,1)).toContainText('在家办公');
  expect(writes[1]).toEqual({startDate:'2026-12-29',endDate:'2027-01-01',statusText:'在家办公',stickerKey:'remote'});
  expect(records.size).toBe(4);
  await click('今天');
  await expect(day(page,31)).toContainText('在家办公');
});

test('每日状态只换图、统计筛选、回到日期和明确删除', async ({ page, apiMock }, info) => {
  const { writes, records } = await setup(page, apiMock);
  const click = name => byName(page,name).click();
  await expect(page.locator('.calendar .word')).toHaveCount(26);
  await shot(page,info,'calendar');
  await day(page,17).click();
  await expect(page.locator('.option')).toHaveCount(6);
  await shot(page,info,'edit');
  await click('工作');
  await click('远程');
  await click('保存');
  await expect(page.locator('.field input')).toHaveCount(0);
  expect(writes[0]).toEqual({stickerKey:'remote'});
  expect(records.get('2026-12-18').stickerKey).toBe('work');
  await click('统计');
  await expect(page.locator('.count')).toHaveText('26');
  await expect(byName(page,'出差，5 天，19.2%')).toBeVisible();
  await shot(page,info,'stats');
  await click('年');
  await expect(page.locator('.stats-pager')).toHaveAttribute('data-phase', 'idle');
  await expect(byName(page, '年')).toHaveAttribute('aria-pressed', 'true');
  await click('出差，5 天，19.2%');
  await expect(page.locator('.count')).toHaveText('5');
  await shot(page,info,'year');
  await click('12月，出差 5 天');
  await expect(page.locator('.stats-pager')).toHaveAttribute('data-phase', 'idle');
  await expect(byName(page, '月')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.map-number.solid')).toHaveCount(5);
  await click('12月4日 周五，出差');
  await click('清空文字');
  await page.locator('.field input').press('Enter');
  await expect(byName(page,'删除记录')).toBeVisible();
  await expect(byName(page,'删除记录').locator('.mobile-button-pill-surface')).toHaveCSS('background-color', 'rgb(220, 53, 69)');
  expect(records.size).toBe(26);
  await click('删除记录');
  await expect(page.locator('.calendar .word')).toHaveCount(25);
  await click('统计');
  await expect(byName(page,'出差，4 天，16%')).toBeVisible();
});

for (const [width, height] of [[360,780], [768,1024], [1280,860]]) for (const dark of [false, true]) {
  test('每日状态加载布局和主题 ' + width + (dark ? ' dark' : ' light'), async ({ page,apiMock },info) => {
    const calendarGate = Promise.withResolvers();
    const historyGate = Promise.withResolvers();
    await setup(page,apiMock,{ width,height,dark,gate: calendarGate.promise,historyGate: historyGate.promise });
    const calendar = page.locator('.calendar');
    let before;
    try {
      await expect(calendar.locator('.skeleton-label').first()).toBeVisible();
      before = await stableBox(calendar);
    } finally { calendarGate.resolve(); }
    await expect(calendar.locator('.word')).toHaveCount(26);
    expect(Math.abs((await calendar.boundingBox()).height - before.height)).toBeLessThan(2);
    await shot(page,info,'calendar');
    await day(page,26).click();
    const dialog = page.getByRole('dialog', { name: '12月26日', exact: true });
    const pending = dialog.getByRole('status', { name: '正在加载历史', exact: true });
    const positions = () => dialog.evaluate(panel => Array.from(panel.querySelectorAll('.options .option-cell'), node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height];
    }));
    let placeholders, footer;
    try {
      await expect(pending.locator('.history-sticker')).toHaveCount(6);
      await expect(pending.locator('.history-name')).toHaveCount(6);
      await expect(pending.locator('.pill, .outline')).toHaveCount(0);
      expect(await pending.evaluate(region => Array.from(region.querySelectorAll('.option-cell')).every(cell => {
        const style = getComputedStyle(cell);
        return style.borderWidth === '0px' && style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.boxShadow === 'none';
      }))).toBe(true);
      await expect(pending.getByRole('button')).toHaveCount(0);
      await expect(dialog.locator('.loading-track, .loading-dots')).toHaveCount(0);
      await waitForMotion(page);
      footer = await stableBox(byName(dialog, '保存'));
      placeholders = await positions();
      expect(new Set(placeholders.map(row => row[0])).size).toBe(3);
      expect(new Set(placeholders.map(row => row[1])).size).toBe(2);
      await shot(page, info, 'history-loading');
    } finally { historyGate.resolve(); }
    await expect(page.locator('.option')).toHaveCount(6);
    await expect(pending).toHaveCount(0);
    await expect(dialog.locator('.option .outline')).toHaveCount(5);
    await expect(dialog.locator('.option .solid')).toHaveCount(1);
    expect(await stableBox(byName(dialog, '保存'))).toEqual(footer);
    expect(await positions()).toEqual(placeholders);
    await shot(page,info,'editor');
    const tabs = await stableBox(page.locator('.tabs .category-tabs'));
    const last = await stableBox(byName(page,'休闲'));
    expect(last.x + last.width).toBeLessThanOrEqual(tabs.x + tabs.width + 1);
    await byName(page,'休闲').click();
    await expect(page.locator('.sticker-button')).toHaveCount(12);
    await expect(dialog.locator('.field input')).toHaveValue('出差');
    await byName(page,'取消').click();
    await byName(page,'统计').click();
    await expect(page.locator('.count')).toHaveText('26');
    await shot(page,info,'stats');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const [width, height] of [[440,844], [768,1024], [1280,860]]) for (const dark of [false, true]) {
  test(`首次使用直接展示日常贴纸，空历史返回时保持原位 ${width} ${dark ? 'dark' : 'light'}`, async ({ page, apiMock }, info) => {
    const history = Promise.withResolvers();
    await setup(page, apiMock, { empty: true, width, height, dark, historyGate: history.promise });
    const editor = page.getByRole('dialog', { name: '12月27日', exact: true });
    const tabs = editor.locator('.tabs');
    const positions = () => editor.evaluate(panel => {
      const boxes = selector => Array.from(panel.querySelectorAll(selector), node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y, width, height];
      });
      return { tabs: boxes('.tabs [role="button"]'), stickers: boxes('.sticker-button'), footer: boxes('.form-actions') };
    });
    let before;
    try {
      await day(page, 27).click();
      await expect(tabs).toHaveAttribute('aria-busy', 'true');
      await expect(byName(tabs, '最近')).toHaveCount(0);
      await expect(byName(tabs, '日常')).toHaveAttribute('aria-pressed', 'true');
      await expect(editor.locator('.history-skeleton, .loading-dots')).toHaveCount(0);
      await expect(editor.locator('.sticker-button')).toHaveCount(12);
      await expect(byName(editor, '居家')).toBeEnabled();
      await waitForMotion(page);
      await stableBox(byName(editor, '保存'));
      before = await positions();
      expect(before.tabs).toHaveLength(6);
      expect(new Set(before.stickers.map(row => row[0])).size).toBe(6);
      expect(new Set(before.stickers.map(row => row[1])).size).toBe(2);
      await editor.screenshot({ path: info.outputPath('daily-pending.png') });
    } finally { history.resolve(); }
    await expect(tabs).toHaveAttribute('aria-busy', 'false');
    await expect(byName(tabs, '最近')).toHaveCount(0);
    await expect(byName(tabs, '日常')).toHaveAttribute('aria-pressed', 'true');
    await waitForMotion(page);
    expect(await positions()).toEqual(before);
    const save = byName(editor, '保存');
    await expect(save).toBeEnabled();
    await expect(save).toHaveCSS('opacity', '1');
    await expectSavePill(save, dark);
    await editor.screenshot({ path: info.outputPath('daily-ready.png') });
  });
}

test('空月历重试历史时直接使用日常贴纸，空响应不清除选择', async ({ page, apiMock }) => {
  const retry = Promise.withResolvers();
  const pages = [];
  await setup(page, apiMock, { empty: true, readHistory: async number => {
    pages.push(number);
    if (pages.length === 1) return { json: { code: 1, message: '模拟历史暂不可用', data: null } };
    await retry.promise;
    return ok({ items: [], total: 0 });
  } });
  const editor = page.getByRole('dialog');
  try {
    await day(page, 27).click();
    await expect(editor.getByRole('alert')).toContainText('模拟历史暂不可用');
    await byName(editor, '重试').click();
    await expect(editor.locator('.tabs')).toHaveAttribute('aria-busy', 'true');
    await expect(byName(editor, '最近')).toHaveCount(0);
    await expect(editor.locator('.history-skeleton')).toHaveCount(0);
    await byName(editor, '休息').click();
  } finally { retry.resolve(); }
  await expect(editor.locator('.tabs')).toHaveAttribute('aria-busy', 'false');
  await expect(byName(editor, '休息')).toHaveAttribute('aria-pressed', 'true');
  await expect(byName(editor, '保存')).toBeEnabled();
  expect(pages).toEqual([1, 1]);
});

for (const action of ['未操作', '聚焦输入框', '输入文字', '点选贴纸', '切换分类']) {
  test(`空月历也查询其他月份的历史，迟到响应尊重当前选择 ${action}`, async ({ page, apiMock }) => {
    const history = Promise.withResolvers();
    await setup(page, apiMock, { empty: true, readHistory: async () => {
      await history.promise;
      return ok({ items: [{ statusText: '上月出差', stickerKey: 'flight' }], total: 1 });
    } });
    const editor = page.getByRole('dialog');
    const field = editor.locator('.field input');
    try {
      await day(page, 27).click();
      await expect(byName(editor, '居家')).toBeVisible();
      if (action === '聚焦输入框') {
        await field.click();
        await expect(field).toBeFocused();
      }
      if (action === '输入文字') await field.fill('模拟草稿');
      if (action === '点选贴纸') await byName(editor, '居家').click();
      if (action === '切换分类') await byName(editor, '工作').click();
    } finally { history.resolve(); }
    const recent = byName(editor, '最近');
    await expect(recent).toBeVisible();
    const selected = action === '未操作' ? '最近' : action === '切换分类' ? '工作' : '日常';
    await expect(byName(editor, selected)).toHaveAttribute('aria-pressed', 'true');
    if (action === '聚焦输入框') await expect(field).toBeFocused();
    if (action === '输入文字') await expect(field).toHaveValue('模拟草稿');
    if (action === '点选贴纸') await expect(byName(editor, '居家')).toHaveAttribute('aria-pressed', 'true');
    if (action === '切换分类') await expect(byName(editor, '远程')).toBeVisible();
    if (action !== '未操作') await recent.click();
    await byName(editor, '上月出差').click();
    await expect(field).toHaveValue('上月出差');
  });
}

test('历史首载失败时保留草稿，重试显示骨架，再次打开时保留可选内容', async ({ page, apiMock }, info) => {
  const first = Promise.withResolvers(), retry = Promise.withResolvers(), refresh = Promise.withResolvers();
  const requests = [];
  const items = [{ statusText: '在家办公', stickerKey: 'remote' }];
  await setup(page, apiMock, { width: 440, readHistory: async number => {
    requests.push(number);
    if (requests.length === 1) {
      await first.promise;
      return { json: { code: 1, message: '模拟历史暂不可用', data: null } };
    }
    await (requests.length === 2 ? retry.promise : refresh.promise);
    return ok({ items, total: 1 });
  } });
  const editor = page.getByRole('dialog');
  const pending = editor.getByRole('status', { name: '正在加载历史', exact: true });
  const field = editor.locator('.field input');
  try {
    await day(page, 27).click();
    await expect(pending).toBeVisible();
    await waitForMotion(page);
    await shot(page, info, 'recent-options');
    const footer = await stableBox(byName(editor, '保存'));
    await field.fill('模拟草稿');
    first.resolve();
    await expect(editor.getByRole('alert')).toContainText('模拟历史暂不可用');
    await byName(editor, '重试').click();
    await expect(pending.locator('.history-option')).toHaveCount(6);
    await expect(pending.locator('.outline')).toHaveCount(0);
    await expect(field).toHaveValue('模拟草稿');
    expect(await stableBox(byName(editor, '保存'))).toEqual(footer);
    retry.resolve();
    await expect(byName(editor, '在家办公')).toBeVisible();
    expect(await stableBox(byName(editor, '保存'))).toEqual(footer);
    await byName(editor, '取消').click();
    await expect(editor).toHaveCount(0);
    await day(page, 28).click();
    await expectAnnouncementOnly(editor.getByRole('status', { name: '正在更新内容', exact: true }));
    await expect(pending).toHaveCount(0);
    await byName(editor, '在家办公').click();
    await expect(field).toHaveValue('在家办公');
    refresh.resolve();
    await expect(editor.locator('.page-state')).toHaveAttribute('aria-busy', 'false');
    await expect(field).toHaveValue('在家办公');
    expect(requests).toEqual([1, 1, 1]);
  } finally { first.resolve(); retry.resolve(); refresh.resolve(); }
});

test('历史短页补齐后滚动续载，保留选项，失败只重试原页', async ({ page, apiMock }) => {
  const requests = [];
  const next = Promise.withResolvers();
  const items = Array.from({ length: 35 }, (_, i) => ({ statusText: '模拟状态' + (i + 1), stickerKey: null }));
  await setup(page, apiMock, { readHistory: async (number, size) => {
    requests.push([number, size]);
    if (number === 1) return ok({ items: items.slice(0, 4), total: null });
    if (number === 2) return ok({ items: items.slice(4, 34), total: null });
    if (requests.length === 3) {
      await next.promise;
      return { json: { code: 1, message: '模拟续载失败', data: null } };
    }
    return ok({ items: items.slice(34), total: items.length });
  } });
  const editor = page.getByRole('dialog');
  const scroll = editor.locator('.choices');
  const options = editor.locator('.option');
  const bottom = async () => { await scroll.hover(); await page.mouse.wheel(0, 1600); };
  try {
    await day(page, 27).click();
    await expect(options).toHaveCount(34);
    await expect(byName(editor, '更多')).toHaveCount(0);
    await waitForMotion(page);
    await bottom();
    const loading = scroll.getByRole('status', { name: '正在加载更多', exact: true });
    await expect(loading.locator('.refresh-dot')).toHaveCount(3);
    await bottom();
    await expect(loading).toBeInViewport();
    await expect(options).toHaveCount(34);
    await expect(scroll.locator('.history-skeleton, .loading-track')).toHaveCount(0);
  } finally { next.resolve(); }
  await expect(editor.getByRole('alert')).toContainText('模拟续载失败');
  await byName(editor, '重试加载').click();
  await expect(options).toHaveCount(35);
  await bottom();
  await expect(byName(editor, '模拟状态35')).toBeInViewport();
  await byName(editor, '模拟状态35').click();
  await expect(editor.locator('.field input')).toHaveValue('模拟状态35');
  expect(requests).toEqual([[1,30], [2,30], [3,30], [3,30]]);
});

test.describe('每日状态手势', () => {
  test.use({ hasTouch: true, timezoneId: 'Asia/Shanghai' });
  test('状态统计从日期上起手横滑不误开编辑，短拖回弹，跨年后系统返回保留月份', async ({ page, apiMock }) => {
    await setup(page, apiMock, { adjacent: true });
    await expect(page.locator('.calendar .word')).toHaveCount(26);
    await byName(page, '统计').tap();
    const pager = page.locator('.stats-pager');
    await expect(pager.locator('.count')).toHaveText('26');
    await waitForMotion(page);
    const target = byName(pager, '12月4日 周五，出差');
    for (const dx of [36, -150]) {
      await touchFrom(target, async send => {
        for (const fraction of [.35, .7, 1]) await send('touchMove', [dx * fraction, 1]);
        await expect(pager).toHaveAttribute('data-phase', 'dragging');
        await send('touchEnd');
      });
      await expect(pager).toHaveAttribute('data-phase', 'idle');
      await expect(pager.locator('.count')).toHaveText(dx > 0 ? '26' : '2');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await page.goBack();
    await expect(day(page, 4)).toContainText('出差');
    await expect(page.locator('.panel-head')).toContainText('2027年');
  });

  test('月历水平滑动跨年，纵向移动不切月或弹窗', async ({ page, apiMock }) => {
    await setup(page, apiMock);
    await expect(page.locator('.calendar .word')).toHaveCount(26);
    const client = await page.context().newCDPSession(page);
    async function swipe(dx, dy) {
      await waitForMotion(page);
      const box = await stableBox(page.locator('.calendar'));
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (const step of [0.2, 0.5, 0.8, 1]) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + step * dx, y: y + step * dy }] });
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    try {
      await swipe(-145, 3);
      await expect(page.locator('.month-title')).toHaveText('一月');
      await expect(page.locator('.panel-head')).toContainText('2027年');
      await expect(day(page, 1)).toBeEnabled();
      await swipe(5, -110);
      await expect(page.locator('.month-title')).toHaveText('一月');
      await expect(page.locator('.field input')).toHaveCount(0);
      await swipe(140, 3);
      await expect(page.locator('.month-title')).toHaveText('十二月');
      await expect(page.locator('.calendar .word')).toHaveCount(26);
    } finally { await client.detach(); }
  });
});

test('状态统计独立进退，圆环和日期一起跟手，反向与取消后保持当前筛选', async ({ page, apiMock }, info) => {
  const reads = [];
  await setup(page, apiMock, { adjacent: true, readYear: date => reads.push(date) });
  await expect(page.locator('.calendar .word')).toHaveCount(26);
  await byName(page, '统计').click();
  await capturePageMotion(page, 'forward', info.outputPath('enter.png'));
  await expect(page).toHaveURL(/daily-status\/stats\?month=2026-12/);
  const pager = page.locator('.stats-pager');
  const current = pager.locator('.stats-pane:not(.stats-preview)');
  const preview = pager.locator('.stats-preview');
  await byName(page, '出差，5 天，19.2%').click();
  await expect(current.locator('.count')).toHaveText('5');
  const box = await stableBox(current);
  const x = box.x + box.width / 2, y = box.y + 160;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const [dx, title, count] of [[160, '十一月', '1'], [-160, '一月', '2']]) {
    await page.mouse.move(x + dx, y, { steps: 6 });
    await expect(pager).toHaveAttribute('data-phase', 'dragging');
    await expect(preview.locator('.month-title')).toHaveText(title);
    await expect(preview.locator('.count')).toHaveText(count);
    const screenshot = await page.screenshot({ path: info.outputPath(title + '.png') });
    for (const card of [current.locator('.panel:not(.detail)'), current.locator('.detail')]) {
      expect((await card.boundingBox()).x).toBeCloseTo(box.x + dx, 0);
      await expectSwipeEdges(card, screenshot, 22);
    }
    const other = await preview.boundingBox();
    expect(Math.abs(other.x - box.x - dx)).toBeCloseTo(box.width + spacing.section, 0);
  }
  await page.mouse.move(x - 24, y);
  await page.mouse.up();
  await expect(pager).toHaveAttribute('data-phase', 'idle');
  await expect(preview).toHaveCount(0);
  await expect(current.locator('.count')).toHaveText('5');
  expect((await current.boundingBox()).x).toBeCloseTo(box.x, 0);
  await byName(page, '上个月').click();
  await expect(current.locator('.month-title')).toHaveText('十一月');
  await expect(current.locator('.count')).toHaveText('1');
  expect(reads).toEqual(['2026-01-01', '2027-01-01']);
  await byName(page, '返回').click();
  await capturePageMotion(page, 'back', info.outputPath('return.png'));
  await expect(day(page, 20)).toContainText('居家');
});

test('状态统计年视图横滑跨年，迟到响应只更新目标年，宽屏拖动中调整窗口后归位', async ({ page, apiMock }, info) => {
  const gate = Promise.withResolvers();
  const reads = [];
  await setup(page, apiMock, { adjacent: true, dark: true, width: 1280, readYear: date => {
    reads.push(date);
    if (date === '2027-01-01') return gate.promise;
  } });
  await expect(page.locator('.calendar .word')).toHaveCount(26);
  await byName(page, '统计').click();
  await expect(page.locator('.stats-pager .count')).toHaveText('26');
  await waitForMotion(page);
  await byName(page, '年').click();
  const pager = page.locator('.stats-pager');
  await expect(pager).toHaveAttribute('data-phase', 'idle');
  await expect(pager.locator('.month-title')).toHaveText('2026年');
  await expect(pager.locator('.count')).toHaveText('27');
  const box = await stableBox(pager);
  const x = box.x + 560, y = box.y + 180;
  try {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 410, y, { steps: 6 });
    await expect(pager.locator('.stats-preview .legend-placeholder')).toHaveCount(6);
    const screenshot = await page.screenshot({ path: info.outputPath('year-drag.png') });
    await expectSwipeEdges(pager.locator('.stats-preview .panel:not(.detail)'), screenshot, 24);
    await page.mouse.up();
    await expect(page.locator('.legend-placeholder')).toHaveCount(6);
    await expect(page.locator('.stats-pager')).toHaveCount(0);
  } finally { gate.resolve(); }
  await expect(pager.locator('.month-title')).toHaveText('2027年');
  await expect(pager.locator('.count')).toHaveText('2');
  expect(reads).toEqual(['2026-01-01', '2027-01-01']);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 280, y, { steps: 5 });
  await expect(pager).toHaveAttribute('data-phase', 'dragging');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(pager).toHaveAttribute('data-phase', 'idle');
  await page.mouse.up();
  await expect(pager.locator('.stats-preview')).toHaveCount(0);
  await expect(pager.locator('.month-title')).toHaveText('2027年');
  await byName(page, '1月，已记录 2 天').click();
  await expect(pager).toHaveAttribute('data-phase', 'idle');
  await expect(pager.locator('.month-title')).toHaveText('一月');
  await byName(page, '1月4日 周一，出差').click();
  await expect(page.locator('.field input')).toHaveValue('出差');
});
