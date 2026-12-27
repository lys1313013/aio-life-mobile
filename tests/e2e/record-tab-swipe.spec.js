const { expectAnnouncementOnly } = require('./support/loading');
const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const spacing = require('../../src/styles/spacing.json');

function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
const ok = data => ({ json: { code: 0, message: null, data } });

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`视频分页与加载稳定 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'video-pager-fixture'));
    let pending = gate(), delayed = true, fail = false;
    const requests = [];
    const row = { id: '9223372036854775807', title: '模拟长标题课程：从设计原则到完整项目实践与复盘', status: 'in_progress', durationSeconds: 3600, watchedDurationSeconds: 1800, ownerName: '模拟讲师', coverState: 'NONE' };
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['admin'] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/b-video/getStatusCount': async () => { if (delayed) await pending.promise; return ok({ in_progress: 8, completed: 1, not_started: 1, on_hold: 0 }); },
      'GET /api/b-video/statistics': async () => { if (delayed) await pending.promise; return ok({ studiedSeconds: 1800, unstudiedSeconds: 1800 }); },
      'GET /api/b-video/query': async request => {
        const params = new URL(request.url()).searchParams;
        const status = params.get('status');
        expect(['not_started', 'in_progress', 'on_hold', 'completed']).toContain(status);
        requests.push(status);
        if (delayed) await pending.promise;
        if (fail) return { json: { code: 1, message: '模拟视频加载失败' } };
        const candidates = status === 'on_hold' ? [] : status === 'in_progress' ? Array.from({ length: 8 }, (_, index) => ({ ...row, id: String(index + 1) })) : [{ ...row, status }];
        const term = params.get('keyword') || '';
        const items = candidates.filter(item => [item.title, item.ownerName].some(value => value.includes(term)));
        return ok({ items, total: items.length });
      },
    });
    await page.goto('/#/pages/records/video');
    const active = page.locator('.video-page-active');
    const tabs = page.getByRole('group', { name: '视频状态', exact: true });
    const completed = tabs.getByRole('button', { name: '已完成', exact: true });
    const search = page.locator('[aria-label="搜索视频"] input');
    const searchButton = page.getByRole('button', { name: '展开搜索', exact: true });
    await expect(search).toBeHidden();
    const summary = page.locator('.video-summary');
    const pager = page.locator('.video-pager');
    await expect(active.locator('.video-skeleton-body')).toHaveCount(6);
    await waitForMotion(page);
    const initialCard = await active.locator('.video-card').first().boundingBox();
    await expectAnnouncementOnly(summary.getByRole('status', { name: '正在加载视频统计' }));
    const initialSummary = await summary.boundingBox();
    const initialPager = await pager.boundingBox();
    const lens = tabs.locator('.category-glass-lens');
    await expect(lens).toBeVisible();
    await expect(tabs.locator('.category-tab-count')).toHaveText(['—', '—', '—', '—']);
    await page.screenshot({ path: info.outputPath('loading.png') });
    delayed = false; pending.release();
    await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(8);
    await expect(summary).toHaveAttribute('aria-busy', 'false');
    await expect(tabs.getByRole('button')).toHaveCount(4);
    await expect(tabs.locator('.category-tab-count')).toHaveText(['1', '8', '0', '1']);
    await expect(tabs.getByRole('button', { name: '全部', exact: true })).toHaveCount(0);
    await expect(active.locator('.video-poster').getByText('进行中', { exact: true })).toHaveCount(0);
    await expect(active.locator('.video-duration')).toHaveCount(8);
    expect(Math.abs((await active.locator('.video-card').first().boundingBox()).height - initialCard.height)).toBeLessThanOrEqual(2);
    expect(Math.abs((await summary.boundingBox()).height - initialSummary.height)).toBeLessThanOrEqual(2);
    expect(Math.abs((await pager.boundingBox()).y - initialPager.y)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: info.outputPath('loaded.png') });
    const bounds = await pager.boundingBox();
    const start = await tabs.getByRole('button', { name: '进行中', exact: true }).boundingBox();
    const next = await tabs.getByRole('button', { name: '已暂停', exact: true }).boundingBox();
    // 普通鼠标从卡片区域拖动；半途必须同时看到旧页与相邻页。
    const x = bounds.x + bounds.width * 0.8, y = bounds.y + 90;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - bounds.width * 0.6, y, { steps: 10 });
    const panes = page.locator('.video-page-content');
    expect((await panes.nth(1).boundingBox()).x).toBeLessThan(bounds.x);
    expect((await panes.nth(2).boundingBox()).x).toBeLessThan(bounds.x + bounds.width);
    await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(start.x + spacing.detail + (next.x - start.x) * 0.6, 0);
    await page.screenshot({ path: info.outputPath('dragging.png') });
    await page.mouse.up();
    await expect(page.locator('.status-tab').nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(active.getByText('暂无记录', { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.locator('.status-tab').nth(1).click();
    await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(8);
    expect(requests.filter(value => value === 'in_progress')).toHaveLength(1);
    await expect.poll(async () => Math.abs((await panes.nth(1).boundingBox()).x - bounds.x)).toBeLessThan(1);
    // 触摸刷新保留卡片及统计，失败保留内容，再原位重试。
    const touch = await page.context().newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    pending = gate(); delayed = true; fail = true;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + step * 18 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(search).toBeHidden();
    await expect(searchButton).toBeVisible();
    await expectAnnouncementOnly(active.getByRole('status', { name: '正在更新内容' }));
    await expect(page.locator('.video-page .loading-spinner')).toHaveCount(0);
    await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(8);
    expect((await active.locator('.video-card').first().boundingBox()).height).toBeCloseTo(initialCard.height, 0);
    delayed = false; pending.release();
    await expect(active.getByRole('alert')).toBeVisible();
    fail = false;
    await active.getByRole('button', { name: '重试', exact: true }).click();
    await expect(active.getByRole('alert')).toHaveCount(0);
    await expect(active.getByRole('status', { name: '正在更新内容' })).toHaveCount(0);
    await expect(active.locator('.video-skeleton-body')).toHaveCount(0);
    const frames = pager.locator('.category-pager-frame');
    await expect(frames).toHaveCount(4);
    const scrollbars = () => pager.locator('.category-pager-scroll .uni-scroll-view-scrollbar-hidden')
      .evaluateAll(nodes => nodes.map(node => getComputedStyle(node).scrollbarWidth));
    await expect.poll(scrollbars).toEqual(['none', 'none', 'none']);
    await page.screenshot({ path: info.outputPath('refreshed.png') });
    // 搜索栏展开时统计卡还在移动，收起时输入框先卸载。两端都等布局稳定后再点，避免外层被自动滚动。
    async function dismissSearch() {
      await waitForMotion(page);
      await summary.getByText('学习总数', { exact: true }).click();
      await expect(search).toBeHidden();
      await waitForMotion(page);
      const restored = await pager.boundingBox();
      expect(restored.x).toBeCloseTo(bounds.x, 0);
      expect(restored.y).toBeCloseTo(bounds.y, 0);
    }
    await searchButton.click();
    await search.fill('无匹配的模拟关键词');
    await expect(active.getByText('暂无记录', { exact: true })).toBeVisible();
    await dismissSearch();
    await expect(active.getByText('暂无记录', { exact: true })).toBeVisible();
    await searchButton.click();
    await expect(search).toHaveValue('无匹配的模拟关键词');
    await search.fill('');
    await dismissSearch();
    await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(8);
    // 未访问状态首次失败可重试；切走不让旧状态覆盖当前页。
    fail = true;
    await page.locator('.status-tab').nth(0).click();
    await expect(active.getByRole('alert')).toBeVisible();
    fail = false;
    pending = gate(); delayed = true;
    try {
      // 当前页切换时滚动到重试入口，不能在 swiper 动画之外留下横向滚动偏移。
      const retry = active.getByRole('button', { name: '重试', exact: true });
      await retry.evaluate(button => button.scrollIntoView({ block: 'nearest', inline: 'center' }));
      await retry.click();
      await expect(active.locator('.video-skeleton-body')).toHaveCount(6);
      await expect.poll(async () => Math.abs((await panes.nth(0).boundingBox()).x - bounds.x)).toBeLessThan(1);
      await page.locator('.status-tab').nth(1).click();
      await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(8);
    } finally {
      delayed = false; pending.release();
    }
    await page.locator('.status-tab').nth(0).click();
    await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(1);
    await completed.click();
    await expect(completed).toHaveAttribute('aria-pressed', 'true');
    await expect(active.getByRole('button', { name: /^编辑视频/ })).toHaveCount(1);
    await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
    // 远端内容回收后仍以最后一个滑块对齐，同时检查末页及相邻页均隐藏滚动条。
    await expect.poll(scrollbars).toEqual(['none', 'none']);
    await expect(frames.nth(3).locator('.video-page-active')).toHaveCount(1);
    const beforeBoundary = requests.length;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 100, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
    expect(requests).toHaveLength(beforeBoundary);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bounds.x + 30, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bounds.x + 150, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
    await expect(completed).toHaveAttribute('aria-pressed', 'true');
    await touch.detach();

  });
}
