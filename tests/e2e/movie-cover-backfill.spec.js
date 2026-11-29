const { test, expect } = require('./support/test');
const ok = data => ({ json: { code: 0, message: null, data } });

for (const width of [390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`已有观影记录无需文件即可提交补封面 ${width} ${theme}`, async ({ page, apiMock }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'movie-cover-fixture'));
      let submitted = 0;
      apiMock({
        'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
        'GET /api/auth/secondary-lock/menus': ok([]),
        'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
        'GET /api/movie/page': ok({ items: [], total: 0 }),
        'GET /api/creative-works/rankings': ok([]),
        'POST /api/movie/covers/backfill': () => ok(++submitted === 1 ? 3 : 0),
      });
      await page.goto('/#/pages/records/library?kind=movie');
      await page.getByRole('button', { name: '豆瓣导入', exact: true }).click();
      const dialog = page.getByRole('dialog');
      const button = dialog.getByRole('button', { name: '补齐已有影片封面' });
      await button.click();
      await expect(dialog.getByText('已加入后台补图队列：3 条')).toBeVisible();
      await button.click();
      await expect(dialog.getByText('没有需要新加入队列的影片')).toBeVisible();
      expect(submitted).toBe(2);
    });
  }
}
