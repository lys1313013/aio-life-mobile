const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

test('榜单封面首次按需下载，往返滚动沿用已加载的图片', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const calls = new Map();
  const works = Array.from({ length: 65 }, (_, index) => {
    const workId = String(245000000000000000n + BigInt(index));
    return { workId, rank: index + 1, subjectId: String(300000 + index), title: '模拟电影 ' + (index + 1),
      coverPath: '/creative-works/' + workId + '/ranking-cover', completed: false, finishDate: null };
  });
  const coverRoutes = Object.fromEntries(works.map(work => ['GET /api' + work.coverPath, () => {
    calls.set(work.workId, (calls.get(work.workId) || 0) + 1);
    // 503 在当前视口内自动恢复，404 等重新进入加载范围后再请求。
    if (work === works[1] && calls.get(work.workId) === 1) return { status: 503 };
    if (work === works[2] && calls.get(work.workId) === 1) return { status: 404 };
    return { path: require('path').resolve('src/static/book.png'), headers: { 'Cache-Control': 'no-store' } };
  }]));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-ranking'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/movie/rankings/12/items': ok(works),
    ...coverRoutes,
  });
  await page.goto('/#/pages/records/ranking?kind=movie&listId=12&workId=' + works[0].workId);
  const row = index => page.getByRole('button', { name: '第' + works[index].rank + '名，' + works[index].title, exact: true });
  async function expectCover(index) {
    await expect(row(index)).toBeInViewport();
    await expect(row(index).getByLabel(works[index].title + ' 封面', { exact: true })).toBeVisible();
    await expect(row(index).locator('.image-placeholder')).toHaveCount(0);
  }
  await expectCover(0);
  await expectCover(1);
  expect(calls.get(works[1].workId)).toBe(2);
  await expect(row(2).locator('.image-placeholder[aria-busy="false"]')).toBeVisible();
  expect(calls.get(works[2].workId)).toBe(1);
  expect(calls.has(works[30].workId)).toBe(false);
  await row(0).hover();
  await page.mouse.wheel(0, 3000);
  await expectCover(30);
  await page.mouse.wheel(0, -3000);
  await expectCover(0);
  await expectCover(1);
  await expectCover(2);
  expect(calls.get(works[0].workId)).toBe(1);
  expect(calls.get(works[1].workId)).toBe(2);
  expect(calls.get(works[2].workId)).toBe(2);
  expect(calls.has(works[64].workId)).toBe(false);
});

for (const media of ['movie', 'read']) {
  test('Top250 标签跳转和个人进度 ' + media, async ({ page, apiMock }, info) => {
    const movie = media === 'movie', verb = movie ? '看过' : '读过', unit = movie ? '部' : '本';
    const domain = movie ? 'movie' : 'read-record';
    const works = Array.from({ length: 250 }, (_, i) => ({
      workId: String(9223372036854700000n + BigInt(i)), rank: i + 1,
      subjectId: String(300000 + i), title: '模拟作品 ' + (i + 1), coverPath: '/mock-ranking-cover.png', completed: i % 5 === 0,
      finishDate: i % 5 === 0 ? '2026-11-18' : null,
    }));
    const source = works[movie ? 167 : 151];
    const dated = works[movie ? 165 : 150];
    dated.title = movie ? '模拟电影：一段跨越群山和海洋的漫长旅程' : '模拟图书：写给未来读者的山海旅行手记';
    const undated = works[movie ? 170 : 155];
    undated.finishDate = null;
    const item = { id: '23', title: source.title, creativeWorkId: source.workId, status: 'in_progress', type: 1,
      rankings: [{ rankingListId: '12', name: movie ? '豆瓣电影Top250' : '豆瓣读书Top250', rank: source.rank }] };
    const ok = data => ({ json: { code: 0, message: null, data } });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-ranking'));
    await page.route('**/mock-ranking-cover.png', route => route.fulfill({ path: require('path').resolve('src/static/book.png') }));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/creative-works/rankings': ok([{ id: '12', name: item.rankings[0].name }]),
      ['GET /api/' + domain + '/page']: req => {
        const items = new URL(req.url()).searchParams.get('statuses') === 'in_progress' ? [item] : [];
        return ok({ total: items.length, items });
      },
      ['GET /api/' + domain + '/rankings/12/items']: ok(works),
    });
    await page.goto('/#/pages/records/library?kind=' + media);
    await page.getByRole('button', { name: '查看豆瓣 Top250 第' + source.rank + '名' }).click();
    const openFilter = page.getByRole('button', { name: '筛选', exact: true });
    const progress = verb + ' 50/250 ' + unit;
    await expect(page.getByRole('button', { name: progress })).toBeVisible();
    const origin = page.getByRole('button', { name: '第' + source.rank + '名，' + source.title });
    await expect(origin).toBeInViewport();
    await expect(origin.locator('.cover .rank-corner')).toHaveText(String(source.rank));
    await expect(origin.locator('.stamp')).toHaveCount(0);
    const datedLabel = '第' + dated.rank + '名，' + dated.title + '，' + verb + '，' + dated.finishDate;
    const datedRow = page.getByRole('button', { name: datedLabel, exact: true });
    const undatedRow = page.getByRole('button', { name: '第' + undated.rank + '名，' + undated.title + '，' + verb, exact: true });
    await expect(undatedRow.locator('.stamp')).toHaveText(verb);
    await expect(undatedRow.locator('.stamp-date')).toHaveCount(0);
    await expect(page.locator('.range .accent')).toHaveText('151–200');
    for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme: theme });
      for (const row of [datedRow, undatedRow]) {
        const stamp = row.locator('.stamp');
        await expect(stamp).toBeVisible();
        await expect(stamp.locator('.stamp-band')).toHaveText(verb);
      }
      await expect(datedRow.locator('.stamp-dark')).toHaveCount(theme === 'dark' ? 1 : 0);
      await expect(datedRow.locator('.stamp-date')).toHaveText(['2026', '11.18']);
      await expect(datedRow.locator('.work-title')).toBeVisible();
      const filterIcon = openFilter.locator('.category-icon-image img');
      await expect(filterIcon).toBeVisible();
      await expect.poll(() => filterIcon.evaluate(img =>
        img.complete && img.naturalWidth ? atob(img.src.split(',')[1]) : '',
      )).toContain(theme === 'dark' ? '#e2e4e9' : '#52525b');
      const textColor = theme === 'dark' ? 'rgb(238, 238, 238)' : 'rgb(39, 39, 42)';
      for (const text of [
        page.getByText(movie ? '豆瓣电影' : '豆瓣读书', { exact: true }),
        page.getByText(progress, { exact: true }),
        page.getByText('51–100', { exact: true }),
        datedRow.getByText(dated.title, { exact: true }),
      ]) {
        await expect(text).toHaveCSS('color', textColor);
      }
      const cover = await datedRow.locator('.cover').boundingBox();
      const title = await datedRow.locator('.work-title').boundingBox();
      const stamp = await datedRow.locator('.stamp').boundingBox();
      const row = await datedRow.boundingBox();
      expect(cover.width).toBeGreaterThan(0);
      expect(cover.height).toBeGreaterThan(cover.width);
      expect(cover.x + cover.width).toBeLessThanOrEqual(title.x);
      expect(title.x + title.width).toBeLessThanOrEqual(stamp.x);
      expect(stamp.x + stamp.width).toBeLessThanOrEqual(row.x + row.width);
      await page.screenshot({ path: info.outputPath(width + '-' + theme + '.png') });
    }
    const thumbnail = await datedRow.locator('.cover').boundingBox();
    await datedRow.click();
    const dialog = page.getByRole('dialog', { name: '作品详情' });
    await expect(dialog.locator('.cover')).toBeInViewport({ ratio: 0.99 });
    const detail = await dialog.locator('.cover').boundingBox();
    expect(detail.width).toBeGreaterThan(thumbnail.width);
    expect(detail.width / detail.height).toBeCloseTo(thumbnail.width / thumbnail.height, 2);
    await expect(dialog.locator('.stamp')).toContainText('2026');
    await expect(dialog.locator('.stamp')).toContainText('11.18');
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('button', { name: '51–100', exact: true }).click();
    await expect(page.locator('.range .accent')).toHaveText('51–100');
    await page.getByRole('button', { name: '定位到来源作品' }).click();
    await expect(origin).toBeInViewport();
    await expect(page.locator('.range .accent')).toHaveText('151–200');
    await page.getByRole('button', { name: progress }).click();
    await expect(page.locator('.ranking-body:visible .work')).toHaveCount(50);
    await expect(datedRow.locator('.stamp')).toContainText(verb);
    await page.getByRole('button', { name: '返回', exact: true }).last().click();
    const filterDialog = page.getByRole('dialog', { name: '筛选', exact: true });
    const unfinishedSwitch = filterDialog.getByRole('switch', { name: '未标' + verb, exact: true });
    await openFilter.click();
    await expect(unfinishedSwitch).not.toBeChecked();
    await unfinishedSwitch.click();
    await expect(unfinishedSwitch).toBeChecked();
    await filterDialog.getByRole('button', { name: '关闭筛选', exact: true }).click();
    await openFilter.click();
    await expect(unfinishedSwitch).not.toBeChecked();
    await unfinishedSwitch.click();
    await filterDialog.getByRole('button', { name: '确定', exact: true }).click();
    await expect(page.locator('.ranking-body:visible .work')).toHaveCount(200);
    await expect(openFilter).toHaveAccessibleDescription('已启用筛选');
    await expect(page.locator('.ranking-body:visible .work .stamp')).toHaveCount(0);
    await expect(page.getByRole('button', { name: progress })).toBeVisible();
    await openFilter.click();
    await expect(unfinishedSwitch).toBeChecked();
    for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme: theme });
      await waitForMotion(page);
      await filterDialog.screenshot({ path: info.outputPath(`filter-${width}-${theme}.png`) });
    }
    await filterDialog.getByRole('button', { name: '重置', exact: true }).click();
    await expect(unfinishedSwitch).not.toBeChecked();
    await expect(page.locator('.ranking-body:visible .work')).toHaveCount(200);
    await filterDialog.getByRole('button', { name: '确定', exact: true }).click();
    await expect(page.locator('.ranking-body:visible .work')).toHaveCount(250);
    await expect(openFilter.locator('.filter-trigger-dot')).toHaveCount(0);
  });
}
