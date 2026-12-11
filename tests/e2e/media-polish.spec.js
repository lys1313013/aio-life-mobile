const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { setup } = require('./qa-records-fixtures.js');
const fs = require('node:fs');
const path = require('node:path');
const cover = fs.readFileSync(path.join(__dirname, '../../src/static/book.png'));
const bookCover = fs.readFileSync(path.join(__dirname, '../../src/static/reading-cover.jpg'));
const videoCoverUrl = 'https://fixtures.example/fixture-cover.png';
const wereadCoverPath = '/api/f/' + 'a'.repeat(64) + '.jpg';

for (const width of [390, 768, 1280]) for (const colorScheme of ['light', 'dark']) {
  test(`媒体封面和进度 ${width} ${colorScheme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const state = await setup(page);
    await page.route(videoCoverUrl, route => route.fulfill({ contentType: 'image/png', body: cover }));
    state.video = Array.from({ length: 8 }, (_, i) => ({
      ...state.video[0], id: String(i + 1), title: `模拟课程 ${i + 1}：从基础知识到完整项目实践`,
      durationSeconds: 48800, watchedDurationSeconds: 23850, cover: i % 3 ? videoCoverUrl : '',
      ownerName: '模拟课程讲师', currentEpisode: 40, episodes: 68,
      status: i === 0 ? 'completed' : 'in_progress',
    }));
    await page.route('**/api/b-video/getStatusCount', route => route.fulfill({ json: { code: 0, data: { completed: 1, in_progress: 7 } } }));
    await page.route('**/api/b-video/statistics', route => route.fulfill({ json: { code: 0, data: { studiedSeconds: 190800, totalSeconds: 390400, unstudiedSeconds: 199600 } } }));
    await page.goto('/#/pages/records/video');
    const activeVideo = page.locator('.video-page-active');
    await expect(activeVideo.locator('.video-card')).toHaveCount(8);
    await expect(activeVideo.locator('.video-duration').first()).toHaveText('13:33:20');
    await expect(activeVideo.locator('.episode').nth(1)).toHaveText('100%');
    const boxes = await activeVideo.locator('.video-poster').evaluateAll(nodes => nodes.map(n => {
      const r = n.getBoundingClientRect(); return { x: r.x, right: r.right, width: r.width, height: r.height };
    }));
    expect(boxes.every(b => b.x >= 0 && b.right <= width)).toBe(true);
    expect(boxes[0].height / boxes[0].width).toBeCloseTo(0.625, 2);
    await page.screenshot({ path: info.outputPath('video.png') });
    await activeVideo.getByRole('button', { name: /^编辑视频：/ }).first().press('Enter');
    await expect(page).toHaveURL(/pages\/records\/video-edit\?id=1$/);
    const editor = page.getByRole('region', { name: '编辑学习视频', exact: true });
    await expect(editor.getByRole('textbox', { name: '标题', exact: true })).toHaveValue(state.video[0].title);
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page).toHaveURL(/pages\/records\/video$/);

    await page.clock.install({ time: new Date('2026-11-11T10:00:00Z') });
    await page.route('**' + wereadCoverPath, route => route.fulfill({ contentType: 'image/jpeg', body: bookCover }));
    const books = Array.from({ length: 8 }, (_, i) => ({
      bookId: `fixture-${i}`, title: `模拟书籍 ${i + 1}：长标题的阅读与思考`, author: '模拟作者',
      finishReading: i % 3 === 0 ? 1 : 0, cover: i % 3 ? wereadCoverPath : '',
    }));
    const readTimes = Object.fromEntries([10, 18, 32].map((value, index) => [
      Date.UTC(2026, 10, 9 + index) / 1000 - 8 * 3600, value * 60,
    ]));
    await page.route('**/api/weread/sync?**', route => route.fulfill({ json: { code: 0, data: {
      shelf: { books }, notebooks: { books: books.map((book, i) => ({ bookId: book.bookId, book, noteCount: 8, reviewCount: 2, readingProgress: i % 3 === 0 ? 100 : 45 })) },
      stats: { totalReadTime: 3600, readDays: 3, dayAverageReadTime: 1200, readStat: [{ stat: '读完', counts: 3 }], readTimes, readLongest: books.slice(0, 3).map(book => ({ book, readTime: 1200 })) },
      lastSyncTime: '模拟同步时间',
    } } }));
    await page.goto('/#/pages/records/weread');
    await expect(page.locator('.dashboard-metric').first()).toContainText('1小时');
    const chart = page.getByRole('figure', { name: '阅读时长分布' });
    await expect(chart.locator('.weread-stats-bar')).toHaveCount(3);
    for (const [index, value] of [10, 18, 32].entries()) {
      await expect(chart.getByRole('button', { name: `11月${9 + index}日，${value} 分钟`, exact: true })).toBeVisible();
    }
    await stableBox(chart);
    await page.screenshot({ path: info.outputPath('weread-dashboard.png') });
    await page.getByRole('button', { name: '我的书架', exact: true }).click();
    await expect(page.locator('.weread-book-card')).toHaveCount(8);
    await expect(page.locator('.book-progress').first()).toHaveText('100%');
    await expect(page.locator('.book-status').first()).toHaveText('已读完');
    const shelf = page.locator('.weread-shelf');
    await expect(shelf.getByText('未读完', { exact: true })).toHaveCount(0);
    await expect(shelf.locator('.book-progress-fill').first()).toHaveAttribute('style', /width:\s*45%/);
    await expect(shelf.locator('.book-cover[aria-label] img').first()).toHaveJSProperty('naturalHeight', 360);
    await expect(shelf.getByRole('button', { name: /^书籍详情：/ }).first()).toBeInViewport({ ratio: 1 });
    await stableBox(shelf);
    await page.screenshot({ path: info.outputPath('weread-shelf.png') });
    const openSearch = page.getByRole('button', { name: '展开搜索', exact: true });
    await openSearch.click();
    const shelfSearch = page.getByRole('searchbox', { name: '搜索书名或作者', exact: true });
    await shelfSearch.fill('书籍 2');
    await expect(page.locator('.weread-book-card')).toHaveCount(1);
    await page.getByRole('button', { name: '阅读笔记', exact: true }).click();
    await openSearch.click();
    await expect(page.getByRole('searchbox', { name: '搜索笔记', exact: true })).toHaveValue('');
    await page.getByRole('button', { name: '我的书架', exact: true }).click();
    await expect(page.locator('.weread-book-card')).toHaveCount(1);
    await page.getByRole('button', { name: /^书籍详情：/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('.detail-cover')).toBeVisible();
    await page.screenshot({ path: info.outputPath('weread-detail.png') });
    expect(errors).toEqual([]);
    expect(state.writes).toEqual([]);
  });
}
