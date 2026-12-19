const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

const ok = data => ({ json: { code: 0, message: null, data } });
const entries = [
  { menuId: '1511', path: '/record/body-profile', title: '身体数据', icon: 'mdi:human-handsup' },
  { menuId: '1512', path: '/task/goal', title: '目标', icon: 'mdi:target' },
];
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function setup(page, apiMock) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'navigation-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟用户', roles: [] }),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/menu/preferences': ok({ menus: entries.map(item => ({ id: item.menuId, title: item.title, children: [] })), hiddenMenuIds: [] }),
    'GET /api/quick-nav/candidates': ok(entries),
    'GET /api/quick-nav/my': ok([]),
    'GET /api/body-profile': ok({ id: '42', version: 1, heightCm: 170, weightKg: 65, bmi: 22.5 }),
    'GET /api/goals': ok([]),
  });
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`身体数据刷新后返回全部，能再次进出 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, apiMock);
    await page.goto('/#/pages/life/index');
    await button(page, '身体数据').click();
    await expect(button(page, '编辑身体数据')).toBeEnabled();
    await page.reload();
    await expect(page.getByTestId('body-bmi')).toHaveText('22.5');
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('reloaded.png') });
    await button(page, '返回').click();
    await expect(page).toHaveURL(/#\/pages\/life\/index$/);
    await expect(button(page, '身体数据')).toBeVisible();
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('returned.png') });
    await button(page, '身体数据').click();
    await expect(button(page, '编辑身体数据')).toBeEnabled();
    await button(page, '返回').click();
    await expect(button(page, '身体数据')).toBeVisible();
  });
}

for (const route of ['body-profile/index', 'tasks/goals']) {
  test(`直接打开 ${route} 没有站内历史时返回全部`, async ({ page, apiMock }) => {
    await setup(page, apiMock);
    await page.goto('/#/pages/' + route);
    await button(page, '返回').click();
    await expect(page).toHaveURL(/#\/pages\/life\/index$/);
    await expect(button(page, '身体数据')).toBeVisible();
  });
}

test('多层页面刷新后退回带参数的设置页，再回到我', async ({ page, apiMock }) => {
  await setup(page, apiMock);
  await page.goto('/#/pages/profile/index');
  await button(page, '设置').click();
  await button(page, '关于').click();
  await expect(page).toHaveURL(/#\/pages\/about\/index$/);
  await page.reload();
  await button(page, '返回').click();
  await expect(page).toHaveURL(/#\/pages\/profile-settings\/preferences\?section=general$/);
  await expect(button(page, '关于')).toBeVisible();
  await button(page, '返回').click();
  await expect(button(page, '编辑资料')).toBeVisible();
});

test('直接打开关于保留页面指定的返回入口', async ({ page, apiMock }) => {
  await setup(page, apiMock);
  await page.goto('/#/pages/about/index');
  await button(page, '返回').click();
  await expect(page).toHaveURL(/#\/pages\/profile\/index$/);
  await expect(button(page, '编辑资料')).toBeVisible();
});
