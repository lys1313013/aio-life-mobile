const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');

const eventPath = '/api/event-records';
const ok = data => ({ json: { code: 0, message: null, data } });
const failure = message => ({ json: { code: 1, message, data: null } });
const activity = index => ({
  id: String(900 + index),
  title: '模拟活动 ' + index,
  participants: '模拟同伴',
  venue: '模拟场地',
  eventType: '1',
  eventDate: '2026-12-01',
  files: [],
});

function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}

async function open(page, apiMock, endpoints) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'activity-page-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/sysDictType/getByDictType': request => {
      expect(new URL(request.url()).searchParams.get('dictType')).toBe('event_type');
      return ok({ dictDetailList: [{ value: '1', label: '演出' }] });
    },
    ...endpoints,
  });
  await page.goto('/#/pages/records/activity');
}

function queryPage(request) {
  const params = new URL(request.url()).searchParams;
  expect(params.get('pageSize')).toBe('30');
  return Number(params.get('page'));
}

function row(page, title) {
  return page.getByRole('button', { name: '编辑活动：' + title, exact: true });
}

async function settleOldRefresh(page, pending) {
  const response = page.waitForResponse(value => value.request().method() === 'GET' && new URL(value.url()).pathname === eventPath);
  pending.release();
  await (await response).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function scrollList(page, bottom) {
  const scroll = page.locator('.mobile-page-scroll .uni-scroll-view[style]').first();
  await waitForMotion(page);
  await scroll.hover();
  await page.mouse.wheel(0, bottom ? 20000 : -500);
  await expect.poll(() => scroll.evaluate(element =>
    element.scrollHeight - element.clientHeight - element.scrollTop < 80,
  )).toBe(bottom);
}

test('活动晚到的下拉刷新不会还原本地保存或删除', async ({ page, apiMock }) => {
  const original = activity(1);
  let saved = original;
  let gets = 0;
  const updating = gate(), removing = gate();
  try {
    await open(page, apiMock, {
      ['GET ' + eventPath]: async request => {
        expect(queryPage(request)).toBe(1);
        const snapshot = saved;
        const call = ++gets;
        if (call === 2) await updating.promise;
        if (call === 3) await removing.promise;
        return ok({ items: snapshot ? [snapshot] : [], total: snapshot ? 1 : 0 });
      },
      ['PUT ' + eventPath]: request => {
        const body = request.postDataJSON();
        expect(body).toMatchObject({ id: original.id, title: '保存后的模拟活动' });
        saved = { ...original, ...body };
        return ok(saved);
      },
      ['DELETE ' + eventPath + '/' + original.id]: () => {
        saved = null;
        return ok(true);
      },
    });
    await expect(row(page, original.title)).toBeVisible();
    await pullDown(page, '.mobile-page-scroll');
    await expect.poll(() => gets).toBe(2);
    await row(page, original.title).click();
    const editor = page.getByRole('dialog', { name: '编辑活动', exact: true });
    await editor.locator('[aria-label="活动名称"] input').fill('保存后的模拟活动');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    const changed = row(page, '保存后的模拟活动');
    await expect(changed).toBeVisible();
    await settleOldRefresh(page, updating);
    await expect(changed).toBeVisible();
    await expect(row(page, original.title)).toHaveCount(0);

    await pullDown(page, '.mobile-page-scroll');
    await expect.poll(() => gets).toBe(3);
    await changed.click();
    await editor.getByRole('button', { name: '删除活动', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: '删除活动', exact: true });
    await confirm.getByRole('button', { name: '确认', exact: true }).click();
    await expect(page.getByText('暂无记录', { exact: true })).toBeVisible();
    await settleOldRefresh(page, removing);
    await expect(changed).toHaveCount(0);
  } finally {
    updating.release();
    removing.release();
  }
});

test('活动触底分页去重、仅重试失败页并在空页停止', async ({ page, apiMock }) => {
  const first = Array.from({ length: 30 }, (_, index) => activity(index + 1));
  const second = [first[29], activity(31), activity(32)];
  const calls = [];
  const delayed = gate();
  try {
    await open(page, apiMock, {
      ['GET ' + eventPath]: async request => {
        const number = queryPage(request);
        calls.push(number);
        if (number === 2 && calls.length === 2) {
          await delayed.promise;
          return failure('模拟第 2 页读取失败');
        }
        return ok({ items: number === 1 ? first : number === 2 ? second : [], total: null });
      },
    });
    const rows = page.getByRole('button', { name: /^编辑活动：/ });
    await expect(rows).toHaveCount(30);
    expect(calls).toEqual([1]);
    await scrollList(page, true);
    await expect(page.getByRole('status', { name: '正在加载更多', exact: true })).toBeVisible();
    await scrollList(page, false);
    await scrollList(page, true);
    delayed.release();
    await expect(page.getByRole('alert')).toContainText('模拟第 2 页读取失败');
    await expect(rows).toHaveCount(30);
    await scrollList(page, false);
    await scrollList(page, true);
    expect(calls).toEqual([1, 2]);
    await page.getByRole('button', { name: '重试加载', exact: true }).click();
    await expect(rows).toHaveCount(32);
    await expect(row(page, first[29].title)).toHaveCount(1);
    await scrollList(page, false);
    await scrollList(page, true);
    await expect.poll(() => calls).toEqual([1, 2, 2, 3]);
    await expect(page.getByRole('status', { name: '正在加载更多', exact: true })).toHaveCount(0);
    await scrollList(page, false);
    await scrollList(page, true);
    expect(calls).toEqual([1, 2, 2, 3]);
    await expect(rows).toHaveCount(32);
  } finally {
    delayed.release();
  }
});

test('活动删除后触底补齐移到上一页的记录', async ({ page, apiMock }) => {
  let entries = Array.from({ length: 31 }, (_, index) => activity(index + 1));
  const removed = entries[0], last = entries[30], calls = [];
  await open(page, apiMock, {
    ['GET ' + eventPath]: request => {
      const number = queryPage(request);
      calls.push(number);
      return ok({ items: entries.slice((number - 1) * 30, number * 30), total: entries.length });
    },
    ['DELETE ' + eventPath + '/' + removed.id]: () => {
      entries = entries.slice(1);
      return ok(true);
    },
  });
  await row(page, removed.title).click();
  const editor = page.getByRole('dialog', { name: '编辑活动', exact: true });
  await editor.getByRole('button', { name: '删除活动', exact: true }).click();
  await page.getByRole('dialog', { name: '删除活动', exact: true }).getByRole('button', { name: '确认', exact: true }).click();
  await expect(row(page, removed.title)).toHaveCount(0);
  await expect(editor).toHaveCount(0);
  expect(calls).toEqual([1]);
  await scrollList(page, true);
  await expect(row(page, last.title)).toBeVisible();
  expect(calls).toEqual([1, 1]);
});
