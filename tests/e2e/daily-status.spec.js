const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');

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
      if (options.gate) await options.gate;
      return ok(result);
    },
    ['GET ' + root + '/options']: request => {
      const query = new URL(request.url()).searchParams;
      const size = Number(query.get('pageSize'));
      const offset = (Number(query.get('page')) - 1) * size;
      return ok({ items: [...history.values()].reverse().slice(offset, offset+size), total: history.size });
    },
    ['POST ' + root]: request => {
      const body = request.postDataJSON();
      writes.push(body);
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

test('每日状态从空白录入，图标建议、历史复用和跨年批量', async ({ page, apiMock }, info) => {
  const { writes, records } = await setup(page, apiMock, { empty: true });
  const click = name => byName(page, name).click();
  const field = page.locator('.field input');
  await day(page, 30).click();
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
  await click('出差，5 天，19.2%');
  await expect(page.locator('.count')).toHaveText('5');
  await shot(page,info,'year');
  await click('12月，出差 5 天');
  await expect(page.locator('.map-number.solid')).toHaveCount(5);
  await click('12月4日 周五，出差');
  await click('清空文字');
  await expect(byName(page,'删除记录')).toBeVisible();
  expect(records.size).toBe(26);
  await click('删除记录');
  await expect(page.locator('.calendar .word')).toHaveCount(25);
  await click('统计');
  await expect(byName(page,'出差，4 天，16%')).toBeVisible();
});

for (const [width, height, dark] of [[360,780,true], [768,1024,false], [1280,860,true]]) {
  test('每日状态加载布局和主题 ' + width, async ({ page,apiMock },info) => {
    let ready;
    const gate = new Promise(resolve => { ready = resolve; });
    await setup(page,apiMock,{ width,height,dark,gate });
    const calendar = page.locator('.calendar');
    await expect(calendar.locator('.skeleton-label').first()).toBeVisible();
    const before = await calendar.boundingBox();
    ready();
    await expect(calendar.locator('.word')).toHaveCount(26);
    expect(Math.abs((await calendar.boundingBox()).height - before.height)).toBeLessThan(2);
    await shot(page,info,'calendar');
    await day(page,26).click();
    await expect(page.locator('.option')).toHaveCount(6);
    await shot(page,info,'editor');
    const tabs = await stableBox(page.locator('.tabs .category-tabs'));
    const last = await stableBox(byName(page,'休闲'));
    expect(last.x + last.width).toBeLessThanOrEqual(tabs.x + tabs.width + 1);
    await byName(page,'休闲').click();
    await expect(page.locator('.sticker-button')).toHaveCount(12);
    await byName(page,'取消').click();
    await byName(page,'统计').click();
    await expect(page.locator('.count')).toHaveText('26');
    await shot(page,info,'stats');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test.describe('每日状态手势', () => {
  test.use({ hasTouch: true, timezoneId: 'Asia/Shanghai' });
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
