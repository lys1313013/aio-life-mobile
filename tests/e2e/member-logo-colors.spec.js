const { trackImageSources, expectImageSource } = require('./support/image-source');
const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const themes = require('../../src/theme.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const rgb = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16)).join(', ');
const fallback = '#7035D1';
const cards = page => page.locator('.member-page-active .member-card');
const image = fill => ({
  contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="' + fill + '"/></svg>',
});

async function open(page, apiMock, items, icons) {
  const rows = items.map(([providerIconKey, providerIconColor, color = fallback], index) => ({
    id: String(index + 1), name: '模拟订阅' + index, providerIconKey, providerIconColor, category: 'AI',
    color, status: 'active', remainingDays: '30', expiryDate: '2027-01-19',
    billingCycle: 'month', price: 30, monthlyAmount: 30, isPinned: 0, autoRenew: 0,
  }));
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-logo-fixture'));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': ok(rows),
    'GET /api/membership/stats': ok({ activeCount: rows.length, expiringCount: 0, renewingCount: 0, expiredCount: 0,
      expiringThisMonthCount: 0, renewingThisMonthCount: 0, monthlyAmount: rows.length * 30 }),
    ...icons,
  });
  await page.goto('/#/pages/member/index');
  await expect(cards(page)).toHaveCount(rows.length);
  await waitForMotion(page);
}

test('列表直接显示接口主色，图片加载和切换主题均不读像素或改变布局', async ({ page, apiMock }) => {
  await trackImageSources(page);
  const brand = '#4086FF';
  const gate = Promise.withResolvers();
  await page.addInitScript(() => {
    const read = CanvasRenderingContext2D.prototype.getImageData;
    window.pixelReads = 0;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      window.pixelReads++;
      return read.apply(this, args);
    };
  });
  const first = cards(page).first();
  let position;
  try {
    await open(page, apiMock, [['sample', brand], ['sample', brand, '#FF00FF']], {
      'GET /api/membership/provider-icons/sample': async request => {
        await gate.promise;
        // 故意提供与接口主色不同的像素，两套图片均不能改变卡片颜色。
        return image(new URL(request.url()).searchParams.has('dark') ? '#049B65' : '#CA2534');
      },
    });
    await expect(first).toHaveCSS('background-image', new RegExp(rgb(brand)));
    await expect(page.locator('.member-color-canvas')).toHaveCount(0);
    position = await stableBox(first);
  } finally { gate.resolve(); }
  for (const theme of ['light', 'dark', 'light']) {
    await page.emulateMedia({ colorScheme: theme });
    for (const card of await cards(page).all()) {
      const logo = card.locator('.membership-logo-image img');
      await expectImageSource(logo, '/api/membership/provider-icons/sample' + (theme === 'dark' ? '?dark=true' : ''));
      await expect(logo).toHaveJSProperty('naturalWidth', 64);
      await expect(card).toHaveCSS('background-color', 'rgb(' + rgb(themes[theme].surfaceColor) + ')');
      await expect(card).toHaveCSS('background-image', new RegExp(rgb(brand)));
    }
    expect(await stableBox(first)).toEqual(position);
    expect(await page.evaluate(() => window.pixelReads)).toBe(0);
  }
});

test('黑白图标随主题显示中性光晕，无品牌主色时回退到记录色或主题底色', async ({ page, apiMock }) => {
  await open(page, apiMock, [['mono', '#000000'], ['missing', null], [null, null], [null, null, null]], {
    'GET /api/membership/provider-icons/mono': image('#151515'),
    'GET /api/membership/provider-icons/missing': { status: 404, body: '' },
  });
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(cards(page).first()).toHaveCSS('background-image', new RegExp(rgb(themes[theme].secondaryTextColor)));
    await expect(cards(page).nth(1).locator('.category-icon')).toBeVisible();
    for (const index of [1, 2]) await expect(cards(page).nth(index)).toHaveCSS('background-image', new RegExp(rgb(fallback)));
    await expect(cards(page).nth(3)).toHaveCSS('background-image', 'none');
  }
});

test('已知品牌图加载失败时保留接口主色，分类图标和编辑入口仍可用', async ({ page, apiMock }) => {
  await open(page, apiMock, [['broken', '#00A1D6']], {
    'GET /api/membership/provider-icons/broken': { status: 404, body: '' },
  });
  const card = cards(page).first();
  await expect(card.locator('.category-icon')).toBeVisible();
  await expect(card).toHaveCSS('background-image', new RegExp(rgb('#00A1D6')));
  await expect(card).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
