const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const QRCode = require('qrcode-terminal/vendor/QRCode');
const id = 'a'.repeat(64), ticket = 'b'.repeat(64);
const loginCode = `aiolife://web-login?v=1&id=${id}&ticket=${ticket}`;
const ok = data => ({ json: { code: 0, message: null, data } });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const dialog = page => page.getByRole('dialog', { name: '扫一扫' });

async function setup(page, apiMock, mode = 'normal') {
  const scans = [], decisions = [];
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', accountUsername: 'fixture' }),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'POST /api/auth/qr-login/scan': req => {
      scans.push(req.postDataJSON());
      return ok({ status: 'SCANNED', browser: 'Chrome · 测试设备', requestedAt: '2026-10-04T00:00:00Z', verificationCode: '0123', expiresIn: 120 });
    },
    'POST /api/auth/qr-login/decision': req => {
      decisions.push(req.postDataJSON());
      return ok(null);
    },
  });
  await page.addInitScript(mode => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'web-camera-fixture');
    const tracks = [];
    window.cameraFixture = { tracks };
    // 只替换硬件输入，视频播放、取帧和二维码识别都使用实际实现。
    navigator.mediaDevices.getUserMedia = async options => {
      window.cameraFixture.options = options;
      if (mode === 'deny') {
        mode = 'normal';
        throw new DOMException('fixture', 'NotAllowedError');
      }
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 480;
      window.cameraFixture.canvas = canvas;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, 720, 480);
      ctx.fillStyle = '#fff';
      ctx.fillRect(160, 40, 400, 400);
      const stream = canvas.captureStream(12);
      tracks.push(...stream.getTracks());
      if (mode === 'late') await new Promise(resolve => { window.cameraFixture.allow = resolve; });
      return stream;
    };
  }, mode);
  await page.goto('/#/pages/profile/index');
  await expect(page.getByText('模拟用户', { exact: true })).toBeVisible();
  await button(page, '扫码登录').click();
  await expect(dialog(page)).toBeVisible();
  return { scans, decisions };
}

async function showCode(page, content) {
  const qr = new QRCode(-1, 0);
  qr.addData(content);
  qr.make();
  await page.evaluate(rows => {
    const ctx = window.cameraFixture.canvas.getContext('2d');
    const size = Math.floor(360 / rows.length), half = size * rows.length / 2;
    ctx.fillStyle = '#000';
    rows.forEach((row, y) => row.forEach((black, x) => {
      if (black) ctx.fillRect(360 - half + x * size, 240 - half + y * size, size, size);
    }));
  }, qr.modules);
}
async function ready(page) {
  await expect(dialog(page).getByRole('status')).toHaveText('对准网页上的 App 登录二维码');
  await expect(dialog(page).locator('video')).toBeVisible();
  await waitForMotion(page);
}
async function stopped(page) {
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.cameraFixture.tracks.every(track => track.readyState === 'ended'))).toBe(true);
}
for (const width of [390, 768, 1440]) for (const scheme of ['light', 'dark']) {
  test(`H5 摄像头解码后等待手动决定 ${width} ${scheme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const { scans, decisions } = await setup(page, apiMock);
    await ready(page);
    expect(await page.evaluate(() => window.cameraFixture.options)).toMatchObject({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    await page.screenshot({ path: `test-results/web-camera-${width}-${scheme}.png` });
    await showCode(page, loginCode);
    await expect(page.getByText('Chrome · 测试设备')).toBeVisible();
    await stopped(page);
    await waitForMotion(page);
    await page.screenshot({ path: `test-results/web-confirm-${width}-${scheme}.png` });
    expect(scans).toEqual([{ id, ticket }]);
    expect(decisions).toEqual([]);
    const approve = scheme === 'light';
    await button(page, approve ? '确认登录' : '取消').click();
    await expect(page.getByText(approve ? '已确认，请返回网页继续' : '已取消登录')).toBeVisible();
    expect(decisions).toEqual([{ id, ticket, approve }]);
  });
}

test('拒绝权限可以重试，非登录码不会跳转外站，重新扫码可以取消', async ({ page, apiMock }) => {
  const { scans, decisions } = await setup(page, apiMock, 'deny');
  await expect(dialog(page).getByRole('alert')).toContainText('未获得相机权限');
  await button(dialog(page), '重试').click();
  await ready(page);
  await showCode(page, 'https://example.invalid/fixture');
  await expect(page.getByRole('alert')).toContainText('请扫描 AIO Life');
  await stopped(page);
  await button(page, '重试').click();
  await ready(page);
  await button(dialog(page), '关闭').click();
  await stopped(page);
  expect(scans).toEqual([]);
  expect(decisions).toEqual([]);
});

test('关闭后才返回的摄像头权限立即释放，停留在我页', async ({ page, apiMock }) => {
  await setup(page, apiMock, 'late');
  await button(dialog(page), '关闭').click();
  await page.evaluate(() => window.cameraFixture.allow());
  await stopped(page);
  await expect(button(page, '扫码登录')).toBeEnabled();
  await expect(page).toHaveURL(/pages\/profile\/index$/);
});

test('浏览器进入后台时关闭取景框并释放相机', async ({ page, apiMock }) => {
  await setup(page, apiMock);
  await ready(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await stopped(page);
  await page.evaluate(() => {
    delete document.hidden;
    delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(button(page, '扫码登录')).toBeEnabled();
  expect(await page.evaluate(() => window.cameraFixture.tracks.length)).toBe(1);
});
