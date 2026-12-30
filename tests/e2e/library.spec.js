const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { setup, id } = require('./qa-records-fixtures.js');
const spacing = require('../../src/styles/spacing.json');
const palette = require('../../src/theme.json');
const { weights } = require('../../src/styles/typography.json');
const fs = require('node:fs');
const cover = fs.readFileSync(
  require('node:path').join(__dirname, '../..', 'src/static/book.png'),
);
const coverKey = index => '6256d79c-07ba-499c-82f6-' + String(index).padStart(12, '0');
// 同一帧读取玻璃片和实际绘制的文字。裁切边界随玻璃片走，文字仍对准各自按钮。
async function expectStatusText(tabs, theme) {
  const { lens, buttons, clips } = await tabs.evaluate(group => {
    const edges = element => {
      const { left, right } = element.getBoundingClientRect();
      return [left, right];
    };
    return {
      lens: edges(group.querySelector('.category-glass-lens')),
      buttons: Array.from(group.querySelectorAll('.status-tab'), edges),
      clips: Array.from(group.querySelectorAll('.category-glass-clip'), clip => ({
        edges: edges(clip), overflow: getComputedStyle(clip).overflowX,
        cells: Array.from(clip.querySelectorAll('.category-glass-cell'), edges),
        styles: Array.from(clip.querySelectorAll('.category-glass-label, .category-glass-count'), text => {
          const style = getComputedStyle(text);
          return [style.color, Number(style.fontWeight)];
        }),
      })),
    };
  });
  const boundaries = [buttons[0][0], ...lens, buttons.at(-1)[1]];
  expect(clips).toHaveLength(boundaries.length - 1);
  for (const [index, clip] of clips.entries()) {
    expect(clip.overflow).toBe('hidden');
    expect(clip.edges[0]).toBeCloseTo(boundaries[index], 0);
    expect(clip.edges[1]).toBeCloseTo(boundaries[index + 1], 0);
    expect(clip.cells).toEqual(buttons.map(pair => pair.map(edge => expect.closeTo(edge, 0))));
    const color = index === 1 ? palette[theme].tabSelectedColor : palette[theme].tabColor;
    const rgb = color.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ');
    const style = ['rgb(' + rgb + ')', index === 1 ? weights.strong : weights.regular];
    expect(clip.styles).toEqual(Array(buttons.length * 2).fill(style));
  }
}

async function expectNavigationIcon(button, color) {
  const image = button.locator('.category-icon-image');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(container => {
    const img = container.querySelector('img');
    if (!img?.complete || !img.naturalWidth) return null;
    const svg = new DOMParser().parseFromString(atob(img.src.split(',')[1]), 'image/svg+xml');
    const stroke = svg.querySelector('[stroke-width]');
    const box = container.getBoundingClientRect();
    return {
      size: [box.width, box.height],
      color: stroke?.getAttribute('stroke'),
      width: Number(stroke?.getAttribute('stroke-width')) * box.width / svg.documentElement.viewBox.baseVal.width,
    };
  })).toEqual({ size: [20, 20], color, width: expect.closeTo(1.5, 2) });
  const box = await button.boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(spacing.controlMin);
}

async function library(page, kind) {
  const state = await setup(page);
  state.movies = Array.from({ length: 9 }, (_, i) => ({
    id: i === 0 ? id : String(i),
    title: `模拟${kind === 'movie' ? '影片' : '书籍'} ${i + 1}`,
    type: 1,
    status: kind === 'movie' ? 'in_progress' : ['not_started', 'in_progress', 'completed', 'on_hold'][i % 4],
    director: '模拟导演',
    author: '模拟作者',
    currentProgress: 0,
    totalProgress: 113,
    creativeWorkId: i === 0 ? '9223372036854775805' : null,
    rankings: i === 0 ? [{ rankingListId: '12', name: kind === 'movie' ? '豆瓣电影Top250' : '豆瓣读书Top250', rank: kind === 'movie' ? 156 : 34 }] : [],
    fileId: i < 6 ? coverKey(i) : '',
    url: '',
    coverImgUrl: '',
    finishDate: i % 4 === 2 ? '2026-10-01' : null,
    doubanSubjectId: '9223372036854775806',
    remark: '模拟备注',
  }));
  await page.route(
    '**/api/' + (kind === 'movie' ? 'movie' : 'read-record') + '/page?**',
    route => {
      const params = new URL(route.request().url()).searchParams;
      const items = state.movies.filter(item =>
        (!params.has('statuses') || item.status === params.get('statuses')) &&
        (!params.has('title') || item.title.includes(params.get('title'))) &&
        (!params.has('type') || item.type === Number(params.get('type'))) &&
        (!params.has('rankingListId') || item.rankings.some(badge => badge.rankingListId === params.get('rankingListId'))));
      const pageSize = Number(params.get('pageSize'));
      const offset = (Number(params.get('page')) - 1) * pageSize;
      return route.fulfill({ json: { code: 0, message: null, data: {
        items: items.slice(offset, offset + pageSize), total: items.length,
      } } });
    },
  );
  state.coverHeaders = [];
  await page.route('**/api/file/preview/*', async (route) => {
    state.coverHeaders.push(route.request().headers());
    if (state.coverFail) return route.fulfill({ status: 500, body: '' });
    return route.fulfill({ contentType: 'image/png', body: cover });
  });
  await page.route('**/api/creative-works/rankings?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '12', name: kind === 'movie' ? '豆瓣电影Top250' : '豆瓣读书Top250' }] } }));
  await page.goto('/#/pages/records/library?kind=' + kind);
  await page.reload();
  await expect(page.getByRole('button', { name: kind === 'movie' ? '编辑记录' : /^编辑《/ })).toHaveCount(9);
  const title = kind === 'movie' ? '观影' : '阅读';
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page).toHaveTitle(title);
  return state;
}
for (const kind of ['movie', 'read'])
  for (const width of [320, 390, 768, 1440])
    for (const theme of ['light', 'dark']) {
      test(`封面网格 ${kind} ${width} ${theme}`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: theme });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const state = await library(page, kind);
        await expect(page.locator('.library-cover-image')).toHaveCount(kind === 'read' ? 9 : 6);
        if (kind === 'read') {
          const coverlessBook = page.getByRole('button', { name: '编辑《模拟书籍 9》', exact: true });
          const illustration = coverlessBook.locator('.library-cover-image img');
          await expect(illustration).toHaveAttribute('src', /reading-cover.*\.jpg/);
          await expect.poll(() => illustration.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
        }
        await expect(page.locator('.library-cover-hint')).toHaveCount(0);
        expect(
          state.coverHeaders.every(
            (h) => h.authorization === 'Bearer records-fixture',
          ),
        ).toBe(true);
        if (kind === 'movie') {
          const tabs = page.getByRole('group', { name: '观影状态', exact: true });
          const selected = tabs.getByRole('button', { name: '进行中，9 条', exact: true });
          const firstPoster = page.getByRole('button', { name: '编辑记录', exact: true }).first();
          await expect(tabs.getByRole('button')).toHaveText([/进行中\s*9/, /已完成\s*0/, /未开始\s*0/, /已暂停\s*0/]);
          await expect(selected).toHaveAttribute('aria-pressed', 'true');
          await expect(firstPoster).not.toContainText(/想看|在看|看过|搁置|进行中/);
          await waitForMotion(page);
          const surface = tabs.locator('.category-glass-overlay');
          const highlighted = surface.locator('.category-glass-clip').nth(1).locator('.category-glass-cell').first();
          const [tabBox, posterBox, glass, lens, label, count] = await Promise.all([
            stableBox(selected), stableBox(firstPoster), stableBox(surface), stableBox(tabs.locator('.category-glass-lens')),
            stableBox(highlighted.locator('.category-glass-label')), stableBox(highlighted.locator('.category-glass-count')),
          ]);
          expect(posterBox.y - tabBox.y - tabBox.height).toBeCloseTo(spacing.section, 0);
          expect(tabBox.height).toBeGreaterThanOrEqual(spacing.controlMin);
          expect(glass.height).toBe(spacing.compactRowMin + spacing.detail);
          expect(glass.x).toBeCloseTo(tabBox.x, 0);
          expect(glass.x).toBeCloseTo((width - Math.min(width, spacing.contentMax)) / 2 + spacing.page, 0);
          expect(glass.y + glass.height / 2).toBeCloseTo(tabBox.y + tabBox.height / 2, 0);
          expect(glass.x + glass.width).toBeLessThanOrEqual(width - spacing.page);
          expect(lens.x).toBeCloseTo(tabBox.x + spacing.detail, 0);
          expect(lens.width).toBeCloseTo(tabBox.width - 2 * spacing.detail, 0);
          expect(lens.height).toBe(spacing.compactRowMin - spacing.detail);
          expect(lens.y - glass.y).toBeCloseTo(spacing.detail, 0);
          expect(label.y + label.height / 2 - count.y - count.height / 2).toBeCloseTo(spacing.tight, 0);
          expect(count.height).toBeLessThan(label.height);
          await expectStatusText(tabs, theme);
          await expect(page.locator('.pager-tabs .category-glass-frame')).toHaveCount(0);
          await expect(surface).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await expect(surface).toHaveCSS('background-image', 'none');
          await expect(surface).toHaveCSS('box-shadow', 'none');
          await expect(tabs.locator('.category-glass-lens')).toHaveCSS('box-shadow', /inset/);
        }
        else await expect(page.locator('.shelf-label')).toHaveText(['在读', '读过', '想读', '搁置']);
        await expect(page.locator(kind === 'movie' ? '.library-date' : '.shelf-date').first()).toHaveText(
          kind === 'movie' ? '2026-10-01' : '10月1日',
        );
        await expect(
          page.getByRole('button', { name: '预览附件' }),
        ).toHaveCount(0);
        await expect(
          page.getByRole('button', { name: '删除记录' }),
        ).toHaveCount(0);
        const boxes = await page
          .locator(kind === 'movie' ? '.library-poster[role=button]' : '.shelf-cover')
          .evaluateAll((nodes) =>
            nodes.map((n) => {
              const r = n.getBoundingClientRect();
              return {
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                right: r.right,
              };
            }),
          );
        if (kind === 'movie') {
          const badge = page.locator('.library-ranking').first();
          await expect(badge.getByText('No.156', { exact: true })).toBeVisible();
          const ranking = page.getByRole('button', { name: '查看豆瓣 Top250 第156名', exact: true });
          await expect(ranking).toBeVisible();
          expect((await ranking.boundingBox()).height).toBeGreaterThanOrEqual(spacing.controlMin);
          await expect(badge.getByText('豆瓣 Top250', { exact: true })).toBeVisible();
          const card = await page.locator('.library-card').filter({ has: page.getByRole('button', { name: '编辑记录', exact: true }) }).first().boundingBox();
          expect(boxes[0].width / card.width).toBeCloseTo(0.88, 2);
          const badgeBox = await badge.boundingBox();
          expect(badgeBox.height).toBe((await badge.locator('.shelf-rank').boundingBox()).height);
          expect(badgeBox.y).toBeGreaterThanOrEqual(boxes[0].y + boxes[0].height - 1);
          const columns = width >= 1200 ? 7 : width >= 768 ? 5 : width >= 640 ? 4 : 3;
          expect(boxes.filter((b) => b.y === boxes[0].y)).toHaveLength(columns);
        } else {
          const book = page.getByRole('button', { name: '编辑《' + state.movies[0].title + '》', exact: true });
          const card = page.locator('.shelf-book').filter({ has: book });
          const badge = card.locator('.shelf-badge');
          await expect(badge.getByText('No.34', { exact: true })).toBeVisible();
          await expect(badge.getByText('豆瓣 Top250', { exact: true })).toBeVisible();
          await expect(book).toHaveAccessibleDescription('豆瓣 Top250 第34名');
          await expect(page.locator('.shelf-badge')).toHaveCount(1);
          const coverBox = await book.boundingBox();
          const titleBox = await card.locator('.shelf-title').boundingBox();
          expect(titleBox.x).toBeGreaterThan(coverBox.x + coverBox.width);
          expect(boxes.filter(box => box.y === boxes[0].y)).toHaveLength(2);
        }
        expect(boxes.every((b) => b.x >= 0 && b.right <= width)).toBe(true);
        expect(Math.abs(boxes[0].height / boxes[0].width - 4 / 3)).toBeLessThan(
          0.03,
        );
        await page.screenshot({ path: info.outputPath('library.png') });
        const searchButton = page.getByRole('button', { name: '展开搜索', exact: true });
        const search = await searchButton.boundingBox();
        const filter = page.getByRole('button', { name: kind === 'movie' ? '筛选观影' : '筛选阅读记录', exact: true });
        const header = page.locator('.page-navigation');
        for (const button of [
          header.getByRole('button', { name: '返回', exact: true }),
          header.getByRole('button', { name: '豆瓣导入', exact: true }),
          filter,
          searchButton,
        ]) await expectNavigationIcon(button, palette[theme].navigationIconColor);
        const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
        await expect(filter).toHaveAttribute('aria-expanded', 'false');
        await expect(sheet).toBeHidden();
        await expect(page.getByText('共 9 条', { exact: true })).toBeHidden();
        const filterBox = await filter.boundingBox();
        expect(filterBox.width).toBeGreaterThanOrEqual(44);
        expect(filterBox.height).toBeGreaterThanOrEqual(44);
        expect(search.x + search.width).toBeLessThanOrEqual(filterBox.x);
        expect(filterBox.y + filterBox.height / 2).toBeCloseTo(search.y + search.height / 2, 0);
        expect(filterBox.x + filterBox.width).toBeLessThanOrEqual(width);
        if (kind === 'movie') {
          const importBox = await page.getByRole('button', { name: '豆瓣导入', exact: true }).boundingBox();
          expect(importBox.x + importBox.width).toBeLessThanOrEqual(search.x);
          expect(importBox.y + importBox.height / 2).toBeCloseTo(search.y + search.height / 2, 0);
        }
        await filter.click();
        await expect(filter).toHaveAttribute('aria-expanded', 'true');
        await expect(sheet.getByRole('button', { name: '豆瓣 Top250', exact: true })).toBeVisible();
        if (kind === 'movie') {
          await expect(sheet.getByRole('button', { name: '电影', exact: true })).toBeVisible();
          await expect(sheet.getByRole('group', { name: '观影状态', exact: true })).toHaveCount(0);
          await expect(sheet.getByText('共 9 条', { exact: true })).toBeVisible();
        } else {
          await expect(sheet.getByRole('group', { name: '类型', exact: true })).toHaveCount(0);
          await expect(sheet.getByRole('group', { name: '阅读状态', exact: true })).toHaveCount(0);
        }
        const sheetBox = await stableBox(sheet);
        expect(sheetBox.y + sheetBox.height).toBeCloseTo(900, 0);
        expect(sheetBox.width).toBeLessThanOrEqual(Math.min(width, 480));
        await page.screenshot({ path: info.outputPath('library-filters.png') });
        await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
        await expect(sheet).toBeHidden();
        await page
          .getByRole('button', { name: kind === 'movie' ? '编辑记录' : '编辑《' + state.movies[0].title + '》', exact: true })
          .first()
          .click();
        const editor = page.getByRole('region', { name: kind === 'read' ? '编辑阅读记录' : '编辑观影', exact: true });
        await expect(editor).toBeVisible();
        await expect(editor.locator('.navigation-title')).toHaveCount(0);
        if (kind === 'read') await expect(page).toHaveURL(/read-edit\?id=/);
        await expect(editor.locator(`[aria-label="${kind === 'read' ? '书名' : '片名'}"] input`)).toHaveValue(
          state.movies[0].title,
        );
        await page.getByRole('button', { name: '取消', exact: true }).click();
        await page
          .getByRole('button', {
            name: kind === 'movie' ? '新增观影' : '新增阅读记录',
            exact: true,
          })
          .click();
        const createEditor = page.getByRole('region', { name: kind === 'read' ? '新增阅读记录' : '新增观影', exact: true });
        await expect(createEditor).toBeVisible();
        await expect(createEditor.locator('.navigation-title')).toHaveText('新增');
        await expect(page).toHaveURL(kind === 'read' ? /read-edit$/ : /movie-edit$/);
        await createEditor.getByRole('button', { name: '取消', exact: true }).click();
        await expect(createEditor).toHaveCount(0);
        expect(errors).toEqual([]);
      });
    }
for (const kind of ['movie', 'read'])
  test(`编辑恢复、删除和筛选 ${kind}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const state = await library(page, kind);
    const editor = page.getByRole('region', { name: kind === 'read' ? '编辑阅读记录' : '编辑观影', exact: true });
    await page
      .getByRole('button', { name: kind === 'movie' ? '编辑记录' : '编辑《' + state.movies[0].title + '》', exact: true })
      .first()
      .click();
    await editor.locator(`[aria-label="${kind === 'read' ? '书名' : '片名'}"] input`).fill('模拟修改');
    state.fail = true;
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('模拟保存失败', { exact: true })).toBeVisible();
    state.fail = false;
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(state.writes.at(-1).body).not.toHaveProperty('fileId');
    expect(state.movies[0].fileId).toBe(coverKey(0));
    expect(state.writes.at(-1).body).not.toHaveProperty('doubanSubjectId');
    expect(state.movies[0].doubanSubjectId).toBe('9223372036854775806');
    expect(state.writes.at(-1).body.id).toBe(id);
    await page
      .getByRole('button', { name: kind === 'movie' ? '编辑记录' : '编辑《' + state.movies[0].title + '》', exact: true })
      .first()
      .click();
    await page.getByRole('button', { name: '删除记录', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: '删除记录', exact: true });
    await expect(confirm).toContainText('确定删除“模拟修改”？');
    state.fail = true;
    await confirm.getByRole('button', { name: '确定', exact: true }).click();
    await expect(confirm).toContainText('模拟保存失败');
    state.fail = false;
    await confirm.getByRole('button', { name: '确定', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole('button', { name: kind === 'movie' ? '编辑记录' : /^编辑《/ })).toHaveCount(8);
    expect(state.writes.at(-1).method).toBe('DELETE');
    const base = kind === 'movie' ? '/movie/page' : '/read-record/page';
    await page.getByRole('button', { name: '展开搜索', exact: true }).click();
    await expectNavigationIcon(page.getByRole('button', { name: '提交搜索', exact: true }), palette.light.navigationIconColor);
    const searchInput = page.locator(kind === 'movie' ? '[aria-label="搜索观影"] input' : '[aria-label="搜索阅读记录"] input');
    await searchInput.fill('模拟搜索');
    const search = page.waitForRequest(
      (r) =>
        r.url().includes(base) &&
        new URL(r.url()).searchParams.get('pageSize') !== '1' &&
        new URL(r.url()).searchParams.get('title') === '模拟搜索',
    );
    await searchInput.press('Enter');
    await search;
    await waitForMotion(page);
    const filter = page.getByRole('button', { name: kind === 'movie' ? '筛选观影' : '筛选阅读记录', exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const ranking = sheet.getByRole('button', { name: '豆瓣 Top250', exact: true });
    const type = sheet.getByRole('button', { name: '电影', exact: true });
    const choice = kind === 'movie' ? type : ranking;
    const apply = sheet.getByRole('button', { name: '确定', exact: true });
    await filter.click();
    await expect(sheet.getByRole('button', { name: '不限', exact: true })).toHaveCount(0);
    await expect(sheet.getByRole('button', { pressed: true })).toHaveCount(0);
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'false');
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
    await expect(filter).toHaveAttribute('aria-expanded', 'false');
    await expect(filter).not.toHaveAttribute('aria-description', '已启用筛选');

    await filter.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'false');
    if (kind === 'movie') await type.click();
    await ranking.click();
    await page.screenshot({ path: info.outputPath('library-filter-selected.png') });
    const [filtered] = await Promise.all([
      page.waitForResponse(response => {
        const { pathname, searchParams } = new URL(response.url());
        return pathname.endsWith(base) && searchParams.get('statuses') === 'in_progress' && searchParams.get('rankingListId') === '12';
      }),
      apply.click(),
    ]);
    const query = new URL(filtered.url()).searchParams;
    expect(query.get('page')).toBe('1');
    expect(query.get('title')).toBe('模拟搜索');
    expect(query.get('type')).toBe(kind === 'movie' ? '1' : null);
    expect(query.get('pageSize')).toBe(kind === 'movie' ? '30' : '11');
    expect(query.getAll('statuses')).toEqual(['in_progress']);
    expect(query.get('rankingListId')).toBe('12');
    await expect(page.locator('[role="dialog"][aria-label="筛选"]')).toHaveCount(0);
    await expect(filter).toHaveAttribute('aria-description', '已启用筛选');
    await expectNavigationIcon(filter, palette.light.tabSelectedColor);
    await page.screenshot({ path: info.outputPath('library-filter-active.png') });

    await filter.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: '重置', exact: true }).click();
    await expect(sheet.getByRole('button', { pressed: true })).toHaveCount(0);
    const [cleared] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname.endsWith(base) && new URL(response.url()).searchParams.get('pageSize') !== '1'),
      apply.click(),
    ]);
    const clearedQuery = new URL(cleared.url()).searchParams;
    expect(clearedQuery.get('title')).toBe('模拟搜索');
    expect(clearedQuery.has('type')).toBe(false);
    expect(clearedQuery.getAll('statuses')).toHaveLength(1);
    const readSize = clearedQuery.get('statuses') === 'in_progress' ? '11' : '7';
    expect(clearedQuery.get('pageSize')).toBe(kind === 'read' ? readSize : '30');
    expect(clearedQuery.has('rankingListId')).toBe(false);
    await expect(sheet).toBeHidden();
    await expect(filter).not.toHaveAttribute('aria-description', '已启用筛选');
    await expectNavigationIcon(filter, palette.light.navigationIconColor);
  });
test('封面失败可局部重试，不误打开编辑', async ({ page, waitForGetFailure }) => {
  const state = await library(page, 'movie');
  state.coverFail = true;
  await page.reload();
  await waitForGetFailure(page.getByRole('button', { name: '重试封面' }).nth(5));
  await expect(page.getByRole('button', { name: '重试封面' })).toHaveCount(6);
  state.coverFail = false;
  await page.getByRole('button', { name: '重试封面' }).first().click();
  await expect(page.getByRole('button', { name: '重试封面' })).toHaveCount(5);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`观影骨架按状态数量显示 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'movie-skeleton-fixture'));
    const totals = { in_progress: 3, not_started: 1, on_hold: 0, completed: 660 };
    const attempts = {};
    function gate() {
      let release;
      const promise = new Promise(resolve => { release = resolve; });
      return { promise, release };
    }
    const lists = {
      in_progress: [gate()], not_started: [gate(), gate()], on_hold: [gate()], completed: [gate()],
    };
    const ok = data => ({ json: { code: 0, message: null, data } });
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['admin'] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/creative-works/rankings': ok([]),
      'GET /api/movie/page': async request => {
        const query = new URL(request.url()).searchParams;
        const status = query.get('statuses');
        const size = Number(query.get('pageSize'));
        const number = Number(query.get('page'));
        expect(Object.hasOwn(totals, status)).toBe(true);
        if (size === 30 && number === 1) {
          const attempt = attempts[status] ?? 0;
          attempts[status] = attempt + 1;
          await lists[status][attempt]?.promise;
          if (status === 'not_started' && attempt === 0) {
            return { json: { code: 1, message: '模拟观影列表失败', data: null } };
          }
        }
        const total = totals[status];
        const offset = (number - 1) * size;
        const items = Array.from({ length: Math.max(0, Math.min(size, total - offset)) }, (_, index) => ({
          id: String(offset + index + 1), status, type: 1,
          title: `模拟影片 ${offset + index + 1}：用于检查长标题在海报中的显示效果`,
        }));
        return ok({ items, total });
      },
    });
    try {
      await page.goto('/#/pages/records/library?kind=movie');
      const tabs = page.getByRole('group', { name: '观影状态', exact: true });
      const pager = page.locator('.category-pager');
      const active = pager.locator('.category-pager-active');
      const loading = active.getByRole('status', { name: '正在加载观影记录', exact: true });
      const placeholders = loading.locator('.library-poster');
      const cards = active.getByRole('button', { name: '编辑记录', exact: true });
      const empty = active.getByText('暂无记录', { exact: true });
      await expect(tabs.getByRole('button', { name: '进行中', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(placeholders).toHaveCount(9);
      lists.in_progress[0].release();
      await expect(cards).toHaveCount(3);
      // 等进场遮罩撤下再操作，避免浏览器在过渡期间为点击目标滚动外层容器。
      await waitForMotion(page);
      const initialTabs = await stableBox(tabs);
      expect(initialTabs.x).toBeCloseTo(spacing.page - spacing.inline + Math.max(0, (width - spacing.contentMax) / 2), 0);

      await tabs.getByRole('button', { name: '已暂停，0 条', exact: true }).click();
      await expect(loading).toBeInViewport();
      await expect(placeholders).toHaveCount(0);
      await expect(empty).toBeHidden();
      const emptyLoading = await stableBox(active.locator('.page-state'));
      lists.on_hold[0].release();
      await expect(empty).toBeInViewport();
      const emptyLoaded = await stableBox(active.locator('.page-state'));
      expect(emptyLoaded.height).toBeCloseTo(emptyLoading.height, 0);

      await tabs.getByRole('button', { name: '未开始，1 条', exact: true }).click();
      await expect(placeholders).toHaveCount(1);
      lists.not_started[0].release();
      await expect(active.getByRole('alert')).toContainText('模拟观影列表失败');
      // 等待当前页对齐，避免点击动画中的按钮让浏览器横向滚动遮罩。
      await expect.poll(async () => {
        const frame = await pager.boundingBox();
        const pane = await active.boundingBox();
        return pane.x - frame.x;
      }).toBeCloseTo(0, 0);
      await active.getByRole('button', { name: '重试', exact: true }).click();
      await expect(placeholders).toHaveCount(1);
      const loadingPoster = await stableBox(placeholders.first());
      lists.not_started[1].release();
      await expect(cards).toHaveCount(1);
      const loadedPoster = await stableBox(cards.first());
      expect(loadedPoster.y).toBeCloseTo(loadingPoster.y, 0);
      expect(loadedPoster.height).toBeCloseTo(loadingPoster.height, 0);

      const completed = tabs.getByRole('button', { name: '已完成，660 条', exact: true });
      await completed.click();
      await expect(completed.locator('.category-tab-count')).toHaveText('660');
      await waitForMotion(page);
      const [target, lens, loadedTabs] = await Promise.all([
        stableBox(completed), stableBox(tabs.locator('.category-glass-lens')), stableBox(tabs),
      ]);
      expect(loadedTabs.width).toBeCloseTo(initialTabs.width, 0);
      expect(loadedTabs.x).toBeCloseTo(initialTabs.x, 0);
      expect(loadedTabs.y).toBeCloseTo(initialTabs.y, 0);
      expect(lens.x).toBeCloseTo(target.x + spacing.detail, 0);
      expect(lens.width).toBeCloseTo(target.width - 2 * spacing.detail, 0);
      await expect(placeholders).toHaveCount(30);
      await expect.poll(async () => (await placeholders.first().boundingBox()).x).toBeCloseTo(loadedPoster.x, 0);
      await page.screenshot({ path: info.outputPath('movie-loading.png') });
      lists.completed[0].release();
      await expect(cards).toHaveCount(30);
      await expect(loading).toBeHidden();
      await expect(cards.first()).toBeInViewport();
      await page.screenshot({ path: info.outputPath('movie-loaded.png') });
    } finally {
      Object.values(lists).flat().forEach(pending => pending.release());
    }
  });
}

test('观影状态各自分页，失败后在原状态重试', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'movie-status-fixture'));
  const groups = { not_started: 1, in_progress: 32, on_hold: 0, completed: 2 };
  const requests = [];
  let failNext = true;
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/creative-works/rankings': ok([]),
    'GET /api/movie/page': request => {
      const query = new URL(request.url()).searchParams;
      const status = query.get('statuses');
      const number = Number(query.get('page'));
      const size = Number(query.get('pageSize'));
      expect(Object.hasOwn(groups, status)).toBe(true);
      expect(query.getAll('statuses')).toEqual([status]);
      expect([1, 30]).toContain(size);
      if (size === 30) requests.push([status, number]);
      if (status === 'in_progress' && number === 2 && failNext) {
        failNext = false;
        return { json: { code: 1, message: '模拟观影分页失败', data: null } };
      }
      const total = groups[status];
      const offset = (number - 1) * size;
      const items = Array.from({ length: Math.min(size, total - offset) }, (_, index) => ({
        id: String(offset + index + 1), title: `模拟影片 ${status} ${offset + index + 1}`, type: 1, status,
      }));
      return ok({ items, total });
    },
  });
  await page.goto('/#/pages/records/library?kind=movie');
  const tabs = page.getByRole('group', { name: '观影状态', exact: true });
  const cards = page.getByRole('button', { name: '编辑记录', exact: true });
  const retry = page.getByRole('button', { name: '重试加载', exact: true });
  await expect(tabs.getByRole('button')).toHaveText([/进行中\s*32/, /已完成\s*2/, /未开始\s*1/, /已暂停\s*0/]);
  await expect(cards).toHaveCount(30);
  await waitForMotion(page);
  await page.mouse.move(190, 460);
  await page.mouse.wheel(0, 100_000);
  await expect(page.getByRole('alert')).toContainText('模拟观影分页失败');
  await expect(cards).toHaveCount(30);
  await retry.click();
  await expect(cards).toHaveCount(32);
  await expect(retry).toBeHidden();
  const completed = tabs.getByRole('button', { name: '已完成，2 条', exact: true });
  const notStarted = tabs.getByRole('button', { name: '未开始，1 条', exact: true });
  const lens = tabs.locator('.category-glass-lens');
  const [before, destination] = await Promise.all([stableBox(lens), stableBox(completed)]);
  const destinationX = destination.x + spacing.detail;
  const viewport = await stableBox(page.locator('.category-pager'));
  const firstDragX = Math.round(viewport.x + viewport.width * 0.7);
  const dragY = Math.round(viewport.y + 80);
  await page.mouse.move(firstDragX, dragY);
  await page.mouse.down();
  await page.mouse.move(firstDragX - viewport.width / 3, dragY, { steps: 6 });
  try {
    const during = await stableBox(lens);
    expect(during.x).toBeCloseTo(before.x + (destinationX - before.x) / 3, 0);
    await expectStatusText(tabs, 'light');
    await tabs.screenshot({ path: info.outputPath('movie-status-dragging.png') });
    await expect(completed).toHaveAttribute('aria-pressed', 'false');
    await page.mouse.move(firstDragX, dragY, { steps: 6 });
  } finally {
    await page.mouse.up();
  }
  await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(before.x, 0);
  await waitForMotion(page);
  await page.mouse.move(190, 460);
  for (let step = 0; step < 4; step++) await page.mouse.wheel(65, 0);
  await page.waitForFunction(() => {
    const surface = document.querySelector('.category-glass-overlay');
    const animations = surface?.getAnimations({ subtree: true });
    if (!animations?.some(item => item.effect.target.matches('.category-glass-lens') && item.transitionProperty === 'transform')) return false;
    animations.forEach(animation => { animation.pause(); animation.currentTime = 90; });
    return true;
  });
  try {
    const moving = await stableBox(lens);
    expect(moving.x).toBeGreaterThan(before.x);
    expect(moving.x).toBeLessThan(destinationX);
    await expectStatusText(tabs, 'light');
  } finally {
    await tabs.locator('.category-glass-overlay').evaluate(surface => surface.getAnimations({ subtree: true }).forEach(animation => animation.play()));
  }
  await expect(completed).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toHaveAttribute('aria-description', '模拟影片 completed 1');
  await waitForMotion(page);
  const touch = await page.context().newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const tabBar = await stableBox(tabs);
  const y = Math.round(tabBar.y + tabBar.height / 2);
  const start = Math.round(tabBar.x + tabBar.width * 0.65);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] });
  for (let step = 1; step <= 8; step++) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start - step * 18, y }] });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await touch.detach();
  await expect(notStarted).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute('aria-description', '模拟影片 not_started 1');
  await waitForMotion(page);
  await page.mouse.move(start - 120, y);
  await page.mouse.down();
  await page.mouse.move(start, y, { steps: 8 });
  await page.mouse.up();
  await expect(completed).toHaveAttribute('aria-pressed', 'true');
  await waitForMotion(page);
  const contentTouch = await page.context().newCDPSession(page);
  await contentTouch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const touchX = Math.round(viewport.x + viewport.width * 0.2);
  await contentTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchX, y: dragY }] });
  try {
    for (let step = 1; step <= 10; step++) {
      await contentTouch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchX + step * 22, y: dragY }] });
      if (step === 5) {
        const during = await stableBox(lens);
        expect(during.x).toBeLessThan(destinationX);
        expect(during.x).toBeGreaterThan(before.x);
        await expectStatusText(tabs, 'light');
        await expect(completed).toHaveAttribute('aria-pressed', 'true');
      }
    }
  } finally {
    await contentTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await contentTouch.detach();
  }
  await expect(tabs.getByRole('button', { name: '进行中，32 条', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(32);
  await expect(cards.last()).toBeInViewport();
  await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(before.x, 0);
  const paused = tabs.getByRole('button', { name: '已暂停，0 条', exact: true });
  await paused.click();
  await expect(paused).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('暂无记录', { exact: true })).toBeInViewport();
  await expect(cards).toHaveCount(0);
  expect(requests).toEqual([['in_progress', 1], ['in_progress', 2], ['in_progress', 2], ['completed', 1], ['not_started', 1], ['on_hold', 1]]);
});
