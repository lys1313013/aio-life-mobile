const { waitForMotion } = require('./support/motion');
const { expectPageAlignment, stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures.js');
const { pullDown } = require('./gestures');
const themes = require('../../src/theme.json');

const empty = {
  id: null, version: 0, updateTime: null, bmi: null,
  gender: null, heightCm: null, weightKg: null, bodyFatPercent: null,
  shoulderWidthCm: null, chestCm: null, upperArmCm: null, forearmCm: null,
  waistCm: null, hipCm: null, thighCm: null, calfCm: null, inseamCm: null,
  measurementSide: null, armState: null, topSize: null, trousersSize: null,
  shoeSize: null, shoeSystem: null,
};
const fixture = { ...empty, id: '9223372036854775807', version: 1, updateTime: '2026-10-20 12:00:00', gender: 'male', heightCm: 178, weightKg: 72, bmi: 22.7, bodyFatPercent: 18.5, shoulderWidthCm: 45, chestCm: 94, upperArmCm: 32, forearmCm: 27, waistCm: 80, hipCm: 96, thighCm: 54, calfCm: 36, shoeSize: '42', shoeSystem: 'EU', topSize: 'L', trousersSize: 'W30', inseamCm: 81 };

async function setup(page) {
  const state = { profile: { ...fixture }, writes: [], reads: 0, failSave: false, failRead: false, readGate: null };
  await page.route(`${test.info().project.use.baseURL}/api/**`, async (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path === '/api/body-profile') {
      if (req.method() === 'PUT') {
        const data = req.postDataJSON(); state.writes.push(data);
        if (state.failSave) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
        expect(data.version).toBe(state.profile.version);
        for (const field of ['id', 'bmi', 'userId', 'updateTime']) expect(data).not.toHaveProperty(field);
        state.profile = { ...state.profile, ...data, id: state.profile.id || fixture.id, version: data.version + 1, updateTime: '2026-10-20 12:01:00' };
        const { heightCm, weightKg } = state.profile;
        state.profile.bmi = heightCm && weightKg ? Number((weightKg / (heightCm / 100) ** 2).toFixed(1)) : null;
      } else {
        state.reads++;
        if (state.readGate) await state.readGate;
        if (state.failRead) return route.fulfill({ json: { code: 1, message: '模拟读取失败' } });
      }
      return route.fulfill({ json: { code: 0, message: null, data: state.profile } });
    }
    let data = dashboardFixture(path);
    if (path === '/api/auth/login') data = { accessToken: 'body-profile-fixture' };
    if (path === '/api/quick-nav/candidates') data = [{ menuId: '1511', path: '/record/body-profile', title: '身体数据', icon: 'mdi:human-handsup' }];
    if (path === '/api/menu/preferences') data = { menus: [{ id: '1500', title: '记录', children: [{ id: '1511', title: '身体数据', children: [] }] }], hiddenMenuIds: [] };
    if (path === '/api/user/info') data = { id: '7', nickname: '模拟用户', accountUsername: 'fixture' };
    return route.fulfill({ json: { code: 0, data: data === undefined ? [] : data } });
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('fixture');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  return state;
}

for (const width of [390, 768, 1024, 1440]) for (const theme of ['light', 'dark']) {
  test(`身体数据当前值、清空和失败恢复 ${width} ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 1024 ? 768 : 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page);
    await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
    await expect(page.getByRole('button', { name: '编辑资料', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '身体数据', exact: true })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('my.png'), fullPage: true });
    await page.locator('uni-tabbar').getByText('全部', { exact: true }).click();
    await expect(page.getByRole('button', { name: '身体数据', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('menu.png'), fullPage: true });
    await page.getByRole('button', { name: '身体数据', exact: true }).click();
    await expect(page).toHaveURL(/pages\/body-profile\/index/);
    await expect(page.locator('[data-testid="body-bmi"]')).toHaveText('22.7');
    const editButton = page.getByRole('button', { name: '编辑身体数据', exact: true });
    const editIcon = editButton.locator('.category-icon-image img');
    await expect.poll(() => editIcon.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    const svg = Buffer.from((await editIcon.getAttribute('src')).split(',')[1], 'base64').toString();
    const icon = require('../../src/services/icons/catalog.generated.json').icons['lucide:square-pen'];
    const { navigationIconColor } = require('../../src/theme.json')[theme];
    const box = await editIcon.boundingBox();
    expect(box).toMatchObject({ width: 20, height: 20 });
    const stroke = svg.match(/stroke-width="([\d.]+)"/)[1];
    expect(Number(stroke) * box.width / icon.width).toBeCloseTo(1.5);
    expect(svg).toContain(icon.body.replaceAll('currentColor', navigationIconColor).replace('stroke-width="2"', 'stroke-width="' + stroke + '"'));
    const editArea = await editButton.boundingBox();
    expect(Math.min(editArea.width, editArea.height)).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('combobox', { name: '性别' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const figure = page.locator('.body-figure');
    await expect(figure.locator('img')).toHaveJSProperty('complete', true);
    await waitForMotion(page);
    const diagram = page.locator('.body-anatomy');
    const anatomy = await diagram.boundingBox();
    const image = await figure.boundingBox();
    const content = await page.locator('.body-content').boundingBox();
    expect(content.x).toBeLessThan(16);
    expect(content.x + content.width).toBeGreaterThan(width - 16);
    expect(Math.abs(image.x + image.width / 2 - (anatomy.x + anatomy.width / 2))).toBeLessThan(2);
    expect(anatomy.width / anatomy.height).toBeCloseTo(400 / 382, 2);
    expect(image.width / anatomy.width).toBeCloseTo(184 / 400, 2);
    expect(image.height / anatomy.height).toBeCloseTo(364 / 382, 2);
    if (width >= 768) expect(anatomy.width).toBeGreaterThan(640);
    const guides = page.locator('.measure-line');
    await expect(guides).toHaveCount(8);
    for (const guide of await guides.all()) await expect(guide).toBeVisible();
    const shoulderGuide = await guides.first().boundingBox();
    expect((shoulderGuide.y - anatomy.y) / anatomy.height).toBeCloseTo(0.09 + 25 / 382, 2);
    const clothing = page.getByRole('button', { name: '穿戴尺码与身体长度', exact: true });
    await expect(clothing).toBeInViewport();
    const metrics = page.locator('.body-primary');
    const summary = await metrics.boundingBox();
    if (width >= 1024) expect(summary.x).toBeGreaterThanOrEqual(anatomy.x + anatomy.width);
    else expect(summary.y + summary.height).toBeLessThanOrEqual(anatomy.y);
    await page.screenshot({ path: testInfo.outputPath('profile.png'), fullPage: true });
    if (width === 768) {
      await page.setViewportSize({ width: 1024, height: 768 });
      await expect(page.locator('.body-details').locator('.body-primary')).toBeVisible();
      const landscape = await diagram.boundingBox();
      const landscapeFigure = await figure.boundingBox();
      expect((await metrics.boundingBox()).x).toBeGreaterThanOrEqual(landscape.x + landscape.width);
      expect(landscapeFigure.width / landscape.width).toBeCloseTo(image.width / anatomy.width, 2);
      await expect(clothing).toBeInViewport();
      await page.setViewportSize({ width, height: 1000 });
      await expect(page.locator('.body-details').locator('.body-primary')).toHaveCount(0);
    }
    await page.getByRole('button', { name: '编辑上臂围', exact: true }).click();
    await expect(page).toHaveURL(/pages\/body-profile\/edit\?field=upperArmCm$/);
    const editor = page.getByRole('region', { name: '编辑上臂围', exact: true });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await editor.locator('[aria-label="上臂围（cm）"] input').fill('33.5');
    state.failSave = true;
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('模拟保存失败');
    await expect(editor.locator('[aria-label="上臂围（cm）"] input')).toHaveValue('33.5');
    await expectPageAlignment(editor, editor.locator('.editor-row').first(), editor.getByRole('button', { name: '保存', exact: true }));
    await page.screenshot({ path: testInfo.outputPath('editor-error.png'), fullPage: true });
    state.failSave = false;
    const reads = state.reads;
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page).toHaveURL(/pages\/body-profile\/index$/);
    expect(state.writes.at(-1)).toEqual({ version: 1, upperArmCm: 33.5 });
    expect(state.profile.upperArmCm).toBe(33.5);
    expect(state.reads).toBe(reads);
    await page.getByRole('button', { name: '编辑体重', exact: true }).click();
    await page.locator('[aria-label="体重（kg）"] input').fill('80');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.locator('[data-testid="body-bmi"]')).toHaveText('25.2');
    await page.getByRole('button', { name: '编辑身高', exact: true }).click();
    await page.locator('[aria-label="身高（cm）"] input').fill('');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.locator('[data-testid="body-bmi"]')).toHaveText('—');
    expect(state.profile.heightCm).toBeNull();
    await page.getByRole('button', { name: '编辑身体数据', exact: true }).click();
    await expect(page.locator('[aria-label="性别"]')).toBeVisible();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page).toHaveURL(/pages\/body-profile\/index$/);
    await page.getByRole('button', { name: '穿戴尺码与身体长度', exact: true }).click();
    await expect(page.getByText('42 码', { exact: true })).toBeVisible();
  });
}

test('空态与刷新布局稳定，首次失败禁编辑并可重试', async ({ page }) => {
  const state = await setup(page);
  state.failRead = true;
  await page.goto('/#/pages/body-profile/index');
  await expect(page.getByRole('alert')).toContainText('模拟读取失败');
  await expect(page.getByRole('button', { name: '编辑身体数据', exact: true })).toBeDisabled();
  state.failRead = false; state.profile = { ...empty };
  const initial = Promise.withResolvers();
  state.readGate = initial.promise;
  let first;
  try {
    await page.getByRole('button', { name: '重试', exact: true }).click();
    const loading = page.getByRole('status', { name: '正在读取身体数据', exact: true });
    await expect(loading).toBeVisible();
    first = await stableBox(loading.locator('.body-anatomy'));
  } finally {
    initial.resolve();
    state.readGate = null;
  }
  await expect(page.getByRole('button', { name: '编辑身体数据', exact: true })).toBeEnabled();
  expect(await stableBox(page.locator('.body-anatomy'))).toEqual(first);
  await expect(page.locator('[data-testid="body-bmi"]')).toHaveText('—');
  await page.getByRole('button', { name: '编辑上臂围', exact: true }).click();
  await page.locator('[aria-label="上臂围（cm）"] input').fill('32');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page).toHaveURL(/pages\/body-profile\/index$/);
  expect(state.profile.id).toBe(fixture.id);
  expect(state.profile.version).toBe(1);
  expect(state.profile.upperArmCm).toBe(32);

  state.failRead = true;
  await page.goto('/#/pages/body-profile/edit?field=upperArmCm');
  await expect(page.getByRole('alert')).toContainText('模拟读取失败');
  await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0);
  state.failRead = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.locator('[aria-label="上臂围（cm）"] input')).toHaveValue('32');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page).toHaveURL(/pages\/body-profile\/index$/);
  expect(state.writes).toHaveLength(1);

  const content = page.locator('.body-content'), bmi = page.locator('[data-testid="body-bmi"]');
  await expect(content).toHaveAttribute('aria-busy', 'false');
  await waitForMotion(page);
  const anatomy = page.locator('.body-anatomy');
  const beforeRefresh = await anatomy.boundingBox();
  state.profile = { ...fixture };
  let finishRead;
  state.readGate = new Promise(resolve => { finishRead = resolve; });
  try {
    await pullDown(page, '.mobile-page-scroll');
    await expect(content).toHaveAttribute('aria-busy', 'true');
    await expect(bmi).toHaveText('—');
    expect((await anatomy.boundingBox()).height).toBe(beforeRefresh.height);
  } finally {
    finishRead();
    state.readGate = null;
  }
  await expect(bmi).toHaveText('22.7');
  await expect(content).toHaveAttribute('aria-busy', 'false');
  expect((await anatomy.boundingBox()).height).toBe(beforeRefresh.height);
});

test('个人中心不再提供身体数据入口', async ({ page }) => {
  await setup(page);
  await page.goto('/#/pages/profile/index');
  await expect(page.getByRole('button', { name: '编辑资料', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '身体数据', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '身体档案', exact: true })).toHaveCount(0);
});

test('编辑中切换性别、测量口径和鞋码类型，不改写其他身体数据', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await setup(page);
  await page.goto('/#/pages/body-profile/index');
  await expect(page.locator('[data-testid="body-bmi"]')).toHaveText('22.7');
  const originalFigure = await page.locator('.body-figure img').getAttribute('src');
  await page.getByRole('button', { name: '编辑身体数据', exact: true }).click();
  const editor = page.getByRole('region', { name: '编辑身体数据', exact: true });
  for (const [label, value] of [['性别', '女'], ['四肢围度测量侧别', '右侧'], ['上臂测量状态', '屈臂收缩']]) {
    await editor.locator(`uni-picker[aria-label="${label}"]`).click();
    await page.locator('.uni-picker-select:visible').getByText(value, { exact: true }).click();
  }
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page).toHaveURL(/pages\/body-profile\/index$/);
  expect(state.profile).toMatchObject({ gender: 'female', measurementSide: 'right', armState: 'flexed', heightCm: 178, weightKg: 72 });
  expect(await page.locator('.body-figure img').getAttribute('src')).not.toBe(originalFigure);
  await page.getByRole('button', { name: '穿戴尺码与身体长度', exact: true }).click();
  await page.getByRole('button', { name: '编辑鞋码', exact: true }).click();
  await page.locator('uni-picker[aria-label="鞋码类型"]').click();
  await page.locator('.uni-picker-select:visible').getByText('美码', { exact: true }).click();
  await page.locator('[aria-label="鞋码"] input').fill('9');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('美码 9', { exact: true })).toBeVisible();
  expect(state.profile).toMatchObject({ shoeSize: '9', shoeSystem: 'US', heightCm: 178 });
});

const ok = data => ({ json: { code: 0, message: null, data } });
const readFailed = { json: { code: 1, message: '模拟读取失败', data: null } };
const rgb = hex => 'rgb(' + hex.slice(1).match(/../g).map(part => parseInt(part, 16)).join(', ') + ')';

function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number)
    .map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

async function overviewLayout(content) {
  await waitForMotion(content.page());
  await stableBox(content);
  return content.locator('.primary-item, .body-anatomy, .body-figure, .measure-line, .measure, .extra-toggle').evaluateAll(nodes => nodes.map(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  }));
}

for (const width of [320, 390, 768]) {
  test(`身体围度完整显示三位数、小数与单位 ${width}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 1024 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'body-measurement-fixture'));
    apiMock({
      'GET /api/user/info': ok({ id: '7', nickname: '模拟用户', roles: [] }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/body-profile': ok({ ...fixture, chestCm: 102.5, waistCm: 100.2, hipCm: 107.5 }),
    });
    await page.goto('/#/pages/body-profile/index');
    for (const [name, value] of [['胸围', '102.5'], ['腰围', '100.2'], ['臀围', '107.5']]) {
      const field = page.getByRole('button', { name: '编辑' + name, exact: true });
      await expect(field.locator('.measure-value')).toHaveText(value);
      await expect(field.locator('.metric-unit')).toHaveText('cm');
      // 右侧超宽会从左边裁掉首位，仅查 textContent 或 scrollWidth 看不出来。
      const clipped = await field.evaluate(button => {
        const bounds = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button.querySelector('.measure-row'));
        const text = range.getBoundingClientRect();
        return text.left < bounds.left || text.right > bounds.right;
      });
      expect(clipped, name + '读数或单位超出按钮').toBe(false);
    }
  });
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`身体数据首屏骨架、禁用指标与刷新重试 ${width} 应用${theme} 系统相反主题`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
    await page.addInitScript(value => {
      localStorage.setItem('aio-life-mobile.theme.v1', value);
      localStorage.setItem('aio-life-mobile.access-token.v1', 'body-loading-fixture');
    }, theme);
    let response = Promise.withResolvers();
    apiMock({
      'GET /api/user/info': ok({ id: '7', nickname: '模拟用户', roles: [] }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/body-profile': () => response.promise,
    });
    const content = page.locator('.body-content');
    const skeleton = content.getByRole('status', { name: '正在读取身体数据', exact: true });
    const edit = page.getByRole('button', { name: '编辑身体数据', exact: true });
    const retry = content.getByRole('button', { name: '重试', exact: true });
    const height = content.getByRole('button', { name: '编辑身高', exact: true });
    const shoulder = content.getByRole('button', { name: '编辑肩宽', exact: true });
    const clothing = content.getByRole('button', { name: '穿戴尺码与身体长度', exact: true });
    const bmi = content.getByTestId('body-bmi');
    const transparent = 'rgba(0, 0, 0, 0)';
    const background = rgb(themes[theme].backgroundColor);
    try {
      await page.goto('/#/pages/body-profile/index');
      await expect(skeleton).toBeVisible();
      await expect(page.locator('.mobile-page').filter({ has: content })).toHaveCSS('background-color', background);
      await expect(content).toHaveCSS('background-color', transparent);
      await expect(content).toHaveAttribute('aria-busy', 'true');
      await expect(edit).toBeDisabled();
      await expect(content.getByRole('button')).toHaveCount(0);
      await expect(bmi).toHaveCount(0);
      await expect(content.locator('.loading-indicator')).toHaveCount(0);
      await expect(skeleton.locator('.primary-value-placeholder')).toHaveCount(4);
      await expect(skeleton.locator('.measure-placeholder-value')).toHaveCount(8);
      const fill = await skeleton.locator('.primary-value-placeholder').first().evaluate(node => getComputedStyle(node).backgroundColor);
      expect(contrast(fill, background)).toBeGreaterThanOrEqual(contrast(rgb(themes[theme].skeletonColor), rgb(themes[theme].surfaceColor)));
      await expect(skeleton.locator('.measure-placeholder-value').first()).toHaveCSS('background-color', fill);
      await expect(skeleton.locator('.extra-placeholder-label')).toHaveCSS('background-color', fill);
      await expect(skeleton.locator('.extra-placeholder-label')).toBeInViewport();
      await expect.poll(() => skeleton.locator('.body-figure img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      const initial = await overviewLayout(content);
      const initialHeight = (await stableBox(content)).height;
      await page.screenshot({ path: testInfo.outputPath('loading.png'), animations: 'disabled' });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(skeleton).toHaveCSS('animation-name', 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });

      response.resolve(readFailed);
      const alert = content.getByRole('alert');
      await expect(alert).toContainText('模拟读取失败');
      await expect(edit).toBeDisabled();
      await expect(skeleton).toHaveCount(0);
      await expect(content.getByRole('button')).toHaveCount(1);
      await expect(retry).toBeInViewport();
      expect((await stableBox(content)).height).toBe(initialHeight);
      const errorColor = await alert.getByText('模拟读取失败', { exact: true }).evaluate(node => getComputedStyle(node).color);
      expect(contrast(errorColor, background)).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: testInfo.outputPath('read-error.png'), fullPage: true });

      response = Promise.withResolvers();
      await retry.click();
      await expect(skeleton).toBeVisible();
      await expect(edit).toBeDisabled();
      expect(await overviewLayout(content)).toEqual(initial);
      response.resolve(ok(empty));
      await expect(bmi).toHaveText('—');
      await expect(height).toBeEnabled();
      await expect(shoulder).toHaveCSS('background-color', transparent);
      expect(await overviewLayout(content)).toEqual(initial);
      await page.screenshot({ path: testInfo.outputPath('empty.png'), fullPage: true });

      response = Promise.withResolvers();
      await page.reload();
      await expect(skeleton).toBeVisible();
      response.resolve(ok(fixture));
      await expect(bmi).toHaveText('22.7');
      await expect(height).toHaveCSS('background-color', transparent);
      expect(await overviewLayout(content)).toEqual(initial);
      await page.screenshot({ path: testInfo.outputPath('loaded.png'), fullPage: true });

      await clothing.click();
      await expect(content.getByText('42 码', { exact: true })).toBeVisible();
      const expanded = await overviewLayout(content);
      response = Promise.withResolvers();
      await pullDown(page, '.mobile-page-scroll');
      await expect(content).toHaveAttribute('aria-busy', 'true');
      await expect(skeleton).toHaveCount(0);
      await expect(bmi).toHaveText('22.7');
      for (const metric of [height, shoulder, ...await content.locator('.clothing-item').all()]) {
        await expect(metric).toHaveAttribute('disabled', 'true');
        await expect(metric).toBeDisabled();
        await expect(metric).toHaveCSS('background-color', transparent);
      }
      response.resolve(readFailed);
      await expect(alert).toHaveAccessibleName('更新失败：模拟读取失败');
      await expect(retry).toBeVisible();
      expect(await overviewLayout(content)).toEqual(expanded);

      response = Promise.withResolvers();
      await retry.click();
      await expect(content).toHaveAttribute('aria-busy', 'true');
      await expect(skeleton).toHaveCount(0);
      await expect(content.getByText('42 码', { exact: true })).toBeVisible();
      expect(await overviewLayout(content)).toEqual(expanded);
      response.resolve(ok(empty));
      await expect(bmi).toHaveText('—');
      await expect(edit).toBeEnabled();
      await expect(clothing).toHaveAttribute('aria-expanded', 'true');
      await expect(retry).toHaveCount(0);
    } finally {
      response.resolve(ok(empty));
    }
  });
}
