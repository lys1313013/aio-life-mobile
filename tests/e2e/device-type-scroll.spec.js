const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const { stableBox, expectSwipeEdges } = require('./support/geometry');
const { setup } = require('./qa-domains-fixtures');
const { deviceStatistics } = require('./support/device-statistics');
const spacing = require('../../src/styles/spacing.json');

const labels = ['手机', '电脑', '平板电脑', '手表', '显示器', '鼠标', '键盘', '耳机', '其他'];

for (const width of [390, 768, 1440]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`设备类型横滑和筛选 ${width} ${colorScheme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await setup(page);
      await page.route('**/api/userDictType/getByDictType?*', route => route.fulfill({
        json: { code: 0, data: { dictDetailList: [...labels, '相机'].map((dictLabel, index) => ({ id: String(index + 1), dictLabel })) } },
      }));
      let requests = 0;
      let release;
      const pending = new Promise(resolve => { release = resolve; });
      const items = labels.map((label, index) => ({ id: String(index + 1), type: String(index + 1), name: `模拟${label}`, purchasePrice: 100, status: '1' }));
      await page.route('**/api/device/query?*', async route => {
        requests++;
        await pending;
        return route.fulfill({ json: { code: 0, data: {
          items, total: items.length,
        } } });
      });
      await page.route('**/api/device/statistics*', route => route.fulfill({
        json: { code: 0, message: null, data: deviceStatistics(items) },
      }));
      const activePage = page.locator('.device-page-active');
      const types = page.getByRole('group', { name: '设备类型筛选', exact: true });
      const lens = types.locator('.category-glass-overlay .category-glass-lens');
      const scroll = page.locator('.pager-tabs .horizontal-native .uni-scroll-view[style]');
      const metrics = activePage.locator('.metrics');
      const statuses = activePage.locator('.status-summary');
      const statusOffset = () => statuses.evaluate(element => {
        const top = element.getBoundingClientRect().top;
        return top - element.previousElementSibling.getBoundingClientRect().top;
      });
      let initialMetrics, initialStatusOffset;
      try {
        await page.goto('/#/pages/goods/devices');
        const skeleton = activePage.getByRole('status', { name: '正在加载资产数量', exact: true });
        await expect(skeleton).toHaveClass(/\bmetric-skeleton\b/);
        const shimmer = skeleton.locator('.metric-shimmer');
        const translation = () => shimmer.evaluate(element => getComputedStyle(element).transform);
        const start = await translation();
        await expect.poll(translation).not.toBe(start);
        initialMetrics = await stableBox(metrics);
        initialStatusOffset = await statusOffset();
        await metrics.screenshot({ path: info.outputPath('device-metrics-loading.png') });
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await expect(shimmer).toHaveCSS('animation-name', 'none');
        await page.emulateMedia({ colorScheme, reducedMotion: 'no-preference' });
      } finally { release(); }
      await expect(activePage.getByText('模拟手机', { exact: true })).toBeVisible();
      const loadedMetrics = await stableBox(metrics);
      const inset = spacing.page + Math.max(0, (width - spacing.contentMax) / 2);
      expect(loadedMetrics.x).toBeCloseTo(inset, 0);
      expect(loadedMetrics.x + loadedMetrics.width).toBeCloseTo(width - inset, 0);
      expect(Math.abs(loadedMetrics.height - initialMetrics.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(await statusOffset() - initialStatusOffset)).toBeLessThanOrEqual(1);
      await metrics.screenshot({ path: info.outputPath('device-metrics-loaded.png') });
      await expect(page.locator('.device-page-active .goods-card')).toHaveCount(labels.length);
      await expect(page.getByRole('button', { name: '相机', exact: true })).toHaveCount(0);
      await waitForMotion(page);
      await expect(page.locator('.pager-tabs .category-glass-frame')).toHaveCount(0);
      const initialLens = await stableBox(lens);
      expect(initialLens.height).toBe(spacing.compactRowMin - spacing.detail);
      expect(initialLens.x).toBeCloseTo(loadedMetrics.x + spacing.detail, 0);
      const pager = page.locator('.device-pager');
      const pagerBox = await pager.boundingBox();
      expect(pagerBox.height).toBeGreaterThan(400);
      // 普通鼠标从设备标题按住拖动，不能选中文字或在松手时打开编辑。
      const title = await page.locator('.device-page-active .goods-heading').nth(width < 700 ? 1 : width < 1000 ? 2 : 3).boundingBox();
      await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
      await page.mouse.down();
      await page.mouse.move(pagerBox.x + 10, title.y + title.height / 2, { steps: 12 });
      expect((await page.locator('.device-page-content').nth(0).boundingBox()).x).toBeLessThan(pagerBox.x);
      await page.mouse.up();
      await expect(page.getByRole('button', { name: '手机', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button', { name: '全部', exact: true }).click();
      await expect.poll(async () => Math.abs((await page.locator('.device-page-content').nth(0).boundingBox()).x - pagerBox.x)).toBeLessThan(1);
      if (width === 390) {
        const tabBox = await stableBox(scroll);
        await page.mouse.move(tabBox.x + tabBox.width - 20, tabBox.y + tabBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(tabBox.x + 20, tabBox.y + tabBox.height / 2, { steps: 12 });
        await page.mouse.up();
        await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(100);
        await expect(page.getByRole('button', { name: '全部', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await page.mouse.move(tabBox.x + 20, tabBox.y + tabBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(tabBox.x + tabBox.width - 20, tabBox.y + tabBox.height / 2, { steps: 12 });
        await page.mouse.up();
        await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBe(0);
      }
      const touch = await page.context().newCDPSession(page);
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      const x = pagerBox.x + pagerBox.width * 0.8;
      const y = pagerBox.y + 70;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 8; step++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - pagerBox.width * 0.5 * step / 8, y }] });
      }
      // 手指未松开时必须看到两个真实页面同时移动，而不是松手后换列表。
      const panes = page.locator('.device-page-content');
      await expect.poll(async () => (await panes.nth(1).boundingBox()).x).toBeLessThan(pagerBox.x + pagerBox.width * 0.8);
      const first = await stableBox(panes.nth(0));
      expect(first.x).toBeLessThan(pagerBox.x);
      const progress = (pagerBox.x - first.x) / pagerBox.width;
      const next = await types.getByRole('button', { name: '手机', exact: true }).boundingBox();
      await expect.poll(async () => (await lens.boundingBox()).x)
        .toBeCloseTo(initialLens.x + (next.x + spacing.detail - initialLens.x) * progress, 0);
      const shot = await page.screenshot({ path: `test-results/device-page-drag-${width}-${colorScheme}.png` });
      // 三项共用统计区表面，按外层上内边距取样，避开横滑时经过屏幕边缘的指标文字。
      await expectSwipeEdges(metrics, shot, spacing.inline);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.getByRole('button', { name: '手机', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => Math.abs((await panes.nth(1).boundingBox()).x - pagerBox.x)).toBeLessThan(1);
      expect((await metrics.boundingBox()).x).toBeCloseTo(inset, 0);
      await expect(page.locator('.device-page-active .goods-card')).toHaveCount(1);
      await page.getByRole('button', { name: '全部', exact: true }).click();
      await expect.poll(async () => Math.abs((await panes.nth(0).boundingBox()).x - pagerBox.x)).toBeLessThan(1);
      // 首页向右越界有阻尼，松手回到原页，不能绕到最后一类。
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pagerBox.x + 30, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pagerBox.x + 150, y }] });
      await expect.poll(async () => (await panes.nth(0).boundingBox()).x).toBeGreaterThan(pagerBox.x);
      expect((await panes.nth(0).boundingBox()).x - pagerBox.x).toBeLessThan(120);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(async () => Math.abs((await panes.nth(0).boundingBox()).x - pagerBox.x)).toBeLessThan(1);
      await expect(page.getByRole('button', { name: '全部', exact: true })).toHaveAttribute('aria-pressed', 'true');
      // 纵向拖动仍滚动当前设备列表，不误切分类。
      const listScroll = page.locator('.device-pager .category-pager-scroll').nth(0).locator('.uni-scroll-view').last();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: pagerBox.y + 500 }] });
      for (let step = 1; step <= 8; step++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: pagerBox.y + 500 - step * 30 }] });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(() => listScroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      await expect(page.getByRole('button', { name: '全部', exact: true })).toHaveAttribute('aria-pressed', 'true');
      const box = await stableBox(scroll);
      const sizes = await scroll.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
      if (width === 390) {
        expect(sizes.scroll, '全部类型必须撑开内容宽度，形成真实滚动区域').toBeGreaterThan(sizes.width);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width - 20, y: box.y + box.height / 2 }] });
        for (let step = 1; step <= 8; step++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width - 20 - (box.width - 40) * step / 8, y: box.y + box.height / 2 }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      }
      const last = page.getByRole('button', { name: '其他', exact: true });
      // 点击前检查可见范围，避免 Playwright 自动滚动掩盖横滑失败。
      await expect.poll(async () => {
        const lastBox = await last.boundingBox();
        return lastBox.x >= box.x && lastBox.x + lastBox.width <= box.x + box.width + 1;
      }).toBe(true);
      const beforeSelection = await scroll.evaluate(el => el.scrollLeft);
      await last.click();
      await expect(page.locator('.device-page-active').getByText('模拟其他', { exact: true })).toBeVisible();
      await expect(page.locator('.device-page-active .goods-card')).toHaveCount(1);
      await expect(last).toHaveAttribute('aria-pressed', 'true');
      await expect(types.getByRole('button')).toHaveCount(labels.length + 1);
      await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo((await last.boundingBox()).x + spacing.detail, 0);
      expect(requests, '切换分类复用已加载设备，不重新请求或触发加载闪烁').toBe(1);
      expect(await scroll.evaluate(el => el.scrollLeft), '选中分类应保留横向滚动位置').toBeCloseTo(beforeSelection, 0);
      await page.screenshot({ path: `test-results/device-type-scroll-${width}-${colorScheme}.png` });
      if (width > spacing.contentMax) {
        // 在宽屏反向滑动时缩窄窗口，取消后不能残留相邻页或半透明卡片。
        await expect.poll(async () => (await metrics.boundingBox()).x).toBeCloseTo(inset, 0);
        const from = pagerBox.x + pagerBox.width * 0.25;
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + pagerBox.width / 3, y }] });
        await expect.poll(async () => (await metrics.boundingBox()).x).toBeGreaterThan(inset + pagerBox.width / 4);
        await page.setViewportSize({ width: 768, height: 900 });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        await expect.poll(async () => (await metrics.boundingBox()).x).toBeCloseTo(spacing.page, 0);
        await expect(last).toHaveAttribute('aria-pressed', 'true');
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(async () => (await metrics.boundingBox()).x).toBeCloseTo(inset, 0);
        await expect(pager.locator('.category-pager-frame:has(.device-page-active)')).toHaveCSS('opacity', '1');
        await expect(pager.locator('.uni-swiper-wrapper')).toHaveCSS('overflow-x', 'clip');
      }
    });
  }
}
