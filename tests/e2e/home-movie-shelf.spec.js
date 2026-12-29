const { test, expect } = require('./support/test');

const { badge } = require('../../src/styles/typography.json').roles;
const ok = data => ({ json: { code: 0, message: null, data } });
const posters = 'https://fixtures.example/movie-posters/';
for (const withStats of [false, true]) for (const [width, theme] of [[320, 'light'], [390, 'light'], [390, 'dark'], [820, 'light'], [1440, 'dark']]) {
  test(`首页观影单排海报与微信读书${withStats ? "合并统计" : "独立书架"}封面等大，横滚重试后可编辑看过的影片 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'movie-shelf-fixture'));
    const movies = Array.from({ length: 26 }, (_, i) => ({
      id: String(i + 1), title: '模拟电影' + (i + 1), type: 1, coverImgUrl: posters + i + '.svg',
      status: i < 3 ? 'in_progress' : i < 20 ? 'not_started' : 'completed',
    }));
    movies[23].title = '模拟超长电影名称用于检查截断';
    movies[23].coverImgUrl = '';
    movies[25].title = '模拟新片';
    await page.route(posters + '*', route => {
      const i = parseInt(route.request().url().slice(posters.length), 10);
      if (i === 25) return route.fulfill({ status: 404, body: '' });
      const color = ['#1f2f42', '#b85234', '#369186', '#915069', '#e5b752'][i % 5];
      return route.fulfill({ contentType: 'image/svg+xml', body:
        `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="${color}"/><circle cx="${25 + i % 4 * 14}" cy="48" r="19" fill="#ffdfa1"/><path d="M0 86L40 55L100 115V150H0" fill="#142b43" opacity=".65"/><path d="M0 136L100 75V150H0" fill="#142b43"/></svg>` });
    });
    const calls = [];
    const visual = { menuId: 'weread-menu', icon: 'svg:weread', iconColor: '#4489ce' };
    const cards = [
      { cardKey: 'section.movie', title: '观影', group: 'section', isEnabled: 1, sortOrder: 0 },
      { cardKey: 'section.weread', title: '微信读书', group: 'section', isEnabled: 1, sortOrder: 1 },
      { cardKey: 'section.weread-stats', title: '阅读统计', group: 'section', isEnabled: Number(withStats), sortOrder: 2 },
    ];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/home/cards': ok(cards),
      'GET /api/menu/visuals': ok({ menus: [], cards: { 'section.weread': visual, 'section.weread-stats': visual } }),
      'GET /api/weread/recent': ok({
        connected: true, nextCursor: null,
        books: movies.slice(0, 4).map(item => ({ bookId: item.id, title: '模拟书籍' + item.id, cover: item.coverImgUrl, progress: null })),
      }),
      'GET /api/home/sections/weread-stats': request => {
        const granularity = new URL(request.url()).searchParams.get('granularity');
        const days = granularity === 'month' ? 30 : 7;
        return ok({
          connected: true, granularity, periodStart: '2026-06-01', periodEnd: '2026-06-' + (days === 7 ? '07' : '30'),
          elapsedDays: 1, totalSeconds: 0, previousTotalSeconds: 0, dailyAverageSeconds: 0, refreshInterval: 600,
          buckets: Array.from({ length: days }, (_, i) => ({
            key: '2026-06-' + String(i + 1).padStart(2, '0'), label: String(i + 1), seconds: 0,
          })),
        });
      },
      'GET /api/auth/secondary-lock/menus': ok([]), 'GET /api/menu/all': ok([]),
      'GET /api/quick-nav/candidates': ok([{ path: '/my-hub/movie' }]),
      'GET /api/quick-nav/my': ok([]), 'GET /api/dashboard/tasks': ok([]),
      'GET /api/thought/dashboard': ok([]), 'GET /api/tasks/watched': ok([]),
      'GET /api/movie/page': request => {
        const query = new URL(request.url()).searchParams;
        expect(query.getAll('statuses')).toEqual(['in_progress', 'not_started', 'completed']);
        expect(query.get('inProgressFirst')).toBe('true');
        expect(query.get('pageSize')).toBe('20');
        const current = Number(query.get('page'));
        calls.push(current);
        if (current === 2 && calls.length === 2) return { json: { code: 1, message: '模拟分页失败', data: null } };
        return ok({ items: movies.slice((current - 1) * 20, current * 20), total: movies.length });
      },
      'GET /api/movie/26': ok(movies[25]),
    });
    await page.goto('/#/pages/home/index');
    const card = page.locator('[aria-label="观影首页卡片"]');
    const postersInCard = card.locator('.movie-cell');
    await expect(postersInCard).toHaveCount(20);
    await expect(card.locator('.image-placeholder')).toHaveCount(0);
    await expect(card.locator('.movie-track')).toHaveText('');
    const initial = await card.boundingBox();
    const boxes = await postersInCard.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    for (const box of boxes) {
      expect(box.top).toBeCloseTo(boxes[0].top, 1);
      expect(box.width / box.height).toBeCloseTo(2 / 3, 2);
    }
    const shelf = page.locator('[aria-label="微信读书首页卡片"]');
    await expect(shelf.locator('.preview-column')).toHaveCount(withStats ? 2 : 0);
    const book = shelf.getByRole('button', { name: '在微信读书打开：模拟书籍1', exact: true }).locator('.book-cover');
    await expect(book).toBeVisible();
    const cover = await book.boundingBox();
    expect(boxes[0].width).toBeCloseTo(cover.width, 1);
    expect(boxes[0].height).toBeCloseTo(cover.height, 1);
    if (width === 390) {
      const viewport = await card.locator('.movie-scroll').boundingBox();
      const edge = viewport.x + viewport.width;
      expect(boxes.some(box => box.left < edge && box.right > edge)).toBe(true);
    }
    await page.screenshot({ path: info.outputPath('same-size.png') });
    await card.screenshot({ path: info.outputPath('shelf.png') });
    const scroll = card.locator('.movie-scroll');
    await scroll.hover();
    await page.mouse.wheel(3000, 0);
    const retry = card.getByRole('button', { name: '重试观影分页', exact: true });
    await expect(retry).toBeVisible();
    await expect(postersInCard).toHaveCount(20);
    await retry.click();
    await expect(postersInCard).toHaveCount(26);
    await scroll.hover();
    await page.mouse.wheel(3000, 0);
    const last = card.getByRole('button', { name: '编辑模拟新片', exact: true });
    await expect(last).toBeInViewport({ ratio: 0.98 });
    await expect(card.locator('.image-placeholder')).toHaveCount(2);
    await expect(card.locator('.library-cover-small-title')).toHaveText([movies[23].title, movies[25].title]);
    await expect(last).toHaveText(movies[25].title);
    const missing = card.getByRole('button', { name: '编辑' + movies[23].title, exact: true });
    await expect(missing).toHaveText(movies[23].title);
    for (const cell of [missing, last]) {
      const rect = await cell.boundingBox();
      const title = cell.locator('.library-cover-small-title');
      await expect(title).toHaveCSS('font-size', badge.size + 'px');
      const label = await title.boundingBox();
      expect(label.height).toBeLessThanOrEqual(badge.lineHeight * 2);
      expect(label.y + label.height).toBeLessThanOrEqual(rect.y + rect.height);
      expect(rect.height).toBeCloseTo(boxes[0].height, 1);
    }
    expect((await card.boundingBox()).height).toBe(initial.height);
    await card.screenshot({ path: info.outputPath('completed.png') });
    expect(calls).toEqual([1, 2, 2]);
    await last.click();
    await expect(page).toHaveURL(/movie-edit\?id=26$/);
    await expect(page.locator('[aria-label="片名"] input')).toHaveValue(movies[25].title);
  });
}
