const { trackImageSources, expectImageSource } = require('./support/image-source');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { pullDown } = require('./gestures');
const { controlMin, compactRowMin, page: pageInset } = require('../../src/styles/spacing.json');
const { roles } = require('../../src/styles/typography.json');
const themes = require('../../src/theme.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const books = [
  ['远方的来信', '林溪', '#245353'],
  ['白昼旅行', '周弦', '#ca663b'],
  ['山海之间：从北方的旧车站出发，横穿山脉、河谷与群岛的三十六次旅行（插图增订版）', '简舟', '#335880'],
  ['远方的来信', '季宁', '#754266'],
  ['琥珀年轮', '顾南', '#926a30'],
  ['风与树', '林深', null],
  ['岸边', '程夏', '#366d76'],
].map(([title, author, color], i) => ({
  bookId: '922337203685477580' + i, title, author, cover: color ? '/fixture-book-' + i + '.svg' : '',
  readUpdateTime: 1796000000 - i, finishReading: i === 1 ? 1 : 0, color,
}));
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function openLibrary(page, apiMock, { empty = false, extraBooks = [] } = {}) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-library-fixture'));
  for (const { title, color, cover } of books.filter(book => book.cover)) {
    await page.route('**' + cover, route => route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240">
        <rect width="160" height="240" fill="${color}"/><path d="M7 0v240" stroke="#000" opacity=".2"/>
        <text x="20" y="52" fill="#fff" font-size="21">${title.split('：')[0]}</text>
        <circle cx="107" cy="129" r="29" fill="#f6d7a2"/><path d="M0 190L81 121L160 202V240H0" fill="#14252a" opacity=".7"/>
        <path d="M0 199L160 157V240H0" fill="#f1e8d2" opacity=".6"/></svg>`,
    }));
  }
  const queries = [];
  await page.route('**/fixture-broken.svg', route => route.fulfill({ status: 404 }));
  const shelf = books.map(({ color, ...book }, i) => ({
    ...book, cover: i === 1 ? '' : i === 2 ? '/fixture-broken.svg' : book.cover,
  }));
  const notebooks = [...books.slice(0, -1), ...extraBooks].map(({ color, ...book }, i) => ({
    bookId: book.bookId, book: i === 0 ? { bookId: book.bookId, title: book.title } : book,
    noteCount: 2, reviewCount: 2, readingProgress: i === 1 ? 100 : 32 + i,
  }));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/weread/connection': ok({ connected: true }),
    'POST /api/weread/sync': ok({ shelf: { books: shelf }, notebooks: { books: empty ? [] : notebooks }, stats: {} }),
    'GET /api/weread/notes': request => {
      const id = new URL(request.url()).searchParams.get('bookId');
      queries.push(id);
      const book = [...books, ...extraBooks].find(item => item.bookId === id);
      const first = '信封上有两枚邮戳，一枚属于出发的那天，另一枚属于我终于读懂它的今天。';
      return ok({
        marks: {
          chapters: [{ chapterUid: 1, title: '第一章　邮局' }, { chapterUid: 2, title: '2' }],
          updated: [
            { bookmarkId: 'mark1', chapterUid: 1, range: '1-2', markText: first, createTime: 1796000000 },
            { bookmarkId: 'mark2', chapterUid: 2, markText: '列车经过最后一个弯道，窗边的灯一盏盏亮了起来。', createTime: 1796000050 },
          ],
        },
        reviews: [
          { review: { reviewId: 'r1', type: 1, chapterUid: 1, chapterName: '第一章　邮局', range: '1-2', abstract: first, content: '有些信，隔几年再读，才像是刚刚收到。', createTime: 1796000100 } },
          { review: { reviewId: 'r2', type: 2, content: book.author + '的文字很细腻。', createTime: 1796000200 } },
        ],
      });
    },
  });
  await page.goto('/#/pages/records/weread');
  return queries;
}

for (const [width, colorScheme] of [[320, 'dark'], [440, 'light']]) {
  test(`微信读书筛选与长书名笔记本 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await trackImageSources(page);
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ colorScheme });
    const queries = await openLibrary(page, apiMock);
    const periods = page.getByRole('group', { name: '统计周期' });
    const week = button(periods, '周');
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await expect(periods).toHaveCSS('height', compactRowMin + 'px');
    await expect(periods).toHaveCSS('width', 4 * controlMin + 'px');
    const lens = periods.locator('.segment-lens');
    await expect(lens).toBeInViewport({ ratio: 1 });
    expect(await stableBox(lens)).toEqual(await week.locator('.segment-face').boundingBox());
    const rgb = hex => 'rgb(' + hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')';
    await expect(week.getByText('周')).toHaveCSS('color', rgb(themes[colorScheme].tabSelectedColor));
    await expect(button(periods, '月').getByText('月')).toHaveCSS('color', rgb(themes[colorScheme].tabColor));
    for (const label of ['周', '月', '年', '累计']) {
      const box = await button(periods, label).boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(controlMin);
    }
    const shelfTab = button(page, '我的书架');
    await shelfTab.click();
    const filters = page.getByRole('group', { name: '阅读状态' });
    const sort = button(page, '排序');
    await expect(sort).toBeInViewport({ ratio: 1 });
    const bar = await stableBox(page.locator('.shelf-filters'));
    const order = await stableBox(sort);
    expect(order.y).toBeCloseTo(bar.y, 0);
    expect((await page.locator('.shelf-toolbar').boundingBox()).x).toBe(pageInset);
    expect(bar.x + bar.width).toBeLessThanOrEqual(order.x);
    expect(order.x + order.width).toBe(width - pageInset);
    await expect(sort.locator('img')).toBeVisible();
    for (const label of ['全部图书', '已读完', '未读完', '有笔记']) {
      const box = await button(filters, label).boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(controlMin);
    }
    const shelf = page.locator('.weread-shelf');
    await expect(shelf.locator('.book-cover[aria-label] img').nth(1)).toHaveJSProperty('naturalHeight', 240);
    await expectImageSource(button(shelf, '书籍详情：' + books[2].title).locator('.book-cover img'), books[2].cover);
    await page.screenshot({ path: info.outputPath('shelf.png') });
    await button(filters, '已读完').click();
    await expect(shelfTab).toContainText('1 本');
    await expect(shelf.getByRole('button')).toHaveCount(1);
    await expect(shelf).toContainText(books[1].title);
    await button(filters, '有笔记').click();
    await expect(shelf.getByRole('button')).toHaveCount(6);
    await sort.click();
    await expect(sort).toHaveText('书名排序');
    await expect(shelf.getByRole('button').first()).toContainText(books[1].title);
    expect(queries).toEqual([]);

    await button(page, '阅读笔记').click();
    const current = button(page, '笔记本');
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(current).toContainText(books[0].author);
    await expect(current.locator('.notebook-cover img')).toHaveJSProperty('naturalHeight', 240);
    await expect(page.locator('.note-excerpt')).toHaveCount(2);
    await expect(page.locator('.note-chapter')).toHaveText(['第一章　邮局', '第 2 章']);
    await expect(page.getByRole('group', { name: '笔记类型' }).locator('.category-tab-count')).toHaveText(['2', '1', '1']);
    expect((await stableBox(page.locator('.notebook-panel'))).x).toBe(pageInset);
    await page.screenshot({ path: info.outputPath('notes.png') });
    await button(page, '想法').click();
    await expect(page.locator('.note-thought')).toHaveText('有些信，隔几年再读，才像是刚刚收到。');
    await button(page, '书评').click();
    await expect(page.locator('.note-thought')).toHaveText('林溪的文字很细腻。');
    await current.click();
    const picker = page.getByRole('dialog', { name: '选择笔记本' });
    const selected = picker.locator('[aria-pressed="true"]');
    await expect(selected).toContainText('林溪');
    await waitForMotion(page);
    await expect(page.locator('.notebook-selected .row-cover img')).toHaveJSProperty('naturalHeight', 240);
    const longTitle = button(picker, books[2].title).locator('.row-title');
    expect((await stableBox(longTitle)).height).toBeLessThanOrEqual(roles['body-strong'].lineHeight * 2);
    await expect(picker.locator('.row-placeholder')).toHaveCount(1);
    await expect(button(picker, books[5].title)).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('picker.png') });
    const search = picker.getByRole('textbox', { name: '搜索笔记本' });
    await search.fill('没有这本书');
    await expect(picker.getByText('未找到匹配的笔记本')).toBeVisible();
    await button(picker, '清空搜索').click();
    await expect(button(picker, books[0].title)).toHaveCount(2);
    await search.fill('季宁');
    const match = button(picker, books[3].title);
    await expect(match).toHaveCount(1);
    await expect(match).toContainText(books[3].author);
    await match.click();
    await expect(picker).toHaveCount(0);
    await expect(current).toContainText('季宁');
    await expectImageSource(current.locator('.notebook-cover img'), books[3].cover);
    await expect(page.locator('.note-thought')).toHaveText('季宁的文字很细腻。');
    expect(queries).toEqual([books[0].bookId, books[3].bookId]);
    await waitForMotion(page);
    await pullDown(page, '.category-pager-scroll:has(.category-pager-active)');
    await expect.poll(() => queries).toEqual([books[0].bookId, books[3].bookId, books[3].bookId]);
    await expect(page.locator('.notebook-panel')).toContainText('季宁');
    await expect(button(page, '书评')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.note-thought')).toHaveText('季宁的文字很细腻。');
  });
}

test('微信读书没有笔记本时不显示空选择框或请求笔记', async ({ page, apiMock }) => {
  const queries = await openLibrary(page, apiMock, { empty: true });
  await button(page, '阅读笔记').click();
  await expect(page.getByText('暂无笔记本')).toBeInViewport();
  await expect(button(page, '笔记本')).toHaveCount(0);
  expect(queries).toEqual([]);
});

test('微信读书笔记本长列表可直接搜索未显示的书，也可滚动至末本', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 768, height: 780 });
  const extraBooks = Array.from({ length: 124 }, (_, index) => ({
    bookId: 'extra-' + index, title: '城市手记 第' + (index + 1) + '卷', author: '唐沐', cover: books[2].cover,
  }));
  const last = extraBooks.at(-1);
  const queries = await openLibrary(page, apiMock, { extraBooks });
  await button(page, '阅读笔记').click();
  const current = button(page, '笔记本');
  await expect(current).toBeInViewport({ ratio: 1 });
  await current.click();
  const picker = page.getByRole('dialog', { name: '选择笔记本' });
  const search = picker.getByRole('textbox', { name: '搜索笔记本' });
  await waitForMotion(page);
  const initial = await stableBox(search);
  const target = button(picker, last.title);
  await expect(target).toHaveCount(0);
  await search.fill(last.title);
  await expect(target).toBeInViewport({ ratio: 1 });
  await button(picker, '清空搜索').click();
  await expect(target).toHaveCount(0);
  await picker.locator('.notebooks').hover();
  for (const count of [4, 6, 8, 9]) {
    await page.mouse.wheel(0, 5000);
    await expect(picker.locator('.list-block')).toHaveCount(count);
  }
  await expect(target).toHaveCount(1);
  await page.mouse.wheel(0, 5000);
  await expect(target).toBeInViewport({ ratio: 1 });
  await expect(button(picker, extraBooks[0].title)).toHaveCount(0);
  expect((await search.boundingBox()).y).toBeCloseTo(initial.y, 0);
  await target.click();
  await expect(current).toContainText(last.title);
  await expect.poll(() => queries).toEqual([books[0].bookId, last.bookId]);
});

test('书架和笔记分别触底展开，搜索未展开的内容，同区间想法保留顺序且不跨章', async ({ page, apiMock }) => {
  const shelf = Array.from({ length: 120 }, (_, i) => ({
    bookId: String(i + 1), title: '模拟书籍' + i, author: '模拟作者', readUpdateTime: 1796000000 - i, finishReading: 0,
  }));
  const updated = shelf.map((book, i) => ({
    bookmarkId: book.bookId, chapterUid: 1, range: String(i), markText: '模拟划线' + i, createTime: book.readUpdateTime,
  }));
  const reviews = ['末页想法', '另一章', '补充内容'].map((content, i) => ({
    review: { reviewId: String(i + 1), chapterUid: i === 1 ? 2 : 1, type: 1, range: '119', content },
  }));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/weread/connection': ok({ connected: true }),
    'POST /api/weread/sync': ok({ shelf: { books: shelf }, notebooks: { books: [
      { bookId: '1', book: shelf[0], noteCount: 120, reviewCount: 3 },
    ] }, stats: {} }),
    'GET /api/weread/notes': ok({ marks: { updated }, reviews }),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-batch-fixture'));
  await page.goto('/#/pages/records/weread');
  const scroll = page.locator('.category-pager-scroll:has(.category-pager-active)');
  for (const [tab, selector, label, query, initial] of [
    ['我的书架', '.weread-book-card', '搜索书名或作者', '模拟书籍119', 36],
    ['阅读笔记', '.note-card', '搜索笔记', '补充内容', 30],
  ]) {
    await button(page, tab).click();
    const items = scroll.locator(selector);
    await expect(items).toHaveCount(initial);
    await button(page, '展开搜索').click();
    const input = page.getByRole('searchbox', { name: label });
    await input.fill(query);
    await expect(items).toHaveCount(1);
    if (tab === '阅读笔记') await expect(items.locator('.note-thought')).toHaveText('末页想法\n补充内容');
    else await expect(items).toContainText(query);
    await button(page, '清空搜索').click();
    await expect(items).toHaveCount(initial);
    await button(page, '收起搜索').click();
    await waitForMotion(page);
    const prefix = tab === '我的书架' ? '模拟书籍' : '模拟划线';
    await scroll.hover();
    const blockSize = tab === '我的书架' ? 12 : 15;
    for (let batch = 2; batch <= Math.ceil(shelf.length / initial); batch++) {
      await page.mouse.wheel(0, 30000);
      await expect(scroll.locator('.list-block')).toHaveCount(Math.ceil(Math.min(batch * initial, shelf.length) / blockSize));
    }
    await page.mouse.wheel(0, 30000);
    await expect(scroll.getByText(prefix + '119', { exact: true })).toBeInViewport();
    await expect(scroll.getByText(prefix + '0', { exact: true })).toHaveCount(0);
    await button(page, '展开搜索').click();
    await input.fill(prefix);
    await expect(scroll.getByText(prefix + '0', { exact: true })).toBeInViewport();
    await expect(items).toHaveCount(initial);
    await button(page, '收起搜索').click();
    await waitForMotion(page);
    await scroll.hover();
    await page.mouse.wheel(0, 30000);
    await expect(items).toHaveCount(initial * 2);
  }
  await button(page, '我的书架').click();
  await expect(scroll.locator('.weread-book-card')).toHaveCount(72);
});

test('书架分类的拖动、横向滚轮和触摸只切换阅读状态', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 440, height: 840 });
  const queries = await openLibrary(page, apiMock);
  const shelf = button(page, '我的书架');
  await shelf.click();
  const filters = page.getByRole('group', { name: '阅读状态', exact: true });
  const cards = page.locator('.category-pager-active .weread-book-card');
  async function check(label, count) {
    await expect(button(filters, label)).toHaveAttribute('aria-pressed', 'true');
    await expect(cards).toHaveCount(count);
    await expect(shelf).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, '排序')).toBeInViewport({ ratio: 1 });
    expect(queries).toEqual([]);
  }
  await check('全部图书', 7);
  const first = await stableBox(button(filters, '全部图书'));
  const last = await stableBox(button(filters, '有笔记'));
  const x = first.x + first.width / 2, end = last.x + last.width / 2, y = first.y + first.height / 2;
  await page.mouse.move(end, y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
  await check('已读完', 1);
  await page.mouse.wheel(90, 0);
  await check('未读完', 6);
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (end - x) * i / 8, y }] });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await check('已读完', 1);
  } finally { await touch.detach(); }
});
