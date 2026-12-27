const { expectAnnouncementOnly } = require('./support/loading');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
const route = '/#/pages/relationship/index';
const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const styles = [
  ['narcos', '星光', 'Narcos'], ['paper', '纸墨', '红楼梦'],
  ['obsidian', '黑曜石', 'Obsidian'], ['kinnetly', '名片', 'Kinnetly'],
];
const nodes = Array.from({ length: 100 }, (_, index) => ({
  id: String(9223372036854750000n + BigInt(index)),
  name: index === 0 ? '模拟乔安' : index === 1 ? '用于验证超长姓名的模拟人物' : '人物' + index,
  category: index % 2 ? '亲属' : '其他', avatar: null,
}));
const graph = size => ({
  nodes: nodes.slice(0, size),
  edges: nodes.slice(1, size).map((node, i) => ({
    source: nodes[Math.floor(i / 5)].id, target: node.id, relationType: i % 2 ? '朋友' : '老师', direction: i % 2 ? '双向' : '单向',
  })),
});
const person = { ...nodes[0], companies: [], relationships: [] };
async function enter(page, apiMock, view, handler, extra = {}) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'graph-preview-fixture'));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/relationships/graph': handler,
    [`GET /api/relationships/persons/${person.id}`]: ok(person),
    ...extra,
  });
  await page.goto(route + (view ? '?view=' + view : ''));
  return page.locator('.preview-stage');
}

test('星光画布从导航铺到底部，点选人物后不挪动画布', async ({ page, apiMock }) => {
  const stage = await enter(page, apiMock, 'narcos', ok(graph(54)));
  const node = button(stage, person.name);
  await expect(node).toBeVisible();
  await waitForMotion(page);
  const nav = await page.locator('.preview-nav').boundingBox();
  const add = await button(page, '新增人物').boundingBox();
  const bounds = await stableBox(stage);
  expect(bounds.y).toBeCloseTo(nav.y + nav.height, 0);
  expect(bounds.y + bounds.height).toBeCloseTo(add.y + add.height, 0);
  expect(add.height).toBeGreaterThanOrEqual(spacing.controlMin);
  expect(add.y + add.height).toBeCloseTo(page.viewportSize().height, 0);
  const centers = await stage.getByRole('button').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    return box.top + box.height / 2;
  }));
  expect(Math.min(...centers) - bounds.y).toBeLessThan(spacing.controlMin);
  expect(Math.max(...centers)).toBeGreaterThan(add.y);
  await page.screenshot({ path: 'artifacts/relationship-person/stars.png' });
  await node.tap();
  const profile = button(page, '查看模拟乔安的资料');
  await expect(profile).toBeInViewport();
  expect((await stableBox(profile)).y).toBeCloseTo(add.y, 0);
  expect(await stableBox(stage)).toEqual(bounds);
  await page.screenshot({ path: 'artifacts/relationship-person/stars-selected.png' });
  await button(page, '取消选中').tap();
  await expect(button(page, '新增人物')).toBeVisible();
  expect(await stableBox(stage)).toEqual(bounds);
});

test('星光底部统计与新增之间的人物可以点选和拖动', async ({ page, apiMock }) => {
  const data = graph(55);
  for (let i = 0; i < 104; i++) {
    const offset = i < data.nodes.length ? 1 : 2;
    data.edges.push({ source: nodes[i % 55].id, target: nodes[(i + offset) % 55].id, relationType: '同事', direction: '双向' });
  }
  const stage = await enter(page, apiMock, 'narcos', ok(data));
  await expect(stage.getByRole('button')).toHaveCount(55);
  const summary = await stableBox(page.getByText('55 人 · 158 条关系', { exact: true }));
  const add = await stableBox(button(page, '新增人物'));
  const bottom = await stage.getByRole('button').evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect();
    return { name: element.getAttribute('aria-label'), x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }).sort((a, b) => b.y - a.y)[0]);
  expect(bottom.y).toBeGreaterThan(add.y);
  expect(bottom.x - spacing.controlMin / 2).toBeGreaterThanOrEqual(summary.x + summary.width);
  expect(bottom.x + spacing.controlMin / 2).toBeLessThanOrEqual(add.x);
  await page.screenshot({ path: 'artifacts/relationship-person/stars-bottom.png' });
  const node = button(stage, bottom.name);
  const before = await stableBox(node);
  await page.touchscreen.tap(bottom.x, bottom.y);
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  const profile = await stableBox(button(page, '查看' + bottom.name + '的资料'));
  expect(profile.x + profile.width).toBeLessThanOrEqual(before.x);
  expect(await stableBox(node)).toEqual(before);
  await page.mouse.move(bottom.x, bottom.y);
  await page.mouse.down();
  await page.mouse.move(bottom.x, bottom.y - spacing.controlMin, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await node.boundingBox())?.y).toBeCloseTo(before.y - spacing.controlMin, 0);
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await button(page, '取消选中').tap();
  await button(page, '新增人物').tap();
  await expect(page.getByRole('region', { name: '新增人物', exact: true })).toBeVisible();
});

test('无效参数回到星光，切换四款共用图谱数据，取消保留当前款式', async ({ page, apiMock }) => {
  let calls = 0;
  const stage = await enter(page, apiMock, 'unknown', () => { calls++; return ok(graph(72)); });
  await expect(stage.getByRole('button')).toHaveCount(72);
  let menu = button(page, '切换款式，当前星光');
  for (const [, name, reference] of styles) {
    await menu.click();
    const picker = page.getByRole('dialog', { name: '切换款式', exact: true });
    await button(picker, name + ' · ' + reference).click();
    await expect(picker).toHaveCount(0);
    await expect(stage.getByRole('button')).toHaveCount(72);
    await expect(button(page, '切换款式，当前' + name)).toBeVisible();
    const node = button(stage, person.name);
    const initial = await stableBox(node);
    expect(initial.width).toBeGreaterThanOrEqual(44);
    expect(initial.height).toBeGreaterThanOrEqual(44);
    await node.tap();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, '查看模拟乔安的资料')).toContainText('5 位直接关联');
    expect(await stableBox(node)).toEqual(initial);
    await stage.tap({ position: { x: 2, y: 2 } });
    await expect(node).toHaveAttribute('aria-pressed', 'false');
    menu = button(page, '切换款式，当前' + name);
  }
  await menu.click();
  await expect(button(page, '返回原版')).toHaveCount(0);
  await button(page, '取消').click();
  await expect(menu).toBeVisible();
  await expect(stage.getByRole('button')).toHaveCount(72);
  expect(calls).toBe(1);
});

for (const [key, name] of styles) {
  test(name + '直达，百人图支持搜索定位和二次点选，详情返回保留高亮', async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const stage = await enter(page, apiMock, key, ok(graph(100)));
    await expect(stage.getByRole('button')).toHaveCount(100);
    await expect(button(page, '切换款式，当前' + name)).toBeVisible();
    const node = button(stage, person.name);
    const nav = page.locator('.preview-nav');
    const toggle = button(nav, '展开人物搜索');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await expect(page.getByText('搜索人物', { exact: true })).toHaveCount(0);
    const initial = await stableBox(stage);
    await toggle.click();
    const search = page.getByRole('searchbox', { name: '搜索人物并定位', exact: true });
    await expect(search).toBeFocused();
    expect(await stableBox(stage)).toEqual(initial);
    await button(nav, '收起人物搜索').click();
    await expect(search).toHaveCount(0);
    await toggle.click();
    await expect(search).toBeFocused();
    await search.fill('未收录');
    await expect(page.getByText('未找到匹配人物')).toBeVisible();
    await search.fill('乔安');
    await button(page.locator('.search-matches'), person.name).click();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    await expect(search).toHaveCount(0);
    const before = await stableBox(node);
    expect(before.x + before.width / 2).toBeCloseTo(160, 0);
    await node.tap();
    await expect(page).toHaveURL(new RegExp('relationship/person[?]id=' + person.id + '$'));
    await expect(button(page, '编辑人物')).toContainText(person.name);
    await button(page, '返回').click();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    expect(await stableBox(node)).toEqual(before);
    await button(page, '返回全图').click();
    await expect(stage.getByRole('button')).toHaveCount(100);
    await page.setViewportSize({ width: 568, height: 320 });
    // 外层伸缩先于画布和点击区域更新，等旋转后的实际绘图完成再点人。
    await expect.poll(() => stage.locator('canvas').evaluate(canvas => canvas.width / devicePixelRatio)).toBe(568);
    await expect(stage.getByRole('button')).toHaveCount(100);
    await button(stage, nodes[1].name).tap();
    await expect(button(page, '查看' + nodes[1].name + '的资料')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('名片可改变关系层数、编辑和返回，退出选中恢复一度', async ({ page, apiMock }) => {
  const stage = await enter(page, apiMock, 'kinnetly', ok(graph(72)));
  const node = button(stage, person.name);
  await node.tap();
  for (const level of [1, 2, 3]) {
    const action = button(page, level + ' 度关系');
    await action.click();
    await expect(action).toHaveAttribute('aria-pressed', 'true');
  }
  const bounds = await stage.boundingBox();
  const card = await page.locator('.card-selection').boundingBox();
  expect(card.y + card.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  expect(card.x + card.width + spacing.controlMin).toBeLessThanOrEqual((await button(page, '编辑人物').boundingBox()).x);
  await button(page, '编辑人物').click();
  await expect(page).toHaveURL(new RegExp('relationship/person-edit[?]id=' + person.id + '$'));
  await button(page.getByRole('region', { name: '编辑人物', exact: true }), '取消').click();
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, '3 度关系')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '取消选中').click();
  await node.tap();
  await expect(button(page, '1 度关系')).toHaveAttribute('aria-pressed', 'true');
});

test('图谱绘制失败时轻触重试只重绘，不选中下方人物', async ({ page, apiMock }) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.closest('.preview-stage')) throw Error('模拟图谱绘制失败');
      return draw.apply(this, args);
    };
    window.restoreGraphDrawing = () => { CanvasRenderingContext2D.prototype.fillRect = draw; };
  });
  const stage = await enter(page, apiMock, 'paper', ok(graph(1)));
  await expect(page.getByText('图谱绘制失败', { exact: true })).toBeVisible();
  await page.evaluate(() => window.restoreGraphDrawing());
  await button(page, '重试').tap();
  const node = button(stage, person.name);
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, '取消选中')).toHaveCount(0);
  await node.tap();
  await expect(node).toHaveAttribute('aria-pressed', 'true');
});

test('图谱加载失败可原地重试，空图保留新增入口', async ({ page, apiMock }) => {
  let requests = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  await enter(page, apiMock, 'paper', async () => {
    if (++requests > 1) return ok(graph(0));
    await pending;
    return { json: { code: 400, message: '模拟图谱读取失败', data: null } };
  });
  const body = page.locator('.preview-body');
  await expect(page.getByRole('status', { name: '正在加载关系图谱' })).toBeVisible();
  const loading = await stableBox(body);
  release();
  await expect(page.getByRole('alert')).toContainText('模拟图谱读取失败');
  await button(page, '重试').click();
  await expect(page.getByText('暂无人物')).toBeVisible();
  expect(await stableBox(body)).toEqual(loading);
  expect(requests).toBe(2);
  await button(page, '新增人物').click();
  await button(page.getByRole('region', { name: '新增人物', exact: true }), '取消').click();
  await expect(page.getByText('暂无人物')).toBeVisible();
});

test('名片保存后保留画布，刷新失败可重试并更新选中姓名', async ({ page, apiMock }) => {
  let reads = 0, saved = '', release;
  const pending = new Promise(resolve => { release = resolve; });
  const stage = await enter(page, apiMock, 'kinnetly', async () => {
    if (++reads === 1) return ok(graph(1));
    if (reads === 2) {
      await pending;
      return { json: { code: 400, message: '模拟更新失败', data: null } };
    }
    return ok({ nodes: [{ ...nodes[0], name: saved }], edges: [] });
  }, {
    [`PUT /api/relationships/persons/${person.id}`]: req => {
      const data = req.postDataJSON();
      // ID 在路径上，请求体遵循 PersonReq 白名单。
      expect(data).not.toHaveProperty('id');
      saved = data.name;
      return ok({ ...person, name: saved });
    },
  });
  try {
    const first = button(stage, person.name);
    await first.tap();
    const initial = await stableBox(first);
    await button(page, '编辑人物').click();
    const editor = page.getByRole('region', { name: '编辑人物', exact: true });
    const next = '模拟新姓名';
    await editor.getByRole('textbox', { name: '姓名', exact: true }).fill(next);
    await button(editor, '保存').click();
    await expectAnnouncementOnly(page.getByRole('status', { name: '正在更新内容', exact: true }));
    expect(saved).toBe(next);
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(await stableBox(first)).toEqual(initial);
    release();
    await expect(page.getByRole('alert', { name: /模拟更新失败/ })).toBeVisible();
    await expect(first).toBeVisible();
    await button(page, '重试').click();
    const changed = button(stage, next);
    await expect(changed).toHaveAttribute('aria-pressed', 'true');
    expect(await stableBox(changed)).toEqual(initial);
    await expect(button(page, '查看模拟新姓名的资料')).toBeVisible();
    expect(reads).toBe(3);
  } finally { release(); }
});

test('拖动人物、双指缩放不误选，收起的工具可重置布局', async ({ page, apiMock }) => {
  const stage = await enter(page, apiMock, 'obsidian', ok(graph(30)));
  const node = button(stage, person.name);
  await expect(node).toBeVisible();
  await waitForMotion(page);
  const before = await stableBox(node);
  const touch = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
  const x = before.x + before.width / 2, y = before.y + before.height / 2;
  await send('touchStart', [{ x, y }]);
  await send('touchMove', [{ x: x + 24, y: y + 16 }]);
  await send('touchMove', [{ x: x + 48, y: y + 32 }]);
  await send('touchEnd', []);
  await expect.poll(async () => (await node.boundingBox())?.x).toBeCloseTo(before.x + 48, 0);
  await send('touchStart', [{ x: 147, y: 400 }, { x: 243, y: 400 }]);
  await send('touchMove', [{ x: 87, y: 400 }, { x: 303, y: 400 }]);
  await send('touchEnd', []);
  await expect(stage.getByRole('button')).not.toHaveCount(30);
  await expect(stage.locator('[aria-pressed="true"]')).toHaveCount(0);
  await button(page, '图谱工具').click();
  await button(page, '重置布局').click();
  await expect(stage.getByRole('button')).toHaveCount(30);
  expect(await stableBox(node)).toEqual(before);
  await node.press('Enter');
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await node.press('Escape');
  await expect(node).toHaveAttribute('aria-pressed', 'false');
});

test('直达名片后返回全部菜单，再进入默认显示星光', async ({ page, apiMock }) => {
  const stage = await enter(page, apiMock, 'kinnetly', ok(graph(3)), {
    'GET /api/quick-nav/candidates': ok([{ menuId: '1', path: '/relationship', title: '关系图谱', icon: 'lucide:users' }]),
    'GET /api/menu/preferences': ok({ menus: [{ id: '1', title: '关系图谱', children: [] }], hiddenMenuIds: [] }),
    'GET /api/quick-nav/my': ok([]),
  });
  await expect(stage.getByRole('button')).toHaveCount(3);
  await button(page, '返回').click();
  await expect(page).toHaveURL(/pages\/life\/index$/);
  await button(page, '关系图谱').click();
  await expect(button(page, '切换款式，当前星光')).toBeVisible();
  await expect(stage.getByRole('button')).toHaveCount(3);
});
