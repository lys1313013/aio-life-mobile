const { pullDown } = require('./gestures.js');
const { dashboardFixture } = require('./fixtures.js');
const { test, expect } = require('./support/test');

const profile = { id: '9223372036854775807', nickname: '生活记录者', email: 'test@example.com', introduction: '认真生活，慢慢记录。' };

async function mockApi(page, options = {}) {
  const requests = { login: 0, info: 0, logout: 0, authorized: false };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/login') {
      requests.login++;
      await new Promise((resolve) => setTimeout(resolve, 200));
      return route.fulfill({ json: options.rejectLogin ? { code: 113000, message: '用户名或密码错误' } : { code: 0, data: { accessToken: 'e2e-token' } } });
    }
    if (path === '/api/user/info') {
      requests.info++;
      requests.authorized = route.request().headers().authorization === 'Bearer e2e-token';
      if (options.expire && requests.info > 1) return route.fulfill({ status: 401, json: { code: 401, message: '登录已过期，请重新登录', data: null } });
      if (options.failInfo && requests.info <= 6) return route.abort();
      return route.fulfill({ json: { code: 0, data: profile } });
    }
    if (path === '/api/auth/logout') {
      requests.logout++;
      if (options.failLogout) return route.abort();
      return route.fulfill({ json: { code: 0, data: null } });
    }
    const data = dashboardFixture(path);
    if (data !== undefined) return route.fulfill({ json: { code: 0, data } });
    return route.fulfill({ status: 404, body: 'Unexpected test request' });
  });
  return requests;
}

async function signIn(page) {
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('test');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

async function signOut(page) {
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  await page.getByText('我', { exact: true }).last().click();
  await expect(page.getByText(profile.nickname)).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
}

test('矮屏登录页隐藏滚动条，仍能滚到服务条款', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  apiMock({});
  await page.goto('/#/pages/login/index');
  const scroll = page.locator('.login-scroll .uni-scroll-view[style]');
  const terms = page.getByRole('button', { name: '服务条款', exact: true });
  await expect(page.getByText('欢迎回来', { exact: true })).toBeInViewport();
  await expect(scroll).toHaveCSS('scrollbar-width', 'none');
  await scroll.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(terms).toBeInViewport();
});

const rememberedKey = 'aio-life-mobile.remembered-login.v1';
const readLogin = page => page.evaluate(key => JSON.parse(localStorage.getItem(key))?.data, rememberedKey);

test('只记住成功登录的账号，退出和刷新后密码为空', async ({ page }) => {
  await mockApi(page);
  await signIn(page);
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  expect(await readLogin(page)).toEqual({ username: 'test' });
  await signOut(page);
  await page.reload();
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('test');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
  await expect(page.getByRole('checkbox', { name: '记住密码' })).toHaveCount(0);
  await page.locator('[aria-label="账号"] input').fill(' fixture-updated ');
  await page.locator('[aria-label="密码"] input').fill('fixture-new-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await signOut(page);
  expect(await readLogin(page)).toEqual({ username: 'fixture-updated' });
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
});

test('已有会话直接进入首页时清除旧密码，保留账号和当前会话', async ({ page }) => {
  const requests = await mockApi(page);
  await page.addInitScript(key => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'e2e-token');
    localStorage.setItem(key, JSON.stringify({
      type: 'object', data: { username: 'fixture-user', password: 'legacy-fixture' },
    }));
  }, rememberedKey);
  await page.goto('/#/pages/home/index');
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  expect(await readLogin(page)).toEqual({ username: 'fixture-user' });
  expect(requests.login).toBe(0);
  await signOut(page);
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('fixture-user');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
});

test('登录失败不保存错误的账号密码', async ({ page }) => {
  await mockApi(page, { rejectLogin: true });
  await signIn(page);
  await expect(page.getByText('用户名或密码错误')).toBeVisible();
  await page.reload();
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
  expect(await readLogin(page)).toBeUndefined();
});

test('空表单不请求，业务错误可见，重复点击不重复提交', { tag: '@core' }, async ({ page }) => {
  const requests = await mockApi(page, { rejectLogin: true });
  await page.goto('/');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('alert').getByText('请输入账号', { exact: true })).toBeVisible();
  expect(requests.login).toBe(0);
  await page.locator('[aria-label="账号"] input').fill('test');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('button', { name: '正在登录' })).toBeDisabled();
  await expect(page.getByText('用户名或密码错误')).toBeVisible();
  expect(requests.login).toBe(1);
});

test('登录后携带 Bearer，刷新恢复会话，退出后不能访问首页', { tag: '@core' }, async ({ page }) => {
  const requests = await mockApi(page);
  await signIn(page);
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  expect(requests.authorized).toBe(true);
  await page.reload();
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  expect(requests.login).toBe(1);
  await page.getByText('我', { exact: true }).last().click();
  await expect(page.getByText(profile.nickname)).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
  expect(requests.logout).toBe(1);
  await page.goto('/#/pages/home/index');
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
});

test('401 清理会话并返回登录，不循环请求', { tag: '@core' }, async ({ page }) => {
  const requests = await mockApi(page, { expire: true });
  await signIn(page);
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
  await pullDown(page, '.dashboard-scroll');
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
  expect(requests.info).toBe(2);
  await page.reload();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
  expect(requests.info).toBe(2);
});

test('暂时断网保留会话，重试成功，注销断网也清理本机会话', { tag: '@core' }, async ({ page, waitForGetFailure }) => {
  const requests = await mockApi(page, { failInfo: true, failLogout: true });
  await signIn(page);
  await waitForGetFailure(page.getByText('连接失败，请检查网络后重试'));
  expect(requests.info).toBe(6);
  await page.getByRole('button', { name: '重试用户资料' }).click();
  await expect.poll(() => requests.info).toBe(7);
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  expect(requests.login).toBe(1);
  await page.getByText('我', { exact: true }).last().click();
  await expect(page.getByText(profile.nickname)).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
});

for (const width of [390, 768, 1440]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`登录和首页布局 ${width}px ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await mockApi(page);
      await page.goto('/');
      await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
      await expect(page.locator('.login-page')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(17, 18, 21)' : 'rgb(250, 250, 250)');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const loginButton = page.getByRole('button', { name: '登录', exact: true });
      await expect(loginButton).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
      await expect(loginButton.locator('.primary-button-label')).toHaveCSS('color', colorScheme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
      await page.screenshot({ path: `test-results/login-${width}-${colorScheme}.png`, fullPage: true });
      await signIn(page);
      await expect(page.getByRole('button', { name: '刷新GitHub', exact: true })).toBeEnabled();
      await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/home-${width}-${colorScheme}.png`, fullPage: true });
      for (const [label, path] of [['时迹', 'time'], ['我', 'profile']]) {
        await page.locator('uni-tabbar').getByText(label, { exact: true }).click();
        await expect(page).toHaveURL(new RegExp('pages/' + path + '/index'));
        await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(17, 18, 21)' : 'rgb(240, 242, 245)');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `test-results/${path}-${width}-${colorScheme}.png`, fullPage: true });
      }
      expect(errors).toEqual([]);
    });
  }
}
