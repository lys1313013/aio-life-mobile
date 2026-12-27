const { chooseCategory } = require('./support/category-field');
const { stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { setup } = require('./qa-domains-fixtures');
const path = require('node:path');
const names = ['模拟本人', '模拟小林', '模拟小周', '模拟小陈', '模拟小许', '模拟小唐', '模拟小沈', '模拟小吴', '模拟小郑', '模拟小王', '模拟小李', '模拟小方', '模拟长姓名人物'];
const nodes = names.map((name, i) => ({ id: String(9223372036854775800n + BigInt(i)), name, category: ['其他', '亲属', '社会', '情感'][i % 4] }));
const edges = nodes.slice(1).map((node, i) => ({ source: nodes[0].id, target: node.id, relationType: ['朋友', '同事', '同学', '兄弟姐妹', '配偶', '父亲'][i % 6], direction: i % 2 ? '双向' : '单向' }));
edges.push({ source: nodes[2].id, target: nodes[3].id, relationType: '朋友', direction: '双向' });
async function start(page) {
  await setup(page);
  await page.route('**/api/relationships/**', async route => {
    const url = new URL(route.request().url());
    let data;
    if (url.pathname.endsWith('/graph')) data = { nodes, edges };
    else data = { ...nodes.find(node => url.pathname.endsWith('/' + node.id)), relationships: [] };
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/#/pages/relationship/index');
  await expect(page.locator('.preview-hit')).toHaveCount(13);
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`relationship layout ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await start(page);
    const button = name => page.getByRole('button', { name, exact: true });
    const shot = async label => {
      await waitForMotion(page);
      await page.screenshot({ path: path.resolve(`test-results/relationship-${label}-${width}-${theme}.png`) });
    };
    await button('切换款式，当前星光').click();
    await shot('picker');
    await button('名片 · Kinnetly').click();
    await expect(button('切换款式，当前名片')).toBeVisible();
    await expect(page.locator('.preview-hit')).toHaveCount(13);
    const boxes = await page.locator('.preview-hit').evaluateAll(elements => elements.map(el => { const r = el.getBoundingClientRect(); return { x:r.x, y:r.y, w:r.width, h:r.height }; }));
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].w).toBeGreaterThanOrEqual(44);
      expect(boxes[i].h).toBeGreaterThanOrEqual(44);
      for (let j = i + 1; j < boxes.length; j++) {
        const a=boxes[i], b=boxes[j];
        // Canvas 的圆形触控区域以中心距离判断，矩形外框的四角可能相交。
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(43.9);
      }
    }
    const canvas = page.locator('.preview-stage');
    const stage = await canvas.boundingBox();
    expect(stage.x).toBe(0);
    expect(stage.width).toBe(width);
    const bottom = await page.locator('.preview-bottom').boundingBox();
    expect(stage.y + stage.height).toBeCloseTo(bottom.y + bottom.height, 0);
    expect(bottom.y + bottom.height).toBeCloseTo(844, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const tools = button('图谱工具');
    const add = button('新增人物');
    const searchToggle = button('展开人物搜索');
    const search = page.getByRole('searchbox', { name: '搜索人物并定位', exact: true });
    const searchBox = await searchToggle.boundingBox();
    const toolBox = await tools.boundingBox();
    expect(searchBox.y).toEqual(toolBox.y);
    expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(toolBox.x);
    await expect(searchToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(search).toHaveCount(0);
    await expect(page.getByText('搜索人物', { exact: true })).toHaveCount(0);
    await expect(add).toBeInViewport();
    await shot('card');

    const node = canvas.getByRole('button', { name: '模拟小林', exact: true });
    const initial = await stableBox(node);
    await canvas.hover({ position: { x: 24, y: 70 } });
    await page.mouse.wheel(0, -90);
    await expect.poll(() => node.boundingBox()).not.toEqual(initial);
    await button('适应画布').click();
    expect(await stableBox(node)).toEqual(initial);
    await searchToggle.click();
    await expect(search).toBeFocused();
    await search.fill('小林');
    const results = page.locator('.search-matches');
    await expect(results.getByRole('button')).toHaveCount(1);
    await shot('search');
    await page.locator('.search-shade').click({ position: { x: 2, y: 70 } });
    await expect(searchToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(results).toHaveCount(0);
    await searchToggle.click();
    await search.fill('小林');
    await button('清空搜索').click();
    await expect(search).toHaveValue('');
    await expect(results.getByRole('button')).toHaveCount(13);
    await search.fill('小林');
    await results.getByRole('button', { name: '模拟小林', exact: true }).click();
    await expect(search).toHaveCount(0);
    await expect(results).toHaveCount(0);
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    expect(await stableBox(canvas)).toEqual(stage);
    await shot('card-selected');
    const located = await node.boundingBox();
    expect(located.x + located.width / 2).toBeCloseTo(width / 2, 0);
    await node.click();
    await expect(page).toHaveURL(/relationship\/person\?id=/);
    await expect(page.getByRole('button', { name: '编辑人物', exact: true })).toContainText('模拟小林');
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/relationship\/index$/);
    await tools.click();
    const dialog = page.getByRole('dialog', { name: '图谱工具', exact: true });
    await expect(dialog).toContainText('双指或滚轮缩放');
    await dialog.getByRole('button', { name: '重置布局', exact: true }).click();
    expect(await stableBox(node)).toEqual(initial);
    await add.click();
    await expect(page).toHaveURL(/relationship\/person-edit$/);
    const editor = page.getByRole('region', { name: '新增人物', exact: true });
    await expect(editor).toBeVisible();
    await page.screenshot({ path: path.resolve(`test-results/relationship-form-${width}-${theme}.png`) });
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page).toHaveURL(/relationship\/index$/);
    expect(errors).toEqual([]);
  });
}

test('relationship touch drag does not trigger person details', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await start(page);
  const node = page.getByRole('button', { name: '模拟本人', exact: true });
  const original = await stableBox(node);
  await page.locator('.preview-stage').evaluate(el => {
    const point = (x,y) => new Touch({ identifier:1, target:el, clientX:x, clientY:y, pageX:x, pageY:y });
    for (const [type,x,y] of [['touchstart',30,150], ['touchmove',60,180], ['touchend',60,180]]) {
      el.dispatchEvent(new TouchEvent(type, { bubbles:true, cancelable:true, touches:type==='touchend'?[]:[point(x,y)], changedTouches:[point(x,y)] }));
    }
  });
  const beforePinch = await stableBox(node);
  expect(beforePinch.x).toBeCloseTo(original.x + 30, 0);
  expect(beforePinch.y).toBeCloseTo(original.y + 30, 0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.preview-stage').evaluate(el => {
    for (const [type, left, right] of [['touchstart', 140, 240], ['touchmove', 115, 265]]) {
      const touches = [left, right].map((x, index) => new Touch({
        identifier: index + 1, target: el, clientX: x, clientY: 400,
      }));
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches }));
    }
  });
  const zoomed = await stableBox(node);
  expect(zoomed.x + zoomed.width / 2 - 190).toBeCloseTo((beforePinch.x + beforePinch.width / 2 - 190) * 1.5, 0);
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(/relationship\/index$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test.describe('relationship canvas clipping', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('a person dragged past the world origin remains clickable inside the canvas', async ({ page, apiMock }) => {
    const people = nodes.slice(0, 3);
    const person = people[0];
    const ok = data => ({ json: { code: 0, message: null, data } });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'graph-clipping-fixture'));
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/relationships/graph': ok({ nodes: people, edges: edges.slice(0, 2) }),
      [`GET /api/relationships/persons/${person.id}`]: ok({ ...person, relationships: [] }),
    });
    await page.goto('/#/pages/relationship/index');
    const node = page.getByRole('button', { name: person.name, exact: true });
    await expect(node).toBeVisible();
    await waitForMotion(page);
    const device = await page.context().newCDPSession(page);
    async function drag(from, to) {
      await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      for (let step = 1; step <= 8; step++) {
        await device.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: from.x + (to.x - from.x) * step / 8, y: from.y + (to.y - from.y) * step / 8 }],
        });
      }
      await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }

    const initial = await stableBox(node);
    const stage = await page.locator('.preview-stage').boundingBox();
    await drag({ x: 32, y: 156 }, { x: 32, y: 336 });
    await expect.poll(async () => (await node.boundingBox())?.y).toBeCloseTo(initial.y + 180, 0);
    const dot = await node.boundingBox();
    const x = Math.round(dot.x + dot.width / 2);
    const y = Math.round(stage.y + 180 - 12);
    await drag({ x, y: Math.round(dot.y + dot.height / 2) }, { x, y });
    await expect(node).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => {
      const bounds = await node.boundingBox();
      return bounds.y + bounds.height / 2;
    }).toBeCloseTo(y, 0);
    await page.touchscreen.tap(x, y);
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    await page.touchscreen.tap(x, y);
    await expect(page).toHaveURL(/relationship\/person\?id=/);
    await expect(page.getByRole('button', { name: '编辑人物', exact: true })).toContainText(person.name);
  });

  test('tapping a name with a small touch movement opens details and retries a failed request', async ({ page, apiMock }) => {
    const person = nodes[0];
    const ok = data => ({ json: { code: 0, message: null, data } });
    let release, requests = 0;
    const pending = new Promise(resolve => { release = resolve; });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'graph-details-fixture'));
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/relationships/graph': ok({ nodes: nodes.slice(0, 3), edges: edges.slice(0, 2) }),
      [`GET /api/relationships/persons/${person.id}`]: async () => {
        if (++requests === 1) {
          await pending;
          return { json: { code: 1, message: '模拟详情加载失败', data: null } };
        }
        return ok({ ...person, relationships: [] });
      },
    });
    try {
      await page.goto('/#/pages/relationship/index');
      const node = page.getByRole('button', { name: person.name, exact: true });
      await expect(node).toBeVisible();
      await waitForMotion(page);
      await node.tap();
      await expect(node).toHaveAttribute('aria-pressed', 'true');
      const label = await stableBox(node);
      const x = Math.round(label.x + label.width / 2), y = Math.ceil(label.y + 3);
      expect(await node.evaluate((button, { x, y }) => button.contains(document.elementFromPoint(x, y)), { x, y })).toBe(true);
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 5, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

      await expect(page).toHaveURL(/relationship\/person\?id=/);
      await expect(page.getByRole('status', { name: '正在加载人物详情', exact: true })).toBeVisible();
      release();
      await expect(page.getByText('模拟详情加载失败', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: '重试', exact: true }).click();
      const edit = page.getByRole('button', { name: '编辑人物', exact: true });
      await expect(edit).toBeVisible();
      expect(requests).toBe(2);
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await expect(page).toHaveURL(/relationship\/index$/);
      await waitForMotion(page);
      await page.mouse.click(x, y);
      await expect(edit).toBeVisible();
      expect(requests).toBe(3);
    } finally {
      release();
    }
  });
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`relationship fixed direction and endpoints ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'relationship-direction-fixture'));
    const [other, child, mother] = ['模拟外婆', '模拟本人', '模拟妈妈'].map((name, i) => ({
      id: String(i + 1), name, category: i === 1 ? '其他' : '亲属',
    }));
    const edge = { source: child.id, target: mother.id, relationType: '母亲', direction: '双向' };
    const writes = [];
    const ok = data => ({ json: { code: 0, message: null, data } });
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/relationships/graph': () => ok({ nodes: [other, child, mother], edges: [edge] }),
      [`GET /api/relationships/persons/${child.id}`]: () => ok({
        ...child, relationships: [{ id: 'r1', relationType: edge.relationType, direction: edge.direction, target: mother }],
      }),
      'PUT /api/relationships/r1': request => {
        const body = request.postDataJSON();
        writes.push(body);
        Object.assign(edge, body);
        return ok({ id: 'r1', ...body });
      },
    });
    const node = person => page.getByRole('button', { name: person.name, exact: true });
    const snap = async name => {
      await waitForMotion(page);
      await page.screenshot({ path: path.resolve(`test-results/relationship-${name}-${width}-${theme}.png`) });
    };
    await page.goto('/#/pages/relationship/index');
    await node(child).click();
    await expect(node(child)).toHaveAttribute('aria-pressed', 'true');
    await node(child).click();
    const row = page.getByRole('button', { name: '编辑关系：' + mother.name, exact: true });
    await expect(row).toContainText('母亲 · 单向');
    await snap('one-way-detail');
    await row.click();
    const form = page.getByRole('dialog', { name: '关系', exact: true });
    const fixed = form.getByRole('textbox', { name: '方向', exact: true });
    await expect(fixed).toBeDisabled();
    await expect(fixed).toHaveValue('单向');
    await expect(form.locator('uni-picker[aria-label="方向"]')).toHaveCount(0);
    await snap('one-way-form');
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(form).toHaveCount(0);
    expect(writes).toMatchObject([{ relationType: '母亲', direction: '单向' }]);
    await page.getByRole('button', { name: '返回', exact: true }).click();
    // Canvas 绘制的箭头、关系标签和圆周端点由 relationship-preview.test.mjs 验证。
    await expect(node(child)).toHaveAttribute('aria-pressed', 'true');
    await expect(node(other)).toHaveAttribute('aria-description', '0 位联系人');
    await expect(node(mother)).toHaveAttribute('aria-description', '1 位联系人');
    await expect(page.getByRole('button', { name: '查看模拟本人的资料' })).toContainText('1 位直接关联');
    await snap('one-way-graph');
  });
}

test('relationship creation locks one-way types and restores the optional direction picker', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'relationship-create-fixture'));
  const ok = data => ({ json: { code: 0, message: null, data } });
  const source = { id: '1', name: '模拟本人' };
  const target = { id: '2', name: '模拟老师' };
  const relationships = [];
  const writes = [];
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/relationships/graph': ok({ nodes: [source, target], edges: [] }),
    'GET /api/relationships/persons/1': () => ok({ ...source, relationships }),
    'POST /api/relationships': request => {
      const body = request.postDataJSON();
      writes.push(body);
      const record = { id: 'r2', relationType: body.relationType, direction: body.direction };
      relationships.push({ ...record, target });
      return ok(record);
    },
  });
  await page.goto('/#/pages/relationship/person?id=1');
  await page.getByRole('button', { name: '新增关系', exact: true }).click();
  const form = page.getByRole('dialog', { name: '关系', exact: true });
  const direction = form.locator('uni-picker[aria-label="方向"]');
  const choose = label => chooseCategory(page, '关系类型', label);
  await expect(direction).toContainText('双向');
  await choose('母亲');
  await expect(direction).toHaveCount(0);
  await choose('同学');
  await expect(direction).toContainText('双向');
  await choose('老师');
  await expect(form.getByRole('textbox', { name: '方向', exact: true })).toHaveValue('单向');
  await form.getByRole('button', { name: /^选择关联人物/ }).click();
  const chooser = page.getByRole('dialog', { name: '选择关联人物', exact: true });
  await chooser.getByRole('button', { name: target.name, exact: true }).click();
  await chooser.getByRole('button', { name: '完成（已选 1 人）', exact: true }).click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑关系：模拟老师' })).toContainText('老师 · 单向');
  expect(writes).toMatchObject([{ sourcePersonId: '1', targetPersonId: '2', relationType: '老师', direction: '单向' }]);
});
