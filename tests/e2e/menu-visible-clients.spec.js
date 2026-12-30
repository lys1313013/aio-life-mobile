const { chooseCategory } = require('./support/category-field');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const ok = data => ({ json: { code: 0, message: null, data } });
const id = '9223372036854775807';

async function setup(page, apiMock, extra = {}) {
  const state = { fail: false, writes: [], menu: {
    id, parentId: '0', name: 'FixtureMenu', path: '/fixture/menu', component: 'fixture/index',
    visibleClients: 1, sortOrder: 0,
    meta: { title: '模拟菜单', icon: 'lucide:book', keepAlive: true },
  } };
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'synthetic-menu-clients'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟管理员', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/menu/admin/tree': () => ok([state.menu]),
    'GET /api/menu/admin/role-options': ok(['admin', 'user']),
    [`PUT /api/menu/admin/${id}`]: request => {
      const body = request.postDataJSON();
      state.writes.push(body);
      if (state.fail) return { json: { code: 1, message: '模拟保存失败' } };
      Object.assign(state.menu, body);
      return ok(state.menu);
    },
    ...extra,
  });
  await page.goto('/#/pages/admin/index?kind=menus');
  await page.getByRole('button', { name: '编辑模拟菜单', exact: true }).click();
  return state;
}

test('菜单详情展示端开关立即切换，保存中保持位置并拦截重复操作，失败后还原', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pending = Promise.withResolvers(), writes = [];
  await setup(page, apiMock, {
    [`PUT /api/menu/admin/${id}/visible-clients`]: async request => {
      writes.push(request.postDataJSON());
      await pending.promise;
      return { json: { code: 1, message: '模拟切换失败', data: null } };
    },
  });
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '模拟菜单更多操作', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '菜单详情', exact: true });
  const mobile = dialog.getByRole('switch', { name: '模拟菜单 手机端展示', exact: true });
  await expect(mobile).toHaveAttribute('aria-checked', 'false');
  await waitForMotion(page);
  const before = await stableBox(mobile);
  try {
    await mobile.click();
    await expect(mobile).toHaveAttribute('aria-checked', 'true');
    await expect(mobile).toHaveAttribute('aria-readonly', 'true');
    await mobile.click();
    await expect.poll(() => writes).toEqual([{ visibleClients: 3 }]);
    expect(await stableBox(mobile)).toEqual(before);
  } finally { pending.resolve(); }
  await expect(dialog.getByRole('alert')).toContainText('模拟切换失败');
  await expect(mobile).toHaveAttribute('aria-checked', 'false');
  await expect(mobile).toHaveAttribute('aria-readonly', 'false');
  expect(writes).toHaveLength(1);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`展示端配置 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page, apiMock);
    const dialog = page.getByRole('dialog', { name: '菜单管理', exact: true });
    const web = dialog.getByRole('switch', { name: 'Web 菜单展示', exact: true });
    const mobile = dialog.getByRole('switch', { name: '手机端菜单展示', exact: true });
    await expect(web).toHaveAttribute('aria-checked', 'true');
    await expect(mobile).toHaveAttribute('aria-checked', 'false');
    await mobile.click();
    await expect(mobile).toHaveAttribute('aria-checked', 'true');
    await expect(dialog).toBeInViewport();
    await page.evaluate(async () => Promise.all(document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {}))));
    await page.screenshot({ path: info.outputPath('menu-visible-clients.png') });
    state.fail = true;
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('模拟保存失败');
    await expect(mobile).toHaveAttribute('aria-checked', 'true');
    state.fail = false;
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.writes.at(-1)).toMatchObject({ visibleClients: 3 });
    await page.getByRole('button', { name: '编辑模拟菜单', exact: true }).click();
    await web.click();
    await mobile.click();
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.writes.at(-1)).toMatchObject({ visibleClients: 0 });
    await page.getByRole('button', { name: '模拟菜单更多操作', exact: true }).click();
    await expect(page.getByRole('switch', { name: '模拟菜单 Web 展示', exact: true })).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('switch', { name: '模拟菜单 手机端展示', exact: true })).toHaveAttribute('aria-checked', 'false');
  });
}

test('显示所需账号保存在菜单元数据，清空时保留其他设置', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock);
  const dialog = page.getByRole('dialog', { name: '菜单管理', exact: true });
  const field = dialog.getByRole('button', { name: '显示所需账号', exact: true });
  await expect(dialog.getByRole('button', { name: '父菜单', exact: true })).toContainText('无（根菜单）');
  await expect(field).toContainText('不限制');
  await chooseCategory(page, '显示所需账号', '微信读书');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes.at(-1).meta).toMatchObject({ requiredBindingPlatform: 'weread', keepAlive: true });

  await page.getByRole('button', { name: '编辑模拟菜单', exact: true }).click();
  await expect(field).toContainText('微信读书');
  await chooseCategory(page, '显示所需账号', '不限制');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes.at(-1).meta).toMatchObject({ keepAlive: true });
  expect(state.writes.at(-1).meta).not.toHaveProperty('requiredBindingPlatform');
});
