const { test, expect } = require('./support/test');
const { expectRowActions } = require('./support/row-action-menu');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');

const firstId = '9223372036854775807';
const secondId = '9223372036854775806';
const thirdId = '9223372036854775805';
const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });

async function setup(page, apiMock, memoCount = 2, extraThoughts = []) {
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
    { ...common, id: thirdId, isPinned: 1, updateTime: '2025-01-01 09:15:00', hiddenContent: true, content: '模拟已隐藏闪念', remark: '' },
    ...extraThoughts,
  ];
  const state = { writes: [], memoPages: [], pause: null, deleteFailed: false, pendingList: null };
  const query = records => async request => {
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
    if (state.pendingList) return state.pendingList.promise;
    const ordered = records === thoughts ? [...records].sort((a, b) =>
      b.isPinned - a.isPinned || b.updateTime.localeCompare(a.updateTime)) : records;
    return ok({ items: ordered.slice((page - 1) * size, page * size), total: records.length });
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
    ['PUT /api/thought/' + thirdId]: write(thoughts[2]),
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
      // 右列长按时菜单需要向左避让，右边缘仍须保留完整的安全间距。
      const rightLimit = page.viewportSize().width - spacing.overlayInline;
      expect(menu.x).toBeCloseTo(Math.min(point.x - spacing.inline, rightLimit - menu.width), 0);
      expect(menu.x).toBeGreaterThanOrEqual(spacing.overlayInline);
      expect(menu.x + menu.width).toBeLessThanOrEqual(rightLimit);
      await expect(page).toHaveURL(new RegExp('records/notes\\?kind=' + kind));
      await expect(dialog(page, '编辑闪念')).toHaveCount(0);
      await expect(button(actions, '取消')).toHaveCount(0);
      await page.touchscreen.tap(spacing.page, spacing.page);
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
  await expect(confirm).toHaveCount(0);
  await expect(actions).toHaveCount(0);
  await shownMore.click();
  await button(actions, '删除').click();
  state.deleteFailed = true;
  await button(confirm, '确定').click();
  await expect(confirm.getByRole('alert')).toHaveText('模拟删除失败');
  state.deleteFailed = false;
  await button(confirm, '确定').click();
  await expect(actions).toHaveCount(0);
  await expect(shownMore).toHaveCount(0);
  await expect(button(page, '编辑笔记')).toBeVisible();
});

test('闪念固定到首页跨卡片并发，重复操作隔离，失败只回退原卡片', async ({ page, apiMock }) => {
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
  const pin = card => card.locator('[aria-label="已固定到首页"]');
  try {
    await firstMore.click();
    await button(actions, '固定到首页').click();
    await expect(pin(first)).toBeVisible();
    await expect(firstMore).toHaveAttribute('aria-busy', 'true');
    await expect(actions).toHaveCount(0);
    const box = await stableBox(firstMore);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(actions).toHaveCount(0);

    await secondMore.click();
    await button(actions, '固定到首页').click();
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
    await expect(page.locator('.note-card').first()).toContainText('模拟闪念二');
  } finally {
    finishFirst();
  }

  await firstMore.click();
  await button(actions, '删除').click();
  const confirm = dialog(page, '删除闪念');
  await expect(confirm).toContainText('删除这条闪念？删除后无法恢复。');
  await button(confirm, '确定').click();
  await expect(first).toHaveCount(0);
  await expect(secondMore).toBeVisible();
});

test('闪念取消固定移出首屏已读页后补齐前移的记录', async ({ page, apiMock }) => {
  const extra = Array.from({ length: 28 }, (_, index) => ({
    id: String(100 - index), updateTime: '2026-11-01 12:00:00', content: '分页闪念 ' + index,
    isPinned: 0, hiddenContent: false, remark: '',
  }));
  await setup(page, apiMock, 2, extra);
  await page.goto('/#/pages/records/notes?kind=think');
  const cards = page.locator('.note-card');
  await expect(cards).toHaveCount(30);
  await expect(page.locator('.mobile-page-scroll .uni-scroll-view[style]').first()).toHaveCSS('scrollbar-width', 'none');
  await expect(cards.first().locator('[aria-label="已固定到首页"]')).toBeVisible();
  await button(cards.first(), '更多操作').click();
  const actions = dialog(page, '闪念更多操作');
  await expect(actions.getByRole('button')).toHaveText(['显示内容', '删除', '取消固定到首页']);
  await button(actions, '取消固定到首页').click();
  await expect(cards.first()).toContainText('模拟闪念一');
  await expect(page.getByText('分页闪念 27', { exact: true })).toHaveCount(1);
  await expect(cards).toHaveCount(30);
});

test('笔记列表删除后触底会补齐前移的记录，再继续分页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const state = await setup(page, apiMock, 33);
  await page.goto('/#/pages/records/notes?kind=memo');
  const cards = page.locator('.note-card');
  const actions = dialog(page, '笔记更多操作');
  await expect(cards).toHaveCount(30);
  await expect(page.locator('.mobile-page-scroll .uni-scroll-view[style]').first()).toHaveCSS('scrollbar-width', 'auto');
  await button(page, '更多操作：模拟书摘').click();
  await button(actions, '删除').click();
  await button(dialog(page, '删除笔记'), '确定').click();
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

for (const [kind, title] of [['memo', '笔记'], ['think', '闪念']]) {
  test(title + '首屏失败重试保留骨架布局，刷新保留空态和已有卡片', async ({ page, apiMock }) => {
    const state = await setup(page, apiMock);
    const loading = page.getByRole('status', { name: '正在加载' + title });
    const region = page.locator('.notes-page .page-state');
    const empty = page.getByText('暂无记录', { exact: true });
    const shapes = () => loading.locator('.note-card').evaluateAll(cards => cards.map(card => card.offsetHeight));
    state.pendingList = Promise.withResolvers();
    await page.goto('/#/pages/records/notes?kind=' + kind);
    await expect(loading).toBeVisible();
    const initial = await stableBox(loading);
    const heights = await shapes();
    state.pendingList.resolve(fail('模拟加载失败'));
    const error = page.getByRole('alert');
    await expect(error).toContainText('模拟加载失败');
    expect((await stableBox(error)).height).toBe(initial.height);
    state.pendingList = Promise.withResolvers();
    await button(error, '重试').click();
    await expect(loading).toBeVisible();
    expect(await shapes()).toEqual(heights);
    state.pendingList.resolve(ok({ items: [], total: 0 }));
    await expect(empty).toBeVisible();
    const items = [{ id: firstId, title: '模拟标题', content: '模拟单条内容', updateTime: '2026-12-01 09:15:00' }];
    for (const retained of [empty, page.locator('.note-card')]) {
      const before = await stableBox(region);
      state.pendingList = Promise.withResolvers();
      await pullDown(page, '.mobile-page-scroll');
      await expect(region).toHaveAttribute('aria-busy', 'true');
      await expect(retained).toBeVisible();
      await expect(loading).toHaveCount(0);
      expect((await region.boundingBox()).height).toBe(before.height);
      state.pendingList.resolve(ok({ items, total: 1 }));
      await expect(region).toHaveAttribute('aria-busy', 'false');
      await expect(page.locator('.note-edit')).toHaveCount(1);
      await waitForMotion(page);
    }
  });
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`笔记和闪念列表及菜单 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page, apiMock);
    for (const [kind, title] of [['memo', '笔记'], ['think', '闪念']]) {
      state.pendingList = Promise.withResolvers();
      await page.goto('/#/pages/records/notes?kind=' + kind);
      if (kind === 'think') await page.reload();
      const loading = page.getByRole('status', { name: '正在加载' + title });
      await expect(loading).toBeVisible();
      await expect(page.getByRole('status', { name: '正在加载更多' })).toHaveCount(0);
      const columns = kind === 'memo' && width >= 1000 ? 3 : 2;
      await expect(loading.locator('.notes-column')).toHaveCount(columns);
      const layout = await loading.locator('.notes-column').evaluateAll(cols => cols.map(col => ({
        firstHeight: col.firstElementChild.offsetHeight,
        bottom: col.getBoundingClientRect().bottom,
      })));
      expect(new Set(layout.map(col => col.firstHeight)).size).toBe(columns);
      for (const { bottom } of layout) {
        expect(bottom).toBeGreaterThan(900 * 0.78);
        expect(bottom).toBeLessThanOrEqual(900 - spacing.floatingActionSize);
      }
      const cards = loading.locator('.note-card');
      const cardCount = await cards.count();
      await expect(loading.locator('.placeholder-title')).toHaveCount(kind === 'memo' ? cardCount : 0);
      await page.screenshot({ path: testInfo.outputPath(kind + '-loading.png'), animations: 'disabled' });
      if (width === 390 && theme === 'light') {
        await page.setViewportSize({ width, height: 568 });
        await expect.poll(() => cards.count()).toBeLessThan(cardCount);
        await expect(loading).toBeInViewport({ ratio: 1 });
        await page.setViewportSize({ width, height: 900 });
        await expect(cards).toHaveCount(cardCount);
      }
      const items = ['读完第三章，整理书摘。', '周末沿河骑行，提前看看天气，记得带好水壶和车灯。', '记下雨声。', '记录咖啡的萃取过程，比较不同水温下的口感。'.repeat(3), '去图书馆还书。', '明天早点出发。'].map((content, i) => ({
        id: String(i + 1), content, updateTime: '2026-12-01 09:15:00', hiddenContent: i === 1,
        ...(kind === 'memo' ? { title: ['读书', '模拟长标题需要换行的笔记', '随手记', '', '备忘', '行程'][i], favorite: [0, 1, 3].includes(i) } : { isPinned: [1, 2, 3].includes(i) ? 1 : 0, remark: '' }),
      }));
      state.pendingList.resolve(ok({ items, total: items.length }));
      const more = page.getByRole('button', { name: /^更多操作/ }).first();
      await expect(more).toBeVisible();
      await expect(loading).toHaveCount(0);
      await expect(page.locator('.notes-column')).toHaveCount(columns);
      await waitForMotion(page);
      const mark = page.getByRole('img', { name: kind === 'memo' ? '已收藏' : '已固定到首页', exact: true });
      const markedCards = page.locator('.note-card').filter({ has: mark });
      await expect(markedCards).toHaveCount(3);
      for (const card of await markedCards.all()) {
        const bounds = await card.boundingBox();
        const icon = await card.locator(mark).locator('.category-icon-image').boundingBox();
        const line = await card.locator('.note-title, .note-content, .note-secondary').first().boundingBox();
        expect(bounds.x + bounds.width - icon.x - icon.width).toBeCloseTo(spacing.card, 0);
        expect(icon.y - bounds.y).toBeGreaterThanOrEqual(spacing.card);
        expect(icon.y - bounds.y).toBeLessThanOrEqual(spacing.card + spacing.detail);
        expect(icon.x - line.x - line.width).toBeGreaterThanOrEqual(spacing.detail);
      }
      const box = await stableBox(more);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: testInfo.outputPath(kind + '-list.png') });
      await more.click();
      const actions = dialog(page, title + '更多操作');
      await expect(button(actions, '删除')).toBeVisible();
      const menu = await expectRowActions(actions, kind === 'memo'
        ? ['取消收藏', '隐藏内容', '删除'] : ['隐藏内容', '删除', '固定到首页']);
      expect(menu.y).toBeCloseTo(box.y + box.height + spacing.detail, 0);
      expect(menu.x + menu.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
      const arrow = await actions.locator('.row-menu-arrow').boundingBox();
      expect(arrow.x + arrow.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
      await waitForMotion(page);
      await page.screenshot({ path: testInfo.outputPath(kind + '-menu.png') });
      if (kind === 'think' && width === 390) {
        await button(actions, '固定到首页').press('Escape');
        await expect(more).toBeFocused();
        const right = button(page.locator('.notes-column').last(), '更多操作').first();
        await right.click();
        const rightMenu = await expectRowActions(actions, ['显示内容', '删除', '取消固定到首页']);
        const rightTrigger = await right.boundingBox();
        const rightArrow = await actions.locator('.row-menu-arrow').boundingBox();
        expect(rightMenu.x + rightMenu.width).toBeCloseTo(width - spacing.overlayInline, 0);
        expect(rightArrow.x + rightArrow.width / 2).toBeCloseTo(rightTrigger.x + rightTrigger.width / 2, 0);
        await page.screenshot({ path: testInfo.outputPath('think-pinned-menu.png') });
      }
    }
  });
}
