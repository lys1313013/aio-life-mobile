const { exerciseTypes: exerciseDirectory } = require('./support/exercise-types');
const { attachmentKey } = require('./fixtures.js');
const { waitForMotion } = require('./support/motion');
const { dismissModal } = require('./modal');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures.js');
const { pullDown } = require('./gestures.js');
const spacing = require('../../src/styles/spacing.json');
const typography = require('../../src/styles/typography.json');
const palettes = require('../../src/theme.json');
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
async function setup(page, options = {}) {
  const state = { queries: 0, ranges: [], creates: [], updates: [], updateIds: [], deletes: 0, profiles: 0, relatedQueries: [], relatedUpdates: [], coverAuth: [], failRefresh: false, failSave: false, failDelete: false, detailFailure: false, full: false,
    records: [{ id: '9223372036854775807', date: today, categoryId: '2', startMinute: 540, endMinute: 599, title: '晨间运动', description: '保留原有备注', exercises: [{ id: '9223372036854775001', exerciseTypeId: '9223372036854775806', exerciseCount: 20, description: '三组' }], relateId: '9223372036854775805', relateType: 1 }] };
  Object.assign(state, options);
  await page.route(`${test.info().project.use.baseURL}/api/**`, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = dashboardFixture(path);
    if (['/api/timeTrackerCategory/list', '/api/timeTrackerCategory/all'].includes(path) && state.categories) data = state.categories;
    if (path === '/api/auth/login') data = { accessToken: 'time-fixture' };
    if (path === '/api/user/info') { state.profiles++; data = { id: '1', nickname: '时迹测试用户' }; }
    if (path === '/api/timeRecord/query') {
      state.queries++;
      if (state.failRefresh) return route.abort();
      data = state.records.filter(r => r.date === url.searchParams.get('date'));
    }
    if (path === '/api/timeRecord/queryByDateRange') {
      state.ranges.push([url.searchParams.get('startDate'), url.searchParams.get('endDate')]);
      data = state.records.filter(r => r.date >= url.searchParams.get('startDate') && r.date <= url.searchParams.get('endDate'));
    }
    if (path === '/api/timeRecord/recommendNext') data = { records: state.records.filter(r => r.date === url.searchParams.get('date')), recommend: state.full ? null : { categoryId: '1', startMinute: 600, endMinute: 659, ...state.recommendation, date: today } };
    if (path === '/api/timeRecord/relateTypes') data = [{ label: '阅读', value: 1 }, { label: '观影', value: 2 }];
    if (path === '/api/exerciseRecord/types') data = exerciseDirectory(state.exerciseTypes || [{ id: '9223372036854775806', dictLabel: '俯卧撑' }]);
    if (path === '/api/timeRecord' && method === 'POST') {
      state.creates.push(req.postDataJSON());
      await new Promise(resolve => setTimeout(resolve, 200));
      if (state.failSave) return route.fulfill({ status: 503, body: 'unavailable' });
      data = '9223372036854775804'; state.records.push({ ...req.postDataJSON(), id: data });
    }
    const match = path.match(/^\/api\/timeRecord\/(\d+)$/);
    if (match && method === 'GET') {
      if (state.detailFailure) return route.abort();
      data = state.records.find(r => r.id === match[1]);
      if (data) data = { ...data, exerciseVersion: 'opened' };
    }
    if (match && method === 'PUT') {
      const payload = req.postDataJSON(); state.updates.push(payload); state.updateIds.push(match[1]);
      state.records = state.records.map(r => r.id === match[1] ? { ...r, ...payload } : r); data = null;
    }
    if (match && method === 'DELETE') {
      state.deletes++;
      if (state.failDelete) return route.abort();
      state.records = state.records.filter(r => r.id !== match[1]); data = null;
    }
    if (/^\/api\/(read-record|movie)\/page$/.test(path)) {
      state.relatedQueries.push({ ...Object.fromEntries(url.searchParams), statuses: url.searchParams.getAll('statuses') });
      if (state.relatedListFailure) return route.abort();
      let list = state.relatedRecords || [{ id: '9223372036854775803', title: '时间之书', status: 'in_progress' }];
      const selectedStatuses = url.searchParams.getAll('statuses');
      if (selectedStatuses.length) list = list.filter(item => selectedStatuses.includes(item.status));
      if (url.searchParams.get('title')) list = list.filter(item => item.title.includes(url.searchParams.get('title')));
      const current = Number(url.searchParams.get('page'));
      data = { items: list.slice((current - 1) * 24, current * 24), total: list.length };
    }
    const relatedMatch = path.match(/^\/api\/(read-record|movie)\/(\d+)$/);
    if (/^\/api\/(read-record|movie)$/.test(path) && method === 'PUT') {
      const payload = req.postDataJSON();
      state.relatedUpdates.push({ path, payload });
      if (state.relatedSaveFailure) return route.fulfill({ json: { code: 1, message: '状态服务暂不可用' } });
      state.relatedRecords = state.relatedRecords.map(item => item.id === payload.id ? { ...item, ...payload } : item);
      data = null;
    }
    if (relatedMatch) {
      if (state.relatedDetailFailure) return route.abort();
      data = state.relatedRecords?.find(item => item.id === relatedMatch[2]) || { id: relatedMatch[2], title: '时间之书', status: 'in_progress' };
    }
    if (path.startsWith('/api/creative-works/') || path.startsWith('/api/file/preview/')) {
      state.coverAuth.push(req.headers().authorization);
      if (state.coverFailure) return route.abort();
      const colors = ['#294448', '#ba704d', '#59646f', '#836b50', '#234b65', '#6a555f'];
      const index = Number(path.split('/').at(-2)) || 0;
      const coverTitle = state.relatedRecords?.find(item => item.fileId === path.split('/').pop() && path.startsWith('/api/file/preview/') || '/api' + item.coverImgUrl === path)?.title || '时间之书';
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="${colors[index % colors.length]}"/><path d="M0 290 Q110 170 300 250 V400 H0" fill="#ffffff" opacity=".12"/><circle cx="230" cy="90" r="45" fill="#eadaba" opacity=".65"/><text x="26" y="175" font-family="sans-serif" font-size="30" fill="#fff">${coverTitle}</text><text x="28" y="210" font-family="sans-serif" font-size="11" fill="#ddd">AIO LIFE · TEST COVER</text></svg>` });
    }
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('fixture');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
  await page.locator('uni-tabbar').getByText('时迹', { exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑记录 晨间运动' })).toBeVisible();
  return state;
}

async function closeEditor(page) {
  await page.locator('.modal-mask').last().click({ position: { x: 8, y: 8 } });
}
async function switchAwayAndReturn(page) {
  for (const visibility of ['hidden', 'visible']) {
    await page.evaluate(state => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.visibilityState;
    }, visibility);
  }
}
async function expectTabBarState(page, original, masked = true) {
  const bar = page.locator('uni-tabbar');
  await expect(bar).toBeVisible();
  const box = await bar.locator('.uni-tabbar').boundingBox();
  if (original) expect(box).toEqual(original);
  // 菜单保留原位；打开弹窗后，四个菜单中心必须实际命中遮罩而非菜单。
  expect(await bar.locator('.uni-tabbar__item').evaluateAll(items => items.map(item => {
    const rect = item.getBoundingClientRect();
    return item.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }))).toEqual(Array(4).fill(!masked));
  await waitForMotion(page);
  for (const mask of await page.locator('.modal-mask:not([data-modal-leaving]), .time-end-mask').all()) {
    const rect = await mask.boundingBox();
    expect(rect.y + rect.height).toBeGreaterThanOrEqual(box.y + box.height - 1);
  }
  return box;
}
async function confirmTimePicker(page) {
  await page.locator('.time-end-panel').getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.locator('.time-end-panel')).toHaveCount(0);
}
async function previousMinute(page, label, delta = -1, dismiss = true) {
  await page.locator(`[aria-label="${label}"]`).click();
  await expect(page.getByRole('dialog', { name: `选择${label}`, exact: true })).toBeVisible();
  await moveTimeWheel(page, 1, delta);
  if (dismiss) await confirmTimePicker(page);
}
async function expectTimeDraft(picker, time) {
  const [hour, minute] = time.split(':');
  await expect(picker.locator('.time-end-hour-scroll [aria-selected="true"]')).toHaveText(hour);
  await expect(picker.locator('.time-end-minute-scroll [aria-selected="true"]')).toHaveText(minute);
}
async function moveTimeWheel(page, columnIndex, delta, beforeRelease) {
  await waitForMotion(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const column = columnIndex === 0
    ? page.locator('.time-end-hour-scroll:visible')
    : page.locator('.time-end-minute-scroll:visible');
  await expect(column).toBeVisible();
  const target = await column.boundingBox();
  const rowHeight = (await column.locator('.time-end-item').first().boundingBox()).height;
  const x = target.x + target.width / 2, y = target.y + target.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  // 移动与停留时长用于真实手势速度；释放后由选中项回到滚轮中心判断吸附完成。
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - delta * rowHeight * step / 6 }] });
    await page.waitForTimeout(50);
  }
  await page.waitForTimeout(200);
  try {
    if (beforeRelease) await beforeRelease();
  } catch (error) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    throw error;
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => {
    const selected = await column.locator('[aria-selected="true"]').boundingBox();
    const viewport = await column.boundingBox();
    return Math.abs(selected.y + selected.height / 2 - viewport.y - viewport.height / 2);
  }).toBeLessThan(1);
  await cdp.detach();
}

async function openWheelEditor(page, apiMock, recommend, records = []) {
  await page.setViewportSize({ width: 440, height: 930 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1',
    JSON.stringify({ type: 'string', data: 'time-wheel-fixture' })));
  const response = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/auth/secondary-lock/menus': response([]),
    'GET /api/menu/visuals': response({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/timeTrackerCategory/list': response([{ id: '1', name: '吃饭', color: '#f59e0b', icon: 'lucide:soup' }]),
    'GET /api/timeRecord/recommendNext': response({ records, recommend }),
    'GET /api/timeRecord/relateTypes': response([]),
    'GET /api/exerciseRecord/types': response([]),
  });
  await page.goto(`/#/pages/time/edit?date=${today}`);
  return page.getByRole('dialog', { name: '记录时间', exact: true });
}

async function flickMinutes(page, scroll, direction) {
  await waitForMotion(page);
  const box = await scroll.boundingBox();
  await scroll.evaluate((el, direction) => {
    el.dataset.peakTop = String(el.scrollTop);
    // 先于滚轮的 scroll 处理器采样，避免把同一次事件里的回正位置误作惯性峰值。
    el.addEventListener('scroll', () => {
      if (direction * (el.scrollTop - Number(el.dataset.peakTop)) > 0) el.dataset.peakTop = String(el.scrollTop);
    }, { capture: true, passive: true });
    el.addEventListener('touchend', () => {
      el.dataset.releaseTop = String(el.scrollTop);
      el.addEventListener('scrollend', () => { el.dataset.stopped = 'true'; }, { once: true });
    }, { once: true });
  }, direction);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    // 用触摸事件时间戳控制拨动速度，松手前不停顿，让浏览器实际执行惯性滚动。
    const start = Date.now() / 1000 - .1;
    for (let step = 0; step <= 6; step++) {
      const x = box.x + box.width / 2, y = box.y + box.height * (.5 + direction * (.35 - .7 * step / 6));
      await cdp.send('Input.dispatchTouchEvent', { type: step ? 'touchMove' : 'touchStart',
        touchPoints: [{ x, y }], timestamp: start + step * .014 });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: start + .09 });
    await expect(scroll).toHaveAttribute('data-stopped', 'true');
  } finally {
    await cdp.detach();
  }
  return box;
}

test('快速拨动分钟后惯性跨小时，选中行与表单预览同步', async ({ page, apiMock }) => {
  const recommend = { date: today, categoryId: '1', startMinute: 1132, endMinute: 1198 };
  const editor = await openWheelEditor(page, apiMock, recommend);
  await editor.getByRole('button', { name: '结束时间', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
  await expectTimeDraft(picker, '19:58');
  const scroll = picker.locator('.time-end-minute-scroll .uni-scroll-view-scrollbar-hidden');
  const row = (await scroll.locator('.time-end-item').first().boundingBox()).height;
  const initialTop = (recommend.endMinute - recommend.startMinute) * row + spacing.inline;
  await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(initialTop);
  const box = await flickMinutes(page, scroll, 1);
  await expect.poll(() => scroll.evaluate((el, { size, initialTop }) => {
    const top = el.scrollTop;
    return top > Number(el.dataset.releaseTop) + size && (top - initialTop) % size === 0;
  }, { size: row, initialTop })).toBe(true);
  const minute = recommend.endMinute + (await scroll.evaluate(el => el.scrollTop) - initialTop) / row;
  expect(minute).toBeGreaterThanOrEqual(1200);
  const expected = [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
  await expectTimeDraft(picker, expected);
  await expect(editor.locator('.compact-time-number').nth(1)).toHaveText(expected);
  const selected = await scroll.locator('[aria-selected="true"]').boundingBox();
  expect(Math.abs(selected.y + selected.height / 2 - box.y - box.height / 2)).toBeLessThan(1);
  await page.screenshot({ path: 'artifacts/time-end-picker/flick-440-light.png' });
  await picker.getByRole('button', { name: '取消', exact: true }).click();
  await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('19:58');
});

test('松手后的惯性在上下禁选边界刹停，只回弹一小段', async ({ page, apiMock }) => {
  const recommend = { date: today, categoryId: '1', startMinute: 593, endMinute: 600 };
  const editor = await openWheelEditor(page, apiMock, recommend, [{ startMinute: 608, endMinute: 659 }]);
  const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
  const scroll = picker.locator('.time-end-minute-scroll .uni-scroll-view-scrollbar-hidden');
  for (const [direction, time] of [[-1, '09:53'], [1, '10:07']]) {
    await editor.getByRole('button', { name: '结束时间', exact: true }).click();
    await expectTimeDraft(picker, '10:00');
    const row = (await scroll.locator('.time-end-item').first().boundingBox()).height;
    const target = spacing.inline + (direction > 0 ? 14 : 0) * row;
    await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(spacing.inline + 7 * row);
    await flickMinutes(page, scroll, direction);
    await expectTimeDraft(picker, time);
    await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(target);
    const [release, peak] = await scroll.evaluate(el => [Number(el.dataset.releaseTop), Number(el.dataset.peakTop)]);
    expect(direction * (target - release)).toBeGreaterThan(row);
    expect(direction * (peak - target)).toBe(spacing.inline);
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText(time);
    await picker.getByRole('button', { name: '取消', exact: true }).click();
    await expect(picker).toHaveCount(0);
  }
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) test(`时间滚轮半行回弹、点击选中与底部操作 ${width} ${colorScheme}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme });
  const state = await setup(page);
  await page.getByRole('button', { name: /^编辑记录 晨间运动(?:，|$)/ }).click();
  const editor = page.getByRole('dialog', { name: '编辑时迹', exact: true });
  await editor.getByRole('button', { name: '结束时间', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
  const scroll = picker.locator('.time-end-minute-scroll .uni-scroll-view-scrollbar-hidden');
  const minuteWheel = picker.locator('.time-end-minute-scroll');
  const centered = async () => {
    const selected = await picker.locator('.time-end-minute-scroll [aria-selected="true"]').boundingBox();
    const viewport = await minuteWheel.boundingBox();
    return Math.abs(selected.y + selected.height / 2 - viewport.y - viewport.height / 2);
  };
  await expect.poll(centered).toBeLessThan(1);
  const wheels = await picker.locator('.time-end-wheels').boundingBox();
  const toolbar = await picker.locator('.time-end-toolbar').boundingBox();
  expect(toolbar.y).toBeGreaterThanOrEqual(wheels.y + wheels.height - 1);
  const now = picker.getByRole('button', { name: '结束时间设为此刻', exact: true });
  const nowBox = await now.boundingBox();
  const pickerBox = await picker.boundingBox();
  const row = await minuteWheel.locator('.time-end-item').first().boundingBox();
  expect(row.height).toBe(spacing.controlMin + spacing.detail);
  expect(pickerBox.width).toBe(Math.min(spacing.controlMin * 9, width - 2 * spacing.overlayInline));
  expect(pickerBox.y + pickerBox.height).toBeLessThanOrEqual(900 - spacing.inline);
  const colon = await picker.locator('.time-end-colon').boundingBox();
  expect(Math.abs(colon.y + colon.height / 2 - wheels.y - wheels.height / 2)).toBeLessThan(1);
  const middle = wheels.x + wheels.width / 2;
  expect(Math.abs(colon.x + colon.width / 2 - middle)).toBeLessThan(1);
  const [hourCenter, minuteCenter] = await picker.evaluate(panel => Array.from(panel.querySelectorAll('.time-end-number-selected'), node => {
    const box = node.getBoundingClientRect();
    return box.x + box.width / 2;
  }));
  expect(Math.abs((hourCenter + minuteCenter) / 2 - middle)).toBeLessThan(1);
  expect(minuteCenter - hourCenter).toBeLessThan(wheels.width / 3);
  expect(minuteCenter - hourCenter).toBeGreaterThan(spacing.controlMin * 2);
  expect(row.width).toBeCloseTo(wheels.width / 2, 0);
  expect(Math.abs(nowBox.x + nowBox.width / 2 - pickerBox.x - pickerBox.width / 2)).toBeLessThan(1);
  const rgb = color => 'rgb(' + color.slice(1).match(/../g).map(hex => parseInt(hex, 16)).join(', ') + ')';
  const pickerText = picker.locator('.time-end-colon, .time-end-action uni-text');
  await expect(pickerText).toHaveCount(4);
  for (const item of await pickerText.all()) {
    await expect(item).toHaveCSS('color', rgb(palettes[colorScheme].navigationColor));
  }
  await expect(picker.getByRole('button', { name: '取消', exact: true })).toBeVisible();
  await expect(picker.getByRole('button', { name: '确定', exact: true })).toBeVisible();
  expect(Math.abs(pickerBox.x + pickerBox.width / 2 - width / 2)).toBeLessThan(1);
  const triggerBox = await editor.getByRole('button', { name: '结束时间', exact: true }).boundingBox();
  expect(Math.abs(pickerBox.y - triggerBox.y - triggerBox.height - spacing.detail)).toBeLessThan(1);
  await expect(picker.locator('.time-end-toolbar')).toHaveCSS('border-top-width', '0px');
  await expect(picker.locator('.time-end-wheel')).toHaveCount(2);
  const selectedNumbers = picker.locator('.time-end-number-selected');
  await expect(selectedNumbers).toHaveCount(2);
  for (const number of await selectedNumbers.all()) {
    await expect(number).toHaveCSS('color', rgb(palettes[colorScheme].tabSelectedColor));
    await expect(number).toHaveCSS('font-size', typography.roles.metric.size + 'px');
    await expect(number).toHaveCSS('font-weight', String(typography.roles.metric.weight));
  }
  const neighbor = minuteWheel.locator('.time-end-number[aria-selected="false"]').first();
  await expect(neighbor).toHaveCSS('font-size', typography.roles['metric-compact'].size + 'px');
  await expect(neighbor).toHaveCSS('line-height', typography.roles.metric.lineHeight + 'px');
  await expect(picker.locator('.time-end-colon')).toHaveCSS('font-size', typography.roles.metric.size + 'px');
  await waitForMotion(page);
  // 真实鼠标滚轮停在同一分钟的半行内：目标值与原来相同，仍必须重新对齐。
  for (const offset of [0.3, -0.3, 0.3]) {
    const original = await scroll.evaluate(element => element.scrollTop);
    await scroll.hover();
    // 回弹可能早于下一次轮询；先监听真实滚动事件，保留对非整格位移的证明。
    await scroll.evaluate((element, original) => {
      element.dataset.wheelMoved = 'false';
      element.addEventListener('scroll', () => {
        element.dataset.wheelMoved = String(element.scrollTop !== original);
      }, { once: true });
    }, original);
    await page.mouse.wheel(0, row.height * offset);
    await expect(scroll).toHaveAttribute('data-wheel-moved', 'true');
    await expect.poll(centered).toBeLessThan(1);
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('09:59');
  }
  // 一次滚动跨过整个渲染窗口再反向回来，中心行、小时和表单预览必须同步。
  for (const [delta, time] of [[123, '12:02'], [-123, '09:59']]) {
    await scroll.hover();
    await page.mouse.wheel(0, delta * row.height);
    await expectTimeDraft(picker, time);
    await expect.poll(centered).toBeLessThan(1);
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText(time);
    expect(await minuteWheel.locator('.time-end-item').count()).toBeLessThan(60);
    const geometry = await scroll.evaluate(el => [el.scrollHeight, el.clientHeight]);
    expect(geometry[0] - geometry[1]).toBe((1439 - state.records[0].startMinute) * row.height + spacing.inline);
  }
  // 真实触摸手势停在非整格，释放后自动选中并吸附。
  await moveTimeWheel(page, 1, 1.65);
  await expect.poll(centered).toBeLessThan(1);
  await minuteWheel.getByLabel('10:02', { exact: true }).click();
  await expect.poll(centered).toBeLessThan(1);
  await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('10:02');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时3分');
  await expect(picker.locator('.time-end-hour-scroll [aria-selected="true"]')).toHaveText('10');
  await expect(picker.locator('.time-end-minute-scroll .time-end-number-selected')).toHaveText('02');
  await page.screenshot({ path: `artifacts/time-end-picker/snap-footer-${width}-${colorScheme}.png` });
  if (width === 390) await picker.screenshot({ path: `artifacts/time-end-picker/selection-${colorScheme}.png` });
  await confirmTimePicker(page);
  await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('10:02');
  await editor.getByRole('button', { name: '结束时间', exact: true }).click();
  await expect(picker.locator('.time-end-minute-scroll [aria-selected="true"]')).toHaveText('02');
  if (width === 390) {
    await page.setViewportSize({ width: 720, height: 320 });
    await expect(picker.locator('.time-end-wheels')).toHaveCSS('height', 3 * row.height + 'px');
    await expect.poll(centered).toBeLessThan(1);
    await expect(picker.getByRole('button', { name: '确定', exact: true })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `artifacts/time-end-picker/landscape-${colorScheme}.png` });
  }
  await confirmTimePicker(page);
  expect(state.updates).toHaveLength(0);
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) test(`先调小时再滚动分钟跨界保持连续 ${width} ${colorScheme}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme });
  const state = await setup(page);
  await page.getByRole('button', { name: /^编辑记录 晨间运动(?:，|$)/ }).click();
  const editor = page.getByRole('dialog', { name: '编辑时迹', exact: true });
  const end = editor.locator('.compact-time-number').nth(1);
  await editor.getByRole('button', { name: '结束时间', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
  await moveTimeWheel(page, 0, 2);
  await expectTimeDraft(picker, '11:59');
  await expect(end).toHaveText('11:59');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('3小时');
  await moveTimeWheel(page, 1, 1, async () => {
    // 手指尚未松开、滚轮尚未吸附时，表单也必须显示当前选中的时间和时长。
    await expect(end).toHaveText('12:00');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('3小时1分');
  });
  await expectTimeDraft(picker, '12:00');
  await expect(end).toHaveText('12:00');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('3小时1分');
  await moveTimeWheel(page, 1, 1);
  await expectTimeDraft(picker, '12:01');
  // 连续往前调小时不能改变分钟；随后反向返回仍可继续跨 59/00。
  for (const [delta, expected] of [[-2, '10:01'], [-1, '09:01'], [3, '12:01']]) {
    await moveTimeWheel(page, 0, delta);
    await expectTimeDraft(picker, expected);
    await expect(end).toHaveText(expected);
  }
  await moveTimeWheel(page, 1, -2);
  await expectTimeDraft(picker, '11:59');
  await expect(end).toHaveText('11:59');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('3小时');
  await moveTimeWheel(page, 1, -1);
  await expectTimeDraft(picker, '11:58');
  await moveTimeWheel(page, 0, -1);
  await expectTimeDraft(picker, '10:58');
  await moveTimeWheel(page, 1, 2);
  await expectTimeDraft(picker, '11:00');
  await expect(end).toHaveText('11:00');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('2小时1分');
  await page.screenshot({ path: `artifacts/time-end-picker/hour-minute-${width}-${colorScheme}.png` });
  await expect(picker).toBeVisible();
  await confirmTimePicker(page);
  await expect(end).toHaveText('11:00');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(state.updates[0]).toEqual({ endMinute: 660 });
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) test(`时迹开始跨空档保留时长，结束停在相邻记录边界，起止均支持禁选 ${width} ${colorScheme}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme });
  await page.clock.setFixedTime(new Date(`${today}T11:22:00`));
  const state = await setup(page, { records: [
    { id: '101', date: today, categoryId: '1', startMinute: 540, endMinute: 558, title: '上一条' },
    { id: '102', date: today, categoryId: '1', startMinute: 560, endMinute: 599, title: '晨间运动' },
    { id: '103', date: today, categoryId: '1', startMinute: 601, endMinute: 659, title: '下一条' },
  ] });
  await page.getByRole('button', { name: /^编辑记录 晨间运动(?:，|$)/ }).click();
  const editor = page.getByRole('dialog', { name: '编辑时迹', exact: true });
  const values = editor.locator('.compact-time-number');
  await previousMinute(page, '结束时间', 1, false);
  await expect(values.nth(1)).toHaveText('10:00');
  const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
  await expect(picker.locator('[aria-label="可选时间范围"]')).toHaveCount(0);
  await expectTimeDraft(picker, '10:00');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('41分');
  const hourColumn = picker.locator('.time-end-hour-scroll');
  const minuteColumn = picker.locator('.time-end-minute-scroll');
  const rowHeight = (await hourColumn.locator('.time-end-item').first().boundingBox()).height;
  await expect(hourColumn.locator('.time-end-number').nth(11)).toHaveAttribute('aria-disabled', 'true');
  await expect(minuteColumn.getByLabel('10:00', { exact: true })).toHaveAttribute('aria-disabled', 'false');
  await expect(minuteColumn.getByLabel('10:01', { exact: true })).toHaveAttribute('aria-disabled', 'true');
  // 按住继续拖也只能越过中心线一小段，不能把禁用行拖到正中。松手后立即回正。
  for (const [column, delta, expected] of [[0, 2, '10:00'], [1, 2, '10:00'], [0, -3, '09:20'], [1, -2, '09:20'], [0, 3, '10:00']]) {
    const wheel = column === 0 ? hourColumn : minuteColumn;
    await moveTimeWheel(page, column, delta, async () => {
      await expectTimeDraft(picker, expected);
      await expect(values.nth(1)).toHaveText(expected);
      await expect.poll(() => wheel.evaluate(node => {
        const selected = node.querySelector('[aria-selected="true"]').getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return Math.round(selected.y + selected.height / 2 - box.y - box.height / 2);
      })).toBe(-Math.sign(delta) * spacing.inline);
    });
    await expectTimeDraft(picker, expected);
  }
  await page.screenshot({ path: `artifacts/time-end-picker/bounds-${width}-${colorScheme}.png` });
  await confirmTimePicker(page);
  await previousMinute(page, '结束时间', 1);
  await expect(values.nth(1)).toHaveText('10:00');
  await previousMinute(page, '结束时间');
  await expect(values.nth(1)).toHaveText('09:59');
  await previousMinute(page, '开始时间', -1, false);
  await expect(values.nth(0)).toHaveText('09:19');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('41分');
  const startPicker = page.getByRole('dialog', { name: '选择开始时间', exact: true });
  await expect(startPicker.locator('[aria-label="可选时间范围"]')).toHaveCount(0);
  await expectTimeDraft(startPicker, '09:19');
  await expect(startPicker.getByRole('button')).toHaveCount(3);
  // 短拨撞边不跨空档，从边界再次长拨才切换，反向也能回到原来的空档。
  await moveTimeWheel(page, 1, -1);
  await expectTimeDraft(startPicker, '09:19');
  await moveTimeWheel(page, 1, -2);
  await expectTimeDraft(startPicker, '08:59');
  await moveTimeWheel(page, 1, 2);
  await expectTimeDraft(startPicker, '09:19');
  await moveTimeWheel(page, 0, -1, async () => {
    await expectTimeDraft(startPicker, '08:19');
    await expect(values).toHaveText(['08:19', '08:58']);
    await expect.poll(() => startPicker.locator('.time-end-hour-scroll .uni-scroll-view-scrollbar-hidden').evaluate(node => node.scrollTop))
      .toBeLessThan(8.5 * rowHeight);
  });
  await expectTimeDraft(startPicker, '08:19');
  await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('40分');
  await startPicker.getByRole('button', { name: '取消', exact: true }).click();
  await expect(values).toHaveText(['09:20', '09:59']);
  await previousMinute(page, '开始时间');
  await expect(values.nth(0)).toHaveText('09:19');
  await previousMinute(page, '开始时间');
  await expect(values.nth(0)).toHaveText('09:19');
  await previousMinute(page, '开始时间');
  await expect(values.nth(0)).toHaveText('09:19');
  await editor.getByRole('button', { name: '结束时间', exact: true }).click();
  const nowButton = picker.getByRole('button', { name: '结束时间设为此刻' });
  // H5 renders uni-button, whose disabled attribute is not a native HTML state.
  await expect(nowButton).toHaveAttribute('disabled', 'true');
  await expect(nowButton).toBeVisible();
  const nowBox = await nowButton.boundingBox();
  // 用真实指针点击禁用区域，确认组件不会处理这次输入。
  await page.mouse.click(nowBox.x + nowBox.width / 2, nowBox.y + nowBox.height / 2);
  await expect(picker).toBeVisible();
  await expect(values.nth(1)).toHaveText('09:59');
  await confirmTimePicker(page);
  expect(state.updates).toHaveLength(0);
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`时间选择实时预览时间与时长，取消还原、确定应用、此刻更新后收起 ${width} ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.clock.setFixedTime(new Date(`${today}T11:22:00`));
    const state = await setup(page);
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    const editor = page.getByRole('dialog', { name: '编辑时迹', exact: true });
    await expect(editor.getByText('此刻', { exact: true })).toHaveCount(0);
    await previousMinute(page, '结束时间', 1, false);
    const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
    await expect(picker).toBeVisible();
    await expectTimeDraft(picker, '10:00');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时1分');
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('10:00');
    await expect(picker.locator('[aria-label="可选时间范围"]')).toHaveCount(0);
    expect(state.updates).toHaveLength(0);
    await page.screenshot({ path: `artifacts/time-end-picker/${width}-${colorScheme}.png` });
    await picker.getByRole('button', { name: '取消', exact: true }).click();
    await expect(picker).toHaveCount(0);
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('09:59');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时');
    await previousMinute(page, '结束时间', 1, false);
    await expectTimeDraft(picker, '10:00');
    await page.locator('.time-end-mask').click({ position: { x: 8, y: 8 } });
    await expect(picker).toHaveCount(0);
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('09:59');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时');
    await previousMinute(page, '结束时间', 1);
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('10:00');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时1分');
    await previousMinute(page, '开始时间', 1, false);
    await expectTimeDraft(page.getByRole('dialog', { name: '选择开始时间', exact: true }), '09:01');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时');
    await expect(editor.locator('.compact-time-number').nth(0)).toHaveText('09:01');
    const startPicker = page.getByRole('dialog', { name: '选择开始时间', exact: true });
    await expect(startPicker.locator('[aria-label="可选时间范围"]')).toHaveCount(0);
    await startPicker.getByRole('button', { name: '取消', exact: true }).click();
    await expect(startPicker).toHaveCount(0);
    await expect(editor.locator('.compact-time-number').nth(0)).toHaveText('09:00');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时1分');
    await previousMinute(page, '开始时间', 1, false);
    await expectTimeDraft(startPicker, '09:01');
    await confirmTimePicker(page);
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('1小时');
    await expect(editor.locator('.compact-time-number').nth(0)).toHaveText('09:01');
    await previousMinute(page, '结束时间');
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('09:59');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('59分');
    await editor.getByRole('button', { name: '结束时间', exact: true }).click();
    // 点击时读取当前分钟，不能使用打开弹层时的旧时间。
    await page.clock.setFixedTime(new Date(`${today}T11:23:00`));
    await picker.getByRole('button', { name: '结束时间设为此刻' }).click();
    await expect(picker).toHaveCount(0);
    await expect(editor.locator('.compact-time-number').nth(0)).toHaveText('09:01');
    await expect(editor.locator('.compact-time-number').nth(1)).toHaveText('11:23');
    await expect(editor.locator('[aria-label="记录时长"]')).toHaveText('2小时23分');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(state.updates[0]).toEqual({ startMinute: 541, endMinute: 683 });
  });
}

test('时迹新增、失败保留、重复提交、编辑保留附属字段、删除失败恢复', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page);
  await page.getByRole('button', { name: '新增时迹' }).click();
  await expect(page.getByRole('dialog', { name: '记录时间', exact: true }).getByText('10:00', { exact: true })).toBeVisible();
  await page.locator('[aria-label="记录标题"] input').fill('专注学习');
  await page.getByRole('button', { name: '选择分类', exact: true }).click();
  await page.getByRole('button', { name: '学习', exact: true }).click();
  state.failSave = true;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await expect(page.locator('.form-error')).toBeVisible();
  await expect(page.locator('[aria-label="记录标题"] input')).toHaveValue('专注学习');
  expect(state.creates.length).toBe(1);
  state.failSave = false;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑记录 专注学习' })).toBeVisible();
  expect(state.creates[1]).toMatchObject({ categoryId: '1', startMinute: 600, endMinute: 659, date: today });
  expect(state.creates[1]).not.toHaveProperty('id');
  await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
  await expect(page.locator('.exercise-tab').getByText('俯卧撑', { exact: true })).toBeVisible();
  await previousMinute(page, '结束时间');
  await expect(page.locator('.compact-time-number').nth(1)).toHaveText('09:58');
  await switchAwayAndReturn(page);
  await expect(page.getByRole('dialog', { name: '编辑时迹', exact: true })).toBeVisible();
  await expect(page.locator('.compact-time-number').nth(1)).toHaveText('09:58');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑记录 晨间运动' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: '编辑时迹', exact: true })).toHaveCount(0);
  expect(state.updates[0]).toEqual({ endMinute: 598 });
  expect(state.records[0]).toMatchObject({ endMinute: 598, relateId: '9223372036854775805', relateType: 1, description: '保留原有备注', exercises: [{ id: '9223372036854775001', exerciseTypeId: '9223372036854775806', exerciseCount: 20, description: '三组' }] });
  expect(state.updates[0]).not.toHaveProperty('id');
  expect(state.updates[0]).not.toHaveProperty('durationMinutes');
  await page.getByRole('button', { name: '编辑记录 专注学习' }).click();
  await page.getByRole('button', { name: '删除记录', exact: true }).click();
  await page.getByRole('dialog', { name: '删除记录', exact: true }).getByRole('button', { name: '取消', exact: true }).click();
  expect(state.deletes).toBe(0);
  state.failDelete = true;
  await page.getByRole('button', { name: '删除记录', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.locator('.form-error')).toContainText('连接失败');
  state.failDelete = false;
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑记录 晨间运动' })).toBeVisible();
  await expect(page.getByRole('button', { name: '编辑记录 专注学习' })).toHaveCount(0);
});

test('完整详情未读到不能编辑；全天已满不能新增', async ({ page, waitForGetFailure }) => {
  const state = await setup(page, { detailFailure: true });
  await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
  await waitForGetFailure(page.getByRole('button', { name: '重试加载' }));
  await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0);
  state.detailFailure = false;
  await page.getByRole('button', { name: '重试加载' }).click();
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeVisible();
  await closeEditor(page);
  state.full = true;
  await page.getByRole('button', { name: '新增时迹' }).click();
  await expect(page.getByText('该天已录入完毕')).toBeVisible();
  await expect(page.getByRole('dialog', { name: '记录时间', exact: true })).toHaveCount(0);
  expect(state.creates).toHaveLength(0);
  await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0);
});

test('日周月查询、跳过上午空档补录下午、保存拦截并发重叠后重试', async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${today}T13:00:00`));
  const state = await setup(page, {
    records: [{ id: '101', date: today, categoryId: '1', startMinute: 660, endMinute: 720, title: '晨间运动' }],
    recommendation: { startMinute: 0, endMinute: 659 },
  });
  await expect(page.getByRole('button', { name: '周视图' })).toHaveAttribute('aria-pressed', 'true');
  const currentWeek = () => state.ranges.find(([start, end]) => start <= today && end >= today && Math.round((new Date(end + 'T12:00:00') - new Date(start + 'T12:00:00')) / 86400000) === 6);
  await expect.poll(currentWeek).toBeTruthy();
  const start = new Date(currentWeek()[0] + 'T12:00:00');
  expect(start.getDay()).toBe(1);
  await page.getByRole('button', { name: '月视图' }).click();
  await expect.poll(() => state.ranges.some(([start, end]) => start === today.slice(0, 7) + '-01' && end.slice(0, 7) === today.slice(0, 7))).toBe(true);
  await page.getByRole('button', { name: '日视图' }).click();
  await page.getByRole('button', { name: '新增时迹' }).click();
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeVisible();
  await page.locator('[aria-label="记录标题"] input').fill('学习笔记');
  const values = page.locator('.compact-time-number');
  await expect(values).toHaveText(['00:00', '10:59']);
  await page.getByRole('button', { name: '开始时间', exact: true }).click();
  const hours = page.locator('.time-end-hour-scroll .time-end-number');
  await expect(hours.nth(11)).toHaveAttribute('aria-disabled', 'true');
  await expect(hours.nth(12)).toHaveAttribute('aria-disabled', 'false');
  // 分钟按视口渲染，先跳到对应小时，再核对空档起点两侧。
  await hours.nth(12).click();
  const minutes = page.locator('.time-end-minute-scroll');
  await expect(minutes.getByLabel('12:00', { exact: true })).toHaveAttribute('aria-disabled', 'true');
  await expect(minutes.getByLabel('12:01', { exact: true })).toHaveAttribute('aria-disabled', 'false');
  await expectTimeDraft(page.locator('.time-end-panel'), '12:01');
  await page.getByRole('button', { name: '开始时间设为此刻' }).click();
  await expect(values).toHaveText(['13:00', '23:59']);
  // 编辑期间另一端刚好占用末分钟，提交时保留表单并刷新可选范围。
  state.records.push({ id: '3', date: today, categoryId: '1', startMinute: 1439, endMinute: 1439 });
  const save = page.getByRole('button', { name: '保存', exact: true });
  await save.click();
  await expect(page.getByText('时间与已有记录重叠，请重新选择')).toBeVisible();
  expect(state.creates).toHaveLength(0);
  await expect(page.locator('[aria-label="记录标题"] input')).toHaveValue('学习笔记');
  await page.getByRole('button', { name: '结束时间', exact: true }).click();
  await expectTimeDraft(page.locator('.time-end-panel'), '23:58');
  await confirmTimePicker(page);
  await save.click();
  const edit = page.getByRole('button', { name: '编辑记录 学习笔记' });
  await expect(edit).toBeVisible();
  expect(state.creates).toMatchObject([{ startMinute: 780, endMinute: 1438 }]);
  await edit.click();
  await page.locator('[aria-label="记录标题"] input').fill('整理笔记');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑记录 整理笔记' })).toBeVisible();
  expect(state.updates).toEqual([{ title: '整理笔记' }]);
});

test('三页下拉刷新、失败收起与恢复，移除常驻刷新按钮', async ({ page, waitForGetFailure }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: '日视图', exact: true }).click();
  await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
  // 整张概览卡的点击刷新沿用 Web；其余位置均不得出现独立刷新控件。
  const refreshControls = page.getByRole('button', { name: /^刷新/ });
  const countStandaloneRefreshControls = () => refreshControls.evaluateAll((nodes) =>
    nodes.filter((node) => !node.classList.contains('home-card-refresh') && !node.closest('.overview-card')).length,
  );
  await expect.poll(countStandaloneRefreshControls).toBe(0);
  const count = state.queries;
  await pullDown(page, '.tab-scroll');
  await expect.poll(() => state.queries).toBeGreaterThan(count);
  await expect(page.locator('.uni-scroll-view-refresher').last()).toHaveCSS('height', '0px');
  state.failRefresh = true;
  await pullDown(page, '.tab-scroll');
  await waitForGetFailure(page.getByText('连接失败，请检查网络后重试'));
  await expect(page.getByRole('button', { name: '编辑记录 晨间运动' })).toBeVisible();
  state.failRefresh = false;
  await pullDown(page, '.tab-scroll');
  await expect(page.getByRole('button', { name: '重试时迹记录' })).toHaveCount(0);
  await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
  await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
  const before = state.profiles;
  await pullDown(page, '.dashboard-scroll');
  await expect.poll(() => state.profiles).toBeGreaterThan(before);
  await expect.poll(countStandaloneRefreshControls).toBe(0);
  await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
  await expect(page.getByText('时迹测试用户', { exact: true })).toBeVisible();
  const profileBefore = state.profiles;
  await pullDown(page, '.tab-scroll');
  await expect.poll(() => state.profiles).toBeGreaterThan(profileBefore);
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`时迹编辑布局 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await setup(page);
    const content = await page.locator('.time-page').boundingBox();
    const body = await page.locator('uni-page-body').last().boundingBox();
    // 页面铺满屏幕，时间刻度单独避让底栏。
    expect(Math.abs(content.y - body.y)).toBeLessThan(2);
    expect(Math.abs(content.height - body.height)).toBeLessThan(2);
    await page.screenshot({ path: `test-results/time-full-${width}-${colorScheme}.png` });
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    await expect(page.locator('.exercise-tab').getByText('俯卧撑', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/time-editor-${width}-${colorScheme}.png` });
    await page.getByRole('button', { name: '选择分类', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '选择分类', exact: true })).toBeVisible();
    await page.screenshot({ path: `test-results/time-categories-${width}-${colorScheme}.png` });
    expect(errors).toEqual([]);
  });
}

test('首页待记录时长与加号、统一精简弹窗、遮罩关闭不保存', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date(today + 'T11:20:00') });
  const state = await setup(page);
  await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
  await expect(page.getByRole('button', { name: '新增时迹', exact: true })).toContainText('10h20m');
  await page.clock.fastForward(60000);
  await expect(page.getByRole('button', { name: '新增时迹', exact: true })).toContainText('10h21m');
  await page.getByRole('button', { name: '新增时迹', exact: true }).click();
  const dialog = page.locator('.modal-panel[aria-label="记录时间"]');
  await expect(dialog.locator('.compact-fields')).toBeVisible();
  await expect(dialog.locator('.compact-time-number').nth(1)).toHaveText('10:59');
  await expect(dialog.locator('[aria-label="记录时长"]')).toHaveText('1小时');
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '开始时间 +1 分钟', exact: true })).toHaveCount(0);
  const title = dialog.locator('[aria-label="记录标题"] input');
  await title.fill('切换应用前的模拟草稿');
  await switchAwayAndReturn(page);
  await expect(dialog).toBeVisible();
  await expect(title).toHaveValue('切换应用前的模拟草稿');
  await closeEditor(page);
  await expect(dialog).toHaveCount(0);
  expect(state.creates).toHaveLength(0);
  await page.getByRole('button', { name: '编辑时迹 09:00~09:59 1h 运动', exact: true }).click();
  await expect(page.locator('.modal-panel[aria-label="编辑时迹"] .compact-fields')).toBeVisible();
});

const timelineRecords = () => [
  { id: '101', date: today, categoryId: '1', startMinute: 0, endMinute: 10, title: '睡前阅读' },
  { id: '102', date: today, categoryId: '3', startMinute: 11, endMinute: 479, title: '休息' },
  { id: '103', date: today, categoryId: '4', startMinute: 480, endMinute: 509, title: '早餐' },
  { id: '104', date: today, categoryId: '1', startMinute: 510, endMinute: 539, title: '通勤' },
  { id: '9223372036854775807', date: today, categoryId: '2', startMinute: 540, endMinute: 599, title: '晨间运动' },
  { id: '105', date: today, categoryId: '1', startMinute: 600, endMinute: 719, title: '专注学习' },
  { id: '106', date: today, categoryId: '2', startMinute: 1439, endMinute: 1439, title: '一分钟回顾' },
];
for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`时间轴比例、边界及布局 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await setup(page, { records: timelineRecords(), categories: [{ id: '1', name: '学习', color: '#1677ff' }, { id: '2', name: '运动', color: '#13bdbd' }, { id: '3', name: '休息', color: '#faad14' }, { id: '4', name: '吃饭', color: '#fa8c16' }] });
    await page.getByRole('button', { name: '日视图', exact: true }).click();
    await expect(page.locator('.timeline-event')).toHaveCount(7);
    const timeline = page.locator('.timeline');
    const bar = await page.getByRole('navigation', { name: '底部导航' }).boundingBox();
    async function checkBounds() {
      const surface = await timeline.boundingBox();
      expect(surface.y + surface.height).toBeCloseTo(bar.y, 0);
      const stats = await page.locator('.time-stats-panel').boundingBox();
      expect(stats.y).toBeCloseTo(width <= 1024 ? bar.y + spacing.section : surface.y, 0);
      const bottoms = await timeline.locator('.axis-hours, .day-track').evaluateAll(nodes =>
        nodes.map(node => node.getBoundingClientRect().bottom));
      for (const bottom of bottoms) expect(bottom).toBeCloseTo(bar.y, 0);
    }
    await checkBounds();
    const track = await page.locator('.day-track').boundingBox();
    const gym = await page.getByRole('button', { name: '编辑记录 晨间运动' }).boundingBox();
    const work = await page.getByRole('button', { name: '编辑记录 专注学习' }).boundingBox();
    const last = await page.getByRole('button', { name: '编辑记录 一分钟回顾' }).boundingBox();
    expect(Math.abs((gym.y - track.y) / track.height - 540 / 1440)).toBeLessThan(0.001);
    expect(work.height / gym.height).toBeCloseTo(2, 1);
    expect(last.height).toBeGreaterThan(0);
    expect(Math.abs(last.y + last.height - track.y - track.height)).toBeLessThan(1);
    expect(await page.locator('.hour-label').count()).toBe(23);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/timeline-${width}-${colorScheme}.png` });
    await expect(page.locator('.time-statistics')).toBeVisible();
    await expect(page.getByRole('figure', { name: '时间分布', exact: true })).toBeVisible();
    await expect(page.locator('.time-statistics')).toBeVisible();
    await page.getByRole('button', { name: '周视图' }).click();
    await expect(page.locator('.timeline-column')).toHaveCount(7);
    await checkBounds();
    const weekScroll = page.locator('.timeline-scroll .uni-scroll-view').last();
    const weekSizes = await weekScroll.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    expect(weekSizes.scroll).toBeLessThanOrEqual(weekSizes.width + 1);
    await page.screenshot({ path: `test-results/timeline-week-${width}-${colorScheme}.png` });
    await page.getByRole('button', { name: '月视图' }).click();
    const days = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
    await expect(page.locator('.timeline-column')).toHaveCount(days);
    await checkBounds();
    const scroll = page.locator('.timeline-scroll .uni-scroll-view').last();
    const sizes = await scroll.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    expect(sizes.scroll).toBeGreaterThan(sizes.width);
    const box = await scroll.boundingBox();
    await waitForMotion(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width - 20, y: box.y + 90 }] });
    for (let step = 1; step <= 6; step++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width - 20 - (box.width - 45) * step / 6, y: box.y + 90 }] });
      await page.waitForTimeout(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    expect((await timeline.boundingBox()).width).toBeLessThanOrEqual(width);
  });
}

test('短记录通过日期列表编辑，跨日记录沿用所属日期，空日期保留刻度', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page, { records: timelineRecords(), categories: [{ id: '1', name: '学习', color: '#1677ff' }, { id: '2', name: '运动', color: '#13bdbd' }, { id: '3', name: '休息', color: '#faad14' }, { id: '4', name: '吃饭', color: '#fa8c16' }] });
  await page.getByRole('button', { name: '日视图', exact: true }).click();
  await page.getByRole('button', { name: `查看 ${today} 记录列表`, exact: true }).click();
  const row = page.locator('.day-sheet').getByRole('button', { name: '编辑记录 一分钟回顾', exact: true });
  expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await row.click();
  await expect(page.getByText('23:59', { exact: true }).first()).toBeVisible();
  await closeEditor(page);
  await page.getByRole('button', { name: '后一天', exact: true }).click();
  await expect(page.getByText('这段时间还没有记录', { exact: true })).toBeVisible();
  await expect(page.locator('.hour-label')).toHaveCount(23);
  await expect(page.locator('.timeline-event')).toHaveCount(0);
  await page.getByRole('button', { name: '前一天', exact: true }).click();
  await page.getByRole('button', { name: '周视图' }).click();
  await expect(page.locator('.timeline-column')).toHaveCount(7);
  const otherDate = (() => { const date = new Date(today + 'T12:00:00'); const weekday = (date.getDay() + 6) % 7; date.setDate(date.getDate() + (weekday === 0 ? 1 : -weekday)); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; })();
  state.records.push({ id: '107', date: otherDate, categoryId: '1', startMinute: 0, endMinute: 59, title: '跨日记录' });
  await pullDown(page, '.tab-scroll');
  await page.getByRole('button', { name: /^编辑记录 跨日记录(?:，|$)/ }).click();
  await expect(page.locator('[aria-label="记录标题"] input')).toHaveValue('跨日记录');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '编辑时迹', exact: true })).toHaveCount(0);
  expect(state.updates.at(-1)).not.toHaveProperty('date');
  expect(state.records.find(row => row.id === '107').date).toBe(otherDate);
});

const categoryPalette = [
  ['3', '休息', 'lucide:bed', '#faad14'], ['5', '项目', 'lucide:code-2', '#722ed1'],
  ['1', '学习', 'ant-design:book-outlined', '#52c41a'], ['6', '工作', 'lucide:briefcase', '#1677ff'],
  ['2', '运动', 'lucide:dumbbell', '#fa541c'], ['4', '吃饭', 'lucide:utensils', '#fa8c16'],
  ['7', '卫生', 'lucide:bath', '#13c2c2'], ['8', '交通', 'lucide:car', '#2f54eb'],
  ['9', '阅读', 'lucide:book-open', '#faad14'], ['10', '理财', 'ri:money-cny-box-line', '#f5222d'],
  ['11', '娱乐', 'tabler:pacman', '#eb2f96'], ['12', '家务', 'lucide:home', '#28649d'],
  ['13', '观影', 'lucide:monitor', '#1890ff'], ['14', '社交', 'lucide:users', '#eb2f96'],
  ['15', '其他', 'basil:other-1-outline', '#bfbfbf'],
].map(([id, name, icon, color]) => ({ id, name, icon, color }));

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`时迹弹窗随内容自适应 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await setup(page, { records: timelineRecords(), categories: categoryPalette });
    await page.getByRole('button', { name: /^编辑记录 专注学习(?:，|$)/ }).click();
    const dialog = page.locator('.modal-panel[aria-label="编辑时迹"]');
    await expect(dialog.locator('[aria-label="记录标题"] input')).toHaveValue('专注学习');
    await expect.poll(async () => (await dialog.boundingBox()).height).toBeGreaterThan(400);
    const tabbar = await expectTabBarState(page);
    await expect.poll(async () => {
      const box = await dialog.boundingBox();
      return Math.abs(box.y + box.height / 2 - page.viewportSize().height / 2);
    }).toBeLessThan(2);
    const simple = await dialog.boundingBox();
    const content = await dialog.locator('.modal-content').boundingBox();
    const footer = await dialog.locator('.modal-footer').boundingBox();
    expect(Math.abs(simple.height - content.height - footer.height)).toBeLessThan(2);
    expect(simple.height).toBeLessThan(700);
    const times = await dialog.locator('.compact-time-field').evaluateAll(items => items.map(item => item.getBoundingClientRect().height));
    expect(times).toHaveLength(2);
    expect(times.every(height => height >= 44)).toBe(true);
    await expect(dialog.locator('.time-step-button, .duration-fields, .modal-close')).toHaveCount(0);
    const titleInput = dialog.locator('[aria-label="记录标题"] input');
    const descriptionInput = dialog.locator('[aria-label="记录备注"] textarea');
    const titlePlaceholder = dialog.locator('[aria-label="记录标题"] .uni-input-placeholder');
    const descriptionPlaceholder = dialog.locator('[aria-label="记录备注"] .uni-textarea-placeholder');
    await titleInput.fill('');
    await descriptionInput.fill('');
    for (const [placeholder, label] of [[titlePlaceholder, '标题'], [descriptionPlaceholder, '描述']]) {
      await expect(placeholder).toHaveText(label);
      await expect(placeholder).toBeVisible();
      await expect(placeholder).toHaveCSS('font-size', '14px');
      await expect(placeholder).toHaveCSS('color', colorScheme === 'dark' ? 'rgb(160, 166, 177)' : 'rgb(98, 110, 130)');
    }
    await page.screenshot({ path: `test-results/time-placeholder-${width}-${colorScheme}.png` });
    await titleInput.fill('专注学习');
    await descriptionInput.fill('模拟备注');
    await expect(titleInput).toHaveValue('专注学习');
    await expect(descriptionInput).toHaveValue('模拟备注');
    await expect(titlePlaceholder).toBeHidden();
    await expect(descriptionPlaceholder).toBeHidden();
    await expect(dialog.locator('.compact-duration')).toHaveText('2小时');
    await expect(dialog.getByRole('button', { name: '取消', exact: true })).toHaveCount(0);
    expect(simple.width).toBeLessThanOrEqual(440);
    await page.screenshot({ path: `test-results/time-modal-${width}-${colorScheme}.png` });
    await page.getByRole('button', { name: '选择分类', exact: true }).click();
    const category = page.locator('.modal-panel[aria-label="选择分类"]');
    await expect(category.locator('.category-option')).toHaveCount(15);
    await expect.poll(() => category.locator('.category-icon-image img').evaluateAll(imgs => imgs.filter(img => img.complete && img.naturalWidth > 0).length)).toBe(15);
    const positions = await category.locator('.category-option').evaluateAll(items => items.map(item => { const r = item.getBoundingClientRect(); return { x: r.x, y: r.y }; }));
    expect(new Set(positions.slice(0, 4).map(p => p.y)).size).toBe(1);
    expect(positions[4].y).toBeGreaterThan(positions[0].y);
    expect((await category.boundingBox()).height).toBeLessThan(480);
    await page.screenshot({ path: `test-results/category-palette-${width}-${colorScheme}.png` });
    await expect(category.locator('.selection-heading')).toHaveCount(0);
    await expect(category.getByRole('button')).toHaveCount(15);
    await page.locator('.modal-mask').last().click({ position: { x: 8, y: 8 } });
    await expect(category).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '选择分类', exact: true }).click();
    await category.getByRole('button', { name: '运动', exact: true }).click();
    await expect.poll(async () => (await dialog.boundingBox()).height).toBeGreaterThan(simple.height);
    await dialog.getByRole('button', { name: '添加运动', exact: true }).click();
    await page.locator('.modal-panel[aria-label="选择运动"]').getByRole('button', { name: '模拟分组 / 俯卧撑', exact: true }).click();
    await page.locator('.modal-panel[aria-label="添加一组"] [aria-label="本组数量"] input').fill('12');
    await page.locator('.modal-panel[aria-label="添加一组"]').getByRole('button', { name: '保存', exact: true }).click();
    for (let i = 1; i < 16; i++) {
      await dialog.getByRole('button', { name: '为俯卧撑加一组' }).click();
      await page.locator('.modal-panel[aria-label="添加一组"]').getByRole('button', { name: '保存', exact: true }).click();
    }
    const large = await dialog.boundingBox();
    expect(large.height).toBeLessThanOrEqual(820);
    expect(large.y).toBeGreaterThanOrEqual(spacing.overlayBlock);
    expect(large.y + large.height).toBeLessThanOrEqual(page.viewportSize().height - spacing.overlayBlock + 1);
    await dialog.getByRole('button', { name: '保存', exact: true }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible();
    await expectTabBarState(page, tabbar);
    await page.screenshot({ path: `artifacts/time-compact/time-long-${width}-${colorScheme}.png` });
    await closeEditor(page);
    await expect(dialog).toHaveCount(0);
    await expectTabBarState(page, tabbar, false);
    await expect(page).toHaveURL(/pages\/time\/index/);
  });
}

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) test(`首页与时迹编辑同一记录布局一致 ${width} ${colorScheme}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme });
  const state = await setup(page);
  const dialog = page.locator('.modal-panel[aria-label="编辑时迹"]');
  await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
  await expect(dialog.locator('.compact-fields')).toBeVisible();
  const fields = await dialog.locator('.compact-fields').innerText();
  await closeEditor(page);
  await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
  await page.getByRole('button', { name: '编辑时迹 09:00~09:59 1h 运动', exact: true }).click();
  await expect(dialog.locator('.compact-fields')).toHaveText(fields, { useInnerText: true });
  await page.screenshot({ path: `artifacts/time-compact/home-unified-${width}-${colorScheme}.png` });
  if (width === 390) {
    await previousMinute(page, '结束时间');
    await expect(dialog.locator('.compact-time-number').nth(1)).toHaveText('09:58');
    await expect(dialog.locator('[aria-label="记录时长"]')).toHaveText('59分');
  }
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.updates[0]).toEqual(width === 390 ? { endMinute: 598 } : {});
  expect(state.records[0]).toMatchObject({ date: today, endMinute: width === 390 ? 598 : 599, description: '保留原有备注', relateId: '9223372036854775805', exercises: [{ id: '9223372036854775001', exerciseTypeId: '9223372036854775806', exerciseCount: 20, description: '三组' }] });
});

for (const colorScheme of ['light', 'dark']) test(`短视口长表单滚动与窗口恢复 ${colorScheme}`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.emulateMedia({ colorScheme });
  await setup(page, { records: [{ id: '9223372036854775807', date: today, categoryId: '2', startMinute: 540, endMinute: 599,
    title: '晨间运动', description: '模拟长备注：缩小窗口后保留内容，保存按钮在弹窗内部滚动可达。',
    exercises: Array.from({ length: 20 }, (_, index) => ({ id: String(100 + index), exerciseTypeId: '9223372036854775806', exerciseCount: 10 + index })) }] });
  // 320px 下周末列可能在横向视口外。先让记录完整可点击，再测开弹窗是否移动时间轴。
  const record = page.getByRole('button', { name: /^编辑记录 晨间运动(?:，|$)/ });
  await record.scrollIntoViewIfNeeded();
  await expect(record).toBeInViewport({ ratio: 1 });
  const track = await page.locator('.timeline-column:has(.timeline-event) .day-track').boundingBox();
  const tabbar = await expectTabBarState(page, null, false);
  await record.click();
  const dialog = page.getByRole('dialog', { name: '编辑时迹', exact: true });
  const save = dialog.getByRole('button', { name: '保存', exact: true });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport();
  await expectTabBarState(page, tabbar);
  expect(await page.locator('.timeline-column:has(.timeline-event) .day-track').boundingBox()).toEqual(track);
  const box = await dialog.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(spacing.overlayBlock);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height - spacing.overlayBlock);
  expect(Math.abs(box.y + box.height / 2 - page.viewportSize().height / 2)).toBeLessThan(2);
  await page.screenshot({ path: `artifacts/modal-tab-bar/short-${colorScheme}.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => dialog.locator('.modal-scroll').evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThan(box.height);
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport();
  await expect(dialog.locator('[aria-label="记录备注"] textarea')).toHaveValue('模拟长备注：缩小窗口后保留内容，保存按钮在弹窗内部滚动可达。');
  await expectTabBarState(page);
  await closeEditor(page);
  await expect(dialog).toHaveCount(0);
});


for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`时迹编辑保持时间轴高度与底部导航 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await setup(page, { records: timelineRecords(), categories: categoryPalette, recommendation: { startMinute: 720, endMinute: 779 } });
    const track = page.locator('.timeline-column:has(.timeline-event) .day-track');
    const tabbar = page.locator('uni-tabbar .uni-tabbar');
    const add = page.getByRole('button', { name: '新增时迹', exact: true });
    // 浏览器可为极短记录滚动定位；比较内容坐标中的尺寸和位置，单独验证固定入口的视口坐标。
    const trackGeometry = () => track.evaluate(element => {
      const box = element.getBoundingClientRect(), content = element.closest('.time-content').getBoundingClientRect();
      return { width: box.width, height: box.height, x: box.x - content.x, y: box.y - content.y };
    });
    // 末分钟记录不足一像素，贴着视口下沿时浏览器会在点击过程中再次滚动定位。
    // 先把它移到可点击的位置，再独立比较弹窗开关前后的底栏、时间轴和新增入口。
    const trackBeforeScroll = await trackGeometry();
    const addBeforeScroll = await add.boundingBox();
    const lastRecord = page.getByRole('button', { name: /^编辑记录 一分钟回顾(?:，|$)/ });
    await lastRecord.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const scrollTop = await page.locator('.tab-scroll > .uni-scroll-view > .uni-scroll-view').evaluate(el => el.scrollTop);
    const expandedHeight = width === 768 ? spacing.tabBarTabletHeight : spacing.tabBarHeight;
    const compactHeight = width === 768 ? spacing.tabBarTabletCompactHeight : spacing.tabBarCompactHeight;
    const visibleHeight = scrollTop >= spacing.page * 2 ? compactHeight : expandedHeight - spacing.tabBarBottom;
    await expect.poll(async () => (await tabbar.boundingBox())?.height).toBeCloseTo(visibleHeight, 2);
    await waitForMotion(page);
    const before = { track: trackBeforeScroll, tabbar: await tabbar.boundingBox(), add: addBeforeScroll };
    for (const entry of ['编辑记录 一分钟回顾', '新增时迹']) {
      await (entry === '新增时迹' ? add : lastRecord).click();
      const dialog = page.getByRole('dialog', { name: entry === '新增时迹' ? '记录时间' : '编辑时迹', exact: true });
      await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible();
      await expect(tabbar).toBeVisible();
      await expectTabBarState(page, before.tabbar);
      const dialogBox = await dialog.boundingBox();
      expect(dialogBox.y + dialogBox.height).toBeLessThan(before.tabbar.y);
      expect(await trackGeometry()).toEqual(before.track);
      expect(await tabbar.boundingBox()).toEqual(before.tabbar);
      await expect.poll(() => add.boundingBox()).toEqual(before.add);
      await dialog.getByRole('button', { name: '结束时间', exact: true }).click();
      const picker = page.getByRole('dialog', { name: '选择结束时间', exact: true });
      await expect(picker).toBeVisible();
      await expectTabBarState(page, before.tabbar);
      const pickerBox = await picker.boundingBox();
      expect(pickerBox.y + pickerBox.height).toBeLessThanOrEqual(before.tabbar.y + before.tabbar.height + 1);
      await confirmTimePicker(page);
      await expect(picker).toHaveCount(0);
      await expectTabBarState(page, before.tabbar);
      await page.screenshot({ path: `artifacts/time-editor-stable/${width}-${colorScheme}-${entry === '新增时迹' ? 'create' : 'edit'}.png` });
      await closeEditor(page);
      await expect(tabbar).toBeVisible();
      expect(await trackGeometry()).toEqual(before.track);
      await expect.poll(() => add.boundingBox()).toEqual(before.add);
    }
    // 实际点击菜单位置先由遮罩接收并关闭弹窗，不能穿透切换后台页面。
    await add.click();
    await expectTabBarState(page, before.tabbar);
    const firstItem = await tabbar.locator('.uni-tabbar__item').first().boundingBox();
    await page.mouse.click(firstItem.x + firstItem.width / 2, firstItem.y + firstItem.height / 2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/pages\/time\/index/);
    await expectTabBarState(page, before.tabbar, false);
    await tabbar.getByText('首页', { exact: true }).click();
    await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await tabbar.getByText('时迹', { exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await waitForMotion(page);
    await expectTabBarState(page, before.tabbar, false);
  });

  test(`视图切换、多选筛选与通用新增按钮 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await setup(page, { records: timelineRecords(), categories: categoryPalette });
    const add = page.getByRole('button', { name: '新增时迹', exact: true });
    const initial = await add.boundingBox();
    const navigation = page.getByRole('navigation', { name: '底部导航' });
    const tabbar = await navigation.boundingBox();
    expect(initial.height).toBe(width <= 1024 ? 48 : 56);
    expect(initial.y + initial.height).toBeLessThan(tabbar.y);
    const rgb = palettes[colorScheme].tabBackgroundColor.slice(1).match(/../g).map(hex => parseInt(hex, 16)).join(', ');
    const toolbar = page.locator('.toolbar-view-group');
    const controls = toolbar.getByRole('button');
    await expect(controls).toHaveCount(6);
    const geometry = () => controls.evaluateAll(items => items.map(item => {
      const { x, y, width, height } = item.getBoundingClientRect();
      return { x, y, width, height };
    }));
    const original = await geometry();
    for (const box of original) {
      expect(box.width).toBe(spacing.controlMin);
      expect(box.height).toBe(spacing.controlMin);
    }
    const surfaces = [];
    for (const [selector, count] of [['.date-glass', 4], ['.period-tabs', 3], ['.view-tabs', 2], ['.filter-face', 1]]) {
      const surface = page.locator(selector);
      await expect(surface).toHaveCSS('height', spacing.compactRowMin + 'px');
      await expect(surface).toHaveCSS('width', count * spacing.controlMin + 'px');
      surfaces.push(surface);
    }
    for (const surface of [navigation, add, ...surfaces]) {
      await expect(surface).toHaveCSS('background-color', `rgba(${rgb}, 0.34)`);
      await expect(surface).toHaveCSS('backdrop-filter', 'blur(7px)');
    }
    const timeline = await page.locator('.timeline').boundingBox();
    const viewport = await page.locator('.tab-scroll').boundingBox();
    expect(Math.abs(timeline.y - viewport.y - spacing.detail)).toBeLessThan(1);
    expect(viewport.y + viewport.height).toBeCloseTo(page.viewportSize().height, 0);
    expect(timeline.y + timeline.height).toBeCloseTo(tabbar.y, 0);
    await page.screenshot({ path: `test-results/time-aligned-${width}-${colorScheme}.png` });
    await page.getByRole('button', { name: '卡片视图', exact: true }).click();
    await expect(page.locator('.record-card')).toHaveCount(7);
    await expect(page.locator('.timeline')).toHaveCount(0);
    const trigger = page.getByRole('button', { name: '筛选分类', exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const filterButton = name => sheet.getByRole('button', { name, exact: true });
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await filterButton('筛选 学习').click();
    await filterButton('筛选 运动').click();
    await expectTabBarState(page, tabbar);
    const panel = await sheet.boundingBox();
    expect(panel.width).toBe(Math.min(width, 480));
    expect(panel.y + panel.height).toBeCloseTo(page.viewportSize().height, 0);
    await page.screenshot({ path: `test-results/time-filter-${width}-${colorScheme}.png` });
    await filterButton('确定').click();
    await expect(page.locator('.record-card')).toHaveCount(5);
    await expect(trigger).toHaveAttribute('aria-description', '2 个分类');
    await waitForMotion(page);
    expect(await geometry()).toEqual(original);
    for (const group of ['.period-tabs', '.view-tabs']) {
      const lens = await toolbar.locator(group + ' .segment-lens').boundingBox();
      expect(lens).toEqual(await toolbar.locator(group + ' [aria-pressed="true"] .segment-face').boundingBox());
    }
    await page.screenshot({ path: `test-results/time-cards-${width}-${colorScheme}.png` });
    await page.getByRole('button', { name: /^编辑记录 一分钟回顾(?:，|$)/ }).click();
    await expect(page.getByRole('dialog', { name: '编辑时迹', exact: true })).toBeVisible();
    await closeEditor(page);
    await page.getByRole('button', { name: '时间轴视图', exact: true }).click();
    await expect(page.locator('.timeline-event')).toHaveCount(7);
    await expect(page.getByRole('button', { name: /^编辑记录 休息(?:，|$)/ })).toHaveCSS('opacity', '0.25');
    await trigger.click();
    await filterButton('重置').click();
    await filterButton('关闭筛选').click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toHaveAttribute('aria-description', '2 个分类');
    await trigger.click();
    await expect(filterButton('筛选 学习')).toHaveAttribute('aria-pressed', 'true');
    await filterButton('重置').click();
    await filterButton('确定').click();
    await expect(page.getByRole('button', { name: /^编辑记录 休息(?:，|$)/ })).toHaveCSS('opacity', '1');
    await page.getByRole('button', { name: '卡片视图', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: '卡片视图', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.record-card')).toHaveCount(7);
    await add.click();
    await expect(page.getByRole('dialog', { name: '记录时间', exact: true })).toBeVisible();
  });
}

test('分类统计、周月分布精简、十期趋势失败恢复与分类口径', async ({ page, waitForGetFailure }) => {
  const cats = [{ id: 'a', name: '学习', isTrackTime: 1 }, { id: '1', name: '阅读', parentId: 'a' }, { id: '2', name: '运动' }, { id: '3', name: '休息' }, { id: '4', name: '吃饭' }];
  await setup(page, { records: timelineRecords(), categories: cats });
  await page.getByRole('button', { name: '日视图', exact: true }).click();
  await expect(page.locator('.time-statistics')).toBeVisible();
  await expect(page.locator('.tracked-item').first()).toContainText('学习');
  await expect(page.locator('.stat-name').getByText('学习', { exact: true })).toBeVisible();
  await expect(page.getByRole('figure', { name: '时间类型分布', exact: true })).toHaveCount(0);
  for (const period of ['月', '周']) {
    await page.getByRole('button', { name: period + '视图', exact: true }).click();
    await expect(page.getByRole('figure', { name: '时间分布', exact: true })).toBeVisible();
    await expect(page.getByRole('figure', { name: '每日时间分布', exact: true })).toHaveCount(0);
    await expect(page.getByRole('figure', { name: '时间类型分布', exact: true })).toHaveCount(0);
  }
  await page.route('**/timeRecord/queryByDateRange?**', route => route.abort());
  await page.getByRole('button', { name: /^编辑记录 专注学习(?:，|$)/ }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await waitForGetFailure(page.locator('.time-statistics').getByRole('button', { name: '重试', exact: true }));
  await page.unroute('**/timeRecord/queryByDateRange?**');
  await page.locator('.time-statistics').getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.locator('.mini-chart')).toBeVisible();
  await expect(page.getByRole('figure', { name: /记录日均/ })).toBeVisible();
});

for (const width of [320, 390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`精简新增表单 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme });
    await setup(page, { categories: categoryPalette });
    await page.getByRole('button', { name: '新增时迹', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '记录时间', exact: true });
    await expect(dialog.locator('.compact-duration')).toHaveText('1小时');
    await page.getByRole('button', { name: '选择分类', exact: true }).click();
    await page.getByRole('button', { name: '吃饭', exact: true }).click();
    await expect(dialog.locator('.compact-description')).toBeVisible();
    await expect(dialog.locator('.compact-title')).toBeVisible();
    await expect(dialog.locator('.calendar-trigger[aria-label="记录日期"]')).not.toContainText('>');
    await expect(dialog.locator('.calendar-trigger[aria-label="记录日期"] .category-icon')).toHaveCount(1);
    await expect(dialog.getByText('选填', { exact: false })).toHaveCount(0);
    const panel = await dialog.boundingBox();
    const save = await dialog.getByRole('button', { name: '保存', exact: true }).boundingBox();
    expect(save.width).toBeCloseTo(panel.width - 32, 0);
    expect(panel.height).toBeLessThan(520);
    const tabbar = await expectTabBarState(page);
    await expect.poll(async () => {
      const box = await dialog.boundingBox();
      return Math.abs(box.y + box.height / 2 - page.viewportSize().height / 2);
    }).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/time-compact-${width}-${colorScheme}.png` });
    await dialog.locator('.calendar-trigger[aria-label="记录日期"]').click();
    const calendar = page.getByRole('dialog', { name: '记录日期日历', exact: true });
    await expect(calendar.getByRole('button', { name: today, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await dismissModal(page);
    await closeEditor(page);
    await expect(dialog).toHaveCount(0);
  });
}

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`运动项目标签双向触摸滚动 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    const names = ['瑜伽', '骑行', '正握引体向上', '跑步', '俯卧撑', '健腹轮', '深蹲', '哑铃弯举', '平板支撑', '坐姿器械划船'];
    const icons = ['mdi:yoga', 'mdi:bike', 'svg:pull-up', 'mdi:run', 'svg:push-up', 'svg:ab-wheel', 'mdi:dumbbell', 'svg:barbell-curl', 'svg:plank', 'mdi:dumbbell'];
    const exerciseTypes = names.map((dictLabel, index) => ({ id: String(9223372036854775700n + BigInt(index)), dictLabel, icon: icons[index], color: index % 2 ? '#4e7ee3' : '#36b389' }));
    await setup(page, {
      categories: categoryPalette,
      exerciseTypes,
      records: [{ id: '9223372036854775807', date: today, categoryId: '2', startMinute: 540, endMinute: 599, title: '晨间运动', exercises: exerciseTypes.map((item, index) => ({ exerciseTypeId: item.id, exerciseCount: index + 1 })) }],
    });
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    const editor = page.locator('.modal-panel[aria-label="编辑时迹"]');
    const strip = editor.locator('.exercise-tab-scroll');
    const scroller = strip.locator('.uni-scroll-view[style]').first();
    const tabs = strip.locator('.exercise-tab');
    await expect(tabs.last()).toContainText(names.at(-1));
    await expect(tabs.locator('.category-tab-heading .category-icon-image')).toHaveCount(names.length);
    await waitForMotion(page);
    const firstIcon = tabs.first().locator('.category-icon-image img');
    await expect(firstIcon).toBeVisible();
    await expect(firstIcon).toHaveAttribute('src', /^data:image\//);
    const iconBox = await firstIcon.boundingBox();
    const nameBox = await tabs.first().locator('.category-tab-name').boundingBox();
    expect(iconBox.x + iconBox.width).toBeLessThan(nameBox.x);
    expect(Math.abs(iconBox.y + iconBox.height / 2 - (nameBox.y + nameBox.height / 2))).toBeLessThan(2);
    await expect(strip).toHaveCSS('border-bottom-width', '0px');
    await expect(tabs.first()).toHaveCSS('border-bottom-width', '0px');
    expect(await scroller.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    await waitForMotion(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const lens = strip.locator('.category-glass-overlay .category-glass-lens');
    async function expectSelection(tab) {
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => {
        const target = await tab.boundingBox();
        const selected = await lens.boundingBox();
        return Math.max(Math.abs(selected.x - target.x - spacing.detail),
          Math.abs(selected.width - target.width + 2 * spacing.detail));
      }).toBeLessThan(1);
    }
    await expectSelection(tabs.first());
    async function swipe(forward) {
      const box = await strip.boundingBox();
      const from = box.x + box.width * (forward ? 0.85 : 0.15);
      const to = box.x + box.width * (forward ? 0.15 : 0.85);
      const y = box.y + box.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
      for (let step = 1; step <= 8; step++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + (to - from) * step / 8, y }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await swipe(true);
    await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(30);
    for (let i = 0; i < 7 && await scroller.evaluate(el => el.scrollLeft < el.scrollWidth - el.clientWidth - 2); i++) await swipe(true);
    await expect(tabs.last()).toBeInViewport({ ratio: 0.95 });
    await tabs.last().click();
    await expectSelection(tabs.last());
    await expect(editor.locator('.exercise-set-value')).toHaveText('10');
    await page.screenshot({ path: `artifacts/time-compact/exercise-tabs-end-${width}-${colorScheme}.png` });
    const before = await scroller.evaluate(el => el.scrollLeft);
    await swipe(false);
    await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeLessThan(before - 30);
    for (let i = 0; i < 7 && await scroller.evaluate(el => el.scrollLeft > 2); i++) await swipe(false);
    await expect(tabs.first()).toBeInViewport({ ratio: 0.95 });
    await tabs.first().click();
    await expectSelection(tabs.first());
    await expect(editor.locator('.exercise-set-value')).toHaveText('1');
    await page.screenshot({ path: `artifacts/time-compact/exercise-tabs-start-${width}-${colorScheme}.png` });
    await cdp.detach();
  });

  test(`运动项目静默加载与弹窗重试 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await setup(page);
    const requests = [];
    await page.route('**/api/exerciseRecord/types', route => { requests.push(route); });
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    const editor = page.locator('.modal-panel[aria-label="编辑时迹"]');
    await expect.poll(() => requests.length).toBe(1);
    await expect(editor.getByRole('status', { name: '正在加载运动项目' })).toHaveCount(0);
    await expect(editor.locator('.exercise-set-value')).toHaveText('20');
    await page.screenshot({ path: `artifacts/time-compact/exercise-silent-${width}-${colorScheme}.png` });

    await editor.getByRole('button', { name: '添加运动', exact: true }).click();
    const picker = page.locator('.modal-panel[aria-label="选择运动"]');
    await expect(picker.getByRole('status', { name: '正在加载运动项目' })).toBeVisible();
    expect(requests).toHaveLength(1);
    await page.screenshot({ path: `artifacts/time-compact/exercise-picker-loading-${width}-${colorScheme}.png` });
    await requests[0].fulfill({ json: { code: 1, message: '运动项目暂不可用' } });
    await expect(picker).toContainText('运动项目暂不可用');
    await expect(editor.getByText('运动项目暂不可用')).toHaveCount(0);
    await picker.getByRole('button', { name: '重试运动类型' }).click();
    await expect.poll(() => requests.length).toBe(2);
    await expect(picker.getByRole('status', { name: '正在加载运动项目' })).toBeVisible();
    await requests[1].fulfill({ json: { code: 0, data: exerciseDirectory([{ id: '9223372036854775806', dictLabel: '俯卧撑' }]) } });
    await expect(picker.getByRole('button', { name: '模拟分组 / 俯卧撑', exact: true })).toBeVisible();
    await expect(picker.getByRole('status')).toHaveCount(0);
    await closeEditor(page);
    await editor.getByRole('button', { name: '添加运动', exact: true }).click();
    await expect(picker.getByRole('button', { name: '模拟分组 / 俯卧撑', exact: true })).toBeVisible();
    await expect(picker.getByRole('status')).toHaveCount(0);
    expect(requests).toHaveLength(2);
  });

  test(`运动明细按动作分组与增删保存 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    const exercises = [
      { id: '9223372036854775001', exerciseTypeId: '9223372036854775806', exerciseCount: 20, description: '第一组备注' },
      { id: '9223372036854775002', exerciseTypeId: '9223372036854775806', exerciseCount: 12, description: '第二组备注' },
      { id: '9223372036854775003', exerciseTypeId: '9223372036854775802', exerciseCount: 10, description: '其他动作备注' },
    ];
    const state = await setup(page, {
      categories: categoryPalette,
      records: [{ id: '9223372036854775807', date: today, categoryId: '2', startMinute: 540, endMinute: 599, title: '晨间运动', description: '', exercises }],
      exerciseTypes: [
        { id: '9223372036854775806', dictLabel: '俯卧撑', icon: 'svg:push-up' },
        { id: '9223372036854775802', dictLabel: '健腹轮' },
        { id: '9223372036854775801', dictLabel: '瑜伽', extraData: '{"measureInMinutes":true}' },
        ...Array.from({ length: 9 }, (_, i) => ({ id: String(100 + i), dictLabel: '模拟运动' + i })),
      ],
    });
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    const dialog = page.locator('.modal-panel[aria-label="编辑时迹"]');
    const tabs = dialog.locator('.exercise-tab');
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(0)).toContainText('俯卧撑');
    await expect(tabs.nth(0).locator('.category-tab-caption')).toHaveText('2组 · 32');
    await expect(tabs.nth(1)).toContainText('健腹轮');
    await expect(tabs.nth(1).locator('.category-tab-caption')).toHaveText('1组 · 10');
    await expect(dialog.locator('.exercise-set-tile')).toHaveCount(3);
    const add = dialog.getByRole('button', { name: '添加运动', exact: true });
    await expect(add).toHaveText('');
    const tiles = dialog.locator('.exercise-set-tile');
    await waitForMotion(page);
    const dimensions = await tiles.evaluateAll(items => items.map(tile => tile.getBoundingClientRect().toJSON()));
    for (const box of dimensions) expect(box.height).toBeGreaterThanOrEqual(44);
    const setValue = tiles.first().locator('.exercise-set-value');
    await expect(setValue).toHaveText('20');
    await expect(setValue).toHaveCSS('font-size', '16px');
    await expect(setValue).toHaveCSS('text-align', 'center');
    const valueBox = await setValue.boundingBox();
    expect(Math.abs(valueBox.x + valueBox.width / 2 - (dimensions[0].x + dimensions[0].width / 2))).toBeLessThan(2);
    await expect(tiles.first()).toHaveCSS('border-top-width', '0px');
    const addSetTile = dialog.getByRole('button', { name: '为俯卧撑加一组' });
    const setBackground = await tiles.first().evaluate(tile => getComputedStyle(tile).backgroundColor);
    await expect(addSetTile).toHaveCSS('background-color', setBackground);
    await expect(addSetTile).toHaveCSS('align-items', 'center');
    await expect(addSetTile).toHaveCSS('justify-content', 'center');
    await expect(dialog.locator('.exercise-set-grid').getByRole('button', { name: /^删除/ })).toHaveCount(0);
    const timeBox = await dialog.locator('.compact-time-section').boundingBox();
    const exerciseBox = await tiles.first().boundingBox();
    const notesBox = await dialog.locator('.compact-notes').boundingBox();
    expect(exerciseBox.y).toBeGreaterThan(timeBox.y + timeBox.height);
    expect(exerciseBox.y + exerciseBox.height).toBeLessThan(notesBox.y);
    await page.screenshot({ path: `artifacts/time-compact/time-exercises-${width}-${colorScheme}.png` });

    await tabs.nth(1).click();
    await expect(dialog.locator('.exercise-set-tile')).toHaveCount(2);
    await expect(dialog.locator('.exercise-set-order')).toContainText(['第1组']);
    await tabs.nth(0).click();
    await tiles.first().click();
    const editor = page.locator('.modal-panel[aria-label="编辑运动组"]');
    await expect(editor).toBeVisible();
    await expect(editor.locator('.exercise-edit-order')).toHaveText('第1组');
    await expect(editor.getByRole('button', { name: '取消' })).toHaveCount(0);
    const exerciseIcon = editor.locator('.exercise-edit-icon .category-icon-image img');
    await expect(exerciseIcon).toBeVisible();
    await expect(exerciseIcon).toHaveAttribute('src', /^data:image\//);
    await waitForMotion(page);
    const typeButton = editor.getByRole('button', { name: '修改运动类型' });
    const typeName = await typeButton.locator('.exercise-edit-type-name').boundingBox();
    const iconBox = await exerciseIcon.boundingBox();
    const countInput = editor.locator('[aria-label="本组数量"] input');
    const typeBox = await typeButton.boundingBox();
    const countBox = await editor.locator('.exercise-edit-count').boundingBox();
    await expect(countInput).toHaveValue('20');
    await expect(editor.locator('.exercise-edit-unit')).toHaveCount(0);
    await expect(typeButton.locator('.app-icon')).toHaveCount(0);
    const saveBox = await editor.getByRole('button', { name: '保存', exact: true }).boundingBox();
    expect(Math.abs(typeName.y + typeName.height / 2 - (iconBox.y + iconBox.height / 2))).toBeLessThan(6);
    expect(countBox.y).toBeGreaterThan(typeBox.y + typeBox.height);
    expect(Math.abs(countBox.x - typeBox.x)).toBeLessThan(2);
    expect(Math.abs(countBox.width - typeBox.width)).toBeLessThan(2);
    expect(Math.abs(countBox.height - typeBox.height)).toBeLessThan(2);
    expect(countBox.height).toBeGreaterThanOrEqual(44);
    expect(saveBox.y).toBeGreaterThan(countBox.y + countBox.height);
    const fontSizes = await editor.locator('.exercise-edit-type-name, .exercise-edit-count, .action-label').evaluateAll(items => items.map(item => getComputedStyle(item).fontSize));
    expect(new Set(fontSizes).size).toBe(1);
    expect(saveBox.width).toBeGreaterThan(saveBox.height * 2);
    await expect.poll(() => editor.evaluate(panel => {
      const bounds = panel.getBoundingClientRect();
      const heading = panel.querySelector('.exercise-edit-order').getBoundingClientRect();
      const save = panel.querySelector('.exercise-edit-save').getBoundingClientRect();
      const field = panel.querySelector('.exercise-edit-type').getBoundingClientRect();
      const insets = [heading.top - bounds.top, bounds.bottom - save.bottom, field.left - bounds.left, bounds.right - field.right];
      return Math.max(...insets) - Math.min(...insets);
    })).toBeLessThan(2);
    await page.screenshot({ path: `artifacts/time-compact/exercise-editor-${width}-${colorScheme}.png` });
    await countInput.fill('');
    await expect(editor.locator('.uni-input-placeholder')).toHaveText('数量');
    await expect(editor.locator('.uni-input-placeholder')).toBeVisible();
    await page.screenshot({ path: `artifacts/time-compact/exercise-editor-empty-${width}-${colorScheme}.png` });
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor.getByRole('alert')).toContainText('填写有效数量');
    await exerciseIcon.click();
    const exercisePicker = page.locator('.modal-panel[aria-label="选择运动"]');
    await expect(exercisePicker.getByRole('button', { name: '模拟分组 / 俯卧撑', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await waitForMotion(page);
    await page.screenshot({ path: `artifacts/time-compact/exercise-picker-${width}-${colorScheme}.png` });
    // uni-input 单独绘制占位文本，输入框按 FormField 的可访问名称定位。
    await expect(exercisePicker.locator('.uni-input-placeholder')).toHaveText('搜索');
    const search = exercisePicker.getByRole('textbox', { name: '搜索运动', exact: true });
    await search.fill('不存在的运动');
    await expect(exercisePicker.getByText('未找到匹配的运动')).toBeVisible();
    await search.fill(' 腹轮 ');
    await expect(exercisePicker.getByRole('button', { name: '俯卧撑' })).toHaveCount(0);
    await exercisePicker.getByRole('button', { name: '模拟分组 / 健腹轮', exact: true }).click();
    await expect(typeButton).toHaveText('模拟分组 / 健腹轮');
    await expect(typeButton.locator('.exercise-edit-icon')).toHaveCount(0);
    await editor.locator('[aria-label="本组数量"] input').fill('25');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(tabs.filter({ hasText: '俯卧撑' })).toContainText('1组 · 12');
    await expect(tabs.filter({ hasText: '健腹轮' })).toContainText('2组 · 35');

    await dialog.getByRole('button', { name: '为健腹轮加一组' }).click();
    const addEditor = page.locator('.modal-panel[aria-label="添加一组"]');
    await expect(addEditor.locator('.exercise-edit-order')).toHaveText('第3组');
    await expect(addEditor.getByRole('button', { name: '取消' })).toHaveCount(0);
    await expect(addEditor.locator('[aria-label="本组数量"] input')).toHaveValue('10');
    await addEditor.locator('[aria-label="本组数量"] input').fill('12');
    await addEditor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(tabs.filter({ hasText: '健腹轮' })).toContainText('3组 · 47');
    await dialog.getByRole('button', { name: '健腹轮第3组，数量12，编辑' }).click();
    await page.locator('.modal-panel[aria-label="编辑运动组"]').getByRole('button', { name: '删除本组' }).click();
    await expect(tabs.filter({ hasText: '健腹轮' })).toContainText('2组 · 35');

    await dialog.getByRole('button', { name: '为健腹轮加一组' }).click();
    await addEditor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(tabs.filter({ hasText: '健腹轮' })).toContainText('3组 · 45');
    await dialog.getByRole('button', { name: '健腹轮第3组，数量10，编辑' }).click();
    await editor.getByRole('button', { name: '删除本组' }).click();
    await expect(tabs.filter({ hasText: '健腹轮' })).toContainText('2组 · 35');
    await expect(page.locator('.modal-panel[aria-label="编辑运动组"]')).toHaveCount(0);
    await expect(dialog.locator('.exercise-set-tile')).toHaveCount(3);

    await previousMinute(page, '结束时间');
    await expect(dialog.locator('.compact-duration')).toHaveText('59分');
    await add.click();
    await exercisePicker.getByRole('button', { name: '模拟分组 / 瑜伽', exact: true }).click();
    const minutes = addEditor.locator('[aria-label="本组数量"] input');
    await expect(minutes).toHaveValue('59');
    await addEditor.getByRole('button', { name: '修改运动类型' }).click();
    await exercisePicker.getByRole('button', { name: '模拟分组 / 健腹轮', exact: true }).click();
    await expect(minutes).toHaveValue('10');
    await addEditor.getByRole('button', { name: '修改运动类型' }).click();
    await exercisePicker.getByRole('button', { name: '模拟分组 / 瑜伽', exact: true }).click();
    await expect(minutes).toHaveValue('59');
    await minutes.fill('45');
    await addEditor.getByRole('button', { name: '保存', exact: true }).click();
    await dialog.getByRole('button', { name: '瑜伽第1组，数量45，编辑' }).click();
    await expect(countInput).toHaveValue('45');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await dialog.getByRole('button', { name: '为瑜伽加一组' }).click();
    await expect(minutes).toHaveValue('59');
    await addEditor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog.locator('.compact-duration')).toHaveText('59分');

    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.updates[0].exerciseVersion).toBe('opened');
    expect(state.updates[0].exercises).toEqual([
      { ...exercises[0], exerciseTypeId: exercises[2].exerciseTypeId, exerciseCount: 25 },
      exercises[1],
      exercises[2],
      { exerciseTypeId: '9223372036854775801', exerciseCount: 45 },
      { exerciseTypeId: '9223372036854775801', exerciseCount: 59 },
    ]);
    expect(state.updates[0].endMinute).toBe(598);
  });
}

function relatedFixture(type, count = 6) {
  const names = type === 1 ? ['时间之书', '第二本书', '山间来信', '生活的节奏', '城市漫游', '未完成的篇章'] : ['星际旅程', '第二部电影', '海岸之夜', '无声的季节', '夏日来信', '远方的灯塔'];
  return Array.from({ length: count }, (_, i) => ({
    id: String(9223372036854775700n + BigInt(i)), title: names[i % names.length] + (i >= 6 ? i : ''),
    status: ['in_progress', 'not_started', 'completed', 'on_hold'][i % 4],
    ...(i === 0 ? { fileId: attachmentKey(type) } : i === 5 ? {} : { coverImgUrl: `/creative-works/${i + type}/cover` }),
  }));
}
async function setupRelated(page, type, options = {}) {
  const relatedRecords = options.relatedRecords || relatedFixture(type);
  return setup(page, { categories: categoryPalette, relatedRecords,
    records: [{ id: '9223372036854775807', date: today, categoryId: type === 1 ? '9' : '13', startMinute: 540, endMinute: 599, title: '晨间运动', description: '保留备注', relateId: relatedRecords[0].id, relateType: type, exercises: [] }], ...options });
}
async function completeRelatedStatus(page, type) {
  if (page.viewportSize().width >= 500) {
    await page.locator(`uni-picker[aria-label="修改${type === 1 ? '阅读' : '观影'}状态"]`).click();
    await page.locator('.uni-picker-select:visible').getByText(type === 1 ? '读完' : '看过', { exact: true }).click();
    await expect(page.locator('.related-status-editable')).toHaveText(type === 1 ? '读完' : '看过');
    return;
  }
  await waitForMotion(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await page.locator(`uni-picker[aria-label="修改${type === 1 ? '阅读' : '观影'}状态"]`).click();
  await page.waitForTimeout(400);
  const box = await page.locator('uni-picker-view-column:visible .uni-picker-view-indicator').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - box.height * step / 6 }] });
    await page.waitForTimeout(50);
  }
  await page.waitForTimeout(200);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(350);
  await page.locator('.uni-picker-action-confirm:visible').click();
  await cdp.detach();
  await expect(page.locator('.related-status-editable')).toHaveText(type === 1 ? '读完' : '看过');
}
for (const type of [1, 2]) {
  test(`时迹保存关联完成状态 ${type}，取消不写入，保留日期及其他字段`, async ({ page }) => {
    const state = await setupRelated(page, type);
    const original = { ...state.relatedRecords[0], startDate: '2026-01-01', finishDate: '2026-02-01', rating: 4, remark: '保留书评影评' };
    state.relatedRecords[0] = original;
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    await completeRelatedStatus(page, type);
    expect(state.relatedUpdates).toHaveLength(0);
    await closeEditor(page);
    expect(state.relatedUpdates).toHaveLength(0);
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    await expect(page.locator('.related-status-editable')).toHaveText(type === 1 ? '在读' : '在看');
    await completeRelatedStatus(page, type);
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.locator('.modal-panel[aria-label="编辑时迹"]')).toHaveCount(0);
    expect(state.relatedUpdates).toEqual([{ path: type === 1 ? '/api/read-record' : '/api/movie', payload: {
      id: original.id, status: 'completed',
    } }]);
    expect(state.relatedRecords[0]).toMatchObject({ ...original, status: 'completed' });
  });
}
test('新增时迹后状态保存失败，保留草稿并重试同一条时迹', async ({ page }) => {
  const state = await setupRelated(page, 1, { relatedSaveFailure: true });
  await page.getByRole('button', { name: '新增时迹' }).click();
  await page.getByRole('button', { name: '选择分类', exact: true }).click();
  await page.getByRole('button', { name: '阅读', exact: true }).click();
  await page.getByRole('button', { name: '选择关联阅读' }).click();
  await page.locator('.related-card').first().click();
  await completeRelatedStatus(page, 1);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('时迹已保存，状态更新失败');
  expect(state.creates).toHaveLength(1);
  await expect(page.locator('.related-status-editable')).toHaveText('读完');
  state.relatedSaveFailure = false;
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.modal-panel[aria-label="编辑时迹"]')).toHaveCount(0);
  expect(state.creates).toHaveLength(1);
  expect(state.updateIds).toEqual(['9223372036854775804']);
  expect(state.updates.at(-1)).not.toHaveProperty('id');
  expect(state.relatedRecords[0].status).toBe('completed');
});
test('更换或清除关联记录时丢弃旧状态草稿', async ({ page }) => {
  const state = await setupRelated(page, 1);
  await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
  await completeRelatedStatus(page, 1);
  await page.locator('.selected-related-main').click();
  await page.locator('.related-card').nth(1).click();
  await expect(page.locator('.related-status-editable')).toHaveText('想读');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.modal-panel[aria-label="编辑时迹"]')).toHaveCount(0);
  expect(state.relatedUpdates).toHaveLength(0);
  await page.getByRole('button', { name: '编辑记录 《' + state.relatedRecords[1].title + '》' }).click();
  await page.locator('.selected-related-main').click();
  await page.locator('.related-card').first().click();
  await completeRelatedStatus(page, 1);
  await page.getByRole('button', { name: '清除关联记录' }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.modal-panel[aria-label="编辑时迹"]')).toHaveCount(0);
  expect(state.relatedUpdates).toHaveLength(0);
});
for (const type of [1, 2]) for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`关联卡片 ${type === 1 ? '阅读' : '观影'} ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    const state = await setupRelated(page, type);
    await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
    const editor = page.locator('.modal-panel[aria-label="编辑时迹"]');
    await expect(editor.locator('.selected-related .related-title')).toHaveText(state.relatedRecords[0].title);
    await expect(editor.locator('.selected-related .library-cover-image img')).toBeVisible();
    expect(state.coverAuth).toContain('Bearer time-fixture');
    const relatedBox = await editor.locator('.selected-related').boundingBox();
    const timeBox = await editor.locator('.compact-time-section').boundingBox();
    const notesBox = await editor.locator('.compact-notes').boundingBox();
    expect(relatedBox.y).toBeGreaterThan(timeBox.y + timeBox.height);
    expect(relatedBox.y + relatedBox.height).toBeLessThan(notesBox.y);
    await page.screenshot({ path: `artifacts/time-compact/related-selected-${type}-${width}-${colorScheme}.png` });
    await editor.locator('.selected-related-main').click();
    const picker = page.locator('.modal-panel[aria-label="选择关联记录"]');
    await expect(picker.locator('.related-card')).toHaveCount(4);
    expect(state.relatedQueries.at(-1).statuses).toEqual(['not_started', 'in_progress']);
    if (type === 1) expect(state.relatedQueries.at(-1).inProgressFirst).toBe('true');
    await picker.getByRole('switch').click();
    await expect(picker.locator('.related-card')).toHaveCount(6);
    const positions = await picker.locator('.related-card').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
    expect(new Set(positions.slice(0, width < 600 ? 3 : 4).map(r => r.y)).size).toBe(1);
    expect(positions[width < 600 ? 3 : 4].y).toBeGreaterThan(positions[0].y);
    await page.screenshot({ path: `artifacts/time-compact/related-grid-${type}-${width}-${colorScheme}.png` });
    await picker.locator('[aria-label="搜索关联记录"] input').fill('第二');
    await expect(picker.locator('.related-card')).toHaveCount(1);
    await picker.locator('.related-card').click();
    await expect(picker).toHaveCount(0);
    await expect(editor.locator('.selected-related .related-title')).toHaveText(state.relatedRecords[1].title);
    await expect(editor.locator('[aria-label="记录标题"] input')).toHaveValue('《' + state.relatedRecords[1].title + '》');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(state.updates[0]).toMatchObject({ relateId: state.relatedRecords[1].id, relateType: type });
    expect(state.updates[0]).not.toHaveProperty('description');
    expect(state.records[0].description).toBe('保留备注');
    await page.getByRole('button', { name: '编辑记录 《' + state.relatedRecords[1].title + '》' }).click();
    await editor.getByRole('button', { name: '清除关联记录' }).click();
    await expect(editor.locator('.related-empty')).toBeVisible();
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(state.updates[1]).toMatchObject({ relateId: null, relateType: null });
  });
}
test('关联卡片详情列表封面失败恢复与分页', async ({ page, waitForGetFailure }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await setupRelated(page, 1, { relatedDetailFailure: true, relatedRecords: relatedFixture(1, 30) });
  await page.getByRole('button', { name: '编辑记录 晨间运动' }).click();
  const editor = page.locator('.modal-panel[aria-label="编辑时迹"]');
  await waitForGetFailure(editor.getByRole('button', { name: '重试关联详情' }));
  await expect(editor.getByRole('button', { name: '清除关联记录' })).toBeVisible();
  state.relatedDetailFailure = false;
  state.coverFailure = true;
  await editor.getByRole('button', { name: '重试关联详情' }).click();
  await expect(editor.getByRole('button', { name: '重试封面' })).toBeVisible();
  state.coverFailure = false;
  await editor.getByRole('button', { name: '重试封面' }).click();
  await expect(editor.locator('.library-cover-image img')).toBeVisible();
  state.relatedListFailure = true;
  await editor.locator('.selected-related-main').click();
  const picker = page.locator('.modal-panel[aria-label="选择关联记录"]');
  await waitForGetFailure(picker.getByRole('button', { name: '重试关联列表' }));
  state.relatedListFailure = false;
  await picker.getByRole('button', { name: '重试关联列表' }).click();
  await expect(picker.locator('.related-card')).toHaveCount(16);
  await picker.getByRole('switch').click();
  await expect(picker.locator('.related-card')).toHaveCount(24);
  await expect(picker.getByRole('button', { name: '加载更多' })).toHaveCount(0);
  await picker.locator('.modal-scroll').hover();
  await page.mouse.wheel(0, 10000);
  await expect(picker.locator('.related-card')).toHaveCount(30);
  await picker.locator('[aria-label="搜索关联记录"] input').fill('不存在的书');
  await expect(picker.getByText('没有找到匹配的记录')).toBeVisible();
  await closeEditor(page);
  await expect(editor.locator('.selected-related .related-title')).toHaveText('时间之书');
  expect(state.updates).toHaveLength(0);
});

test.describe('日视图原生触屏', () => {
test.use({ hasTouch: true });
for (const view of ['时间轴视图', '卡片视图']) for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`日视图真实横滑切日且不误开编辑 ${view} ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page);
    await page.getByRole('button', { name: '日视图', exact: true }).click();
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('button', { name: view, exact: true }).click();
    await waitForMotion(page);
    const cdp = await page.context().newCDPSession(page);
    async function swipe(target, dx, dy = 0) {
      const surface = page.locator('.day-swipe-surface').first();
      await expect(page.locator('.time-period-pager')).toHaveAttribute('data-phase', 'idle');
      const surfaceX = (await surface.boundingBox()).x;
      const box = await target.boundingBox();
      const x = box.x + (dx < 0 ? box.width * 0.8 : box.width * 0.2);
      const y = box.y + box.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 6; step++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6 }] });
        // 控制手势持续时间，覆盖完整跟手而非一次性位移。
        await page.waitForTimeout(20);
      }
      if (dy === 0 && await page.getByRole('button', { name: '日视图', exact: true }).getAttribute('aria-pressed') === 'true') {
        await expect.poll(async () => Math.abs((await surface.boundingBox()).x - surfaceX)).toBeGreaterThan(90);
        await expect(surface).toHaveCSS('opacity', '1');
        const screenshot = await page.screenshot({ path: `artifacts/time-period-swipe/${view}-${width}-${theme}-${dx < 0 ? 'next' : 'previous'}.png` });
        await test.info().attach('period-drag-' + (dx < 0 ? 'next' : 'previous'), { body: screenshot, contentType: 'image/png' });
        if (view === '时间轴视图') {
          const sample = await page.locator('.time-period-pager').evaluate((pager, dx) => {
            const rect = pager.getBoundingClientRect();
            const pane = pager.querySelectorAll('.time-period-preview')[dx < 0 ? 1 : 0];
            const timeline = pane.querySelector('.timeline');
            return { x: Math.round(dx < 0 ? rect.right - 12 : rect.left + 12), y: Math.round(rect.top + 60), color: getComputedStyle(timeline).backgroundColor };
          }, dx);
          // 真实截图像素必须是相邻时间轴的表面色，不能只是 DOM 在正确位置却被裁掉。
          const painted = await page.evaluate(async ({ png, sample }) => {
            const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode();
            const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
            const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
            const scale = image.width / innerWidth;
            const pixel = ctx.getImageData(Math.round(sample.x * scale), Math.round(sample.y * scale), 1, 1).data;
            return `rgb(${pixel[0]}, ${pixel[1]}, ${pixel[2]})`;
          }, { png: screenshot.toString('base64'), sample });
          expect(painted, '相邻时间轴必须实际绘制，露出的区域不能是页面底色').toBe(sample.color);
        }
        const preview = page.locator('.time-period-preview').filter({ has: page.locator(view === '时间轴视图' ? '.timeline' : '.record-groups') });
        await expect(preview).toHaveCount(2);
        // 相邻页之间露出统一的区块间距，手指尚未松开时目标内容已进入视口。
        const boxes = await preview.evaluateAll(items => items.map(item => { const rect = item.getBoundingClientRect(); return { x: rect.x, width: rect.width }; }));
        const moving = await surface.boundingBox();
        expect(boxes.some(box => Math.abs(box.x - (moving.x + (dx < 0 ? moving.width + spacing.section : -moving.width - spacing.section))) < 2)).toBe(true);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.locator('.time-period-pager')).toHaveAttribute('data-phase', 'idle');
    }
    const record = page.getByRole('button', { name: '编辑记录 晨间运动' });
    const tomorrow = new Date(today + 'T12:00:00');
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    await swipe(record, -120);
    await expect(page.locator('.date-value')).toHaveText(nextDate);
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await swipe(page.locator(view === '时间轴视图' ? '.day-track' : '.record-groups'), 120);
    await expect(page.locator('.date-value')).toHaveText(today);
    await expect(record).toBeVisible();
    const scrolling = await page.locator('.tab-scroll').evaluateHandle(container => {
      const pending = new Set();
      const listeners = new AbortController();
      const options = { capture: true, signal: listeners.signal };
      container.addEventListener('scroll', event => pending.add(event.target), options);
      container.addEventListener('scrollend', event => pending.delete(event.target), options);
      return { pending, listeners };
    });
    await swipe(record, 5, -70);
    await expect(page.locator('.date-value')).toHaveText(today);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // 元素位置短暂稳定时，Chromium 仍可能用下一次触摸停止惯性滚动。
    await expect.poll(() => scrolling.evaluate(({ pending }) => pending.size), { message: '等待纵向滚动结束后再轻触记录' }).toBe(0);
    await scrolling.evaluate(({ listeners }) => listeners.abort());
    await scrolling.dispose();
    await record.tap();
    await expect(page.getByRole('dialog', { name: '编辑时迹', exact: true })).toBeVisible();
    await closeEditor(page);
    await page.getByRole('button', { name: '周视图', exact: true }).click();
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    await swipe(page.locator('.time-main-panel'), -100);
    tomorrow.setDate(tomorrow.getDate() + 6);
    const nextWeek = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    await expect(page.locator('.date-value')).toHaveText(nextWeek);
    await cdp.detach();
  });
}
});

// 真实触摸事件覆盖周期切换，以及月内滚动与翻月之间的边界。
async function periodSwipe(page, cdp, dx, dy = 0) {
  const surface = page.locator('.day-swipe-surface').first();
  await expect(page.locator('.time-period-pager')).toHaveAttribute('data-phase', 'idle');
  const target = page.locator('.timeline-scroll, .record-groups').first();
  await target.scrollIntoViewIfNeeded();
  // 纵向触摸滚动有惯性，待其结束后再开始下一次独立横滑。
  await page.waitForTimeout(300);
  const box = await target.boundingBox();
  const x = box.x + (dx < 0 ? box.width * 0.8 : box.width * 0.2);
  const y = box.y + Math.min(box.height / 2, 180);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6 }] });
    await page.waitForTimeout(20);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('.time-period-pager')).toHaveAttribute('data-phase', 'idle');
}

for (const view of ['时间轴视图', '卡片视图']) for (const period of ['周', '月']) {
  test(`${period}视图真实横滑切换周期 ${view}`, async ({ page }) => {
    const monthTimeline = period === '月' && view === '时间轴视图';
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date('2026-03-31T12:00:00') });
    const state = await setup(page, { records: [{ id: '1', date: '2026-03-31', categoryId: '2', startMinute: 540, endMinute: 599, title: '晨间运动' }] });
    await page.getByRole('button', { name: view, exact: true }).click();
    await page.getByRole('button', { name: period + '视图', exact: true }).click();
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    await waitForMotion(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await periodSwipe(page, cdp, 5, -70);
    await expect(page.locator('.date-value')).toHaveText('2026-03-31');
    await periodSwipe(page, cdp, 120);
    await expect(page.locator('.date-value')).toHaveText(period === '周' ? '2026-03-24' : '2026-02-28');
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    if (monthTimeline) {
      // 上月从月末进入，反向横滑直接回到本月初。
      await periodSwipe(page, cdp, -120);
      await expect(page.locator('.date-value')).toHaveText('2026-03-01');
      await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
      const scroll = page.locator('.timeline-scroll .uni-scroll-view').last();
      // 从月初向左滑仅滚动日期列，同一手势即使到达边缘也不翻月。
      await periodSwipe(page, cdp, -120);
      await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(20);
      await expect(page.locator('.date-value')).toHaveText('2026-03-01');
      // 月内原生横向滚动也有惯性，结束后再定位到距月末 70px。
      await page.waitForTimeout(600);
      await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth - el.clientWidth - 70; });
      await page.waitForTimeout(150);
      await expect.poll(() => scroll.evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBe(70);
      await periodSwipe(page, cdp, -120);
      await expect.poll(() => scroll.evaluate(el => Math.abs(el.scrollWidth - el.clientWidth - el.scrollLeft))).toBeLessThan(2);
      await expect(page.locator('.date-value')).toHaveText('2026-03-01');
      await page.waitForTimeout(150);
    }
    await periodSwipe(page, cdp, -120);
    await expect(page.locator('.date-value')).toHaveText(period === '周' ? '2026-03-31' : monthTimeline ? '2026-04-01' : '2026-03-28');
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    expect(state.ranges).toContainEqual(period === '周' ? ['2026-03-30', '2026-04-05'] : ['2026-03-01', '2026-03-31']);
    if (monthTimeline) expect(state.ranges).toContainEqual(['2026-04-01', '2026-04-30']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await cdp.detach();
  });
}

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`全天已满轻提示与切换日期保留草稿 ${width} ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme });
    const state = await setup(page, { full: true });
    await page.getByRole('button', { name: '新增时迹', exact: true }).click();
    await expect(page.getByText('该天已录入完毕')).toBeVisible();
    const dialog = page.getByRole('dialog', { name: '记录时间', exact: true });
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('uni-toast')).toHaveCSS('opacity', '1');
    await page.screenshot({ path: `artifacts/time-full-toast/${width}-${colorScheme}.png` });
    state.full = false;
    await page.getByRole('button', { name: '新增时迹', exact: true }).click();
    await expect(dialog.locator('.compact-title')).toBeVisible();
    await dialog.locator('.compact-title input').fill('保留草稿');
    const originalDate = await dialog.locator('.compact-date').innerText();
    state.full = true;
    await dialog.locator('.calendar-trigger[aria-label="记录日期"]').click();
    const calendar = page.getByRole('dialog', { name: '记录日期日历', exact: true });
    await calendar.locator('.calendar-day[aria-pressed="false"][aria-label^="' + today.slice(0, 7) + '"]').first().click();
    await expect(dialog.locator('.compact-title input')).toHaveValue('保留草稿');
    await expect(dialog.locator('.compact-date')).toHaveText(originalDate);
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible();
    expect(state.creates).toHaveLength(0);
  });
}

for (const theme of ['light', 'dark']) {
  test('时迹分类新增四个本地图标 ' + theme, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const items = [
      ['医疗', 'lucide:briefcase-medical', '#1890ff'],
      ['旅游', 'lucide:plane', '#722ed1'],
      ['购物', 'lucide:shopping-bag', '#eb2f96'],
      ['吃饭', 'lucide:soup', '#fa8c16'],
    ];
    const categories = [...categoryPalette.filter(({ id }) => id !== '4'),
      ...items.map(([name, icon, color], index) => ({ id: String(index + 90), name, icon, color }))];
    const records = [
      { id: '101', categoryId: '2', date: today, title: '晨间运动', startMinute: 0, endMinute: 119 },
      ...items.map(([name], index) => ({
        id: String(index + 102), categoryId: String(index + 90), date: today, title: name,
        startMinute: (index + 1) * 120, endMinute: (index + 2) * 120 - 1,
      })),
    ];
    const catalog = require('../../src/services/icons/catalog.generated.json').icons;
    async function verifyIcon(container, key, color) {
      const image = container.locator('.category-icon-image img');
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
      const src = await image.getAttribute('src');
      expect(Buffer.from(src.split(',')[1], 'base64').toString()).toContain(catalog[key].body.replaceAll('currentColor', color));
      await expect(container.locator('.category-icon-dot')).toHaveCount(0);
    }
    await setup(page, { categories, records });
    for (const [name, icon] of items) {
      const event = page.getByRole('button', { name: new RegExp('^编辑记录 ' + name + '(?:，|$)') });
      await verifyIcon(event, icon, '#ffffff');
      await expect(event.locator('.event-title')).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(event.locator('.event-time')).toHaveCSS('color', 'rgb(255, 255, 255)');
    }
    await page.getByRole('button', { name: '卡片视图', exact: true }).click();
    for (const [name, icon, color] of items) {
      await verifyIcon(page.getByRole('button', { name: '编辑记录 ' + name, exact: true }), icon, color);
    }
    await page.getByRole('button', { name: '筛选分类', exact: true }).click();
    for (const [name, icon, color] of items) {
      await verifyIcon(page.getByRole('button', { name: '筛选 ' + name, exact: true }), icon, color);
    }
  });
}
