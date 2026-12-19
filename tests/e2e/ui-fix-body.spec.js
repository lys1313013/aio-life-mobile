const { waitForMotion } = require('./support/motion');
const { stableBox, expectPageAlignment } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures.js');

const profile = {
  id: '9223372036854775807', version: 1, updateTime: null,
  gender: 'male', heightCm: 178, weightKg: 72, bodyFatPercent: null,
  shoulderWidthCm: null, chestCm: null, upperArmCm: null, forearmCm: null,
  waistCm: null, hipCm: null, thighCm: null, calfCm: null, inseamCm: null,
  measurementSide: null, armState: null, topSize: '', trousersSize: '',
  shoeSize: '42', shoeSystem: 'EU',
};

test('直达身体数据编辑页先解锁原菜单，操作栏和正文同时显示', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'body-editor-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/unlocks': ok({}),
    'GET /api/auth/secondary-lock/menus': ok(['1511']),
    'GET /api/menu/all': ok([{ path: '/record/body-profile', meta: { menuId: '1511' } }]),
    'POST /api/auth/secondary-verify': request => {
      expect(request.postDataJSON().menuPath).toBe('/record/body-profile');
      return ok(null);
    },
    'GET /api/body-profile': async () => { await pending; return ok(profile); },
  });
  const editor = page.getByRole('region', { name: '编辑身体数据', exact: true });
  const footer = editor.getByRole('region', { name: '表单操作', exact: true });
  const sections = editor.locator('.body-editor');
  async function unlockEditor() {
    const unlock = editor.getByRole('button', { name: '解锁页面', exact: true });
    await expect(unlock).toBeVisible();
    await expect(footer).toHaveCount(0);
    await expect(sections).toHaveCount(0);
    await unlock.click();
    const dialog = page.getByRole('dialog', { name: '解锁菜单', exact: true });
    await dialog.locator('input').fill('001234');
    await dialog.getByRole('button', { name: '确认密码', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  let loadingFooter, loadingBody;
  try {
    await page.goto('/#/pages/body-profile/edit?field=all');
    await unlockEditor();
    await expect(footer.getByRole('status', { name: '正在加载身体数据操作', exact: true })).toBeInViewport();
    await expect(footer.getByRole('button')).toHaveCount(0);
    await expect(editor.getByRole('status', { name: '正在读取身体数据', exact: true })).toBeVisible();
    await expect(sections.locator('.form-skeleton')).toHaveCount(3);
    loadingFooter = await stableBox(footer);
    loadingBody = await stableBox(sections);
  } finally {
    release();
  }
  await expect(editor.locator('[aria-label="鞋码"] input')).toHaveValue('42');
  await expect(footer.getByRole('button', { name: '保存', exact: true })).toBeInViewport();
  expect(await stableBox(footer)).toEqual(loadingFooter);
  expect(await stableBox(sections)).toEqual(loadingBody);
  const height = editor.locator('[aria-label="身高（cm）"] input');
  await height.fill('179');
  await page.clock.fastForward(30 * 60 * 1000);
  await unlockEditor();
  await expect(height).toHaveValue('179');
  const help = footer.getByRole('button', { name: '填写说明', exact: true });
  await help.click();
  await expect(footer).toContainText('留空并保存可清除对应数据');
  await help.click();
  await height.fill('0');
  await footer.getByRole('button', { name: '保存', exact: true }).click();
  await expect(footer.getByRole('alert')).toContainText('身高请填写大于0');
  await footer.getByRole('button', { name: '放弃并重新读取', exact: true }).click();
  await expect(height).toHaveValue('178');
  await expect(footer.getByRole('alert')).toHaveCount(0);
});

for (const width of [390, 768, 1024, 1440]) for (const theme of ['light', 'dark']) {
  test(`身体数据长表单操作始终可见 ${width} ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 1024 ? 768 : 800 });
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    await page.addInitScript(value => localStorage.setItem('aio-life-mobile.theme.v1', value), theme);
    let writes = 0;
    await page.route(`${testInfo.project.use.baseURL}/api/**`, async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      let data = dashboardFixture(path);
      if (path === '/api/auth/login') data = { accessToken: 'body-ui-fixture' };
      if (path === '/api/user/info') data = { id: '7', nickname: '模拟用户', accountUsername: 'fixture' };
      if (path === '/api/body-profile') {
        if (request.method() !== 'GET') writes++;
        data = profile;
      }
      await route.fulfill({ json: { code: 0, data: data === undefined ? [] : data } });
    });
    await page.goto('/');
    await page.locator('[aria-label="账号"] input').fill('fixture');
    await page.locator('[aria-label="密码"] input').fill('fixture-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.locator('.dashboard-scroll')).toBeVisible();
    await page.goto('/#/pages/body-profile/index');
    await page.getByRole('button', { name: '编辑身体数据', exact: true }).click();
    await expect(page).toHaveURL(/pages\/body-profile\/edit\?field=all$/);
    await expect(page.locator('.navigation-title')).toHaveCount(0);
    const editor = page.getByRole('region', { name: '编辑身体数据', exact: true });
    const footer = page.getByRole('region', { name: '表单操作' });
    const save = footer.getByRole('button', { name: '保存', exact: true });
    const cancel = footer.getByRole('button', { name: '取消', exact: true });
    await expect(save).toBeInViewport();
    await expect(cancel).toBeInViewport();
    await expect(footer.getByRole('button', { name: '填写说明', exact: true })).toBeInViewport();
    await expectPageAlignment(editor, editor.locator('.editor-row').first(), save);
    await waitForMotion(page);
    const before = await save.boundingBox();
    await page.screenshot({ path: testInfo.outputPath('body-editor-top.png') });
    const shoe = editor.locator('[aria-label="鞋码"] input');
    await shoe.scrollIntoViewIfNeeded();
    await expect(shoe).toBeInViewport();
    await shoe.fill('43');
    await expect(editor.locator('uni-picker[aria-label="鞋码类型"] .form-field-input')).toHaveText('欧码（EU）');
    await expect(save).toBeInViewport();
    const after = await save.boundingBox();
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath('body-editor-bottom.png') });
    await cancel.click();
    await expect(page).toHaveURL(/pages\/body-profile\/index$/);
    expect(writes).toBe(0);
    await page.getByRole('button', { name: '穿戴尺码与身体长度', exact: true }).click();
    await expect(page.getByText('42 码', { exact: true })).toBeVisible();
  });
}
