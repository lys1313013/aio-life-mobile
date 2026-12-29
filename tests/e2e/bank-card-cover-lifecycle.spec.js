const { test, expect } = require('./support/test');
const { attachmentKey } = require('./fixtures');
const { pullDown } = require('./gestures');

const ok = data => ({ json: { code: 0, message: null, data } });
const image = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="605"><rect width="960" height="605" fill="#31567a"/></svg>' };
const card = {
  id: '9007199254740993', bankId: '9', bankName: '模拟银行', cardName: '模拟储蓄卡',
  cardType: 'debit', status: 'normal', tags: [], coverFileIds: [], sortOrder: 1,
};

async function setup(page, apiMock, rows, previews) {
  await page.addInitScript(() => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'cover-fixture');
    localStorage.setItem('bank-card-view-mode', 'grid');
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    const urls = window.coverUrls = { created: [], revoked: [] };
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (blob.type === 'image/svg+xml') urls.created.push(url);
      return url;
    };
    URL.revokeObjectURL = url => {
      if (urls.created.includes(url)) urls.revoked.push(url);
      revoke(url);
    };
  });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/quick-nav/candidates': ok([]),
    'GET /api/quick-nav/my': ok([]),
    'GET /api/menu/preferences': ok({ menus: [], hiddenMenuIds: [] }),
    'GET /api/bank-cards': () => ok(rows),
    'GET /api/bank-cards/banks': ok([{ id: '9', name: '模拟银行', isEnabled: 1 }]),
    'GET /api/bank-cards/tags': ok([]),
    ...previews,
  });
  await page.goto('/#/pages/finance/cards');
}

test('银行卡刷新保留相同卡面，释放晚到的旧图和卸载的卡面', async ({ page, apiMock }) => {
  const old = attachmentKey(401), fresh = attachmentKey(402), stable = attachmentKey(403);
  const rows = [{ ...card, coverFileIds: [old] }, { ...card, id: '9', sortOrder: 2, coverFileIds: [stable] }];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const requested = page.waitForRequest('**/api/file/preview/' + old);
  try {
    await setup(page, apiMock, rows, {
      ['GET /api/file/preview/' + old]: async () => { await gate; return image; },
      ['GET /api/file/preview/' + fresh]: image,
      ['GET /api/file/preview/' + stable]: image,
    });
    await requested;
    const images = page.locator('.card .cover img');
    await expect(images).toHaveJSProperty('naturalWidth', 960);
    const retained = await images.getAttribute('src');
    rows[0].coverFileIds = [fresh];
    await pullDown(page, '.mobile-page-scroll');
    await expect(images).toHaveCount(2);
    await expect(images.first()).toHaveJSProperty('naturalWidth', 960);
    const current = await images.first().getAttribute('src');
    release();
    await expect.poll(() => page.evaluate(() => window.coverUrls.revoked.length)).toBe(1);
    const { created, revoked } = await page.evaluate(() => window.coverUrls);
    expect(created).toEqual([retained, current, revoked[0]]);
    await expect(images.first()).toHaveAttribute('src', current);
    await expect(images.nth(1)).toHaveAttribute('src', retained);
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/pages\/life\/index/);
    await expect.poll(() => page.evaluate(() => window.coverUrls.revoked.sort())).toEqual(created.sort());
  } finally { release(); }
});

test('银行卡解码失败立即释放，局部重试成功后仅在换图时释放新地址', async ({ page, apiMock }) => {
  const file = attachmentKey(404);
  const rows = [{ ...card, coverFileIds: [file] }];
  let calls = 0;
  await setup(page, apiMock, rows, {
    ['GET /api/file/preview/' + file]: () => ++calls === 1 ? { ...image, body: 'invalid' } : image,
  });
  const retry = page.getByRole('button', { name: '重试封面', exact: true });
  await expect(retry).toBeVisible();
  const first = await page.evaluate(() => window.coverUrls);
  expect(first.created).toHaveLength(1);
  expect(first.revoked).toEqual(first.created);
  await retry.click();
  const preview = page.locator('.card .cover img');
  await expect(preview).toHaveJSProperty('naturalWidth', 960);
  const url = await preview.getAttribute('src');
  expect(await page.evaluate(() => window.coverUrls.revoked)).toEqual(first.revoked);
  rows[0].coverFileIds = [];
  await pullDown(page, '.mobile-page-scroll');
  await expect(page.getByText(card.bankName, { exact: true })).toBeVisible();
  await expect(preview).toHaveCount(0);
  expect(await page.evaluate(() => window.coverUrls.revoked)).toEqual([...first.revoked, url]);
  expect(calls).toBe(2);
});

test('选用模板后释放选择器图片和迟到的响应，保留编辑器独立预览', async ({ page, apiMock }) => {
  const selected = attachmentKey(405), pending = attachmentKey(406);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await setup(page, apiMock, [card], {
      'GET /api/bank-cards/cover-templates': ok([
        { id: '51', fileId: selected, name: '模拟蓝卡', publicUrl: null },
        { id: '52', fileId: pending, name: '模拟绿卡', publicUrl: null },
      ]),
      ['GET /api/file/preview/' + selected]: image,
      ['GET /api/file/preview/' + pending]: async () => { await gate; return image; },
    });
    await page.getByRole('button', { name: '银行卡更多操作', exact: true }).click();
    await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();
    const requested = page.waitForRequest('**/api/file/preview/' + pending);
    await page.getByRole('button', { name: '选择公共卡面', exact: true }).click();
    await requested;
    await page.getByRole('button', { name: '选用模拟蓝卡', exact: true }).click();
    const preview = page.locator('.draft-cover img');
    await expect(preview).toHaveJSProperty('naturalWidth', 960);
    const current = await preview.getAttribute('src');
    release();
    await expect.poll(() => page.evaluate(() => window.coverUrls.revoked.length)).toBe(2);
    const { created, revoked } = await page.evaluate(() => window.coverUrls);
    expect(created).toEqual([revoked[0], current, revoked[1]]);
    await expect(preview).toHaveAttribute('src', current);
  } finally { release(); }
});

test('模板图片失败时保留其他选项，仅重试失败模板，可用后再选中', async ({ page, apiMock }, info) => {
  const failed = attachmentKey(407), stable = attachmentKey(408);
  let reads = 0, stableReads = 0;
  await setup(page, apiMock, [card], {
    'GET /api/bank-cards/cover-templates': ok([
      { id: '53', fileId: failed, name: '模拟蓝卡', publicUrl: null },
      { id: '54', fileId: stable, name: '模拟绿卡', publicUrl: null },
    ]),
    ['GET /api/file/preview/' + failed]: () => ++reads === 1 ? { ...image, body: '模拟损坏的模板图片' } : image,
    ['GET /api/file/preview/' + stable]: () => { stableReads++; return image; },
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await button('银行卡更多操作').click();
  await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();
  await button('选择公共卡面').click();
  const choice = button('选用模拟蓝卡');
  await expect(choice).toBeDisabled();
  await expect(button('选用模拟绿卡')).toBeEnabled();
  const retry = button('重试图片');
  await retry.scrollIntoViewIfNeeded();
  await expect(retry).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.coverUrls.revoked.length)).toBe(1);
  await page.screenshot({ path: info.outputPath('template-error.png') });
  await retry.click();
  await expect(choice).toBeEnabled();
  await expect(retry).toHaveCount(0);
  expect([reads, stableReads]).toEqual([2, 1]);
  await choice.click();
  await expect(page.locator('.draft-cover img')).toHaveJSProperty('naturalWidth', 960);
  await expect(choice).toHaveCount(0);
});

for (const published of [false, true]) {
  test('银行卡' + (published ? '公共' : '私有') + '卡面合并下载，故障恢复前持续显示骨架', async ({ page, apiMock }) => {
    const file = attachmentKey(409);
    const path = published ? '/api/f/' + 'a'.repeat(64) + '.png' : '/api/file/preview/' + file;
    const data = published ? { coverTemplateFileId: file, coverTemplatePublicUrl: path } : { coverFileIds: [file] };
    const rows = [{ ...card, ...data }, { ...card, ...data, id: '10', sortOrder: 2 }];
    const gate = Promise.withResolvers();
    let calls = 0;
    try {
      await setup(page, apiMock, rows, {
        ['GET ' + path]: async request => {
          expect(request.headers().authorization).toBe(published ? undefined : 'Bearer cover-fixture');
          if (++calls === 1) return { status: 503 };
          await gate.promise;
          return image;
        },
      });
      await expect.poll(() => calls).toBe(2);
      await expect(page.getByRole('status', { name: '正在加载银行卡卡面' })).toHaveCount(2);
      await expect(page.getByRole('button', { name: '重试封面' })).toHaveCount(0);
    } finally { gate.resolve(); }
    const images = page.locator('.card .cover img');
    await expect(images).toHaveCount(2);
    for (const item of await images.all()) await expect(item).toHaveJSProperty('naturalWidth', 960);
    expect(calls).toBe(2);
  });
}
