const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { deviceStatistics } = require('./support/device-statistics');
const spacing = require('../../src/styles/spacing.json');

const ok = data => ({ json: { code: 0, message: null, data } });

for (const [width, columns] of [[390, 2], [820, 3], [1440, 4]]) {
  for (const theme of ['light', 'dark']) {
    test(`设备列表滚到底保留必要的按钮避让 ${width} ${theme}`, async ({ page, apiMock }, info) => {
      await page.setViewportSize({ width, height: 840 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-bottom-fixture'));

      const fullCount = columns * 4;
      const items = Array.from({ length: fullCount + 1 }, (_, index) => ({
        id: String(index + 1),
        type: index < fullCount ? '1' : '2',
        name: '模拟设备 ' + (index + 1),
        purchasePrice: 100,
        purchaseDate: '2026-10-01',
        status: '1',
      }));
      apiMock({
        'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
        'GET /api/auth/secondary-lock/menus': ok([]),
        'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
        'GET /api/device/query': ok({ items, total: items.length }),
        'GET /api/device/statistics': ok(deviceStatistics(items)),
        'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '1', dictLabel: '手机' }, { id: '2', dictLabel: '电脑' }] }),
        'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
      });

      await page.goto('/#/pages/goods/devices');
      const active = page.locator('.device-page-active');
      const cards = active.locator('.goods-card');
      const add = page.getByRole('button', { name: '新增设备', exact: true });
      const pager = page.locator('.device-pager');

      async function scrollToEnd(count) {
        await expect(cards).toHaveCount(count);
        const bounds = await pager.boundingBox();
        await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
        await page.mouse.move(bounds.x + 40, bounds.y + bounds.height / 2);
        await page.mouse.wheel(0, 10000);
      }
      async function gapToBottom() {
        const [viewport, card] = await Promise.all([pager.boundingBox(), cards.last().boundingBox()]);
        return viewport.y + viewport.height - card.y - card.height;
      }

      await waitForMotion(page);
      await scrollToEnd(items.length);
      await expect.poll(async () => Math.abs(await gapToBottom() - spacing.page)).toBeLessThan(1);
      const [lastCard, button] = await Promise.all([cards.last().boundingBox(), add.boundingBox()]);
      expect(lastCard.x + lastCard.width).toBeLessThan(button.x);
      await page.screenshot({ path: info.outputPath('last-row-with-space.png') });

      await page.getByRole('button', { name: '手机', exact: true }).click();
      await scrollToEnd(fullCount);
      const clearance = async () => {
        const [card, button] = await Promise.all([cards.last().boundingBox(), add.boundingBox()]);
        return button.y - card.y - card.height;
      };
      await expect.poll(async () => Math.abs(await clearance() - spacing.detail)).toBeLessThan(1);
      await page.screenshot({ path: info.outputPath('last-row-full.png') });
      await add.click();
      await expect(page.getByRole('region', { name: '新增设备', exact: true })).toBeVisible();
    });
  }
}
