const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const firstId = '9223372036854775807';
const secondId = '9223372036854775806';
const thirdId = '9223372036854775805';
const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });

async function setup(page, apiMock, memoCount = 2) {
  const common = { hiddenContent: false, updateTime: '2026-12-01 09:15:00' };
  const memos = [
    { ...common, id: firstId, favorite: false, title: '模拟书摘', content: '第一行读书笔记。\n第二行记录对长段落的想法。' },
    { ...common, id: secondId, favorite: true, hiddenContent: true, title: '模拟长标题需要换行的笔记', content: '仅用于验证磨砂效果的模拟内容。' },
  ];
  for (let index = 3; index <= memoCount; index++) {
    memos.push({ ...common, id: String(index), favorite: false, title: '模拟笔记 ' + index, content: '用于分页的模拟正文。' });
  }
  const thoughts = [
    { ...common, id: firstId, isPinned: 0, content: '模拟闪念一', remark: '模拟备注一' },
    { ...common, id: secondId, isPinned: 0, content: '模拟闪念二', remark: '模拟备注二' },
    { ...common, id: thirdId, isPinned: 1, hiddenContent: true, content: '模拟已隐藏闪念', remark: '' },
  ];
  const state = { writes: [], memoPages: [], pause: null, deleteFailed: false };
  const query = records => request => {
    const params = new URL(request.url()).searchParams;
    const page = Number(params.get('page'));
    const id = params.get('id');
    const size = Number(params.get('pageSize'));
    expect(size).toBe(id ? 1 : 30);
    if (id) {
      const items = records.filter(record => record.id === id);
      return ok({ items, total: items.length });
    }
    if (records === memos) state.memoPages.push(page);
    return ok({ items: records.slice((page - 1) * size, page * size), total: records.length });
  };
  const write = record => async request => {
    const body = request.postDataJSON();
    state.writes.push({ id: record.id, body });
    const error = await state.pause?.(record.id);
    if (error) return fail(error);
    Object.assign(record, body);
    return ok(true);
  };
  const remove = (records, id) => {
    if (state.deleteFailed) return fail('模拟删除失败');
    records.splice(records.findIndex(record => record.id === id), 1);
    return ok(true);
  };
  apiMock({
    'GET /api/menu/all': ok([
      { path: '/record/memo', meta: { menuId: 'memo', title: '笔记' } },
      { path: '/record/think', meta: { menuId: 'think', title: '闪念' } },
    ]),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/memo/query': query(memos),
    ['GET /api/memo/' + firstId]: () => ok(memos[0]),
    ['PUT /api/memo/' + firstId]: write(memos[0]),
    ['DELETE /api/memo/' + firstId]: () => remove(memos, firstId),
    'GET /api/thought/query': query(thoughts),
    ['PUT /api/thought/' + firstId]: write(thoughts[0]),
    ['PUT /api/thought/' + secondId]: write(thoughts[1]),
    'POST /api/thought/batchDelete': request => {
      expect(request.postDataJSON()).toEqual({ idList: [firstId] });
      return remove(thoughts, firstId);
    },
  });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1',
    JSON.stringify({ type: 'string', data: 'fixture-note-card-actions' })));
  return state;
}

test.describe('真实触摸手势', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  for (const kind of ['memo', 'think']) {
    test(`${kind} 长按松手保留菜单，下一次轻点进入编辑`, async ({ page, apiMock }) => {
      await setup(page, apiMock);
      await page.goto('/#/pages/records/notes?kind=' + kind);
      const memo = kind === 'memo';
      const title = memo ? '笔记' : '闪念';
      const card = memo ? button(page, '编辑笔记：模拟书摘') : button(page, '编辑闪念').filter({ hasText: '模拟闪念一' });
      const actions = dialog(page, title + '更多操作');
      await expect(card).toBeVisible();
      await waitForMotion(page);
      const box = await stableBox(card);
      const point = { x: box.x + 24, y: box.y + 12 };
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [point],
      });
      try {
        await expect(actions).toBeVisible();
      } finally {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
      }
      await expect(actions).toBeVisible();
      const menu = await stableBox(actions);
      expect(menu.y - point.y).toBeGreaterThanOrEqual(0);
      expect(menu.y - point.y).toBeLessThanOrEqual(12);
      expect(Math.abs(menu.x - point.x)).toBeLessThanOrEqual(12);
      await expect(page).toHaveURL(new RegExp('records/notes\\?kind=' + kind));
      await expect(dialog(page, '编辑闪念')).toHaveCount(0);
      await button(actions, '取消').tap();
      await expect(actions).toHaveCount(0);
      await card.tap();
      if (memo) {
        await expect(page).toHaveURL(new RegExp('records/note-edit\\?id=' + firstId));
        await expect(page.getByRole('textbox', { name: '标题' })).toHaveValue('模拟书摘');
      } else {
        await expect(dialog(page, '编辑闪念').getByRole('textbox', { name: '备注' })).toHaveValue('模拟备注一');
      }
    });
  }
});

test('笔记列表收藏和显隐仅写入对应字段，删除可取消及重试', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock);
  await page.goto('/#/pages/records/notes?kind=memo');
  const actions = dialog(page, '笔记更多操作');
  const shownMore = button(page, '更多操作：模拟书摘');
  const firstCard = page.locator('.note-card').filter({ has: button(page, '编辑笔记：模拟书摘') });

  await shownMore.click();
  await button(actions, '收藏笔记').click();
  await expect(firstCard.locator('[aria-label="已收藏"]')).toBeVisible();
  await expect(shownMore).toHaveAttribute('aria-busy', 'false');
  await shownMore.click();
  await expect(button(actions, '取消收藏')).toBeVisible();
  await button(actions, '隐藏内容').click();
  await expect(shownMore).toHaveCount(0);
  const hiddenMore = button(page, '更多操作').first();
  await expect(hiddenMore).toHaveAttribute('aria-busy', 'false');
  await hiddenMore.click();
  await button(actions, '显示内容').click();
  await expect(shownMore).toHaveAttribute('aria-busy', 'false');
  expect(state.writes).toEqual([
    { id: firstId, body: { favorite: true } },
    { id: firstId, body: { hiddenContent: true } },
    { id: firstId, body: { hiddenContent: false } },
  ]);

  await shownMore.click();
  await button(actions, '删除').click();
  const confirm = dialog(page, '删除笔记');
  await expect(confirm).toContainText('删除这条笔记？删除后无法恢复。');
  await button(confirm, '取消').click();
  await expect(shownMore).toBeVisible();
  await button(actions, '删除').click();
  state.deleteFailed = true;
  await button(confirm, '删除').click();
  await expect(confirm.getByRole('alert')).toHaveText('模拟删除失败');
  state.deleteFailed = false;
  await button(confirm, '删除').click();
  await expect(actions).toHaveCount(0);
  await expect(shownMore).toHaveCount(0);
  await expect(button(page, '编辑笔记')).toBeVisible();
});

test('闪念看板置顶跨卡片并发，重复操作隔离，失败只回退原卡片', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock);
  let finishFirst;
  const pending = new Promise(resolve => { finishFirst = resolve; });
  state.pause = id => id === firstId ? pending : null;
  await page.goto('/#/pages/records/notes?kind=think');
  const actions = dialog(page, '闪念更多操作');
  const first = page.locator('.note-card').filter({ hasText: '模拟闪念一' });
  const second = page.locator('.note-card').filter({ hasText: '模拟闪念二' });
  const firstMore = button(first, '更多操作');
  const secondMore = button(second, '更多操作');
  const pin = card => card.locator('[aria-label="已展示到看板"]');
  try {
    await firstMore.click();
    await button(actions, '展示到看板').click();
    await expect(pin(first)).toBeVisible();
    await expect(firstMore).toHaveAttribute('aria-busy', 'true');
    await expect(actions).toHaveCount(0);
    const box = await stableBox(firstMore);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(actions).toHaveCount(0);

    await secondMore.click();
    await button(actions, '展示到看板').click();
    await expect(pin(second)).toBeVisible();
    await expect(secondMore).toHaveAttribute('aria-busy', 'false');
    expect(state.writes).toEqual([
      { id: firstId, body: { isPinned: 1 } },
      { id: secondId, body: { isPinned: 1 } },
    ]);
    finishFirst('模拟置顶失败');
    await expect(page.getByText('模拟置顶失败', { exact: true })).toBeVisible();
    await expect(pin(first)).toHaveCount(0);
    await expect(pin(second)).toBeVisible();
  } finally {
    finishFirst();
  }

  await firstMore.click();
  await button(actions, '删除').click();
  const confirm = dialog(page, '删除闪念');
  await expect(confirm).toContainText('删除这条闪念？删除后无法恢复。');
  await button(confirm, '删除').click();
  await expect(first).toHaveCount(0);
  await expect(secondMore).toBeVisible();
});

test('笔记列表删除后触底会补齐前移的记录，再继续分页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const state = await setup(page, apiMock, 33);
  await page.goto('/#/pages/records/notes?kind=memo');
  const cards = page.locator('.note-card');
  const actions = dialog(page, '笔记更多操作');
  await expect(cards).toHaveCount(30);
  await button(page, '更多操作：模拟书摘').click();
  await button(actions, '删除').click();
  await button(dialog(page, '删除笔记'), '删除').click();
  await expect(actions).toHaveCount(0);
  await expect(cards).toHaveCount(29);

  await page.locator('.mobile-page-scroll').hover();
  const scrollToCount = count => expect.poll(async () => {
    await page.mouse.wheel(0, 250);
    return cards.count();
  }, { intervals: [250] }).toBe(count);
  await scrollToCount(30);
  await expect(button(page, '编辑笔记：模拟笔记 31')).toHaveCount(1);
  await page.mouse.wheel(0, -600);
  await scrollToCount(32);
  await expect(button(page, '编辑笔记：模拟笔记 33')).toHaveCount(1);
  expect(state.memoPages).toEqual([1, 1, 2]);
});

test('靠近屏幕底部的更多操作向上展开', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 650 });
  await setup(page, apiMock, 8);
  await page.goto('/#/pages/records/notes?kind=memo');
  const more = button(page, '更多操作：模拟笔记 5');
  await expect(more).toBeVisible();
  await waitForMotion(page);
  const initial = await stableBox(more);
  await page.setViewportSize({ width: 390, height: Math.ceil(initial.y + initial.height + 45) });
  const trigger = await stableBox(more);
  await more.press('Enter');
  const actions = dialog(page, '笔记更多操作');
  await expect(actions).toBeVisible();
  await expect(actions).toBeFocused();
  const menu = await stableBox(actions);
  expect(trigger.y - menu.y - menu.height).toBeGreaterThanOrEqual(0);
  expect(trigger.y - menu.y - menu.height).toBeLessThanOrEqual(12);
  await actions.press('Escape');
  await expect(actions).toHaveCount(0);
  await expect(more).toBeFocused();
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`笔记和闪念列表及菜单 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, apiMock);
    for (const [kind, title] of [['memo', '笔记'], ['think', '闪念']]) {
      await page.goto('/#/pages/records/notes?kind=' + kind);
      if (kind === 'think') await page.reload();
      const more = page.getByRole('button', { name: /^更多操作/ }).first();
      await expect(more).toBeVisible();
      await waitForMotion(page);
      const box = await stableBox(more);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: testInfo.outputPath(kind + '-list.png') });
      await more.click();
      const actions = dialog(page, title + '更多操作');
      await expect(button(actions, '删除')).toBeVisible();
      const cancel = button(actions, '取消');
      await expect(cancel).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(actions).toHaveCSS('border-top-width', '0px');
      await expect(actions.locator('.note-menu-divider')).toBeVisible();
      const cancelText = await stableBox(cancel.getByText('取消', { exact: true }));
      const actionText = await stableBox(actions.getByText('隐藏内容', { exact: true }));
      expect(cancelText.x).toBeCloseTo(actionText.x, 0);
      const menu = await stableBox(actions);
      expect(menu.y - box.y - box.height).toBeGreaterThanOrEqual(0);
      expect(menu.y - box.y - box.height).toBeLessThanOrEqual(12);
      const expectedRight = Math.max(spacing.overlayInline + menu.width, box.x + box.width);
      expect(Math.abs(menu.x + menu.width - expectedRight)).toBeLessThanOrEqual(1);
      await waitForMotion(page);
      await page.screenshot({ path: testInfo.outputPath(kind + '-menu.png') });
    }
  });
}
