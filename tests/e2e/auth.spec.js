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

test('默认记住账号但不记住密码，登录退出和刷新后恢复账号', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('checkbox', { name: '记住密码' })).toHaveAttribute('aria-checked', 'false');
  await signIn(page);
  await signOut(page);
  await page.reload();
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('test');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
  await expect(page.getByRole('checkbox', { name: '记住密码' })).toHaveAttribute('aria-checked', 'false');
});

test('记住密码后退出及刷新恢复，更新后保存，取消只清除密码并保留账号', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('checkbox', { name: '记住密码' }).click();
  await page.locator('[aria-label="账号"] input').fill(' fixture-user ');
  await page.locator('[aria-label="密码"] input').fill(' fixture-password ');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await signOut(page);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: '记住密码' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('fixture-user');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue(' fixture-password ');
  await expect(page.locator('[aria-label="密码"] input')).toHaveAttribute('type', 'password');
  await page.locator('[aria-label="账号"] input').fill('fixture-updated');
  await page.locator('[aria-label="密码"] input').fill('fixture-updated-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await signOut(page);
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('fixture-updated');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('fixture-updated-password');
  await page.locator('[aria-label="账号"] input').fill('fixture-not-signed-in');
  await page.getByRole('checkbox', { name: '记住密码' }).click();
  // 取消立即清除密码，保留上次成功登录的账号，不保存尚未登录的输入。
  await page.reload();
  await expect(page.getByRole('checkbox', { name: '记住密码' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('fixture-updated');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
});

test('勾选记住后登录失败，不保存错误的账号密码', async ({ page }) => {
  await mockApi(page, { rejectLogin: true });
  await page.goto('/');
  await page.getByRole('checkbox', { name: '记住密码' }).click();
  await signIn(page);
  await expect(page.getByText('用户名或密码错误')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: '记住密码' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[aria-label="账号"] input')).toHaveValue('');
  await expect(page.locator('[aria-label="密码"] input')).toHaveValue('');
});

test('空表单不请求，业务错误可见，重复点击不重复提交', async ({ page }) => {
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

test('登录后携带 Bearer，刷新恢复会话，退出后不能访问首页', async ({ page }) => {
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

test('401 清理会话并返回登录，不循环请求', async ({ page }) => {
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

test('暂时断网保留会话，重试成功，注销断网也清理本机会话', async ({ page, waitForGetFailure }) => {
  const requests = await mockApi(page, { failInfo: true, failLogout: true });
  await signIn(page);
  await waitForGetFailure(page.getByText('连接失败，请检查网络后重试'));
  expect(requests.info).toBe(6);
  await page.getByRole('button', { name: '重新加载' }).click();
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
