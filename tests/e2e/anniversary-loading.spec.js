const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const themes = require('../../src/theme.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const failed = { json: { code: 1, message: '模拟加载失败', data: null } };
const record = { id: '1', title: '毕业纪念日', targetDate: '2026-06-01', icon: '🎓', color: 'from-cyan-400 to-blue-500' };

for (const [width, columns] of [[390, 2], [768, 3], [1280, 4]]) for (const theme of ['light', 'dark']) {
  test(`纪念日首屏骨架与刷新 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'anniversary-fixture'));
    let response = Promise.withResolvers();
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/menu/all': ok([{ path: '/my-hub/anniversary', meta: { title: '纪念日', menuId: '1' } }]),
      'GET /api/anniversaryRecords': () => response.promise,
    });
    const loading = page.getByRole('status', { name: '正在加载纪念日' });
    const cards = page.locator('.event-card');
    const retry = page.getByRole('button', { name: '重试', exact: true });
    const layout = () => cards.evaluateAll(nodes => nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    }));
    try {
      await page.goto('/#/pages/records/anniversary');
      await expect(loading).toBeVisible();
      const rgb = themes[theme].surfaceColor.slice(1).match(/../g).map(part => parseInt(part, 16));
      await expect(cards.first()).toHaveCSS('background-color', `rgb(${rgb.join(', ')})`);
      await expect(cards.first()).toHaveCSS('background-image', 'none');
      const before = await layout();
      expect(before.filter(card => card.y === before[0].y)).toHaveLength(columns);
      expect(before.length % columns).toBe(0);
      await page.screenshot({ path: info.outputPath('loading.png'), animations: 'disabled' });

      response.resolve(failed);
      await expect(retry).toBeVisible();
      response = Promise.withResolvers();
      await retry.click();
      await expect(loading).toBeVisible();
      expect(await layout()).toEqual(before);
      const records = before.map((_, i) => ({ ...record, id: String(i + 1), title: '毕业纪念日' + (i + 1) }));
      response.resolve(ok(records));
      await expect(page.locator('.event-title')).toHaveCount(records.length);
      expect(await layout()).toEqual(before);

      response = Promise.withResolvers();
      await pullDown(page, '.mobile-page-scroll');
      await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'true');
      await expect(loading).toHaveCount(0);
      await expect(page.locator('.event-title')).toHaveCount(records.length);
      response.resolve(failed);
      await expect(retry).toBeVisible();
      await waitForMotion(page);
      expect(await layout()).toEqual(before);
      response = Promise.withResolvers();
      await retry.click();
      await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'true');
      expect(await layout()).toEqual(before);
      response.resolve(ok([record]));
      // 刷新期间保留旧卡片，等待列表整体切换到唯一的新标题。
      await expect(page.locator('.event-title')).toHaveText([record.title]);
      expect(await layout()).toEqual(before.slice(0, 1));

      response = Promise.withResolvers();
      await page.reload();
      await expect(loading).toBeVisible();
      response.resolve(ok([]));
      await expect(page.getByText('暂无记录', { exact: true })).toBeVisible();
      await expect(cards).toHaveCount(0);
    } finally {
      response.resolve(ok([]));
    }
  });
}
