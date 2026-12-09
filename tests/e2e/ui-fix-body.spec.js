const { waitForMotion } = require('./support/motion');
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
