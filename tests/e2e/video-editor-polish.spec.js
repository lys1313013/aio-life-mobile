const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { setup } = require('./qa-records-fixtures.js');
const path = require('node:path');

async function openVideo(page) {
  const state = await setup(page);
  Object.assign(state.video[0], {
    title: '模拟长标题课程：从设计原则到完整项目实践与复盘',
    ownerName: '模拟课程讲师',
    cover: 'https://example.invalid/video-cover.png',
    description: '模拟简介，包含课程内容、练习安排和后续学习建议。'.repeat(8),
    lastWatched: '2026-10-20 20:30:00',
  });
  await page.goto('/#/pages/records/video');
  await page.getByRole('button', { name: /^编辑视频：/ }).first().click();
  await expect(page.getByRole('region', { name: '编辑学习视频' })).toBeVisible();
  return state;
}

test('320px 视频列表保留完整进度，编辑底栏操作在同一行', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const item = {
    id: '81', title: '从零开始拍一部完整的纪录片', ownerName: '城市记录与影像创作工作室',
    url: 'https://www.bilibili.com/video/BV1234567890', status: 'in_progress', coverState: 'NONE',
    currentEpisode: 42, episodes: 72, durationSeconds: 43200, watchedDurationSeconds: 25920,
  };
  const ok = data => ({ json: { code: 0, message: null, data } });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'video-narrow-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/b-video/getStatusCount': ok({ in_progress: 1, not_started: 13, completed: 24, on_hold: 4 }),
    'GET /api/b-video/statistics': ok({ studiedSeconds: 561425, unstudiedSeconds: 492341 }),
    'GET /api/b-video/query': () => ok({ items: [item], total: 1 }),
  });
  await page.goto('/#/pages/records/video');
  const summary = page.getByRole('group', { name: '观看统计' });
  await expect(summary).toContainText('155小时57分');
  await expect(summary).toContainText('136小时45分');
  const card = page.getByRole('button', { name: '编辑视频：' + item.title, exact: true });
  for (const text of ['42/72 集', '已学 07:12:00', '60%', '12:00:00']) {
    await expect(card.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 });
  }
  await card.click();
  const editor = page.getByRole('region', { name: '编辑学习视频' });
  await expect(editor.getByRole('button', { name: '播放视频' })).toBeInViewport({ ratio: 1 });
  const [remove, save] = await Promise.all(['删除视频', '保存'].map(name =>
    stableBox(editor.getByRole('button', { name, exact: true }))));
  expect(remove.y + remove.height / 2).toBeCloseTo(save.y + save.height / 2, 0);
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`视频编辑精简和展开布局 ${width} ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await openVideo(page);
    await expect(page.locator('input[aria-label="封面链接"]')).toHaveCount(0);
    await expect(page.locator('input[aria-label="当前集数"]')).toHaveValue('1');
    const save = page.getByRole('button', { name: '保存', exact: true });
    await expect(save).toBeInViewport();
    const dialog = page.getByRole('region', { name: '编辑学习视频' });
    await expect(page).toHaveURL(/records\/video-edit/);
    const box = await dialog.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    await page.screenshot({ path: path.resolve(`artifacts/ui-polish-20261022/video-${width}-${colorScheme}-compact.png`) });
    await page.getByRole('button', { name: '更多信息', exact: true }).click();
    await expect(page.locator('input[aria-label="封面链接"]')).toHaveValue('https://example.invalid/video-cover.png');
    await page.screenshot({ path: path.resolve(`artifacts/ui-polish-20261022/video-${width}-${colorScheme}-expanded.png`) });
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport();
    await page.screenshot({ path: path.resolve(`artifacts/ui-polish-20261022/video-${width}-${colorScheme}-expanded-footer.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('视频更新集数保留折叠数据，保存失败可重试', async ({ page }) => {
  const state = await openVideo(page);
  const original = { ...state.video[0] };
  await page.locator('input[aria-label="当前集数"]').fill('2');
  await expect(page.locator('input[aria-label="已学习时长"]')).toHaveValue('00:00:50');
  state.fail = true;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.record-edit-page')).toContainText('模拟保存失败');
  await expect(page.locator('input[aria-label="当前集数"]')).toHaveValue('2');
  await page.getByRole('button', { name: '更多信息', exact: true }).click();
  await expect(page.locator('input[aria-label="UP主"]')).toHaveValue(original.ownerName);
  await expect(page.getByText('最近观看 2026-10-20 20:30:00', { exact: true })).toBeVisible();
  state.fail = false;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.record-edit-page')).toHaveCount(0);
  await page.getByRole('button', { name: /^编辑视频：/ }).first().click();
  await expect(page.getByRole('button', { name: '更多信息', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('input[aria-label="封面链接"]')).toHaveCount(0);
  const writes = state.writes.filter(write => write.path.startsWith('/api/b-video/'));
  expect(writes).toHaveLength(2);
  expect(writes[1].path).toBe('/api/b-video/' + original.id);
  expect(writes[1].body).toEqual({ currentEpisode: 2, watchedDurationSeconds: 50 });
  expect(state.video[0]).toMatchObject({
    cover: original.cover, ownerName: original.ownerName,
    description: original.description, pagesInfo: original.pagesInfo,
    durationSeconds: original.durationSeconds, episodes: original.episodes,
  });
});

test('视频手动创建可修正折叠的总时长并提交', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/#/pages/records/video?create=1');
  await expect(page.getByRole('region', { name: '新增学习视频' })).toBeVisible();
  await page.locator('input[aria-label="视频链接"]').fill('https://www.bilibili.com/video/BV1234567890');
  await page.locator('input[aria-label="标题"]').fill('模拟手动录入课程');
  await page.locator('input[aria-label="已学习时长"]').fill('00:00:20');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.record-edit-page')).toContainText('时长请用 时:分:秒（如 01:20:00），并检查时长与集数范围');
  await expect(page.locator('input[aria-label="总时长"]')).toBeVisible();
  expect(state.writes).toHaveLength(0);
  await page.locator('input[aria-label="总时长"]').fill('00:02:00');
  await page.getByRole('button', { name: '收起更多信息', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.record-edit-page')).toHaveCount(0);
  expect(state.writes.find(write => write.path === '/api/b-video').body).toMatchObject({ durationSeconds: 120, watchedDurationSeconds: 20, title: '模拟手动录入课程' });
});

test('视频编辑链接按记录状态定位，详情失败可重试', async ({ page, apiMock }) => {
  const row = { id: '9223372036854775807', title: '模拟已暂停课程', url: 'https://www.bilibili.com/video/BV1234567890',
    durationSeconds: 100, watchedDurationSeconds: 20, status: 'on_hold', coverState: 'NONE' };
  const ok = data => ({ json: { code: 0, message: null, data } });
  let detailReads = 0;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'video-deep-link-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/b-video/getStatusCount': ok({ on_hold: 1 }),
    'GET /api/b-video/statistics': ok({ studiedSeconds: 20, unstudiedSeconds: 80 }),
    ['GET /api/b-video/' + row.id]: () => ++detailReads === 1
      ? { json: { code: 1, message: '模拟视频详情失败', data: null } } : ok(row),
    'GET /api/b-video/query': request => {
      expect(new URL(request.url()).searchParams.get('status')).toBe('on_hold');
      return ok({ items: [row], total: 1 });
    },
  });

  await page.goto('/#/pages/records/video?id=' + row.id);
  await expect(page.getByRole('alert')).toContainText('模拟视频详情失败');
  await page.getByRole('button', { name: '重试', exact: true }).click();
  const dialog = page.getByRole('region', { name: '编辑学习视频' });
  await expect(dialog.locator('input[aria-label="标题"]')).toHaveValue(row.title);
  await expect(dialog.getByRole('button', { name: '状态', exact: true })).toContainText('已暂停');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  const tabs = page.getByRole('group', { name: '视频状态', exact: true });
  await expect(tabs.getByRole('button', { name: '已暂停', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '编辑视频：' + row.title, exact: true })).toBeVisible();
  expect(detailReads).toBe(2);
});

test('视频解析失败保留输入并允许重新解析', async ({ page }) => {
  await openVideo(page);
  let failed = true;
  await page.route('https://api.bilibili.com/x/web-interface/view?**', async route => {
    const callback = new URL(route.request().url()).searchParams.get('callback');
    const result = failed ? { code: -1, message: '模拟解析失败' } : { code: 0, data: {
      title: '模拟解析结果', bvid: 'BV1234567890', aid: '123', videos: 2, duration: 100,
      pic: 'https://example.invalid/parsed-cover.png', owner: { name: '模拟解析UP主' },
      desc: '模拟解析简介', pages: [{ page: 1, duration: 50 }, { page: 2, duration: 50 }],
    } };
    await route.fulfill({ contentType: 'application/javascript', body: `${callback}(${JSON.stringify(result)})` });
  });
  await page.getByRole('button', { name: '解析视频', exact: true }).click();
  await expect(page.locator('.record-edit-page')).toContainText('模拟解析失败');
  await expect(page.locator('input[aria-label="标题"]')).toHaveValue('模拟长标题课程：从设计原则到完整项目实践与复盘');
  await expect(page.locator('input[aria-label="UP主"]')).toHaveValue('模拟课程讲师');
  failed = false;
  await page.getByRole('button', { name: '解析视频', exact: true }).click();
  await expect(page.locator('input[aria-label="标题"]')).toHaveValue('模拟解析结果');
  await expect(page.locator('input[aria-label="UP主"]')).toHaveValue('模拟解析UP主');
  await expect(page.locator('textarea[aria-label="学习笔记"]')).toHaveValue('模拟笔记');
});
