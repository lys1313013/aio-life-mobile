const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');

test('阅读书架的六本预览、榜单标识、刷新保留和分组返回', async ({ page, apiMock }, info) => {
  // 虚构书目，覆盖单行、长书名、不同状态和仅部分作品上榜。
  const titles = ['远山手记', '河流与城市的漫长对话', '花园来信', '海边的观察者', '城市街巷观察笔记（增订本）',
    '林中散步', '四季餐桌', '星图', '远行', '回望群山', '冬日书简', '小城地图', '石桥', '慢慢走', '草木之间', '昨日来信'];
  const colors = ['#345878', '#914345', '#85642e', '#54635b', '#6d4b63', '#317879'];
  const books = titles.map((title, i) => ({
    id: String(i + 1), title, type: 1, status: i < 3 ? 'in_progress' : i < 13 ? 'completed' : 'not_started',
    finishDate: i >= 3 && i < 13 ? '2026-10-' + String(14 - i).padStart(2, '0') : null,
    creativeWorkId: String(1000 + i),
    rankings: [0, 1, 7, 14, 15].includes(i)
      ? [{ rankingListId: '12', name: '豆瓣读书Top250', rank: i === 1 ? null : 156 + i }]
      : [],
    coverImgUrl: '/mock-shelf/' + i + '.svg',
  }));
  let releaseCover;
  const pendingCover = new Promise(resolve => { releaseCover = resolve; });
  let coverAttempts = 0;
  await page.route('**/mock-shelf/*.svg', async route => {
    const index = Number(new URL(route.request().url()).pathname.split('/').pop().split('.')[0]);
    if (index === 3 && ++coverAttempts === 1) {
      await pendingCover;
      return route.abort();
    }
    if (index === 3 && coverAttempts === 2) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: 'image/svg+xml', body:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 54 72"><rect width="54" height="72" fill="' + colors[index % colors.length] +
      '"/><circle cx="40" cy="63" r="23" fill="#fff" opacity=".16"/><text x="6" y="17" fill="white" font-size="8">' +
      titles[index].slice(0, 5) + '</text></svg>' });
  });
  const ok = data => ({ json: { code: 0, message: null, data } });
  let release, pending = new Promise(resolve => { release = resolve; });
  let fail = false, empty = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-reading'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟读者' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/creative-works/rankings': ok([{ id: '12', name: '豆瓣读书Top250' }]),
    'GET /api/read-record/page': async request => {
      await pending;
      if (fail) return { json: { code: 1, message: '模拟书架刷新失败' } };
      const query = new URL(request.url()).searchParams;
      expect(query.has('type')).toBe(false);
      const group = empty ? [] : books.filter(book => book.status === query.get('statuses'));
      return ok({ items: group.slice(0, Number(query.get('pageSize'))), total: group.length });
    },
  });
  try {
    await page.goto('/#/pages/records/library?kind=read');
    const shelf = page.getByRole('group', { name: '读过', exact: true });
    const featured = page.getByRole('group', { name: '在读', exact: true });
    const wishlist = page.getByRole('group', { name: '想读', exact: true });
    const covers = shelf.locator('.shelf-cover');
    await expect(featured.locator('.shelf-cover')).toHaveCount(3);
    await expect(covers).toHaveCount(6);
    await expect(shelf.getByRole('status', { name: '正在加载封面', exact: true })).toHaveCount(6);
    const featuredBefore = await featured.locator('.shelf-cover').first().boundingBox();
    const before = await covers.first().boundingBox();
    const wishlistBefore = await wishlist.boundingBox();
    release();
    await expect(shelf.locator('.shelf-count')).toHaveText('10本');
    await expect(page.locator('.shelf-title')).toHaveCount(12);
    const featuredAfter = await featured.locator('.shelf-cover').first().boundingBox();
    expect(featuredAfter.width).toBeCloseTo(featuredBefore.width, 0);
    expect(featuredAfter.height).toBeCloseTo(featuredBefore.height, 0);
    expect((await covers.first().boundingBox()).y).toBeCloseTo(before.y, 0);
    expect((await wishlist.boundingBox()).y).toBeCloseTo(wishlistBefore.y, 0);
    await expect(page.locator('.shelf-rank-name')).toHaveText(Array(5).fill('豆瓣 Top250'));
    await expect(page.locator('.shelf-rank')).toHaveText(['No.156', 'No.163', 'No.170', 'No.171']);
    const unnumbered = page.getByRole('button', { name: '编辑《' + titles[1] + '》', exact: true });
    await expect(page.locator('.shelf-book').filter({ has: unnumbered }).locator('.shelf-badge')).toHaveText('豆瓣 Top250');
    await expect(page.locator('.shelf-date')).toHaveCount(6);
    const firstCompleted = shelf.getByRole('button', { name: '编辑《' + titles[3] + '》', exact: true });
    const pendingImage = firstCompleted.getByRole('status', { name: '正在加载封面', exact: true });
    const sweep = pendingImage.locator('.skeleton-cover-shimmer');
    await expect(sweep).toHaveCSS('animation-name', /skeleton-cover-sweep/);
    const [leftOffset, rightOffset] = await sweep.evaluate(async element => {
      const [animation] = element.getAnimations();
      animation.pause();
      await animation.ready;
      const duration = Number(animation.effect.getComputedTiming().duration);
      const offsets = [0.35, 0.65].map(progress => {
        animation.currentTime = progress * duration;
        return element.getBoundingClientRect().left - element.parentElement.getBoundingClientRect().left;
      });
      animation.currentTime = duration / 2;
      return offsets;
    });
    expect(leftOffset).toBeLessThan(0);
    expect(rightOffset).toBeGreaterThan(0);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme });
        await expect(page.locator('.library-page')).toHaveClass(theme === 'dark' ? /library-page-dark/ : /^(?!.*library-page-dark)/);
        await expect(pendingImage).toBeVisible();
        for (const group of [featured, shelf, wishlist]) {
          await expect(group.locator('.shelf-label')).toHaveCSS('color',
            theme === 'light' ? 'rgb(0, 0, 0)' : 'rgb(238, 238, 239)');
        }
        await stableBox(featured.locator('.shelf-cover').first());
        const large = await featured.locator('.shelf-cover').evaluateAll(nodes =>
          nodes.map(node => node.getBoundingClientRect().toJSON()));
        expect(large).toHaveLength(3);
        expect(large.every(box => box.top === large[0].top)).toBe(true);
        const title = await featured.locator('.shelf-title').first().boundingBox();
        expect(title.y).toBeGreaterThan(large[0].bottom);
        // 平板和桌面单行展示更多书，三位名次也应和榜单名排在同一行。
        const hit = featured.getByRole('button', { name: '查看豆瓣 Top250 第156名' });
        await expect(hit.locator('.shelf-rank')).toHaveText(width <= 480 ? 'No.156' : '#156');
        const hitBox = await hit.boundingBox();
        const badge = await hit.locator('.shelf-badge').boundingBox();
        expect(hitBox.height).toBeGreaterThanOrEqual(spacing.controlMin);
        expect(hitBox.y + hitBox.height).toBeLessThanOrEqual((await shelf.boundingBox()).y);
        expect(badge.y - title.y - title.height).toBeCloseTo(spacing.detail, 0);
        expect(badge.height).toBeLessThanOrEqual(title.height);
        expect(badge.x + badge.width / 2).toBeCloseTo(large[0].x + large[0].width / 2, 0);
        const timeline = await shelf.locator('.shelf-book').evaluateAll(rows => rows.map(row => {
          const box = selector => row.querySelector(selector).getBoundingClientRect();
          return { date: box('.shelf-date').right, dot: box('.shelf-dot').left,
            cover: box('.shelf-cover').toJSON(), title: box('.shelf-title').left };
        }));
        for (const [index, row] of timeline.entries()) {
          expect(row.date).toBeLessThan(row.dot);
          expect(row.dot).toBe(timeline[0].dot);
          expect(row.dot).toBeLessThan(row.cover.left);
          expect(row.cover.right).toBeLessThan(row.title);
          expect(row.cover.width).toBeLessThan(large[0].width);
          if (index) expect(row.cover.top).toBeGreaterThan(timeline[index - 1].cover.bottom);
        }
        await expect(wishlist.locator('.shelf-marker')).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('reading-' + width + '-' + theme + '.png') });
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(pendingImage).toBeVisible();
    await expect(sweep).toHaveCSS('animation-name', 'none');
    const pendingBox = await firstCompleted.boundingBox();
    releaseCover();
    const retry = firstCompleted.getByRole('button', { name: '重试封面', exact: true });
    await expect(retry).toBeVisible();
    expect(coverAttempts).toBe(2);
    await retry.click();
    await expect(pendingImage).toHaveCount(0);
    await expect(retry).toHaveCount(0);
    const loadedBox = await firstCompleted.boundingBox();
    expect(loadedBox.width).toBe(pendingBox.width);
    expect(loadedBox.height).toBe(pendingBox.height);
    await page.setViewportSize({ width: 390, height: 500 });
    const navigation = page.locator('.page-navigation');
    const scrollArea = page.locator('.mobile-page-scroll');
    const scroller = scrollArea.locator('.uni-scroll-view[style]').first();
    await expect(scroller).toHaveCSS('scrollbar-width', 'none');
    const header = await navigation.boundingBox();
    expect((await scrollArea.boundingBox()).y).toBeCloseTo(header.y + header.height, 0);
    await page.mouse.move(190, 280);
    await page.mouse.wheel(0, 240);
    await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect((await navigation.boundingBox()).y).toBeCloseTo(header.y, 0);
    const filter = page.getByRole('button', { name: '筛选阅读记录', exact: true });
    await expect(filter).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await shelf.getByRole('button', { name: '查看全部读过记录' }).click();
    await expect(page).toHaveURL(/shelf=completed/);
    await expect(page.locator('.shelf-cover[role=button]:visible')).toHaveCount(10);
    await expect(page.locator('.mobile-page-scroll:visible .uni-scroll-view[style]').first()).toHaveCSS('scrollbar-width', 'none');
    await expect(page).toHaveTitle('阅读');
    await expect(page.locator('.page-navigation:visible .navigation-title')).toHaveCount(0);
    await expect(filter).toBeHidden();
    await expect(page.getByRole('button', { name: '展开搜索', exact: true })).toBeInViewport();
    await expect(shelf.getByText('No.163', { exact: true })).toBeVisible();
    await expect(shelf.locator('.shelf-marker')).toHaveCount(0);
    await expect(shelf.locator('.shelf-date')).toHaveCount(10);
    const rows = await shelf.locator('.shelf-book').evaluateAll(items => items.map(item => {
      const box = selector => item.querySelector(selector).getBoundingClientRect();
      return { cover: box('.shelf-cover').toJSON(), title: box('.shelf-title').toJSON(), date: box('.shelf-date').toJSON() };
    }));
    for (const [index, row] of rows.entries()) {
      expect(row.cover.left).toBe(rows[0].cover.left);
      expect(row.cover.right).toBeLessThan(row.title.left);
      expect(row.title.left).toBeCloseTo(row.date.left, 0);
      expect(row.title.bottom).toBeLessThanOrEqual(row.date.top);
      if (index) expect(row.cover.top).toBeGreaterThan(rows[index - 1].cover.bottom);
    }
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/kind=read$/);
    await expect(shelf.locator('.shelf-title')).toHaveCount(6);
    await expect(shelf.locator('.shelf-marker')).toHaveCount(6);
    await expect(page).toHaveTitle('阅读');
    await expect(filter).toBeInViewport();
    await waitForMotion(page);
    pending = new Promise(resolve => { release = resolve; });
    await pullDown(page, '.mobile-page-scroll');
    await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByRole('status', { name: '正在更新内容', includeHidden: true })).toHaveCount(0);
    await expect(scrollArea.locator('.uni-scroll-view-refresher')).not.toHaveCSS('height', '0px');
    await expect(shelf.locator('.shelf-title')).toHaveCount(6);
    fail = true;
    release();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(shelf.locator('.shelf-title')).toHaveCount(6);
    fail = false; empty = true;
    await page.getByRole('button', { name: '重试', exact: true }).click();
    await expect(page.getByText('暂无记录', { exact: true })).toBeVisible();
    await expect(page.locator('.shelf-book')).toHaveCount(0);
  } finally { release(); releaseCover(); }
});

test('在读随窗口宽度排成一行，窄屏左右滑动后可以编辑对应书籍', async ({ page, apiMock }, info) => {
  const books = ['远山手记', '河流与城市的漫长对话', '花园来信', '海边的观察者'].map((title, index) => ({
    id: String(index + 1), title, type: 1, status: 'in_progress', rankings: [],
  }));
  const ok = data => ({ json: { code: 0, message: null, data } });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-reading'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟读者' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/creative-works/rankings': ok([]),
    'GET /api/read-record/page': request => {
      const status = new URL(request.url()).searchParams.get('statuses');
      const items = books.filter(book => book.status === status);
      return ok({ items, total: items.length });
    },
    'GET /api/read-record/4': ok(books[3]),
  });
  await page.goto('/#/pages/records/library?kind=read');
  const shelf = page.getByRole('group', { name: '在读', exact: true });
  const covers = shelf.getByRole('button', { name: /^编辑《/ });
  await expect(covers).toHaveCount(4);
  for (const width of [1440, 768, 480, 418, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const index of [0, 1, 2]) await expect(covers.nth(index)).toBeInViewport({ ratio: 0.99 });
    if (width <= 480) await expect(covers.nth(3)).not.toBeInViewport();
    else await expect(covers.nth(3)).toBeInViewport({ ratio: 0.99 });
    const tops = await covers.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
  }
  const touch = await page.context().newCDPSession(page);
  const box = await covers.nth(1).boundingBox();
  const swipe = async direction => {
    const point = step => [{ x: box.x + box.width * (0.5 + direction * step / 4), y: box.y + box.height / 2 }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) });
    for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(i) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(covers.nth(direction < 0 ? 3 : 0)).toBeInViewport({ ratio: 0.99 });
    await expect(covers.nth(direction < 0 ? 0 : 3)).not.toBeInViewport();
  };
  // 最后一本进入视口时可能还在回弹，待滚动结束后再检查两侧边缘。
  const settled = shelf.evaluate(element => new Promise(resolve => {
    element.addEventListener('scrollend', () => resolve(true), { capture: true, once: true });
  }));
  await swipe(-1);
  await settled;
  await expect(covers.nth(1)).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: info.outputPath('reading-swiped.png') });
  await swipe(1);
  await swipe(-1);
  await covers.nth(3).click();
  await expect(page).toHaveURL(/read-edit\?id=4$/);
  await expect(page.locator('[aria-label="书名"] input')).toHaveValue(books[3].title);
});

test('在读宽屏单行可超过六本，缩放时复用预览并保留查看全部', async ({ page, apiMock }) => {
  const books = Array.from({ length: 11 }, (_, index) => ({
    id: String(index + 1), title: '模拟书目' + (index + 1), type: 1, status: 'in_progress', rankings: [],
  }));
  const ok = data => ({ json: { code: 0, message: null, data } });
  let requests = 0;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-reading'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟读者' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/creative-works/rankings': ok([]),
    'GET /api/read-record/page': request => {
      const params = new URL(request.url()).searchParams;
      if (params.get('statuses') !== 'in_progress') return ok({ items: [], total: 0 });
      requests++;
      return ok({ items: books.slice(0, Number(params.get('pageSize'))), total: null });
    },
  });
  await page.goto('/#/pages/records/library?kind=read');
  const shelf = page.getByRole('group', { name: '在读', exact: true });
  const covers = shelf.getByRole('button', { name: /^编辑《/ });
  for (const [width, visible] of [[390, 3], [768, 8], [1440, 10], [320, 3]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(covers).toHaveCount(Math.max(6, visible));
    await expect(covers.first()).toBeInViewport({ ratio: 0.99 });
    await expect(covers.nth(visible - 1)).toBeInViewport({ ratio: 0.99 });
    if (visible < 6) await expect(covers.nth(visible)).not.toBeInViewport();
    const tops = await covers.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    await expect(shelf.getByRole('button', { name: '查看全部在读记录' })).toBeVisible();
  }
  expect(requests).toBe(1);
});

for (const [kind, title] of [['read', '我的书架'], ['movie', '我的片单']]) {
  test(`直达 ${kind} 时导航与浏览器标题跟随菜单名称`, async ({ page, apiMock }) => {
    const ok = data => ({ json: { code: 0, message: null, data } });
    const menus = [
      { menuId: '1', path: '/record/movie', title: '我的片单', icon: 'lucide:film', iconColor: null },
      { menuId: '2', path: '/record/read', title: '我的书架', icon: 'lucide:book', iconColor: null },
    ];
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-menu-titles'));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟读者' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus, cards: {} }),
      'GET /api/creative-works/rankings': ok([]),
      ['GET /api/' + (kind === 'read' ? 'read-record' : 'movie') + '/page']: ok({ items: [], total: 0 }),
    });
    await page.goto('/#/pages/records/library?kind=' + kind);
    await expect(page.locator('.page-navigation:visible .navigation-title')).toHaveText(title);
    await expect(page).toHaveTitle(title);
  });
}

test('查看全部读过的记录时连续翻页，回滑后还原首行、封面和日期', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const items = Array.from({ length: 150 }, (_, index) => ({
    id: String(index + 1), title: '模拟读过' + (index + 1), creativeWorkId: String(3001 + index),
    status: 'completed', type: 1, finishDate: '2026-11-30', coverImgUrl: '', rankings: [],
  }));
  const calls = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-reading'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟读者' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/read-record/page': request => {
      const params = new URL(request.url()).searchParams;
      expect(params.get('statuses')).toBe('completed');
      expect(params.get('pageSize')).toBe('30');
      const number = Number(params.get('page'));
      calls.push(number);
      return ok({ items: items.slice((number - 1) * 30, number * 30), total: items.length });
    },
  });
  await page.goto('/#/pages/records/library?kind=read&shelf=completed');
  const shelf = page.getByRole('group', { name: '读过', exact: true });
  const first = shelf.getByRole('button', { name: '编辑《模拟读过1》' });
  const last = shelf.getByRole('button', { name: '编辑《模拟读过150》' });
  await expect(first).toBeInViewport();
  await first.hover();
  for (let number = 2; number <= 5; number++) {
    await page.mouse.wheel(0, 30000);
    await expect(shelf.locator('.list-block')).toHaveCount(number * 2);
  }
  await page.mouse.wheel(0, 30000);
  await expect(last).toBeInViewport();
  await expect(first).toHaveCount(0);
  await page.mouse.wheel(0, -30000);
  await expect(first).toBeInViewport();
  await expect(first.locator('.library-cover-image')).toBeVisible();
  const firstRow = shelf.locator('.shelf-book').filter({ has: page.getByText('模拟读过1', { exact: true }) });
  await expect(firstRow.locator('.shelf-date')).toHaveText('11月30日');
  await expect(last).toHaveCount(0);
  expect(calls).toEqual([1, 2, 3, 4, 5]);
});
