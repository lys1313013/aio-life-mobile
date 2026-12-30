const { trackImageSources, expectImageSource } = require('./support/image-source');
const { expectPhoneConfirmation } = require('./support/confirmation');
const { chooseCategory } = require('./support/category-field');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures.js');
const { retainedProfilePages } = require('./profile-navigation');
const { waitForMotion } = require('./support/motion');
const themeButton = page => page.getByRole('button', { name: /^切换到[深浅]色模式$/ });

async function setup(page) {
  const state = { unread: 3, failUnread: false, profile: { id: '9223372036854775807', accountUsername: 'fixture', nickname: '测试用户', email: 'fixture@example.com', introduction: '测试简介', avatarFileId: null }, binds: [], writes: [], verifications: [], failSave: false, failList: false, failDelete: false, expired: false, delay: 0 };
  await page.route(new URL('/api/**', test.info().project.use.baseURL).href, async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (state.expired) return route.fulfill({ status: 401, body: '未授权' });
    let data = dashboardFixture(path);
    if (path === '/api/auth/login') data = { accessToken: 'profile-fixture' };
    if (path === '/api/user/info') data = state.profile;
    if (path === '/api/message/unread-count') {
      if (state.failUnread) return route.fulfill({ json: { code: 1, message: '未读消息加载失败' } });
      data = { count: state.unread };
    }
    if (path === '/api/users') {
      state.writes.push({ path, method, data: route.request().postDataJSON() });
      if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
      if (state.failSave) return route.fulfill({ json: { code: 1, message: '保存失败，请重试' } });
      Object.assign(state.profile, route.request().postDataJSON()); state.profile.avatarUrl = state.profile.avatarFileId ? '/avatar-fixture.png' : ''; data = null;
    }
    if (path === '/api/userbinds/list') {
      if (state.failList) return route.abort();
      data = state.binds;
    }
    if (path === '/api/userbinds') {
      const body = route.request().postDataJSON(); state.writes.push({ path, method, data: body });
      await state.bindSavePending;
      if (state.failSave) return route.fulfill({ json: { code: 1, message: '保存失败，请重试' } });
      if (method === 'POST') state.binds.push({ ...body, enabled: true, id: '9223372036854775806' });
      else Object.assign(state.binds.find(item => item.id === body.id), body);
      data = true;
    }
    if (path.startsWith('/api/userbinds/') && method === 'DELETE') {
      state.writes.push({ path, method });
      await state.deletePending;
      if (state.failDelete) return route.abort();
      state.binds = state.binds.filter(item => item.id !== path.split('/').at(-1)); data = true;
    }
    if (path === '/api/userbinds/verify' && method === 'POST') {
      const body = route.request().postDataJSON();
      state.verifications.push(body);
      if (body.accessToken === 'wrk-invalid') {
        return route.fulfill({ json: { code: 1, message: '微信读书 Key 无效或已过期' } });
      }
      data = { accountName: body.platform === 'weread' ? null : body.platformUsername };
    }
    if (data === undefined) return route.fulfill({ status: 404, body: path });
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('fixture');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
  await expect(page.getByText('测试用户', { exact: true })).toBeVisible();
  return state;
}

async function captureThemeMotion(page, snapshot, path) {
  // 暂停真实快照动画查看中间帧，连续切换时比较同一路径的正放／倒放。
  await page.waitForFunction(pseudoElement => {
    const animation = document.getAnimations().find(item => item.effect?.pseudoElement === pseudoElement);
    if (!animation) return false;
    animation.pause();
    animation.currentTime = Number(animation.effect.getTiming().duration) / 2;
    return true;
  }, snapshot);
  try {
    const frames = await page.evaluate(pseudoElement => {
      const effect = document.getAnimations().find(item => item.effect?.pseudoElement === pseudoElement).effect;
      return { clipPath: effect.getKeyframes().map(frame => frame.clipPath), duration: effect.getTiming().duration };
    }, snapshot);
    await expect(themeButton(page)).toHaveCSS('opacity', '1');
    await page.screenshot({ path, fullPage: true });
    return frames;
  } finally {
    await page.evaluate(pseudoElement => document.getAnimations().find(item => item.effect?.pseudoElement === pseudoElement)?.play(), snapshot);
  }
}

for (const width of [390, 768, 1440]) {
  for (const system of ['light', 'dark']) {
    test(`我的主题和布局 ${width} ${system}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: system });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await setup(page);
      await expect(page.locator('.profile-menu')).toHaveCount(2);
      for (const name of Object.keys(retainedProfilePages)) {
        await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
      }
      await expect(page.getByRole('button', { name: '账号与安全', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: '账号绑定', exact: true })).toBeVisible();
      await expect(page.locator('.account-card')).toHaveCount(0);
      // 该用户的授权菜单为空，个人中心不补出图鉴入口。
      await expect(page.getByRole('button', { name: '成就图鉴', exact: true })).toHaveCount(0);
      await expect(page.locator('.profile-menu .menu-label')).toHaveText(['账号与安全', 'AI 接入', '消息通知', '分类管理', '设置']);
      await expect(page.getByRole('button', { name: 'API Key 管理', exact: true })).toHaveCount(0);
      await expect(page.locator('.profile-shortcuts .shortcut-button')).toHaveCount(4);
      await expect(page.locator('.unread-badge')).toHaveText('3');
      for (const name of ['消息中心', '账号绑定', '首页卡片', '菜单显示']) {
        await expect(page.locator('.profile-shortcuts').getByRole('button', { name, exact: true })).toBeVisible();
      }
      for (const name of ['账号与安全', 'AI 接入', '消息通知', '分类管理', '设置']) {
        await expect(page.locator('.profile-menu').getByRole('button', { name, exact: true })).toBeVisible();
      }
      await expect(page.locator('.profile-edit')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '编辑资料', exact: true })).toHaveCount(1);
      for (const name of ['外观', '反馈', '关于', '退出登录']) {
        await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
      }
      await expect(page.getByRole('switch', { name: '深色模式', exact: true })).toHaveCount(0);
      const toggle = themeButton(page);
      const selected = system === 'dark' ? '浅色' : '深色';
      const forward = '切换到' + selected + '模式';
      const reverse = system === 'dark' ? '切换到深色模式' : '切换到浅色模式';
      await expect(toggle).toHaveAccessibleName(forward);
      await expect(toggle.locator('.category-icon-image')).toBeVisible();
      await expect(toggle).toHaveCSS('width', '44px');
      await expect(toggle).toHaveCSS('height', '44px');
      const scanner = page.getByRole('button', { name: '扫码登录', exact: true });
      await expect(scanner).toBeVisible();
      await expect(scanner).toHaveCSS('width', '44px');
      await expect(scanner).toHaveCSS('height', '44px');
      const themeBox = await toggle.boundingBox(), scanBox = await scanner.boundingBox();
      expect(themeBox.x + themeBox.width).toBeLessThanOrEqual(scanBox.x);
      expect(themeBox.y).toBe(scanBox.y);
      const nav = await page.locator('.navigation-content').filter({ has: scanner }).boundingBox();
      expect(themeBox.x).toBeGreaterThanOrEqual(nav.x);
      expect(scanBox.x + scanBox.width).toBeLessThanOrEqual(nav.x + nav.width);
      expect(themeBox.y).toBeGreaterThanOrEqual(nav.y);
      expect(scanBox.y + scanBox.height).toBeLessThanOrEqual(nav.y + nav.height);
      await expect(page.locator('.navigation-title:visible')).toHaveCount(0);
      await waitForMotion(page);
      await page.screenshot({ path: `test-results/profile-shortcuts-${width}-${system}.png`, fullPage: true });
      await page.getByRole('button', { name: '设置', exact: true }).click();
      for (const name of ['反馈', '关于', '退出登录']) {
        await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
      }
      await expect(page.getByText('深色模式', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('switch', { name: '深色模式' })).toHaveCount(0);
      await waitForMotion(page);
      await page.screenshot({ path: `test-results/settings-center-${width}-${system}.png`, fullPage: true });
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await waitForMotion(page);
      // 首次手动切换前跟随系统，按钮名称和图标表示下一次操作。
      await page.emulateMedia({ colorScheme: system === 'dark' ? 'light' : 'dark' });
      await expect(toggle).toHaveAccessibleName(reverse);
      await page.emulateMedia({ colorScheme: system });
      await expect(toggle).toHaveAccessibleName(forward);
      const bg = selected === '深色' ? 'rgb(17, 18, 21)' : 'rgb(240, 242, 245)';
      await toggle.click();
      const snapshot = selected === '深色' ? '::view-transition-old(root)' : '::view-transition-new(root)';
      const frames = await captureThemeMotion(page, snapshot, `test-results/theme-transition-${width}-${system}.png`);
      expect(frames.duration).toBe(800);
      const collapsed = frames.clipPath.map(value => value.startsWith('circle(0px '));
      expect(collapsed).toEqual(selected === '深色' ? [false, true] : [true, false]);
      // Chromium 会把纵向零坐标序列化为 0% 或 0px；两者均是右上角。
      for (const frame of frames.clipPath) expect(frame).toMatch(new RegExp(`at ${width}px 0(?:px|%)\\)$`));
      await expect(toggle).toBeEnabled();
      await expect(page.locator('html')).not.toHaveClass(/aio-theme-transition/);
      await expect(toggle).toHaveAccessibleName(reverse);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', bg);
      const navigation = page.locator('.navigation-backdrop').last();
      await expect(navigation).toHaveCSS('background-color', selected === '深色' ? 'rgba(17, 18, 21, 0.72)' : 'rgba(240, 242, 245, 0.72)');
      // 不离开页面连续往返：第二次必须原路倒放，不能换圆心再做一次展开。
      await toggle.click();
      const reverseSnapshot = selected === '深色' ? '::view-transition-new(root)' : '::view-transition-old(root)';
      const reverseFrames = await captureThemeMotion(page, reverseSnapshot, `test-results/theme-transition-return-${width}-${system}.png`);
      expect(reverseFrames.clipPath).toEqual([...frames.clipPath].reverse());
      await expect(toggle).toBeEnabled();
      await expect(toggle).toHaveAccessibleName(forward);
      await toggle.click();
      await expect(toggle).toBeEnabled();
      await expect(toggle).toHaveAccessibleName(reverse);
      const bar = page.getByRole('navigation', { name: '底部导航' });
      await expect(bar).toHaveCSS('background-color', selected === '深色' ? 'rgba(30, 30, 30, 0.34)' : 'rgba(255, 255, 255, 0.34)');
      await expect(bar.locator('[aria-current="page"]')).toHaveText('我');
      const menu = await page.locator('.menu-row').first().boundingBox();
      expect(menu.height).toBeLessThanOrEqual(60);
      await page.screenshot({ path: `test-results/profile-manual-${width}-${system}.png`, fullPage: true });
      await page.locator('.profile-intro').click();
      await expect(page.locator('[aria-label="昵称"] input')).toHaveValue('测试用户');
      await waitForMotion(page);
      await expect(page.locator('.settings-card').locator('[aria-label="签名"] textarea')).toHaveCSS('scrollbar-width', 'none');
      await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', bg);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/settings-${width}-${system}.png`, fullPage: true });
      await page.getByRole('button', { name: '返回', exact: true }).last().click();
      await page.getByRole('button', { name: '账号与安全', exact: true }).click();
      await expect(page.locator('.account-value').first()).toHaveText('fixture');
      await expect(page.locator('.account-value').last()).toHaveText('fi***@example.com');
      await expect(page.locator('.account-entry .entry-label')).toHaveText(['账号绑定', /密码$/, '菜单锁', 'API Key 管理', '注销账号']);
      await page.screenshot({ path: `test-results/account-security-${width}-${system}.png`, fullPage: true });
      await page.getByRole('button', { name: '账号绑定', exact: true }).click();
      await page.getByRole('button', { name: '新增绑定', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.locator('.modal-surface')).toHaveCSS('background-color', selected === '深色' ? 'rgba(28, 30, 34, 0.97)' : 'rgba(255, 255, 255, 0.97)');
      await page.screenshot({ path: `test-results/bindings-${width}-${system}.png`, fullPage: true });
      const box = await page.locator('.modal-panel').boundingBox();
      expect(box.width).toBeLessThanOrEqual(Math.min(480, width - 32));
      expect(box.y).toBeGreaterThan(0);
      await page.getByRole('button', { name: '取消', exact: true }).click();
      await page.getByRole('button', { name: '返回', exact: true }).last().click();
      await expect(page.getByText('账号与安全', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: '返回', exact: true }).last().click();
      await page.reload();
      await expect(toggle).toHaveAccessibleName(reverse);
      await page.getByRole('button', { name: '设置', exact: true }).click();
      await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', bg);
      await page.getByRole('button', { name: '返回', exact: true }).last().click();
      await page.locator('uni-tabbar').getByText('时迹', { exact: true }).click();
      await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', bg);
      await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await toggle.click();
      await expect(toggle).toBeEnabled();
      await expect(toggle).toHaveAccessibleName(forward);
      await expect(page.locator('html')).not.toHaveClass(/aio-theme-transition/);
      await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', system === 'dark' ? 'rgb(17, 18, 21)' : 'rgb(240, 242, 245)');
      // 手动选择保存后，系统主题变化不覆盖用户选择。
      await page.emulateMedia({ colorScheme: system === 'dark' ? 'light' : 'dark' });
      await expect(toggle).toHaveAccessibleName(forward);
      await expect(page.locator('.tab-page').last()).toHaveCSS('background-color', system === 'dark' ? 'rgb(17, 18, 21)' : 'rgb(240, 242, 245)');
      expect(errors).toEqual([]);
    });
  }
}

test('基本设置保存失败保留表单，重试保存并更新我的资料', async ({ page }) => {
  const state = await setup(page);
  await page.locator('.profile-name').click();
  const nickname = page.locator('[aria-label="昵称"] input');
  await expect(nickname).toHaveValue('测试用户');
  await nickname.fill('新的昵称');
  await page.locator('[aria-label="签名"] textarea').fill('新的简介');
  state.failSave = true; state.delay = 250;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('保存失败');
  await expect(nickname).toHaveValue('新的昵称');
  state.failSave = false;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page).toHaveURL(/pages\/profile\/index/);
  await expect(page.getByText('新的昵称', { exact: true })).toBeVisible();
  expect(state.writes[1].data).toEqual({ nickname: '新的昵称', introduction: '新的简介' });
});

test('绑定加载失败重试、新增失败重试、编辑留空保留凭证、确认解绑失败重试', async ({ page, waitForGetFailure }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page); state.failList = true;
  await page.getByRole('button', { name: '账号与安全', exact: true }).click();
  await expect(page.locator('.account-value').first()).toHaveText('fixture');
  await expect(page.locator('.account-value').last()).toHaveText('fi***@example.com');
  await page.getByRole('button', { name: '账号绑定', exact: true }).click();
  await waitForGetFailure(page.getByRole('alert'));
  await expect(page.getByRole('button', { name: '新增绑定', exact: true })).toBeDisabled();
  state.failList = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await page.getByRole('button', { name: '新增绑定', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('请输入账号');
  await page.locator('[aria-label="账号或用户名"] input').fill('fixture-github');
  await page.locator('[aria-label="Access Token"] input').fill('fake-token-for-test');
  await page.getByRole('button', { name: '验证', exact: true }).click();
  await expect(page.locator('uni-toast').getByText('验证成功 · fixture-github', { exact: true })).toBeVisible();
  expect(state.verifications).toEqual([{ platform: 'github', platformUsername: 'fixture-github', accessToken: 'fake-token-for-test' }]);
  expect(state.writes).toHaveLength(0);
  state.failSave = true;
  let releaseSave;
  state.bindSavePending = new Promise(resolve => { releaseSave = resolve; });
  const save = page.getByRole('button', { name: '保存', exact: true });
  try {
    await save.click();
    await expect(save).toHaveAttribute('aria-busy', 'true');
    await expect(save).toBeDisabled();
  } finally {
    releaseSave();
  }
  await expect(page.getByRole('alert')).toContainText('保存失败');
  await expect(page.locator('[aria-label="账号或用户名"] input')).toHaveValue('fixture-github');
  state.failSave = false;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: '编辑GitHub绑定', exact: true }).click();
  await expect(page.locator('[aria-label="Access Token"] input')).toHaveValue('');
  await page.locator('[aria-label="账号或用户名"] input').fill('changed-github');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(state.writes.at(-1)).toEqual({ path: '/api/userbinds', method: 'PUT', data: { id: '9223372036854775806', platform: 'github', platformUsername: 'changed-github' } });
  const unbind = page.getByRole('button', { name: '解除GitHub绑定', exact: true });
  const dialog = page.getByRole('dialog', { name: '解除账号绑定', exact: true });
  const cancel = dialog.getByRole('button', { name: '取消', exact: true });
  const confirm = dialog.getByRole('button', { name: '确定', exact: true });
  const deletes = () => state.writes.filter(item => item.method === 'DELETE');
  await unbind.click();
  await expectPhoneConfirmation(dialog);
  await expect(dialog).toContainText('GitHub（changed-github）');
  await cancel.click();
  await expect(dialog).toBeHidden();
  expect(deletes()).toHaveLength(0);
  await unbind.click();
  state.failDelete = true;
  let releaseDelete;
  state.deletePending = new Promise(resolve => { releaseDelete = resolve; });
  try {
    await confirm.click();
    await expect(confirm).toHaveAttribute('aria-busy', 'true');
    await expect(confirm).toBeDisabled();
    await expect(cancel).toBeDisabled();
  } finally {
    releaseDelete();
  }
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(page.getByText('changed-github', { exact: true })).toBeVisible();
  state.failDelete = false;
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('还没有绑定账号')).toBeVisible();
  const deleteRequest = { path: '/api/userbinds/9223372036854775806', method: 'DELETE' };
  expect(deletes()).toEqual([deleteRequest, deleteRequest]);
});

test('资料页登录过期跳转登录', async ({ page }) => {
  const state = await setup(page); state.expired = true;
  await page.getByRole('button', { name: '编辑资料', exact: true }).click();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
});

test('头像通过统一上传接口保存，携带鉴权且不改写邮箱', async ({ page }) => {
  await trackImageSources(page);
  const state = await setup(page);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=', 'base64');
  let uploaded = false;
  await page.route('**/avatar-fixture.png', route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.route(new URL('/api/file/upload', test.info().project.use.baseURL).href, async route => {
    expect(route.request().headers().authorization).toBe('Bearer profile-fixture');
    expect(route.request().postDataBuffer().toString()).toContain('name="bizType"\r\n\r\navatar');
    uploaded = true;
    const id = 'a1b2c3d4-1234-4abc-8def-1234567890ab';
    await route.fulfill({ json: { code: 0, data: { id, fileUrl: '/api/file/preview/' + id } } });
  });
  await page.locator('.profile-avatar').click();
  await expect(page.locator('[aria-label="昵称"] input')).toHaveValue('测试用户');
  const chooser = page.waitForEvent('filechooser');
  await expect(page.getByRole('button', { name: '更换头像', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '从微信获取头像', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '选择头像图片', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '更换头像', exact: true }).click();
  await (await chooser).setFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.settings-avatar img')).toHaveAttribute('src', /^blob:/);
  await expect(page.locator('.settings-avatar img')).toHaveJSProperty('naturalWidth', 1);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page).toHaveURL(/pages\/profile\/index/);
  await expectImageSource(page.locator('.profile-avatar img'), '/avatar-fixture.png');
  expect(uploaded).toBe(true);
  expect(state.writes.at(-1).data.avatarFileId).toBe('a1b2c3d4-1234-4abc-8def-1234567890ab');
  expect(state.writes.at(-1).data.avatar).toBeUndefined();
  expect(state.writes.at(-1).data.avatarUrl).toBeUndefined();
  expect(state.writes.at(-1).data.email).toBeUndefined();
});

test('微信读书新建必填密钥，编辑不回显且留空保留', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: '账号与安全', exact: true }).click();
  await expect(page.locator('.account-value').first()).toHaveText('fixture');
  await expect(page.locator('.account-value').last()).toHaveText('fi***@example.com');
  await page.getByRole('button', { name: '账号绑定', exact: true }).click();
  await page.getByRole('button', { name: '新增绑定', exact: true }).click();
  await chooseCategory(page, '平台', '微信读书');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('请输入微信读书 API Key');
  await page.locator('[aria-label="API Key"] input').fill('wrk-fixture');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(state.writes.at(-1).data).toEqual({ platform: 'weread', accessToken: 'wrk-fixture' });
  await page.getByRole('button', { name: '编辑微信读书绑定', exact: true }).click();
  const apiKey = page.locator('[aria-label="API Key"] input');
  await expect(apiKey).toHaveValue('');
  await page.getByRole('button', { name: '验证', exact: true }).click();
  const toast = page.locator('uni-toast').getByText('验证成功', { exact: true });
  await expect(toast).toBeVisible();
  await expect(page.locator('uni-toast')).toHaveCSS('z-index', '1300');
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(state.verifications.at(-1)).toEqual({ id: '9223372036854775806', platform: 'weread' });
  await apiKey.fill('wrk-invalid');
  await expect(toast).toBeHidden();
  await page.getByRole('button', { name: '验证', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('微信读书 Key 无效或已过期');
  expect(state.writes).toHaveLength(1);
  await apiKey.fill('');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(state.writes.at(-1).data.accessToken).toBeUndefined();
});


test('未读角标返回时刷新、零值隐藏、失败保留旧值并局部重试', async ({ page }) => {
  const state = await setup(page);
  await expect(page.locator('.unread-badge')).toHaveText('3');
  state.unread = 123;
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page.locator('.unread-badge')).toHaveText('99+');
  state.failUnread = true;
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('未读消息加载失败');
  await expect(page.locator('.unread-badge')).toHaveText('99+');
  state.failUnread = false;
  state.unread = 0;
  await page.getByRole('button', { name: '重试未读消息', exact: true }).click();
  await expect(page.locator('.unread-badge')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
