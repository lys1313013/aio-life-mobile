const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { setup } = require('./qa-platform-fixtures');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');

async function scrollTopOfCard(card) {
  return card.evaluate(element => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent.scrollTop;
    }
    throw new Error('记录卡片缺少可滚动的祖先容器');
  });
}

for (const width of [390, 768, 1280]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`导航在内容滚动时固定 ${width} ${colorScheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      await setup(page, true);
      const rows = Array.from({ length: 30 }, (_, i) => ({
        id: String(i + 1), userId: '0', title: `模拟目标 ${i + 1}`, type: 1,
        status: 'in_progress', currentValue: 2, targetValue: 10,
        description: '用于验证长列表滚动时导航位置的模拟内容。',
        dictType: 'device_type', dictLabel: `模拟字典 ${i + 1}`,
        sortOrder: i, isReadonly: 0,
      }));
      await page.route('**/api/goals?*', route => route.fulfill({ json: { code: 0, message: null, data: rows } }));
      await page.route('**/api/userDictData/admin/query?*', route => route.fulfill({ json: { code: 0, message: null, data: { items: rows.map(row => ({ ...row, isEnabled: 1 })), total: rows.length } } }));
      // 分别覆盖 MobilePage 的 header 插槽和页面独立导航。
      for (const [route, card] of [
        ['/pages/tasks/goals', '.record-card'],
        ['/pages/admin/index?kind=user-dict&dictType=device_type', '.user-dict-row'],
      ]) {
        await page.goto('/#' + route);
        await expect(page.locator(card)).toHaveCount(30);
        const header = page.locator('.page-navigation');
        await waitForMotion(page);
        const first = page.locator(card).first();
        // hover 等待内容实际可接收指针，避免将滚轮发送到转场快照或固定坐标处的其他区域。
        await first.hover();
        const before = await stableBox(header);
        const firstCard = await stableBox(first);
        expect(before.y).toBe(0);
        expect(firstCard.y).toBeGreaterThanOrEqual(before.height);
        const button = await stableBox(page.getByRole('button', { name: '返回', exact: true }));
        expect(button.x).toBeCloseTo(firstCard.x, 0);
        const scrollTop = await scrollTopOfCard(first);
        await page.mouse.wheel(0, 600);
        // 通过 IntersectionObserver 等待浏览器提交滚动帧，再核对容器和卡片位移。
        await expect(first).not.toBeInViewport();
        await expect.poll(() => scrollTopOfCard(first)).toBeGreaterThan(scrollTop + 100);
        await expect.poll(() => first.evaluate(element => element.getBoundingClientRect().y)).toBeLessThan(firstCard.y - 100);
        expect(await stableBox(header)).toEqual(before);
        await expect(page.getByRole('button', { name: '返回', exact: true })).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`${route.includes('admin') ? 'admin' : 'goals'}.png`) });
        if (route.includes('goals')) {
          const position = await scrollTopOfCard(first);
          await header.getByRole('button', { name: '展开搜索' }).click();
          await expect(header.getByRole('searchbox', { name: '搜索目标' })).toBeFocused();
          await waitForMotion(page);
          const expanded = await stableBox(header);
          expect(expanded.y).toBe(before.y);
          expect(expanded.height - before.height).toBe(spacing.controlMin + spacing.inline);
          expect(await scrollTopOfCard(first)).toBe(position);
          await header.getByRole('button', { name: '收起搜索' }).click();
          await waitForMotion(page);
          expect(await stableBox(header)).toEqual(before);
          expect(await scrollTopOfCard(first)).toBe(position);
        }
      }
    });
  }
}

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`支出导航在刷新和滚动时保持可操作，背景渐隐不挡正文 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture-header'));
    const ok = data => ({ json: { code: 0, message: null, data } });
    const year = new Date().getFullYear();
    const types = ['餐饮美食', '交通出行', '文体活动', '日用百货'].map((dictLabel, i) => ({ id: String(i + 1), dictLabel }));
    const items = [430, 640, 480, 870, 920, 620, 550, 740, 360, 680, 890, 620].map((bookkeepingAmount, i) => ({
      id: String(i + 1), expenseDate: `${year}-${String(12 - i).padStart(2, '0')}-01`, expenseTime: '12:00:00',
      expenseTypeId: types[i % types.length].id, payTypeId: '82', bookkeepingAmount, remark: '模拟账单',
    }));
    const refresh = Promise.withResolvers();
    let queries = 0;
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/userDictType/getByDictType': request => ok({
        dictDetailList: new URL(request.url()).searchParams.get('dictType') === 'pay_type'
          ? [{ id: '82', dictLabel: '模拟支付' }] : types,
      }),
      'GET /api/expense/statisticsByMonth': ok(items.map((row, index) => ({
        year, month: 12 - index, detail: [{
          typeId: row.expenseTypeId, typeName: types[index % types.length].dictLabel, bookkeepingAmount: row.bookkeepingAmount,
        }],
      }))),
      'GET /api/expense/query': async () => {
        if (++queries === 2) await refresh.promise;
        return ok({ items, total: items.length, totalAmount: '7800.00' });
      },
    });
    try {
      await page.goto('/#/pages/finance/expense');
      await expect(page.locator('.expense-row')).toHaveCount(items.length);
      await expect(page.locator('.summary-total .metric-number')).toHaveText('7,800.00');
      await expect(page.locator('.distribution-total')).toHaveText('7800.00');
      const header = page.locator('.page-navigation');
      const backdrop = header.locator('.navigation-backdrop');
      const summary = page.locator('.ledger-summary-cards');
      await waitForMotion(page);
      const before = await stableBox(header);
      const first = await stableBox(summary);
      expect(before.y).toBe(0);
      expect((await stableBox(page.locator('.mobile-page-scroll'))).y).toBe(before.height);
      expect(first.y).toBe(before.height + spacing.page);
      await expect(backdrop).toHaveCSS('opacity', '0');
      await expect(backdrop).toHaveCSS('pointer-events', 'none');
      await expect(backdrop).toHaveCSS('mask-image', /linear-gradient/);
      await expect(backdrop).toHaveCSS('backdrop-filter', /blur/);
      const glass = await stableBox(backdrop);
      expect(glass.y + glass.height).toBe(first.y);
      await page.screenshot({ path: info.outputPath('expense-top.png') });
      await pullDown(page, '.mobile-page-scroll');
      await expect.poll(() => queries).toBe(2);
      await expect.poll(async () => (await summary.boundingBox()).y).toBeGreaterThan(first.y);
      expect(await stableBox(header)).toEqual(before);
      await expect(backdrop).toHaveCSS('opacity', '0');
      await page.screenshot({ path: info.outputPath('expense-refresh.png') });
      refresh.resolve();
      await expect.poll(async () => (await summary.boundingBox()).y).toBe(first.y);
      await summary.hover();
      await page.mouse.wheel(0, 56);
      await expect.poll(async () => (await summary.boundingBox()).y).toBeLessThan(before.height);
      await expect(backdrop).toHaveCSS('opacity', '1');
      expect(await stableBox(header)).toEqual(before);
      await page.screenshot({ path: info.outputPath('expense-scroll.png') });
      await expect(header.getByRole('button', { name: '导入账单' })).toBeInViewport({ ratio: 1 });
      const position = await scrollTopOfCard(summary);
      await header.getByRole('button', { name: '筛选支出' }).click();
      const filter = page.getByRole('dialog', { name: '筛选', exact: true });
      await filter.getByRole('button', { name: '关闭筛选' }).click();
      await expect(filter).toHaveCount(0);
      expect(await stableBox(header)).toEqual(before);
      expect(await scrollTopOfCard(summary)).toBe(position);
      await page.mouse.move(width / 2, first.y + first.height);
      await page.mouse.wheel(0, -position);
      await expect(backdrop).toHaveCSS('opacity', '0');
      expect(await stableBox(summary)).toEqual(first);
    } finally {
      refresh.resolve();
    }
  });
}
