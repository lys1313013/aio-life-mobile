const { test, expect } = require('./support/test');
const { expectRowActions } = require('./support/row-action-menu');
const fs = require('node:fs');
const { pullDown } = require('./gestures');
const out = 'artifacts/users-layout';
fs.mkdirSync(out, { recursive: true });
test.use({ hasTouch: true });

const avatar = '/api/f/' + 'a'.repeat(64) + '.png';
const brokenAvatar = '/api/f/' + 'b'.repeat(64) + '.png';
const portrait = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect width="48" height="48" fill="#b4dfdb"/><circle cx="24" cy="49" r="17" fill="#34698a"/>
  <circle cx="24" cy="21" r="13" fill="#ffcc9d"/><path d="M10 23Q7 5 24 5T38 23L29 14Q22 21 10 23" fill="#343b52"/>
  <circle cx="19" cy="23" r="1.4"/><circle cx="29" cy="23" r="1.4"/><path d="M21 28Q24 31 27 28" stroke="#90482a" fill="none"/>
</svg>`;
function user(i) {
  return { id: String(9223372036854775000n + BigInt(i)), username: 'fixture_' + i,
    nickname: ['生活记录者', '山间来信', '向晚'][i % 3], role: i % 3 === 0 ? 'admin' : 'user',
    avatarUrl: ['http://localhost:45678' + avatar, null, brokenAvatar][i % 3],
    email: i === 1 ? '' : `fixture-${i}@example.test`, isOnline: i % 2 === 0,
    lastActiveTime: i === 1 ? null : '2026-10-21 09:42:15', createTime: '2026-08-18 10:09:06' };
}
async function setup(page, apiMock, { count = 3, dark = false, pending = null, long = false } = {}) {
  const state = { rows: Array.from({ length: count }, (_, i) => user(i)), queries: [], writes: [], pending, fail: false, failWrite: false, failMore: false };
  if (long && state.rows.length) Object.assign(state.rows.at(-1), { nickname: '这是一位昵称特别长的模拟用户用于检查换行后的信息与按钮布局', username: 'very_long_username_for_responsive_layout_without_spaces', email: 'long.email.address.for.layout.verification@example.test' });
  await page.addInitScript(dark => {
    localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'users-layout-fixture' }));
    localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: dark ? 'dark' : 'light' }));
  }, dark);
  const ok = data => ({ json: { code: 0, message: null, data } });
  const fail = message => ({ json: { code: 1, message, data: null } });
  function write(req) {
    const path = new URL(req.url()).pathname, body = req.postDataJSON();
    state.writes.push({ path, method: req.method(), body });
    if (state.failWrite) return fail('模拟保存失败');
    if (req.method() === 'DELETE') state.rows = state.rows.filter(row => !path.endsWith('/' + row.id));
    if (req.method() === 'PUT') state.rows = state.rows.map(row => row.id === body.id ? { ...row, ...body } : row);
    if (req.method() === 'POST') state.rows.unshift({ ...user(99), ...body });
    return ok(null);
  }
  apiMock({
    'GET /api/user/info': ok({ id: '1', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    ['GET ' + avatar]: { contentType: 'image/svg+xml', body: portrait },
    ['GET ' + brokenAvatar]: { status: 404, body: '' },
    'POST /api/user-center': write,
    'PUT /api/user-center': write,
    'DELETE /api/user-center/9223372036854775000': write,
    'GET /api/user-center/list': async req => {
      const q = Object.fromEntries(new URL(req.url()).searchParams); state.queries.push(q);
      if (state.pending) await state.pending;
      if (state.fail || (state.failMore && q.page === '2')) return fail('模拟加载失败');
      const rows = state.rows.filter(row => !q.keyword || [row.username, row.nickname].some(value => value.includes(q.keyword)));
      const start = (Number(q.page) - 1) * Number(q.pageSize);
      return ok({ items: rows.slice(start, start + Number(q.pageSize)), total: rows.length });
    }
  });
  await page.goto('/#/pages/admin/index?kind=users');
  return state;
}
async function ready(page, count = 3) {
  await expect(page.locator('.user-card-loading')).toHaveCount(0);
  await expect(page.locator('.user-card')).toHaveCount(count);
}
async function box(page) { return page.locator('.user-results').boundingBox(); }
async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png`, animations: 'disabled' });
}

for (const width of [390, 820, 1440]) for (const dark of [false, true]) {
  test(`用户卡片、长文本和编辑弹窗 ${width} ${dark ? 'dark' : 'light'}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 960 });
    await setup(page, apiMock, { dark, long: true }); await ready(page);
    const searchButton = page.getByRole('button', { name: '展开搜索' });
    const addButton = page.getByRole('button', { name: '新增', exact: true });
    await expect(searchButton).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    const trigger = await searchButton.boundingBox(), add = await addButton.boundingBox();
    expect(trigger.x).toBeGreaterThan(width / 2);
    expect(trigger.x + trigger.width).toBeLessThanOrEqual(add.x);
    expect(Math.abs(trigger.y - add.y)).toBeLessThanOrEqual(2);
    await expect(page.getByText('管理员', { exact: true })).toBeVisible();
    await expect(page.getByText('未设置邮箱')).toBeVisible();
    await expect(page.getByRole('img', { name: '在线', exact: true })).toHaveCount(2);
    const avatars = page.locator('.user-avatar');
    await expect(avatars).toHaveCount(3);
    await expect(avatars.nth(0).locator('.avatar-image')).toBeVisible();
    await expect.poll(() => avatars.nth(0).locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(avatars.nth(1).locator('.avatar-face .category-icon')).toBeVisible();
    await expect(avatars.nth(2).locator('.avatar-face .category-icon')).toBeVisible();
    await expect(page.locator('.user-id').first()).toHaveText('ID 9223372036854775000');
    const longCard = page.locator('.user-card').nth(2);
    const face = await avatars.nth(2).boundingBox();
    const name = await longCard.locator('.user-name').boundingBox();
    expect(Math.abs(face.y - name.y)).toBeLessThanOrEqual(2);
    const cards = await page.locator('.user-card').evaluateAll(els => els.map(el => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, width: b.width }; }));
    expect(cards.every(card => card.x >= 12 && card.right <= width - 12)).toBe(true);
    if (width >= 700) expect(cards[0].y).toBe(cards[1].y);
    else expect(cards[1].y).toBeGreaterThan(cards[0].y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await shot(page, `${width}-${dark ? 'dark' : 'light'}`);
    await searchButton.click();
    const search = page.getByRole('searchbox', { name: '搜索用户名或昵称' });
    await expect(search).toBeFocused();
    await search.fill('未提交');
    await shot(page, `${width}-${dark ? 'dark' : 'light'}-search`);
    await page.getByText('共 3 位用户').click();
    await expect(searchButton).toHaveAttribute('aria-expanded', 'false');
    const card = page.locator('.user-card').first();
    const menu = card.getByRole('button', { name: '更多操作：生活记录者', exact: true });
    await expect(card.getByRole('button', { name: '删除', exact: true })).toHaveCount(0);
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    const actions = card.getByRole('group', { name: '更多操作：生活记录者', exact: true });
    await expectRowActions(actions, ['编辑', '删除']);
    await page.screenshot({ path: `${out}/${width}-${dark ? 'dark' : 'light'}-more.png` });
    await card.getByRole('button', { name: '编辑', exact: true }).click();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    const modal = page.getByRole('dialog', { name: '用户中心', exact: true });
    await expect(modal.getByRole('textbox', { name: '昵称', exact: true })).toHaveValue('生活记录者');
    const b = await modal.boundingBox(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width);
    await shot(page, `${width}-${dark ? 'dark' : 'light'}-edit`);
  });
}

test('搜索、重置、新增、编辑失败恢复与删除确认保留字符串 ID', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await setup(page, apiMock); await ready(page);
  const open = page.getByRole('button', { name: '展开搜索' });
  const search = page.getByRole('searchbox', { name: '搜索用户名或昵称' });
  await open.click();
  await search.fill(' 山间 '); await search.press('Enter'); await ready(page, 1);
  await expect(search).toHaveCount(0);
  expect(state.queries.at(-1).keyword).toBe('山间');
  await open.click();
  await expect(search).toHaveValue('山间');
  await search.fill('未提交'); await search.press('Escape');
  await open.click();
  await expect(search).toHaveValue('山间');
  expect(state.queries).toHaveLength(2);
  await search.fill('不存在');
  const submit = page.getByRole('button', { name: '提交搜索' });
  await submit.click();
  await expect(page.getByText('没有匹配的用户')).toBeVisible();
  await open.click();
  await page.getByRole('button', { name: '清空搜索' }).click();
  await submit.click(); await ready(page);
  expect(state.queries.at(-1)).not.toHaveProperty('keyword');
  let card = page.locator('.user-card').first();
  let menu = card.getByRole('button', { name: /^更多操作：/ });
  await menu.click();
  await card.getByRole('button', { name: '编辑', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '用户中心', exact: true });
  await modal.getByRole('textbox', { name: '昵称', exact: true }).fill('更新后的模拟昵称');
  state.failWrite = true; await modal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('模拟保存失败');
  await expect(modal.getByRole('textbox', { name: '昵称', exact: true })).toHaveValue('更新后的模拟昵称');
  state.failWrite = false; await modal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(modal).toHaveCount(0); await expect(page.locator('.user-name').first()).toHaveText('更新后的模拟昵称');
  expect(state.writes.at(-1).body).not.toHaveProperty('avatarUrl');
  expect(state.writes.at(-1).body).not.toHaveProperty('avatarFileId');
  expect(state.writes.at(-1).body.id).toBe('9223372036854775000');
  card = page.locator('.user-card').first();
  menu = card.getByRole('button', { name: '更多操作：更新后的模拟昵称', exact: true });
  await menu.press('Enter');
  await expect(card.getByRole('button', { name: '删除', exact: true })).toBeVisible();
  await menu.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await card.getByRole('button', { name: '删除', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: '删除', exact: true });
  await expect(confirm).toContainText('更新后的模拟昵称');
  await page.screenshot({ path: `${out}/390-light-confirm.png` });
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  await expect(confirm).toHaveCount(0);
  expect(state.writes.filter(write => write.method === 'DELETE')).toHaveLength(0);
  await menu.click();
  await card.getByRole('button', { name: '删除', exact: true }).click();
  await confirm.getByRole('button', { name: '确定', exact: true }).click(); await ready(page, 2);
  expect(state.writes.at(-1).path).toBe('/api/user-center/9223372036854775000');
  await page.getByRole('button', { name: '新增', exact: true }).click();
  await modal.getByRole('textbox', { name: '用户名', exact: true }).fill('new_fixture');
  await modal.getByRole('textbox', { name: '昵称', exact: true }).fill('新增模拟用户');
  await modal.getByRole('button', { name: '保存', exact: true }).click(); await ready(page);
  await expect(page.locator('.user-name').first()).toHaveText('新增模拟用户');
});

for (const [width, dark, count] of [
  [390, false, 0], [390, false, 1], [390, false, 3], [390, true, 3],
  [820, false, 3], [820, true, 3], [1440, false, 3], [1440, true, 3],
]) test(`延迟加载、刷新和重试布局 ${count} 条 ${width} ${dark ? 'dark' : 'light'}`, async ({ page, apiMock }) => {
  await page.setViewportSize({ width, height: 900 });
  const prefix = `${width}-${dark ? 'dark' : 'light'}-${count}`;
  const initial = Promise.withResolvers();
  const state = await setup(page, apiMock, { count, dark, pending: initial.promise });
  await expect(page.locator('.user-card-loading')).toHaveCount(3);
  await shot(page, prefix + '-loading');
  const positions = () => page.locator('.user-card').evaluateAll(cards => cards.map(card => {
    const { y, height } = card.getBoundingClientRect();
    return { y, height };
  }));
  const skeleton = await positions();
  initial.resolve();
  await ready(page, count);
  if (!count) await expect(page.getByText('暂无用户')).toBeVisible();
  const loaded = await positions();
  for (const [i, card] of loaded.entries()) {
    expect(Math.abs(skeleton[i].height - card.height)).toBeLessThanOrEqual(4);
    expect(Math.abs(skeleton[i].y - card.y)).toBeLessThanOrEqual(4);
  }
  await shot(page, prefix + '-loaded');
  const before = await box(page), queries = state.queries.length;
  const refresh = Promise.withResolvers();
  state.pending = refresh.promise;
  await pullDown(page, '.mobile-page-scroll');
  await expect.poll(() => state.queries.length).toBeGreaterThan(queries);
  const updating = page.getByRole('status', { name: '正在更新用户' });
  await expect(updating).toBeVisible();
  expect((await box(page)).height).toBe(before.height);
  await shot(page, prefix + '-refresh');
  refresh.resolve();
  await expect(updating).toHaveCount(0);
  state.fail = true; await pullDown(page, '.mobile-page-scroll');
  await expect(page.getByRole('alert')).toContainText('模拟加载失败');
  expect((await box(page)).height).toBe(before.height);
  await shot(page, prefix + '-error');
  const alert = await page.getByRole('alert').boundingBox();
  expect(alert.y + alert.height).toBeLessThanOrEqual((await box(page)).y);
  state.fail = false; await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(updating).toHaveCount(0);
  await ready(page, count);
  await shot(page, prefix + '-recovered');
  expect((await box(page)).height).toBe(before.height);
});

test('触底分页保留列表、失败重试与末页停止', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await setup(page, apiMock, { count: 23 }); await ready(page, 20);
  state.failMore = true;
  const scroll = page.locator('.mobile-page-scroll .uni-scroll-view').last();
  // uni-app 首次 scrolltolower 有 200ms 节流，先等初始化窗口结束再实际滚动。
  await page.waitForTimeout(250);
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(page.getByRole('button', { name: '重试加载' })).toBeVisible();
  await expect(page.locator('.user-card')).toHaveCount(20);
  state.failMore = false; await page.getByRole('button', { name: '重试加载' }).click(); await ready(page, 23);
  expect(state.queries.map(q => q.page)).toEqual(['1', '2', '2']);
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(300);
  expect(state.queries).toHaveLength(3);
});
