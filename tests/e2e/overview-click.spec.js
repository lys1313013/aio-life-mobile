const { baseURL } = require('../support/base-url.cjs');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures');

test('扇贝刷新失败显示原因，失效的授权可从标题进入账号绑定', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const task = { type: 'SHANBAY', title: '扇贝单词', totalTitle: '今日时长' };
  let failure = '扇贝请求频繁，请稍后重试';
  let reads = 0;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-shanbay'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/home/cards': ok([{ cardKey: 'overview.shanbay', title: task.title, group: 'overview', isEnabled: 1, sortOrder: 1 }]),
    'GET /api/dashboard/tasks': ok([task]),
    'GET /api/dashboard/card/SHANBAY': () => {
      reads++;
      if (failure) return { json: { code: 113000, message: failure, data: null } };
      return ok({ ...task, value: '未打卡', totalValue: '0 分钟', titleClickUrl: 'https://web.shanbay.com/wordsweb/#/books' });
    },
    'GET /api/userbinds/list': ok([{ id: '8', platform: 'shanbay', enabled: true, platformUsername: 'fixture' }]),
  });
  await page.goto('/#/pages/home/index');
  const retry = page.getByRole('button', { name: '重试扇贝单词', exact: true });
  await expect(retry).toContainText(failure);
  failure = '';
  await retry.getByText('重试', { exact: true }).click();
  const card = page.getByRole('button', { name: '刷新扇贝单词', exact: true });
  await expect(card).toContainText('0 分钟');
  failure = '扇贝 API Key 无效或已过期';
  await card.getByText('今日时长', { exact: true }).click();
  await expect(retry).toContainText('点标题更新授权');
  await retry.getByRole('button', { name: '扇贝单词标题' }).click();
  await expect(page.getByRole('button', { name: '编辑扇贝单词绑定' })).toBeVisible();
  expect(reads).toBe(3);
});

test('多邻国和 GitHub 加载失败显示统一提示，点击只重试当前卡片', async ({ page, apiMock }, info) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const tasks = [
    { type: 'DUOLINGO', title: '多邻国', totalTitle: '连续打卡' },
    { type: 'GITHUB', title: 'GitHub', totalTitle: '连续提交' },
  ];
  const reads = [0, 0];
  const detail = index => () => ++reads[index] === 1
    ? { json: { code: 113000, message: '网络异常，请重试', data: null } }
    : ok({ ...tasks[index], value: index ? '0' : '已打卡', totalValue: '12 天' });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-overview'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/home/cards': ok(tasks.map(({ type, title }, sortOrder) => ({
      cardKey: 'overview.' + type.toLowerCase(), title, group: 'overview', isEnabled: 1, sortOrder,
    }))),
    'GET /api/dashboard/tasks': ok(tasks),
    'GET /api/dashboard/card/DUOLINGO': detail(0),
    'GET /api/dashboard/card/GITHUB': detail(1),
    'GET /api/userbinds/list': ok([]),
  });
  await page.goto('/#/pages/home/index');
  const prompt = '网络异常，请重试';
  await expect(page.getByText(prompt, { exact: true })).toHaveCount(2);
  await expect(page.getByText('重试', { exact: true })).toHaveCount(0);
  await page.locator('.overview-grid').screenshot({ path: info.outputPath('overview-retry.png') });
  for (const [index, task] of tasks.entries()) {
    const retry = page.getByRole('button', { name: '重试' + task.title, exact: true });
    const height = (await retry.boundingBox()).height;
    await retry.getByText(prompt, { exact: true }).click();
    const card = page.getByRole('button', { name: '刷新' + task.title, exact: true });
    await expect(card).toContainText('12 天');
    await expect(card).not.toContainText(prompt);
    expect((await card.boundingBox()).height).toBe(height);
    expect(reads).toEqual(index ? [2, 2] : [2, 1]);
  }
});

async function setup(page) {
  const state = { calls: {}, fail: false, release: null, pending: null };
  await page.addInitScript(() => {
    window.openedLinks = [];
    window.open = url => { window.openedLinks.push(url); return null; };
  });
  await page.route((baseURL + '/api/**'), async route => {
    const path = new URL(route.request().url()).pathname;
    const duoTask = { type: 'DUOLINGO', title: '多邻国', totalTitle: '连续打卡' };
    let data = path === '/api/dashboard/card/DUOLINGO'
      ? { ...duoTask, value: '已打卡', valueColor: '#3fb27f', totalValue: '12 天', refreshInterval: 600 }
      : dashboardFixture(path) ?? [];
    if (path === '/api/menu/visuals') data = { menus: [], cards: { 'overview.duolingo': { icon: 'svg:duolingo', iconColor: null } } };
    if (path === '/api/dashboard/tasks') data = [...data, duoTask];
    if (path === '/api/home/cards') data = [...data, { cardKey: 'overview.duolingo', title: '多邻国', group: 'overview', icon: 'svg:duolingo', iconColor: null, isEnabled: 1, sortOrder: 5 }];
    if (path === '/api/auth/login') data = { accessToken: 'overview-fixture' };
    if (path === '/api/user/info') data = { id: '1', nickname: '模拟用户' };
    if (path.startsWith('/api/dashboard/card/')) {
      const type = path.split('/').pop();
      state.calls[type] = (state.calls[type] || 0) + 1;
      if (state.pending) await state.pending;
      if (state.fail) return route.fulfill({ json: { code: 1, message: '模拟刷新失败' } });
      const destinations = {
        GITHUB: ['https://github.com/example', 'https://github.com/example?tab=repositories'],
        DUOLINGO: ['https://www.duolingo.com/profile/example', 'https://www.duolingo.com/profile/example'],
        EXERCISE: ['/record/exercise', 'action:open-exercise-modal'],
      };
      if (destinations[type]) [data.iconClickUrl, data.titleClickUrl] = destinations[type];
    }
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('test');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('button', { name: '刷新GitHub', exact: true })).toBeVisible();
  await expect(page.locator('.overview-card .card-progress')).toHaveCount(0);
  return state;
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`overview separates refresh, icon and title ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page);
    const homeUrl = page.url();
    const shanbayCard = page.getByRole('button', { name: '刷新扇贝单词', exact: true });
    await expect(shanbayCard.locator('.stat-value')).toHaveText('未打卡');
    await expect(shanbayCard.locator('.stat-value')).toHaveCSS('color', 'rgb(255, 77, 79)');
    await expect(shanbayCard.getByText('今日时长', { exact: true })).toBeVisible();
    await expect(shanbayCard.getByText('0 分钟', { exact: true })).toBeVisible();
    const duoIcon = page.getByRole('button', { name: '多邻国图标', exact: true }).locator('img');
    await expect.poll(() => duoIcon.evaluate(img => {
      if (!img.naturalWidth || !img.src.startsWith('data:image/svg+xml;base64,')) return '';
      return atob(img.src.split(',')[1]);
    })).toContain('fill="#FFC200"');
    const duoCard = page.getByRole('button', { name: '刷新多邻国', exact: true });
    await expect(duoCard.locator('.stat-value')).toHaveText('已打卡');
    await expect(duoCard.getByText('连续打卡', { exact: true })).toBeVisible();
    await expect(duoCard.getByText('12 天', { exact: true })).toBeVisible();
    await expect(duoCard.getByText('example', { exact: true })).toHaveCount(0);
    for (const [title, type] of [['GitHub', 'GITHUB'], ['扇贝单词', 'SHANBAY'], ['多邻国', 'DUOLINGO']]) {
      const card = page.getByRole('button', { name: '刷新' + title, exact: true });
      const before = { ...state.calls };
      await card.locator('.stat-value').click();
      await expect.poll(() => state.calls[type]).toBe(before[type] + 1);
      await expect(card.locator('.card-progress')).toHaveCount(0);
      expect(state.calls).toEqual({ ...before, [type]: before[type] + 1 });
      await expect(page).toHaveURL(homeUrl);
      expect(await page.evaluate(() => window.openedLinks)).toEqual([]);
    }
    const beforeLinks = { ...state.calls };
    await page.getByRole('button', { name: 'GitHub图标', exact: true }).click();
    await page.getByRole('button', { name: 'GitHub标题', exact: true }).click();
    await page.getByRole('button', { name: '扇贝单词标题', exact: true }).click();
    await page.getByRole('button', { name: '多邻国标题', exact: true }).click();
    expect(await page.evaluate(() => window.openedLinks)).toEqual([
      'https://github.com/example', 'https://github.com/example?tab=repositories',
      'https://web.shanbay.com/wordsweb/#/books/setting/example', 'https://www.duolingo.com/profile/example',
    ]);
    expect(state.calls).toEqual(beforeLinks);
    // 没有链接的标题也只刷新，不能凭卡片类型跳转。
    await page.getByRole('button', { name: '每日一题标题', exact: true }).click();
    await expect.poll(() => state.calls.LEETCODE).toBe(beforeLinks.LEETCODE + 1);
    await expect(page).toHaveURL(homeUrl);
    for (const button of await page.locator('.stat-link').all()) {
      const box = await button.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: info.outputPath('overview.png') });
    await page.getByRole('button', { name: '今日运动标题', exact: true }).click();
    await expect(page).toHaveURL(/pages\/records\/exercise$/);
  });
}

test('overview refresh preserves values, rejects duplicate requests and recovers from failure', async ({ page }) => {
  const state = await setup(page);
  const card = page.locator('.overview-card').filter({ has: page.locator('.stat-title').getByText('GitHub', { exact: true }) });
  const value = await card.locator('.stat-value').textContent();
  const before = state.calls.GITHUB;
  state.pending = new Promise(resolve => { state.release = resolve; });
  try {
    await card.locator('.stat-value').click();
    await expect(card.locator('.card-progress')).toBeVisible();
    await card.locator('.stat-value').click();
    expect(state.calls.GITHUB).toBe(before + 1);
    await expect(card.locator('.stat-value')).toHaveText(value);
    state.fail = true;
  } finally { state.release(); }
  await expect(card).toHaveAttribute('aria-label', '重试GitHub');
  await expect(card.locator('.stat-value')).toHaveText(value);
  state.pending = null;
  state.fail = false;
  await card.getByText('网络异常，请重试', { exact: true }).click();
  await expect(card).toHaveAttribute('aria-label', '刷新GitHub');
  expect(state.calls.GITHUB).toBe(before + 2);
  expect(await page.evaluate(() => window.openedLinks)).toEqual([]);
});
