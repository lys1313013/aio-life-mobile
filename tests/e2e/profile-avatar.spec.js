const { trackImageSources, expectImageSource } = require('./support/image-source');
const path = require('node:path');
const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');

const avatarUrl = '/api/f/' + 'a'.repeat(64) + '.png';
const picture = { contentType: 'image/png', path: path.join(__dirname, '../../src/static/login-logo.png') };
const ok = data => ({ json: { code: 0, message: null, data } });

for (const action of ['编辑资料后返回', '点击重试', '下拉刷新']) {
  test('头像加载失败，' + action + '可恢复相同地址的头像', async ({ page, apiMock, waitForGetFailure }) => {
    await trackImageSources(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'avatar-fixture'));
    let available = false;
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', avatarFileId: 'a1b2c3d4-1234-4abc-8def-1234567890ab', avatarUrl, roles: [] }),
      'GET /api/message/unread-count': ok({ count: 0 }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      ['GET ' + avatarUrl]: () => available ? picture : { status: 503, body: '' },
    });
    await page.goto('/#/pages/profile/index');
    const retry = page.getByRole('button', { name: '重试加载头像' });
    await waitForGetFailure(retry);
    available = true;
    if (action === '编辑资料后返回') {
      await page.getByRole('button', { name: '编辑资料' }).click();
      await expect(page.locator('.settings-avatar img')).toHaveJSProperty('naturalWidth', 128);
      await page.getByRole('button', { name: '返回', exact: true }).click();
    } else if (action === '下拉刷新') {
      await pullDown(page, '.tab-scroll');
    } else {
      await retry.click();
    }
    await expect(page).toHaveURL(/pages\/profile\/index/);
    const avatar = page.locator('.profile-avatar');
    await expectImageSource(avatar.locator('img'), avatarUrl);
    await expect(avatar.locator('img')).toHaveJSProperty('naturalWidth', 128);
    await expect(avatar.locator('.image-placeholder')).toHaveCount(0);
    await expect(retry).toHaveCount(0);
  });
}
