const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { expectPhoneConfirmation } = require('./support/confirmation');
const { dashboardFixture } = require('./fixtures.js');

async function setup(page, remaining = 5, jobs = []) {
  const state = { remaining, writes: [], jobs, fail: false, catalog: {
    version: 'v1', verificationMethod: 'PASSWORD', artifactHours: 24, datasets: [
      { key: 'user', title: '个人资料', state: 'AVAILABLE' },
      { key: 'device', title: '设备', state: 'AVAILABLE' },
      { key: 'relationship_nodes', title: '人物档案', state: 'UNAVAILABLE' },
    ],
    exclusions: ['不含附件、登录凭据、密码库数据和完整卡号'],
  } };
  await page.route(new URL('/api/**', test.info().project.use.baseURL).href, async route => {
    const req = route.request(); const path = new URL(req.url()).pathname; const method = req.method();
    let data = dashboardFixture(path);
    if (path === '/api/auth/login') data = { accessToken: 'export-fixture' };
    if (path === '/api/user/info') data = { id: '9223372036854775807', accountUsername: 'fixture', nickname: '测试用户', hasPassword: true, wechatBound: false };
    if (path === '/api/me/data-exports/catalog') data = state.catalog;
    if (path === '/api/me/data-exports/quota') data = { remaining: state.remaining, limit: 5, month: '2026-10' };
    if (path === '/api/me/data-exports/authorizations') {
      state.writes.push(req.postDataJSON()); data = { grant: 'single-use-grant' };
      if (state.fail) return route.fulfill({ json: { code: 4001, message: '密码错误' } });
    }
    if (path === '/api/me/data-exports') {
      if (method === 'POST') {
        state.writes.push({ headers: req.headers(), body: req.postDataJSON() });
        state.remaining--;
        state.jobs = [{ id: '9223372036854775806', status: 'QUEUED', createTime: '2026-10-25 12:00:00', artifactStatus: 'NONE', rowCount: 0 }];
        data = state.jobs[0];
      } else data = { items: state.jobs, total: state.jobs.length };
    }
    if (method === 'DELETE' && path === '/api/me/data-exports/9223372036854775806/artifact') {
      state.writes.push({ method, path });
      state.jobs[0].artifactStatus = 'DELETED';
      data = null;
    }
    if (path.endsWith('/cancel')) { state.jobs[0].status = 'CANCELLED'; state.remaining++; data = null; }
    if (data === undefined) return route.fulfill({ status: 404, body: path });
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('fixture');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
  await expect(page.getByRole('button', { name: '数据导出', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '数据导出', exact: true }).click();
  await expect(page.getByText(`本月剩余 ${remaining} / 5 次`)).toBeVisible();
  return state;
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`导出布局 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const state = await setup(page, 5, [{
      id: '9223372036854775806', status: 'SUCCEEDED', createTime: '2026-10-25 12:00:00',
      expiresAt: '2026-10-26 12:00:00', artifactStatus: 'AVAILABLE', rowCount: 12,
    }]);
    await page.getByText('导出范围（2 项）', { exact: false }).click();
    await expect(page.getByRole('switch', { name: '导出人物档案', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '删除文件', exact: true })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/data-export-${width}-${theme}.png`, fullPage: true });
    await page.getByRole('button', { name: '删除文件', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '删除导出文件', exact: true });
    await expect(dialog.getByRole('button')).toHaveText(['取消', '确定']);
    await expect(dialog).toContainText('文件将立即删除，不退还生成次数。');
    if (width === 390) await expectPhoneConfirmation(dialog);
    await dialog.screenshot({ path: test.info().outputPath('export-confirmation.png') });
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: '下载', exact: true })).toBeVisible();
    expect(state.writes).toEqual([]);
    await page.getByRole('button', { name: '删除文件', exact: true }).click();
    await dialog.getByRole('button', { name: '确定', exact: true }).click();
    await expect(page.getByText(/文件已失效/)).toBeVisible();
    expect(state.writes).toEqual([{ method: 'DELETE', path: '/api/me/data-exports/9223372036854775806/artifact' }]);
    expect(errors).toEqual([]);
  });
}
test('核验失败不建单，正确核验后携带凭证和幂等键，排队取消退额', async ({ page }) => {
  const state = await setup(page);
  state.catalog.version = 'v2';
  state.catalog.datasets = state.catalog.datasets.filter(item => item.key !== 'device');
  await pullDown(page, '.mobile-page-scroll');
  await expect(page.getByText('导出范围（1 项）', { exact: false })).toBeVisible();
  state.fail = true;
  await page.getByRole('button', { name: '生成 Excel', exact: true }).click();
  await page.getByRole('textbox', { name: '登录密码', exact: true }).fill('wrong');
  await page.getByRole('button', { name: '确认', exact: true }).click();
  await expect(page.getByText('密码错误', { exact: true })).toBeVisible();
  expect(state.jobs).toHaveLength(0); state.fail = false;
  await page.getByRole('textbox', { name: '登录密码', exact: true }).fill('correct');
  await page.getByRole('button', { name: '确认', exact: true }).click();
  await expect(page.getByText('排队中', { exact: true })).toBeVisible();
  const created = state.writes.find(row => row.headers);
  expect(created.headers['x-export-grant']).toBe('single-use-grant');
  expect(created.headers['idempotency-key']).toMatch(/^export-/);
  expect(state.writes[0].datasetKeys).toEqual(['user']);
  expect(state.writes[1].datasetKeys).toEqual(['user']);
  expect(created.body).toEqual({ datasetKeys: ['user'], catalogVersion: 'v2' });
  await expect(page.getByRole('button', { name: '生成 Excel', exact: true })).toBeDisabled();
  await page.getByText('取消导出', { exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '取消导出', exact: true });
  await expect(dialog).toContainText('已开始处理的任务取消后仍计次。');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(state.jobs[0].status).toBe('QUEUED');
  await page.getByRole('button', { name: '取消导出', exact: true }).click();
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('已取消', { exact: true })).toBeVisible();
  await expect(page.getByText('本月剩余 5 / 5 次')).toBeVisible();
});
test('月额度用完禁用生成', async ({ page }) => {
  await setup(page, 0);
  await expect(page.getByRole('button', { name: '生成 Excel', exact: true })).toBeDisabled();
});

test('微信账号没有密码时引导设置二级密码，返回后仍需独立验证导出', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'export-wechat-fixture');
    localStorage.setItem('aio-life-mobile.theme.v1', 'dark');
  });
  const ok = data => ({ json: { code: 0, message: null, data } });
  const job = { id: '9223372036854775806', status: 'SUCCEEDED', createTime: '2026-10-25 12:00:00',
    expiresAt: '2026-10-26 12:00:00', artifactStatus: 'AVAILABLE', rowCount: 12 };
  let secondary = false;
  let unavailable = true;
  const checks = [];
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/all': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/user/info': () => unavailable ? { json: { code: 4001, message: '账号信息暂不可用' } }
      : ok({ id: '42', accountUsername: 'wechat-fixture', wechatBound: true, hasPassword: false }),
    'GET /api/me/data-exports/catalog': () => ok({
      verificationMethod: secondary ? 'SECONDARY_PASSWORD' : 'PASSWORD', version: 'v1', artifactHours: 24,
      datasets: [{ key: 'user', title: '个人资料', state: 'AVAILABLE' }], exclusions: [],
    }),
    'GET /api/me/data-exports/quota': ok({ remaining: 5, limit: 5, month: '2026-10' }),
    'GET /api/me/data-exports': ok({ items: [job], total: 1 }),
    'GET /api/auth/secondary-password/status': () => ok({ hasPassword: secondary }),
    'PUT /api/auth/secondary-password': request => {
      expect(request.postDataJSON()).toEqual({ password: '0012' });
      secondary = true;
      return ok(null);
    },
    'POST /api/me/data-exports/authorizations': request => {
      checks.push(request.postDataJSON());
      return { status: 403, json: { code: 4001, message: '二级密码错误' } };
    },
  });
  await page.goto('/#/pages/data-export/index');
  const button = (root, name) => root.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: '验证导出身份', exact: true });
  await button(page, '生成 Excel').click();
  await expect(dialog).toContainText('账号信息暂不可用');
  unavailable = false;
  await button(dialog, '重试').click();
  await expect(dialog).toContainText('验证身份并生成 Excel');
  await expect(dialog).toContainText('设置二级密码');
  await expect(dialog.locator('input')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('export-no-password-dark.png') });
  await button(dialog, '取消').click();
  await expect(dialog).toBeHidden();
  await button(page, '下载').click();
  await expect(dialog).toContainText('验证身份并下载');
  await expect(dialog.locator('input')).toHaveCount(0);
  await button(dialog, '去设置二级密码').click();
  await button(page, '设置二级密码').click();
  const editor = page.getByRole('dialog', { name: '二级密码', exact: true });
  for (const title of ['设置数字二级密码', '再次输入密码']) {
    await expect(editor).toContainText(title);
    await editor.locator('input').fill('0012');
    await button(editor, '确认密码').click();
  }
  await expect(button(page, '修改二级密码')).toBeVisible();
  const catalog = page.waitForResponse(response => new URL(response.url()).pathname === '/api/me/data-exports/catalog');
  await button(page, '返回').click();
  await catalog;
  await button(page, '下载').click();
  await expect(dialog).toContainText('下载 · 二级密码');
  expect(checks).toEqual([]);
  await dialog.locator('input').fill('0013');
  await button(dialog, '确认密码').click();
  await expect(dialog.getByRole('alert')).toHaveText('二级密码错误');
  expect(checks).toEqual([{ purpose: 'DOWNLOAD', jobId: job.id, password: '0013' }]);
});
