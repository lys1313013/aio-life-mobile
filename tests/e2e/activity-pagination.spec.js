const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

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

async function open(page, apiMock, endpoints, path = 'activity') {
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
  await page.goto('/#/pages/records/' + path);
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
    const editor = page.getByRole('region', { name: '编辑活动', exact: true });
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
    await confirm.getByRole('button', { name: '确定', exact: true }).click();
    await expect(page.getByText('暂无记录', { exact: true })).toBeVisible();
    await settleOldRefresh(page, removing);
    await expect(changed).toHaveCount(0);
  } finally {
    updating.release();
    removing.release();
  }
});

test('活动封面加载前后保持两列、页面边距和海报比例', async ({ page, apiMock }) => {
  const pending = gate();
  const covers = page.locator('.activity-cover');
  const geometry = async () => {
    await waitForMotion(page);
    const [left, right] = await Promise.all([0, 1].map(i => page.locator('.activity-card').nth(i).boundingBox()));
    const poster = await covers.first().boundingBox();
    expect(Math.abs(left.x - spacing.page)).toBeLessThan(1);
    expect(Math.abs(page.viewportSize().width - right.x - right.width - spacing.page)).toBeLessThan(1);
    expect(Math.abs(right.x - left.x - left.width - spacing.section)).toBeLessThan(1);
    expect(Math.abs(poster.height - poster.width * 3 / 2)).toBeLessThan(1);
    // 这组活动的标题和各项说明均为单行，加载完成后第二排海报不应上下跳动。
    return { poster, cardHeight: left.height };
  };
  let placeholder;
  try {
    await open(page, apiMock, {
      ['GET ' + eventPath]: async () => {
        await pending.promise;
        return ok({ items: [activity(1), activity(2)], total: 2 });
      },
    });
    await expect(covers).toHaveCount(6);
    placeholder = await geometry();
  } finally {
    pending.release();
  }
  await expect(covers).toHaveCount(2);
  await expect(row(page, activity(1).title).locator('.activity-title')).toBeInViewport();
  expect(await geometry()).toEqual(placeholder);
});

test('活动不足一屏自动补页，保留失败页并在重试后补到空页', async ({ page, apiMock }) => {
  const calls = [];
  const menus = gate();
  try {
    await open(page, apiMock, {
      'GET /api/menu/visuals': async () => {
        await menus.promise;
        return ok({ menus: [], cards: {} });
      },
      ['GET ' + eventPath]: request => {
        const number = queryPage(request);
        calls.push(number);
        if (number === 2 && calls.length === 2) return failure('模拟短页失败');
        return ok({ items: number === 1 ? [activity(1)] : number === 2 ? [activity(1), activity(2)] : [], total: null });
      },
    });
    await expect.poll(() => calls).toEqual([1]);
    await expect(row(page, activity(1).title)).toHaveCount(0);
  } finally {
    menus.release();
  }
  await expect(page.getByRole('alert')).toContainText('模拟短页失败');
  await expect(row(page, activity(1).title)).toBeVisible();
  expect(calls).toEqual([1, 2]);
  await page.getByRole('button', { name: '重试加载', exact: true }).click();
  await expect(row(page, activity(2).title)).toBeVisible();
  await expect.poll(() => calls).toEqual([1, 2, 2, 3]);
  await expect(page.getByRole('status', { name: '正在加载更多', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^编辑活动：/ })).toHaveCount(2);
});

test('活动触底分页去重、仅重试失败页并在空页停止', { tag: '@core' }, async ({ page, apiMock }) => {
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
  const editor = page.getByRole('region', { name: '编辑活动', exact: true });
  await editor.getByRole('button', { name: '删除活动', exact: true }).click();
  await page.getByRole('dialog', { name: '删除活动', exact: true }).getByRole('button', { name: '确定', exact: true }).click();
  await expect(row(page, removed.title)).toHaveCount(0);
  await expect(editor).toHaveCount(0);
  expect(calls).toEqual([1]);
  await scrollList(page, true);
  await expect(row(page, last.title)).toBeVisible();
  expect(calls).toEqual([1, 1]);
});

test('活动编辑从独立链接恢复未知总数短页，找不到原记录不允许保存', async ({ page, apiMock }) => {
  const target = { ...activity(2), id: '9223372036854775806' };
  const reads = [];
  let missing = true;
  await open(page, apiMock, {
    ['GET ' + eventPath]: request => {
      const current = queryPage(request);
      reads.push(current);
      return ok({ items: current === 1 ? [activity(1)] : missing ? [] : [target], total: null });
    },
  }, 'activity-edit?id=' + target.id);
  const form = page.getByRole('region', { name: '编辑活动', exact: true });
  await expect(form.getByRole('alert')).toContainText('活动不存在或已删除');
  await expect(form.getByRole('button', { name: '保存' })).toHaveCount(0);
  missing = false;
  await form.getByRole('button', { name: '重试' }).click();
  await expect(form.getByRole('textbox', { name: '活动名称' })).toHaveValue(target.title);
  expect(reads).toEqual([1, 2, 1, 2]);
});

test('活动类型按值区分同名选项，编辑失败保留展开字段，关闭不写回列表', async ({ page, apiMock }) => {
  const target = { ...activity(2), orderNumber: '模拟订单', review: '周末的户外演出' };
  const writes = [];
  let reads = 0;
  await open(page, apiMock, {
    'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [
      { value: '1', label: '演出' }, { value: '7', label: '演出' },
    ] }),
    ['GET ' + eventPath]: () => { reads++; return ok({ items: [target], total: 1 }); },
    ['PUT ' + eventPath]: request => {
      const body = request.postDataJSON();
      writes.push(body);
      return writes.length === 1 ? failure('模拟未保存') : ok({ ...target, ...body });
    },
  });
  const form = page.getByRole('region', { name: '编辑活动', exact: true });
  const picker = page.getByRole('dialog', { name: '选择活动类型' });
  const type = form.getByRole('button', { name: '活动类型', exact: true });
  const title = form.getByRole('textbox', { name: '活动名称' });
  const save = form.getByRole('button', { name: '保存', exact: true });
  await row(page, target.title).click();
  await title.fill('取消的修改');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await expect(form).toHaveCount(0);
  await row(page, target.title).click();
  await expect(title).toHaveValue(target.title);
  await title.fill('编辑后的户外演出');
  await type.click();
  const matches = picker.getByRole('button', { name: '演出', exact: true });
  await expect(matches).toHaveCount(2);
  await expect(matches.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await matches.nth(1).click();
  await expect(picker).toHaveCount(0);
  await type.click();
  await expect(matches.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await picker.getByRole('button', { name: '关闭', exact: true }).click();
  await form.getByRole('button', { name: '更多信息', exact: true }).click();
  await form.getByRole('textbox', { name: '评价' }).fill('草坪上的音乐会');
  await save.click();
  await expect(form.getByRole('alert')).toContainText('模拟未保存');
  await expect(form.getByRole('textbox', { name: '评价' })).toHaveValue('草坪上的音乐会');
  await expect(form.getByRole('textbox', { name: '订单号' })).toHaveValue('模拟订单');
  await save.click();
  await expect(row(page, '编辑后的户外演出')).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual({ id: target.id, title: '编辑后的户外演出', eventType: '7', review: '草坪上的音乐会' });
  expect(reads).toBe(1);
});

test('活动新增校验、固定底栏和保存后的分页位置', async ({ page, apiMock }) => {
  const rows = Array.from({ length: 24 }, (_, index) => activity(index + 1));
  const writes = [];
  let reads = 0;
  await open(page, apiMock, {
    ['GET ' + eventPath]: () => { reads++; return ok({ items: rows, total: rows.length }); },
    ['POST ' + eventPath]: request => {
      const body = request.postDataJSON();
      writes.push(body);
      return ok({ ...body, id: '9223372036854775807', files: [] });
    },
  });
  await expect(row(page, rows[0].title)).toBeVisible();
  await scrollList(page, true);
  const scroll = page.locator('.mobile-page-scroll .uni-scroll-view[style]').first();
  const before = await scroll.evaluate(node => node.scrollTop);
  await page.getByRole('button', { name: '新增活动' }).click();
  const form = page.getByRole('region', { name: '新增活动', exact: true });
  const save = form.getByRole('button', { name: '保存', exact: true });
  await expect(save).toBeVisible();
  await expect(form.getByRole('button', { name: '删除活动' })).toHaveCount(0);
  await waitForMotion(page);
  const y = (await save.boundingBox()).y;
  const more = form.getByRole('button', { name: '更多信息' });
  const bounds = await more.boundingBox();
  const attachments = await form.locator('.attachment-field').boundingBox();
  expect(attachments.y - bounds.y - bounds.height).toBeCloseTo(spacing.section, 0);
  await more.click();
  await form.getByRole('textbox', { name: '订单号' }).fill('模拟新增订单');
  expect((await save.boundingBox()).y).toBeCloseTo(y, 0);
  await save.click();
  await expect(form.getByRole('alert')).toContainText('请输入活动名称、参与人和地点');
  for (const [name, value] of [['活动名称', '城市艺术节'], ['参与人', '模拟同学'], ['地点', '市民广场']]) {
    await form.getByRole('textbox', { name, exact: true }).fill(value);
  }
  await save.click();
  await expect(form).toHaveCount(0);
  await waitForMotion(page);
  await expect(row(page, '城市艺术节')).toBeVisible();
  expect(await scroll.evaluate(node => node.scrollTop)).toBeCloseTo(before, 0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).not.toHaveProperty('id');
  expect(writes[0].orderNumber).toBe('模拟新增订单');
  expect(reads).toBe(1);
});
