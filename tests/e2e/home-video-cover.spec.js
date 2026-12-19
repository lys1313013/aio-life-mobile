const { test, expect } = require('./support/test');
const { attachmentKey } = require('./fixtures');

const ok = data => ({ json: { code: 0, message: null, data } });
const image = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="88"><rect width="144" height="88" fill="#87a9c7"/></svg>' };

async function visibility(page, value) {
  await page.evaluate(state => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);
}

async function openVideos(page, apiMock, items, handlers) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'video-cover-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/quick-nav/candidates': ok([{ path: '/my-hub/videoWatch' }]),
    'GET /api/home/cards': ok([{ cardKey: 'section.video', title: '视频', group: 'section', isEnabled: 1, sortOrder: 0 }]),
    'GET /api/dashboard/tasks': ok([]),
    'GET /api/home/sections/video': ok({ items, refreshInterval: 300 }),
    ...handlers,
  });
  await page.goto('/#/pages/home/index');
}

test('首页视频封面重试时切后台，恢复后可再次重试并加载新封面', async ({ page, apiMock }) => {
  const id = '9007199254740993', normal = attachmentKey(501), fresh = attachmentKey(502);
  const row = { id, title: '模拟视频', coverFileId: null, coverState: 'FAILED', currentEpisode: 3, episodes: 10, progressPercent: 25 };
  const retryPath = '/api/b-video/' + id + '/cover/retry';
  let release, attempts = 0, normalLoads = 0;
  const polls = [];
  const gate = new Promise(resolve => { release = resolve; });
  await openVideos(page, apiMock, [row, { ...row, id: '82', title: '正常视频', coverFileId: normal, coverState: 'READY' }], {
    ['GET /api/file/preview/' + normal]: () => { normalLoads++; return image; },
    ['GET /api/file/preview/' + fresh]: image,
    ['POST ' + retryPath]: async () => {
      if (++attempts === 1) {
        await gate;
        return { json: { code: 1, message: '模拟生成失败' } };
      }
      return ok(null);
    },
    'GET /api/b-video/covers': request => {
      polls.push(new URL(request.url()).searchParams.get('ids'));
      return ok([{ id, coverState: 'READY', coverFileId: fresh }]);
    },
  });
  try {
    const refresh = page.getByRole('button', { name: '刷新视频', exact: true });
    const retry = page.getByRole('button', { name: '重试模拟视频图片', exact: true });
    const cover = page.locator('.summary-cover[aria-label="模拟视频图片"]');
    const stable = page.locator('.summary-cover[aria-label="正常视频图片"] img');
    await expect(stable).toHaveJSProperty('naturalWidth', 144);
    await expect(refresh).not.toHaveAttribute('disabled', 'true');
    await retry.click();
    await expect.poll(() => attempts).toBe(1);
    await expect(cover.getByRole('status')).toBeVisible();
    await visibility(page, 'hidden');
    await expect(refresh).toHaveAttribute('disabled', 'true');
    const result = page.waitForResponse('**' + retryPath);
    release();
    await result;
    await visibility(page, 'visible');
    await expect(refresh).not.toHaveAttribute('disabled', 'true');
    await expect(retry).toBeVisible();
    await expect(cover).toHaveAttribute('aria-busy', 'false');
    expect(attempts).toBe(1);
    await retry.click();
    await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 144, { timeout: 10000 });
    await expect(cover).toHaveAttribute('aria-busy', 'false');
    await expect(stable).toHaveJSProperty('naturalWidth', 144);
    expect(normalLoads).toBe(1);
    expect(attempts).toBe(2);
    expect(polls).toEqual([id]);
  } finally { release(); }
});

test('首页封面查询失败结束等待，手动重试只查当前视频并复用已下载图片', async ({ page, apiMock }) => {
  const id = '9101', shared = attachmentKey(503);
  const row = { id, title: '等待生成', coverFileId: null, coverState: 'PENDING', currentEpisode: 1, episodes: 5, progressPercent: 20 };
  const polls = [];
  let requests = 0;
  await openVideos(page, apiMock, [row, { ...row, id: '9102', title: '已有封面', coverFileId: shared, coverState: 'READY' }], {
    ['GET /api/file/preview/' + shared]: () => { requests++; return image; },
    'GET /api/b-video/covers': request => {
      polls.push(new URL(request.url()).searchParams.get('ids'));
      if (polls.length === 1) return { json: { code: 1, message: '模拟进度查询失败' } };
      return ok([{ id, coverState: 'READY', coverFileId: shared }]);
    },
  });
  const cover = page.locator('.summary-cover[aria-label="等待生成图片"]');
  const retry = cover.getByRole('button', { name: '重试等待生成图片', exact: true });
  await expect(cover.getByRole('status')).toBeVisible();
  await expect(page.locator('.summary-cover[aria-label="已有封面图片"] img')).toHaveJSProperty('naturalWidth', 144);
  await expect(retry).toBeVisible({ timeout: 10000 });
  await expect(cover).toHaveAttribute('aria-busy', 'false');
  await expect(cover.getByRole('status')).toHaveCount(0);
  await retry.click();
  await expect(cover).toHaveAttribute('aria-busy', 'true');
  await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 144, { timeout: 10000 });
  await expect(cover).toHaveAttribute('aria-busy', 'false');
  expect(polls).toEqual([id, id]);
  expect(requests).toBe(1);
});

test('首页视频图片解码失败只重新下载附件，保持卡片高度且不触发重新生成', async ({ page, apiMock }) => {
  const file = attachmentKey(504);
  const row = { id: '9103', title: '待重载', coverFileId: file, coverState: 'READY', currentEpisode: 1, episodes: 5, progressPercent: 20 };
  let requests = 0;
  await openVideos(page, apiMock, [row], {
    ['GET /api/file/preview/' + file]: () => ++requests === 1 ? { contentType: 'image/png', body: '模拟无效图片' } : image,
  });
  const cover = page.locator('.summary-cover[aria-label="待重载图片"]');
  const retry = cover.getByRole('button', { name: '重试待重载图片', exact: true });
  await expect(retry).toBeInViewport({ ratio: 1 });
  await expect(cover).toHaveAttribute('aria-busy', 'false');
  const before = await cover.boundingBox();
  await retry.click();
  await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 144);
  await expect(retry).toHaveCount(0);
  expect(await cover.boundingBox()).toEqual(before);
  expect(requests).toBe(2);
});
