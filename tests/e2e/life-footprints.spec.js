const { expectAnnouncementOnly } = require('./support/loading');
const { chooseCategory } = require('./support/category-field');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { selectCalendarDate } = require('./calendar');
const { test, expect } = require('./support/test');
const { initialRecords, distributedRecords, setupMapFixture } = require('./footprint-map-fixture.cjs');

async function setup(page, apiMock, options = {}) {
  const state = await setupMapFixture(page, apiMock, options);
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('fixture');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  await page.locator('uni-tabbar').getByText('全部', { exact: true }).click();
  await page.getByRole('button', { name: '生活足迹', exact: true }).click();
  await expect(page).toHaveURL(/pages\/life-footprints\/index/);
  return state;
}

const button = (page, name) => page.getByRole('button', { name, exact: true });

async function expectFullMap(page) {
  const { width, height } = page.viewportSize();
  const full = { x: 0, y: 0, width, height };
  for (const locator of ['.footprint-map-region', '.footprint-h5-canvas', '.tencent-fixture-canvas']) {
    await expect.poll(() => page.locator(locator).boundingBox()).toEqual(full);
  }
  return full;
}

async function expectFocused(page, name) {
  const feed = await page.locator('.footprint-feed').boundingBox();
  const map = page.viewportSize();
  const marker = button(page, name);
  await expect(marker).toBeInViewport({ ratio: 1 });
  const box = await marker.boundingBox();
  if (feed.width === map.width) expect(box.y + box.height).toBeLessThan(feed.y);
  else expect(box.x).toBeGreaterThan(feed.x + feed.width);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`全屏足迹统计与省市年份筛选 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    const delayed = Promise.withResolvers();
    const state = await setup(page, apiMock, { records: distributedRecords(), readGate: delayed.promise });
    const map = page.locator('.tencent-fixture-canvas');
    await expect(map).toHaveAttribute('data-ready', 'true');
    await expectFullMap(page);
    await expect(page.locator('.footprint-feed')).toHaveCount(0);
    for (const surface of ['.footprint-nav', '.footprint-add', '.dock-actions', '.map-tools', '.map-zoom']) {
      const controls = page.locator(surface);
      await expect(controls).toHaveCSS('backdrop-filter', 'none');
      const lens = controls.locator('.map-lens');
      await expect(lens).toHaveCSS('backdrop-filter', 'blur(3px)');
      await expect(lens).toHaveCSS('pointer-events', 'none');
      await expect(lens).toHaveCSS('background-color', theme === 'dark' ? 'rgba(30, 30, 30, 0.9)' : 'rgba(255, 255, 255, 0.84)');
    }
    const shot = async name => {
      await waitForMotion(page);
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
    };
    let loadingSummary, loadingRows;
    try {
      await button(page, '统计').click();
      await expect(page.locator('.stats-skeleton')).toBeVisible();
      await expect(page.locator('.stats-skeleton .stat-track')).toHaveCount(0);
      loadingSummary = await stableBox(page.locator('.stat-summary'));
      loadingRows = await stableBox(page.locator('.stat-row').first());
      await shot('stats-loading');
    } finally { delayed.resolve(); }
    await expect(page.locator('.stat-total')).toHaveCount(3);
    expect(await stableBox(page.locator('.stat-summary'))).toEqual(loadingSummary);
    expect(await stableBox(page.locator('.stat-row').first())).toEqual(loadingRows);
    await button(page, '收起面板').click();
    await expect(page.locator('.dock-count')).toHaveText('7');
    await shot('fullscreen');
    await button(page, '统计').click();
    const names = page.locator('.stat-name');
    await expect(page.locator('.stat-total')).toHaveText(['3', '4', '6']);
    await expect(page.locator('.stat-caption')).toHaveText(/7 条足迹 · 覆盖 \d+ 天/);
    await expect(names).toHaveText(['浙江省', '北京市', '广东省', '未识别省份']);
    await expect(page.locator('.stat-count')).toHaveText(['3 条', '2 条', '1 条', '1 条']);
    await expect(page.locator('.footprint-feed .map-lens, .footprint-feed .glass-lens')).toHaveCount(0);
    await expect(page.locator('.stat-list')).toHaveCSS('backdrop-filter', 'none');
    await expect(page.locator('.stat-track, .stat-bar')).toHaveCount(0);
    await expect(page.locator('.stat-row').first()).toContainText('杭州市、宁波市');
    await shot('provinces');
    await button(page, '查看浙江省的3条足迹').click();
    await expect(page.locator('.cluster-title')).toHaveText('浙江省 · 3 条');
    await expect(page.locator('.footprint-feed .map-lens, .footprint-feed .glass-lens')).toHaveCount(0);
    await expect(page.locator('.period-place-name')).toHaveText(['溪畔新居', '甬江路', '青荷公寓']);
    await expect(page.locator('.footprint-map-hit')).toHaveCount(2);
    await expectFocused(page, '甬江路');
    await shot('province-timeline');
    await button(page, '定位地点 溪畔新居').click();
    await expectFocused(page, '溪畔新居');
    await expect(page.locator('.detail-address')).toHaveText(state.records[6].address);
    await button(page, '统计').click();
    await button(page, '按城市统计，4').click();
    await expect(names).toContainText(['深圳市', '未识别城市']);
    await expect(page.locator('.stat-track, .stat-bar')).toHaveCount(0);
    await shot('cities');
    await button(page, '查看杭州市的2条足迹').click();
    await expect(page.locator('.period-place-name')).toHaveText(['溪畔新居', '青荷公寓']);
    await button(page, '显示全部').click();
    await expect(page.locator('.period-place')).toHaveCount(7);
    await button(page, '统计').click();
    await button(page, '按开始年份统计，6').click();
    await expect(names).toHaveText(['2024年', '2023年', '2021年', '2020年', '2019年', '2016年']);
    await expect(page.locator('.stat-track, .stat-bar')).toHaveCount(0);
    await shot('years');
    await button(page, '查看2021年的2条足迹').click();
    await expect(page.locator('.period-block')).toHaveCount(1);
    await expect(page.locator('.period-place-name')).toHaveText(['杉林书屋', '海淀公寓']);
    await button(page, '返回').click();
    await expect(button(page, '按开始年份统计，6')).toHaveAttribute('aria-pressed', 'true');
    await button(page, '按省份统计，3').click();
    await button(page, '只看统计').click();
    await expect(page.locator('.feed-full')).toBeVisible();
    await expect(page.locator('.footprint-nav .map-lens, .footprint-add .map-lens')).toHaveCount(0);
    await shot('stats-expanded');
    await button(page, '查看未识别省份的1条足迹').click();
    await expect(page.locator('.period-place-name')).toHaveText('山间小屋');
    await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
    await button(page, '收起面板').click();
    await expect(page.locator('.footprint-feed')).toHaveCount(0);
    await expectFullMap(page);
    await expect(map).toHaveAttribute('data-map-instance', '1');
    expect(state.reads).toBe(1);
    expect(state.regionCalls).toEqual([]);
    expect(state.reverseCalls).toEqual([]);
  });
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`生活足迹地图与表单 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 }); await page.emulateMedia({ colorScheme: theme });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const state = await setup(page, apiMock);
    await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
    await expect(page.locator('.tencent-fixture-canvas')).toHaveCount(1);
    expect(state.tencentRequests).toHaveLength(1);
    expect(new URL(state.tencentRequests[0]).searchParams.has('key')).toBe(false);
    await expect(page.locator('.footprint-detail')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('china.png'), fullPage: true });
    await page.getByRole('button', { name: '3条地点记录', exact: true }).click();
    await expect(page.locator('.group-record')).toHaveCount(3);
    await expect(page.locator('.group-record .period-place-name')).toHaveText(['跑马场巷小区', '文三路254号院', '丁香公寓']);
    await button(page, '定位地点 丁香公寓').click();
    await expect(page.locator('.footprint-detail')).toContainText('丁香公寓');
    // 腾讯地图在动画帧中更新 DOM 标记，等待本帧完成，避免测量已脱离文档的旧节点。
    await expect.poll(() => page.locator('.footprint-map-dot:not(.footprint-map-cluster)').evaluateAll(elements => elements.length > 0 && elements.every(el => { const width = el.getBoundingClientRect().width; return width > 0 && width <= 10; }))).toBe(true);
    await expect.poll(() => page.locator('.footprint-map-hit').first().evaluate(el => el.getBoundingClientRect().width)).toBe(44);
    const active = page.locator('.footprint-map-dot[data-active="true"]');
    await expect(active).toHaveCSS('width', '10px');
    await expect(active).toHaveCSS('box-shadow', /0px 0px 0px 8px/);
    await page.screenshot({ path: testInfo.outputPath('detail.png'), fullPage: true });
    const reads = state.reads;
    await page.getByRole('button', { name: '编辑生活足迹', exact: true }).click();
    const dialog = page.locator('.record-edit-page');
    await expect(dialog.locator('.map-lens, .glass-lens')).toHaveCount(0);
    await expect(dialog.locator('[aria-label$="精度"]')).toHaveCount(0);
    await dialog.locator('[aria-label="备注"] textarea').fill('');
    state.failSave = true;
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('模拟保存失败');
    await expect(dialog.locator('[aria-label="地点"] input')).toHaveValue('丁香公寓');
    state.failSave = false;
    const ongoing = dialog.getByRole('switch', { name: '至今', exact: true });
    await expect(ongoing).toHaveAttribute('aria-checked', 'false');
    await ongoing.click();
    await expect(ongoing).toHaveAttribute('aria-checked', 'true');
    await page.screenshot({ path: testInfo.outputPath('editor.png'), fullPage: true });
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.writes.at(-1).remark).toBeNull(); expect(state.reads).toBe(reads);
    expect(state.writes.at(-1).endDate).toBe('9999-12-31');
    await expect(page.locator('.footprint-detail')).toContainText('至今');
    await expect(page.locator('.footprint-detail')).not.toContainText('9999');
    await page.getByRole('button', { name: '编辑生活足迹', exact: true }).click();
    await ongoing.click();
    await expect(ongoing).toHaveAttribute('aria-checked', 'false');
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('完整日期');
    await selectCalendarDate(page, dialog.getByRole('button', { name: '结束', exact: true }), '2020-06-30');
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.writes.at(-1).endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(state.writes.at(-1).endDate).not.toBe('9999-12-31');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.sdkRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('生活足迹旧搜索不覆盖新结果、手动选点与备注新增', async ({ page, apiMock }) => {
  const earlier = Promise.withResolvers();
  const state = await setup(page, apiMock, { searchGate: keyword => keyword === '旧搜索' ? earlier.promise : null });
  await page.getByRole('button', { name: '新增生活足迹', exact: true }).click();
  const dialog = page.locator('.record-edit-page');
  const dateControls = page.locator('.footprint-date-row .form-field-date-input');
  await expect(dateControls).toHaveCount(2);
  const [startDate, endDate] = await dateControls.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
  expect(startDate).toBeGreaterThanOrEqual(44);
  expect(Math.abs(startDate - endDate)).toBeLessThanOrEqual(1);
  for (const control of await dateControls.all()) {
    const box = await control.boundingBox();
    const label = await control.locator('.form-field-picker-value').boundingBox();
    expect(Math.abs(label.y + label.height / 2 - box.y - box.height / 2)).toBeLessThanOrEqual(1);
  }
  await expect(dialog.locator('[aria-label$="精度"]')).toHaveCount(0);
  const name = dialog.locator('[aria-label="地点"] input');
  const oldResponse = page.waitForResponse(response => new URL(response.url()).searchParams.get('keyword') === '旧搜索');
  try {
    await name.fill('旧搜索');
    await expect.poll(() => state.searches.includes('旧搜索')).toBe(true);
    await name.fill('新搜索');
    await expect(dialog.locator('.location-option')).toContainText('新搜索结果');
  } finally { earlier.resolve(); }
  await (await oldResponse).finished();
  await expect(dialog.locator('.location-option')).toContainText('新搜索结果');
  await dialog.locator('.location-option').click();
  await expect(dialog.getByRole('button', { name: '确认位置', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '确认位置', exact: true }).click();
  await dialog.locator('[aria-label="备注"] textarea').fill('新的备注');
  await selectCalendarDate(page, dialog.getByRole('button', { name: '开始', exact: true }), '2020-08-01');
  await expect(dialog.locator('.calendar-trigger[aria-label="开始"]')).not.toContainText('请选择');
  // 已确认的地图可拖动浏览，只有显式调整才能改变已选坐标。
  await dialog.locator('.footprint-h5-canvas').click({ position: { x: 90, y: 110 } });
  await dialog.getByRole('button', { name: '调整位置', exact: true }).click();
  expect(state.reverseCalls).toHaveLength(0);
  await dialog.locator('.footprint-h5-canvas').click({ position: { x: 90, y: 110 } });
  await expect(dialog).toContainText('位置已确认');
  await expect.poll(() => state.reverseCalls.length).toBe(1);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.records).toHaveLength(4);
  expect(state.writes.at(-1)).not.toHaveProperty('ongoing');
  expect(state.writes.at(-1)).not.toHaveProperty('requestKey');
  await expect(page.locator('.footprint-detail')).toContainText('至今');
  await expect(page.locator('.footprint-detail')).not.toContainText('9999');
  expect(state.writes.at(-1).startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(state.writes.at(-1).providerUid).toBeNull();
  expect(state.writes.at(-1)).toMatchObject({ remark: '新的备注', placeName: '新搜索结果', endDate: '9999-12-31', coordinateSystem: 'GCJ02' });
});


for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`生活足迹加载空态及失败重试布局 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const region = page.locator('.footprint-map-region');
    const list = page.getByLabel('生活足迹记录', { exact: true });
    const mapLoading = region.locator('.footprint-map[aria-busy="true"]');
    const firstRead = Promise.withResolvers(), config = Promise.withResolvers();
    let state, initial, listTop;
    try {
      state = await setup(page, apiMock, { readGate: firstRead.promise, configGate: config.promise, records: [] });
      await expect(mapLoading).toBeVisible();
      const nav = page.locator('.footprint-nav');
      await expect(nav).not.toContainText('生活足迹');
      const back = await stableBox(nav);
      expect(back.width).toBe(back.height);
      await expect(button(page, '时间线')).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.dock-count')).toHaveText('');
      await expect(page.locator('.footprint-page .loading-indicator')).toHaveCount(0);
      await expect(region.locator('.map-tools, .map-zoom')).toHaveCount(0);
      await button(page, '时间线').click();
      await expect(mapLoading).toBeVisible();
      await expect(region.locator('.loading-track, .loading-spinner')).toHaveCount(0);
      await expect(list).toHaveAttribute('aria-busy', 'true');
      await waitForMotion(page);
      initial = await stableBox(region);
      listTop = (await stableBox(list)).y;
      await page.screenshot({ path: testInfo.outputPath('loading.png'), animations: 'disabled' });
      config.resolve();
      await expect(region.locator('.tencent-fixture-canvas[data-ready="true"]')).toBeVisible();
      await expect(list).toHaveAttribute('aria-busy', 'true');
      expect(await stableBox(region)).toEqual(initial);
    } finally {
      config.resolve();
      firstRead.resolve();
    }
    await expect(list.getByText('暂无足迹', { exact: true })).toBeVisible();
    await expect(mapLoading).toHaveCount(0);
    expect(await stableBox(region)).toEqual(initial);
    expect((await stableBox(list)).y).toBe(listTop);
    await page.screenshot({ path: testInfo.outputPath('empty.png'), animations: 'disabled' });
    await expect(page.locator('.footprint-map-hit')).toHaveCount(0);
    await button(page, '收起面板').click();
    await expect(button(page, '记录第一个地点')).toBeVisible();
    await page.getByRole('button', { name: '返回', exact: true }).click();
    state.failRead = true;
    await page.getByRole('button', { name: '生活足迹', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('模拟读取失败');
    expect(await stableBox(region)).toEqual(initial);
    await expect(mapLoading).toHaveCount(0);
    const mapInstance = await region.locator('canvas').getAttribute('data-map-instance');
    state.failRead = false;
    state.records = [initialRecords()[0]];
    state.records[0].placeName = '用于检查换行的较长住所名称'.repeat(3);
    state.records[0].remark = '用于检查完整阅读的较长备注。'.repeat(80);
    const retry = Promise.withResolvers();
    state.readGate = retry.promise;
    try {
      await page.getByRole('button', { name: '重试', exact: true }).click();
      await expect(list).toHaveAttribute('aria-busy', 'true');
      await expect(mapLoading).toHaveCount(0);
      await expect(region.locator('canvas')).toHaveAttribute('data-map-instance', mapInstance);
      expect(await stableBox(region)).toEqual(initial);
      expect((await stableBox(list)).y).toBe(listTop);
      await page.screenshot({ path: testInfo.outputPath('retry.png'), animations: 'disabled' });
    } finally {
      retry.resolve();
    }
    await expect(list.getByRole('button', { name: '定位地点 ' + state.records[0].placeName })).toBeVisible();
    await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
    await expect(mapLoading).toHaveCount(0);
    expect(await stableBox(region)).toEqual(initial);
    expect((await stableBox(list)).y).toBe(listTop);
    await page.screenshot({ path: testInfo.outputPath('record.png'), animations: 'disabled' });
    await button(page, '收起面板').click();
    await page.locator('.footprint-map-hit').click();
    const detail = page.locator('.footprint-scroll > .uni-scroll-view > .uni-scroll-view');
    await expect(page.locator('.detail-remark')).toHaveText(state.records[0].remark);
    expect(await detail.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await detail.hover();
    await page.mouse.wheel(0, 420);
    await expect.poll(() => detail.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect(await stableBox(region)).toEqual(initial);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('腾讯底图失败后重建恢复，搜索关闭时仍可选点', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, { failTiles: true, searchEnabled: false });
  const region = page.locator('.footprint-map-region');
  await expect(page.getByText('底图加载失败', { exact: true })).toBeVisible();
  await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
  const initial = await region.boundingBox();
  state.failTiles = false;
  await page.getByRole('button', { name: '重试底图', exact: true }).click();
  await expect(page.getByText('底图加载失败', { exact: true })).toHaveCount(0);
  await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
  expect((await region.boundingBox()).height).toBe(initial.height);
  await page.getByRole('button', { name: '新增生活足迹', exact: true }).click();
  const dialog = page.locator('.record-edit-page');
  await dialog.locator('[aria-label="地点"] input').fill('手动选点');
  await selectCalendarDate(page, dialog.getByRole('button', { name: '开始', exact: true }), '2020-08-01');
  await dialog.locator('.footprint-h5-canvas').click({ position: { x: 130, y: 110 } });
  await expect(dialog).toContainText('位置已确认');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes.at(-1).coordinateSystem).toBe('GCJ02');
  expect(state.sdkRequests).toEqual([]);
});


test('腾讯地图缩放与编辑共用 SDK，不暴露 Key', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await setup(page, apiMock, { records: [], searchEnabled: false });
  await page.getByRole('button', { name: '新增生活足迹', exact: true }).click();
  const dialog = page.locator('.record-edit-page');
  await expect(dialog.getByRole('button', { name: '缩小地图', exact: true })).toHaveCount(0);
  await dialog.locator('.footprint-h5-canvas').hover();
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 100);
  await expect(dialog.locator('.tencent-fixture-canvas[data-ready="true"]')).toHaveCount(1);
  expect(state.tencentRequests).toHaveLength(1);
  const proxy = await page.evaluate(() => window._TMapSecurityConfig.serviceHost);
  expect(proxy).toBe(new URL('/api/life-footprints/map/tencent-proxy', test.info().project.use.baseURL).href);
  expect(state.invalidTileRequests).toEqual([]);
  await expect(dialog.getByText('底图加载失败', { exact: true })).toHaveCount(0);
});

test('缺少地区的旧足迹可按坐标补充，识别失败、取消、保存和统计联动', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const source = { ...initialRecords()[0], city: null, regionCode: null };
  const state = await setup(page, apiMock, { records: [source], failReverse: true,
    reverseRegion: { region: { districtCode: '330106', townCode: null, townName: null }, city: '' } });
  await button(page, '统计').click();
  await expect(page.locator('.stat-total')).toHaveText(['0', '0', '1']);
  await button(page, '查看未识别省份的1条足迹').click();
  const edit = page.getByRole('button', { name: /^编辑时间段/ });
  await edit.click();
  const editor = page.locator('.record-edit-page');
  const identify = button(editor, '识别地区');
  await expect(identify).toBeEnabled();
  await waitForMotion(page);
  expect(state.reverseCalls).toEqual([]);
  await page.screenshot({ path: info.outputPath('identify.png') });
  await identify.click();
  await expect(editor).toContainText('模拟地区识别失败');
  state.failReverse = false;
  const pending = Promise.withResolvers();
  state.reverseGate = pending.promise;
  try {
    await identify.click();
    await expect(button(editor, '保存')).toBeDisabled();
    await expect.poll(() => state.reverseCalls.length).toBe(2);
    await button(editor, '取消').click();
    await expect(editor).toHaveCount(0);
  } finally { pending.resolve(); }
  expect(state.writes).toEqual([]);
  await edit.click();
  await expect(identify).toBeEnabled();
  await identify.click();
  await expect(editor.getByRole('button', { name: '市', exact: true })).toContainText('杭州市');
  await expect(editor).toContainText('已识别为杭州市，保存后生效');
  await expect(editor).toContainText('位置已确认');
  await editor.getByRole('button', { name: '地区（选填）', exact: true }).scrollIntoViewIfNeeded();
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('identified.png') });
  expect(state.writes).toEqual([]);
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  const { id, ...original } = source;
  expect(state.writes).toEqual([{ ...original, regionCode: '3301', city: '杭州市' }]);
  expect(state.reverseCalls).toEqual(Array(3).fill({ longitude: source.longitude, latitude: source.latitude }));
  await expect(page.locator('.cluster-title')).toHaveCount(0);
  await button(page, '统计').click();
  await expect(page.locator('.stat-total')).toHaveText(['1', '1', '1']);
  await expect(button(page, '查看浙江省的1条足迹')).toContainText('杭州市');
});

test('识别地区的迟到响应不会覆盖用户手选的地区和坐标状态', async ({ page, apiMock }) => {
  const source = { ...initialRecords()[0], city: null };
  const pending = Promise.withResolvers();
  const state = await setup(page, apiMock, { records: [source], reverseGate: pending.promise });
  await button(page, '时间线').click();
  await page.getByRole('button', { name: /^编辑时间段/ }).click();
  const editor = page.locator('.record-edit-page');
  const response = page.waitForResponse(r => r.url().includes('/life-footprints/map/reverse?'));
  try {
    await button(editor, '识别地区').click();
    await expect.poll(() => state.reverseCalls.length).toBe(1);
    await chooseCategory(page, '地区（选填）', '北京市');
    await expect(editor.getByRole('button', { name: '市', exact: true })).toContainText('不细分');
  } finally { pending.resolve(); }
  await (await response).finished();
  await expect(editor.getByRole('button', { name: '地区（选填）', exact: true })).toContainText('北京市');
  await button(editor, '保存').click();
  await expect(editor.getByRole('alert')).toContainText('选择并确认地图位置');
  expect(state.writes).toEqual([]);
});

test('四级地区按需加载、失败重试、地址解析上下文与编辑回显', async ({ page, apiMock }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const state = await setup(page, apiMock, { failRegions: true });
  await page.getByRole('button', { name: '新增生活足迹', exact: true }).click();
  const dialog = page.locator('.record-edit-page');
  await expect(dialog.getByRole('alert')).toContainText('模拟地区读取失败');
  state.failRegions = false;
  await dialog.getByRole('button', { name: '重试地区', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await chooseCategory(page, '地区（选填）', '浙江省');
  await expect.poll(() => state.regionCalls.some(path => path.includes('parentCode=33'))).toBe(true);
  await chooseCategory(page, '市', '杭州市');
  await chooseCategory(page, '区/县', '西湖区');
  await chooseCategory(page, '乡镇/街道', '三墩镇');
  await dialog.locator('[aria-label="地点"] input').fill('模拟住所');
  await dialog.locator('[aria-label="详细地址"] input').fill('甲路1号');
  await dialog.getByRole('button', { name: '解析地址到地图', exact: true }).click();
  await expect.poll(() => state.geocodes.at(-1)).toBe('浙江省杭州市西湖区三墩镇甲路1号');
  await dialog.getByRole('button', { name: '确认位置', exact: true }).click();
  await selectCalendarDate(page, dialog.getByRole('button', { name: '开始', exact: true }), '2020-08-01');
  await page.screenshot({ path: testInfo.outputPath('regions-editor.png'), fullPage: true });
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes.at(-1)).toMatchObject({ regionCode: '330106012', city: '杭州市' });
  await page.getByRole('button', { name: '编辑生活足迹', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '乡镇/街道', exact: true })).toContainText('三墩镇');
  await chooseCategory(page, '地区（选填）', '北京市');
  await expect(dialog.getByRole('button', { name: '市', exact: true })).toContainText('不细分');
  await expect(dialog).toContainText('点选地图标记具体位置');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('选择并确认地图位置');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
});


test('腾讯 SDK 失败可重试', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, { failSdk: true });
  await expect(page.getByText('地图暂不可用', { exact: true })).toBeVisible();
  state.failSdk = false;
  await page.getByRole('button', { name: '重试地图', exact: true }).click();
  await expect(page.locator('.tencent-fixture-canvas[data-ready="true"]')).toHaveCount(1);
  await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
  expect(state.tencentRequests).toHaveLength(2);
});

test('未配置腾讯地图时不加载 SDK，配置恢复后可单独重试', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, { tencentEnabled: false });
  await expect(page.getByText('地图暂不可用', { exact: true })).toBeVisible();
  expect(state.tencentRequests || []).toEqual([]);
  const gate = Promise.withResolvers();
  state.configGate = gate.promise;
  state.tencentEnabled = true;
  try {
    await page.getByRole('button', { name: '重试地图', exact: true }).click();
    await expect(page.locator('.footprint-map')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.period-place')).toHaveCount(3);
  } finally { gate.resolve(); }
  await expect(page.locator('.tencent-fixture-canvas[data-ready="true"]')).toBeVisible();
  expect(state.tencentRequests).toHaveLength(1);
  expect(state.reads).toBe(1);
});


test.describe('地图触屏与刷新保持视角', () => {
  test.use({ hasTouch: true });
  async function pull(page, locator, offsetY) {
    await waitForMotion(page);
    // 动效结束后再取坐标，避免用等待前的位置把列表手势发到拦截触摸的地图上。
    const box = await stableBox(locator);
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + box.width / 2, start = box.y + offsetY;
    // 列表标题靠近屏幕底部，完整手势须留在视口内并超过原生刷新阈值。
    const distance = Math.min(180, page.viewportSize().height - start - 1);
    try {
      expect(distance).toBeGreaterThanOrEqual(100);
      await expect.poll(() => locator.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), { x, y: start }), { message: '下拉手势起点应命中目标区域' }).toBe(true);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start, id: 0 }] });
      for (const progress of [0.2, 0.4, 0.7, 1]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: start + distance * progress, id: 0 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await cdp.detach();
    }
  }
  async function panDown(page, map, offsetY) {
    const canvas = map.locator('.tencent-fixture-canvas');
    const latitude = () => canvas.evaluate(el => Number(el.dataset.center.split(',')[1]));
    const before = await latitude();
    await pull(page, map, offsetY);
    await expect.poll(latitude, { message: '向下拖动地图后中心纬度应增大' }).toBeGreaterThan(before);
  }
  test('地图内拖动平移视野且不触发页面刷新，连续缩放保持地图实例', async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const state = await setup(page, apiMock);
    const map = page.locator('.footprint-h5-canvas');
    const canvas = map.locator('.tencent-fixture-canvas');
    await expect(canvas).toHaveAttribute('data-ready', 'true');
    await expect(button(page, '放大地图')).toBeVisible();
    const initialZoom = Number(await canvas.getAttribute('data-zoom'));
    await map.hover();
    for (let i = 1; i <= 8; i++) { await page.mouse.wheel(0, -100); await expect(canvas).toHaveAttribute('data-zoom', String(initialZoom + i)); }
    await expect(canvas).toHaveAttribute('data-zoom', String(initialZoom + 8));
    const reads = state.reads;
    await panDown(page, map, 90);
    await button(page, '时间线').click();
    await expect(page.locator('.footprint-feed')).toBeVisible();
    await panDown(page, map, 90);
    await waitForMotion(page);
    expect(state.reads).toBe(reads);
    await expect(canvas).toHaveAttribute('data-map-instance', '1');
    await expect(canvas).toHaveAttribute('data-zoom', String(initialZoom + 8));
  });
  test('新增足迹时拖动地图不滚动表单或触发选点', async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    const state = await setup(page, apiMock);
    await button(page, '新增生活足迹').click();
    const map = page.locator('.record-edit-page .footprint-h5-canvas');
    await expect(map.locator('.tencent-fixture-canvas')).toHaveAttribute('data-ready', 'true');
    await map.scrollIntoViewIfNeeded();
    const before = await stableBox(map);
    await panDown(page, map, 60);
    expect((await stableBox(map)).y).toBeCloseTo(before.y, 0);
    expect(state.reverseCalls).toHaveLength(0);
    await expect(map.locator('.footprint-map-hit')).toHaveCount(0);
  });
  test('页面主动下拉刷新相同地图配置时保留缩放和实例', async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const state = await setup(page, apiMock);
    const map = page.locator('.footprint-h5-canvas');
    const canvas = map.locator('.tencent-fixture-canvas');
    await expect(canvas).toHaveAttribute('data-ready', 'true');
    await expect(button(page, '放大地图')).toBeVisible();
    const initialZoom = Number(await canvas.getAttribute('data-zoom'));
    await map.hover();
    for (let i = 1; i <= 8; i++) { await page.mouse.wheel(0, -100); await expect(canvas).toHaveAttribute('data-zoom', String(initialZoom + i)); }
    const reads = state.reads;
    await button(page, '时间线').click();
    // 从列表标题下拉，地图保持原有视角。
    const scroller = page.locator('.footprint-scroll > .uni-scroll-view > .uni-scroll-view');
    await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(0);
    await pull(page, page.locator('.period-heading').first(), 10);
    await expect.poll(() => state.reads).toBeGreaterThan(reads);
    await expect(page.getByRole('status', { name: '更新足迹记录', exact: true })).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-map-instance', '1');
    await expect(canvas).toHaveAttribute('data-zoom', String(initialZoom + 8));
  });

  for (const empty of [false, true]) test('下拉刷新失败保留' + (empty ? '空态' : '列表') + '，只重试足迹请求', async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const state = await setup(page, apiMock, { records: empty ? [] : initialRecords() });
    const list = page.locator('.footprint-scroll');
    await button(page, '时间线').click();
    const content = list.locator(empty ? '.period-empty' : '.period-place').first();
    const map = page.locator('.footprint-map-region');
    const gate = Promise.withResolvers();
    await expect(content).toBeVisible();
    await waitForMotion(page);
    const original = await stableBox(content);
    const before = await stableBox(map);
    state.readGate = gate.promise;
    state.failRead = true;
    try {
      await pull(page, list, 16);
      await expectAnnouncementOnly(list.getByRole('status', { name: '更新足迹记录' }));
      await expect(content).toBeVisible();
      expect(await stableBox(map)).toEqual(before);
    } finally { gate.resolve(); }
    await expect(list.getByRole('alert')).toHaveAttribute('aria-label', /模拟读取失败/);
    await expect.poll(async () => (await content.boundingBox()).y).toBeCloseTo(original.y, 0);
    const configReads = state.configReads;
    const retry = list.getByRole('button', { name: '重试', exact: true });
    if (!empty) {
      const edit = list.getByRole('button', { name: /^编辑时间段/ }).first();
      const box = await edit.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual((await retry.boundingBox()).x);
    }
    await page.screenshot({ path: info.outputPath('refresh-failed.png'), animations: 'disabled' });
    state.records = [initialRecords()[1]];
    state.failRead = false;
    await retry.click();
    await expect(list.locator('.period-place')).toHaveCount(1);
    await expect(list.locator('.period-place')).toContainText('文三路254号院');
    expect(state.configReads).toBe(configReads);
    expect(state.reads).toBe(3);
    expect(await stableBox(map)).toEqual(before);
  });
});


for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`时间线与地图自适应布局、地点联动和编辑 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const records = initialRecords();
    // 首组单行，次组两个地点，分别核对初载骨架高度和同段地点定位。
    records[1].startDate = records[0].startDate;
    records[1].endDate = records[0].endDate;
    const firstRead = Promise.withResolvers();
    const state = await setup(page, apiMock, { records, readGate: firstRead.promise });
    await button(page, '时间线').click();
    const list = page.locator('.footprint-period-list');
    let card, nextTop;
    try {
      await expect(list.locator('.skeleton-card').first()).toBeVisible();
      await waitForMotion(page);
      card = await stableBox(list.locator('.skeleton-card').first());
      nextTop = (await stableBox(list.locator('.period-block').nth(1))).y;
    } finally { firstRead.resolve(); }
    await expect(list.locator('.period-block')).toHaveCount(2);
    await expect(list.locator('.period-place')).toHaveCount(3);
    expect(await stableBox(list.locator('.period-card').first())).toEqual(card);
    expect((await stableBox(list.locator('.period-block').nth(1))).y).toBe(nextTop);
    await expect(list.locator('.period-time')).toHaveText(['2023.05.01 — 至今', '2016.01.01 — 2019.06.01']);
    await expect(list).not.toContainText('9999');
    const mapBox = await expectFullMap(page);
    const feed = await page.locator('.footprint-feed').boundingBox();
    if (width < 720) {
      expect(feed.width).toBe(mapBox.width);
      expect(feed.y).toBeGreaterThan(mapBox.height / 2);
      expect(feed.y + feed.height).toBe(mapBox.height);
    } else {
      expect(feed.x + feed.width).toBeLessThan(mapBox.width / 2);
      expect(feed.y).toBeGreaterThan(0);
    }
    await expect(list.locator('.period-place').first()).toBeInViewport({ ratio: 1 });
    await list.getByRole('button', { name: '查看时间段 2016.01.01 — 2019.06.01', exact: true }).click();
    await expect(list.locator('.selected-row')).toHaveCount(2);
    await expect(page.locator('.tencent-fixture-canvas')).toHaveAttribute('data-zoom', /1[0-9]/);
    await page.getByRole('button', { name: '查看全部地点', exact: true }).click();
    await expect(list.locator('.selected-row')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('period-list.png'), fullPage: true });
    await list.getByRole('button', { name: '定位地点 丁香公寓', exact: true }).click();
    await expect(page.locator('.footprint-detail')).toContainText('丁香公寓');
    await expect(list.getByRole('button', { name: '定位地点 丁香公寓', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(list.locator('.detail-remark')).toBeInViewport();
    expect(await page.locator('.footprint-map-region').boundingBox()).toEqual(mapBox);
    await expectFocused(page, records[0].placeName);
    await list.getByRole('button', { name: '编辑时间段 2016.01.01 — 2019.06.01', exact: true }).click();
    const chooser = page.getByRole('dialog', { name: '选择要编辑的地点', exact: true });
    await expect(chooser).toBeVisible();
    await waitForMotion(page);
    await page.screenshot({ path: testInfo.outputPath('chooser.png'), animations: 'disabled' });
    await chooser.getByRole('button', { name: '编辑地点 丁香公寓', exact: true }).click();
    const editor = page.getByRole('region', { name: '编辑生活足迹', exact: true });
    await expect(editor.locator('[aria-label="地点"] input')).toHaveValue('丁香公寓');
    await editor.locator('[aria-label="地点"] input').fill('更新后的住所');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(list.getByRole('button', { name: '定位地点 更新后的住所', exact: true })).toHaveCount(1);
    await expect(list.locator('.period-block')).toHaveCount(2);
    expect(state.records.find(record => record.id === records[1].id).placeName).toBe('文三路254号院');
    await list.getByRole('button', { name: '编辑时间段 2023.05.01 — 至今', exact: true }).click();
    await expect(editor.locator('[aria-label="地点"] input')).toHaveValue('跑马场巷小区');
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('地图配置慢或失败不阻塞阅读，重试后回到最后选中的地点', async ({ page, apiMock }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const config = Promise.withResolvers();
  const state = await setup(page, apiMock, { configGate: config.promise, failConfig: true });
  const list = page.locator('.footprint-scroll');
  const region = page.locator('.footprint-map-region');
  try {
    await expect(region.locator('.footprint-map')).toHaveAttribute('aria-busy', 'true');
    await button(page, '时间线').click();
    await expect(list.locator('.period-place')).toHaveCount(3);
    await button(list, '定位地点 丁香公寓').click();
    await expect(list.locator('.detail-address')).toHaveText(state.records[0].address);
    await expect(list.getByRole('button', { name: '编辑生活足迹' })).toBeEnabled();
  } finally { config.resolve(); }
  await expect(region.getByRole('alert')).toContainText('地图配置读取失败');
  await button(list, '定位地点 跑马场巷小区').click();
  await expect(list.locator('.detail-address')).toHaveText(state.records[2].address);
  await page.screenshot({ path: testInfo.outputPath('map-offline.png') });
  state.failConfig = false;
  await region.getByRole('button', { name: '重试地图' }).click();
  const canvas = region.locator('canvas');
  await expectFocused(page, state.records[2].placeName);
  await expect(canvas).toHaveAttribute('data-zoom', '16');
  expect(state.reads).toBe(1);
  expect(state.configReads).toBe(2);
  await expect(list.locator('.detail-address')).toHaveText(state.records[2].address);
});

test('手机全屏地图、展开时间线和重新显示地图保留选中地点', async ({ page, apiMock }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const state = await setup(page, apiMock);
  const map = page.locator('.footprint-map-region');
  const first = await expectFullMap(page);
  const cluster = button(page, '3条地点记录');
  const before = await stableBox(cluster);
  await expect(page.locator('.footprint-feed')).toHaveCount(0);
  await map.getByRole('button', { name: '放大地图', exact: true }).click();
  await expect(map.locator('canvas')).toHaveAttribute('data-zoom', '4');
  await map.getByRole('button', { name: '缩小地图', exact: true }).click();
  await expect(map.locator('canvas')).toHaveAttribute('data-zoom', '3');
  await expect(map.locator('canvas')).toHaveAttribute('data-map-instance', '1');
  await page.screenshot({ path: testInfo.outputPath('expanded.png') });
  await button(page, '时间线').click();
  await expect(page.locator('.period-place').first()).toBeInViewport();
  await expectFocused(page, '3条地点记录');
  await button(page, '收起面板').click();
  await expect.poll(async () => (await cluster.boundingBox())?.y).toBeCloseTo(before.y, 0);
  await button(page, '时间线').click();
  expect(await stableBox(map)).toEqual(first);
  await page.getByRole('button', { name: '只看时间线' }).click();
  await expect(map).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.feed-full')).toBeVisible();
  await expect(page.locator('.footprint-nav .map-lens, .footprint-add .map-lens')).toHaveCount(0);
  await page.getByRole('button', { name: '查看地点 跑马场巷小区' }).click();
  await expect(page.locator('.detail-address')).toHaveText(state.records[2].address);
  await page.screenshot({ path: testInfo.outputPath('timeline.png') });
  await page.getByRole('button', { name: '显示地图' }).click();
  await expect(page.locator('.footprint-nav .map-lens, .footprint-add .map-lens')).toHaveCount(2);
  await expect(map.locator('canvas')).toHaveAttribute('data-zoom', '16');
  await expect(map.locator('canvas')).toHaveAttribute('data-map-instance', '1');
  await expect(page.locator('.detail-address')).toHaveText(state.records[2].address);
  await expect(page.locator('.detail-remark')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: '返回中国地图' }).click();
  await expect(map.locator('canvas')).toHaveAttribute('data-zoom', '3');
  await expect(page.locator('.detail-address')).toHaveCount(0);
  await expect(page.locator('.footprint-map-hit')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '3条地点记录', exact: true })).toBeInViewport({ ratio: 1 });
  expect(state.reads).toBe(1);
});

test('地图标记与倒序长时间线双向定位，展开和收起面板后末条详情仍可见', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const [start, , end] = initialRecords();
  const other = Array.from({ length: 12 }, (_, index) => {
    const month = String(index + 1).padStart(2, '0');
    return { ...start, id: String(7100000000000000000n + BigInt(index)), placeName: '青禾小院 ' + month,
      startDate: '2020-' + month + '-01', endDate: '2020-' + month + '-20' };
  });
  await setup(page, apiMock, { records: [{ ...start, longitude: 121.45, latitude: 31.21 }, ...other, end] });
  await page.getByRole('button', { name: '14条地点记录', exact: true }).click();
  await expect(page.locator('.group-record')).toHaveCount(14);
  await button(page, start.placeName).click();
  const detail = page.locator('.footprint-detail');
  await expect(detail.locator('.detail-address')).toHaveText(start.address);
  for (const action of ['只看时间线', '显示地图']) {
    await expect(detail.locator('.period-time')).toBeInViewport({ ratio: 1 });
    await expect(detail.locator('.detail-remark')).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: action, exact: true }).click();
  }
  await expect(detail.locator('.detail-remark')).toBeInViewport({ ratio: 1 });
  await button(page, '定位地点 ' + end.placeName).click();
  await expect(detail.locator('.detail-address')).toHaveText(end.address);
  await expect(detail.locator('.period-time')).toBeInViewport({ ratio: 1 });
});

test('新地点底图未就绪不能盲目确认，恢复后保留名称、地址和草稿', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, { failTiles: true });
  await page.getByRole('button', { name: '新增生活足迹' }).click();
  const editor = page.locator('.record-edit-page');
  await expect(editor.getByRole('alert')).toContainText('底图加载失败');
  await selectCalendarDate(page, editor.getByRole('button', { name: '开始', exact: true }), '2020-08-01');
  await editor.locator('[aria-label="地点"] input').fill('自定义名称');
  await editor.locator('[aria-label="详细地址"] input').fill('示例路1号2单元');
  await editor.getByRole('button', { name: '解析地址到地图' }).click();
  const confirm = editor.getByRole('button', { name: '确认位置' });
  await expect(confirm).toBeDisabled();
  await editor.getByRole('button', { name: '保存' }).click();
  await expect(editor.locator('.record-edit-error')).toContainText('选择并确认地图位置');
  expect(state.writes).toHaveLength(0);
  state.failTiles = false;
  await editor.getByRole('button', { name: '重试底图' }).click();
  await expect(editor.locator('canvas')).toHaveAttribute('data-center', '120.132,30.279');
  await confirm.click();
  await editor.getByRole('button', { name: '保存' }).click();
  await expect(editor).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({ placeName: '自定义名称', address: '示例路1号2单元', longitude: 120.132, latitude: 30.279 });
});

test('地图不可用时已有记录仍可改备注和删除，重复提交去重，失败可重试', async ({ page, apiMock }, testInfo) => {
  const state = await setup(page, apiMock, { failSdk: true });
  const source = state.records[0];
  await button(page, '定位地点 ' + source.placeName).click();
  const edit = page.getByRole('button', { name: '编辑生活足迹', exact: true });
  await edit.click();
  const editor = page.locator('.record-edit-page');
  await expect(editor.getByText('地图暂不可用')).toBeVisible();
  await editor.locator('[aria-label="备注"] textarea').fill('仍能修改这一条');
  const save = editor.getByRole('button', { name: '保存', exact: true });
  const saving = Promise.withResolvers();
  state.saveGate = saving.promise;
  try {
    await save.dblclick();
    await expect(save).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => state.writes.length).toBe(1);
  } finally { saving.resolve(); }
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.detail-remark')).toHaveText('仍能修改这一条');
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({ longitude: source.longitude, latitude: source.latitude, providerUid: source.providerUid });
  await edit.click();
  state.failDelete = true;
  await editor.getByRole('button', { name: '删除', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '删除' });
  await expect(panel).toContainText(source.placeName);
  await page.screenshot({ path: testInfo.outputPath('delete-while-offline.png') });
  const confirm = panel.getByRole('button', { name: '确定', exact: true });
  await confirm.click();
  await expect(panel.getByRole('alert')).toContainText('模拟删除失败');
  expect(state.records).toHaveLength(3);
  state.failDelete = false;
  const deleting = Promise.withResolvers();
  state.deleteGate = deleting.promise;
  try {
    await confirm.dblclick();
    await expect(confirm).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => state.deletes.length).toBe(2);
  } finally { deleting.resolve(); }
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.period-place')).toHaveCount(2);
  await button(page, '统计').click();
  await expect(page.locator('.stat-caption')).toContainText('2 条足迹');
  await expect(page.locator('.stat-count')).toHaveText('2 条');
  expect(state.deletes).toEqual([source.id, source.id]);
  expect(state.reads).toBe(1);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`同一位置多条足迹，长列表可滚动选择和取消 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    const original = initialRecords()[0];
    const records = Array.from({ length: 18 }, (_, index) => ({
      ...original, id: String(8100000000000000000n + BigInt(index)), placeName: '青禾小院 ' + (index + 1) + ' 号楼',
      address: '杭州市西湖区示例路 ' + (index + 1) + ' 号，' + '用于检查多行地址的模拟文字'.repeat(4),
    }));
    const state = await setup(page, apiMock, { records });
    await page.getByRole('button', { name: '18条地点记录', exact: true }).click();
    await expect(page.locator('.group-record')).toHaveCount(18);
    await page.getByRole('button', { name: '显示全部', exact: true }).click();
    const choose = page.getByRole('button', { name: /^编辑时间段/ });
    await choose.click();
    const dialog = page.getByRole('dialog', { name: '选择要编辑的地点' });
    await expect(dialog.locator('.edit-choice')).toHaveCount(18);
    await waitForMotion(page);
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('long-chooser.png') });
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await choose.click();
    await waitForMotion(page);
    const last = dialog.locator('.edit-choice').last();
    await expect(last).not.toBeInViewport();
    await dialog.locator('.edit-choice').first().hover();
    await page.mouse.wheel(0, 10000);
    await expect(last).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('long-chooser-end.png') });
    await last.click();
    const editor = page.locator('.record-edit-page');
    await expect(editor.locator('[aria-label="地点"] input')).toHaveValue(records.at(-1).placeName);
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.locator('.period-place')).toHaveCount(18);
    expect(state.writes).toHaveLength(0);
  });
}

test('编辑深链详情失败可独立重试，延迟配置就绪后只搜索最后输入的关键词', async ({ page, apiMock }) => {
  const gate = Promise.withResolvers();
  const state = await setupMapFixture(page, apiMock, { failDetail: true, configGate: gate.promise });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'synthetic-footprint'));
  const editor = page.locator('.record-edit-page');
  try {
    await page.goto('/#/pages/life-footprints/edit?id=' + state.records[0].id);
    await expect(editor.getByRole('alert')).toContainText('模拟详情失败');
    await expect(editor.getByRole('button', { name: '保存' })).toHaveCount(0);
    state.failDetail = false;
    await editor.getByRole('button', { name: '重试', exact: true }).click();
    const input = editor.locator('[aria-label="地点"] input');
    await expect(input).toHaveValue(state.records[0].placeName);
    await input.fill('旧搜索');
    await input.fill('新搜索');
    expect(state.searches).toHaveLength(0);
  } finally { gate.resolve(); }
  await expect(editor.locator('.location-option')).toContainText('新搜索结果');
  expect(state.searches).toEqual(['新搜索']);
});
