const { test, expect } = require('./support/test');
const { homeCardFixture } = require('./home-card-fixture');
const { pullDown, withScrollSettled } = require('./gestures');
const { chooseCategory } = require('./support/category-field');
const { selectCalendarDate } = require('./calendar');

async function setup(page, { locked = false, failMore = false, readAccess = true, twoGoals = false, goalCount = 0, anniversaryCount = 0, navigate = true, requests = [] } = {}) {
  const calls = [];
  const fixtures = {
    '/home/cards': homeCardFixture(),
    '/menu/visuals': { menus: [], cards: {} },
    '/user/info': { id: 'fixture-user', nickname: '测试用户' },
    '/message/unread-count': 0,
    '/auth/secondary-lock/unlocks': {},
    '/auth/secondary-lock/menus': locked ? ['read-menu'] : [],
    '/menu/all': [{ path: '/my-hub/read-record', meta: { menuId: 'read-menu' } }],
    '/quick-nav/candidates': ['/task-center/goal', '/my-hub/anniversary', '/my-hub/read-record', '/membership', '/my-hub/movie'].map(path => ({ path })),
    '/dashboard/tasks': [], '/quick-nav/my': [], '/thought/dashboard': [], '/tasks/watched': [],
    '/exerciseRecord/dashboardSummary': { days: [] }, '/timeTrackerCategory/all': [], '/timeRecord/query': [],
    '/goals': [{ id: '9223372036854775801', title: '固定目标', type: 1, content: '保留行动计划', tags: ['运动'], status: 'on_hold', isPinned: 1, targetValue: 12, currentValue: 3 }],
    '/anniversaryRecords': [], '/membership/list': [], '/movie/page': { items: [], total: 0 },
  };
  if (!readAccess) fixtures['/quick-nav/candidates'] = fixtures['/quick-nav/candidates'].filter(item => item.path !== '/my-hub/read-record');
  if (twoGoals) fixtures['/goals'].push({ id: '9223372036854775802', title: '第二个目标', type: 1, status: 'in_progress', isPinned: 1 });
  if (goalCount) fixtures['/goals'] = Array.from({ length: goalCount }, (_, i) => ({ id: '922337203685477580' + i, title: '模拟目标 ' + (i + 1), type: 1, status: 'in_progress', isPinned: 1, targetValue: 100, currentValue: 27, endDate: '2029-09-06' }));
  if (anniversaryCount) fixtures['/anniversaryRecords'] = Array.from({ length: anniversaryCount }, (_, i) => ({ id: '922337203685477570' + i, title: '模拟纪念日 ' + (i + 1), isPinned: 1, icon: '🎉', targetDate: '2027-01-01' }));
  for (const [path, data] of Object.entries(fixtures)) {
    const respond = route => { requests.push(route.request().method() + ' ' + path); return route.fulfill({ json: { code: 0, data } }); };
    await page.route('**/api' + path, respond);
    await page.route('**/api' + path + '?*', respond);
  }
  let failures = failMore ? 1 : 0;
  await page.route('**/api/read-record/page?*', async route => {
    const current = Number(new URL(route.request().url()).searchParams.get('page'));
    calls.push(current);
    if (current === 2 && failures-- > 0) return route.fulfill({ json: { code: 1, message: '模拟分页失败' } });
    const all = Array.from({ length: 23 }, (_, i) => ({ id: String(i + 1), title: '阅读条目 ' + (i + 1), status: i < 20 ? 'in_progress' : i < 22 ? 'not_started' : 'completed', totalProgress: 100, currentProgress: 30 }));
    return route.fulfill({ json: { code: 0, data: { items: all.slice((current - 1) * 20, current * 20), total: 23 } } });
  });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'fixture-home-business' })));
  if (!navigate) return calls;
  await page.goto('/#/pages/home/index');
  await expect(page.locator('[aria-label="目标首页卡片"]')).toContainText(goalCount ? '模拟目标 1' : '固定目标');
  return calls;
}

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页准备请求延迟时业务卡片显示骨架 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const calls = await setup(page, { navigate: false });
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    let releaseCards;
    const pendingCards = new Promise(resolve => { releaseCards = resolve; });
    await page.route('**/api/home/cards', async route => {
      await pendingCards;
      await route.fallback();
    });
    await page.route('**/api/auth/secondary-lock/menus', async route => {
      await pending;
      await route.fulfill({ json: { code: 0, data: [] } });
    });
    try {
      await page.goto('/#/pages/home/index');
      await expect(page.getByRole('status', { name: '正在加载首页', exact: true })).toBeVisible();
      releaseCards();
      const cards = page.locator('.business-card');
      await expect(cards).toHaveCount(5);
      for (const title of ['时迹', '快捷导航', '待办', '闪念', '运动']) {
        await expect(page.getByRole('status', { name: '正在加载' + title, exact: true })).toBeVisible();
      }
      await expect(page.getByText('添加你的第一个快捷方式')).toHaveCount(0);
      await expect(page.getByText('暂无固定的闪念')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('home-before-permissions.png') });
      await page.locator('[aria-label="目标首页卡片"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath('preparing.png'), fullPage: true });
      await expect(cards.locator('.business-skeleton')).toHaveCount(8);
      await expect(page.locator('[aria-label="观影首页卡片"] .media-pending .media-cell')).toHaveCount(6);
      await expect(page.locator('[aria-label="阅读首页卡片"] .media-pending .media-cell')).toHaveCount(6);
      await expect(page.locator('.business-card[aria-busy="true"]')).toHaveCount(5);
      await expect(cards.locator('.business-heading').getByRole('status')).toHaveCount(0);
      expect(calls).toEqual([]);
      release();
      await expect(page.locator('[aria-label="目标首页卡片"]')).toContainText('固定目标');
      await expect(page.locator('[aria-label="阅读首页卡片"] .media-cell[role="button"]')).toHaveCount(20);
      await expect(cards).toHaveCount(2);
      expect(calls).toEqual([1]);
      await page.screenshot({ path: info.outputPath('loaded.png'), fullPage: true });
    } finally {
      releaseCards();
      release();
      await page.unrouteAll({ behavior: 'wait' });
    }
  });
}

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页准备请求失败时不残留标题空壳，重试后恢复业务卡片 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const calls = await setup(page, { navigate: false });
    let fail = true;
    await page.route('**/api/auth/secondary-lock/menus', route => route.fulfill({ json: fail
      ? { code: 1, message: '模拟菜单权限加载失败' }
      : { code: 0, data: [] }
    }));
    await page.goto('/#/pages/home/index');
    await expect(page.getByRole('alert')).toContainText('模拟菜单权限加载失败');
    await expect(page.locator('.dashboard-section')).toHaveCount(0);
    await expect(page.getByRole('status', { name: '正在加载首页' })).toHaveCount(0);
    await expect(page.locator('.business-card')).toHaveCount(0);
    expect(calls).toEqual([]);
    await page.screenshot({ path: info.outputPath('failed.png'), fullPage: true });
    fail = false;
    await page.getByRole('button', { name: '重新加载', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('[aria-label="目标首页卡片"]')).toContainText('固定目标');
    await expect(page.locator('[aria-label="阅读首页卡片"] .media-cell[role="button"]')).toHaveCount(20);
    await page.screenshot({ path: info.outputPath('recovered.png'), fullPage: true });
  });
}

test('短时间返回首页保留业务内容和分页，不重新请求或出现骨架', async ({ page }) => {
  const calls = await setup(page);
  await expect(page.locator('[aria-label="阅读首页卡片"] .media-cell[role="button"]')).toHaveCount(20);
  await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '关于', exact: true }).click();
  await expect(page).toHaveURL(/pages\/about\/index/);
  let profiles = 0;
  await page.route('**/api/user/info', route => {
    profiles++;
    return route.fulfill({ json: { code: 0, data: { id: 'fixture-user', nickname: '测试用户' } } });
  });
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page).toHaveURL(/pages\/profile\/index/);
  const profilesBeforeHome = profiles;
  await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
  await expect(page).toHaveURL(/#\/(?:pages\/home\/index)?$/);
  await expect(page.locator('[aria-label="目标首页卡片"]')).toContainText('固定目标');
  await expect(page.locator('[aria-label="阅读首页卡片"] .media-cell[role="button"]')).toHaveCount(20);
  await expect(page.locator('.business-card .business-skeleton, .media-pending .media-cell')).toHaveCount(0);
  expect(calls).toEqual([1]);
  expect(profiles).toBe(profilesBeforeHome);
});

test('首页卡片保留分页失败数据，实际滚动触发、重试同页并在末页停止', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await setup(page, { failMore: true });
  const read = page.locator('[aria-label="阅读首页卡片"]');
  await expect(read.locator('.media-cell[role="button"]')).toHaveCount(20);
  await read.scrollIntoViewIfNeeded();
  const scroll = read.locator('.media-scroll .uni-scroll-view-scrollbar-hidden').first();
  await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(read.getByRole('button', { name: '重试阅读分页', exact: true })).toBeVisible();
  await expect(read.locator('.media-cell[role="button"]')).toHaveCount(20);
  await read.getByRole('button', { name: '重试阅读分页', exact: true }).click();
  await expect(read.locator('.media-cell[role="button"]')).toHaveCount(23);
  await expect(read.locator('.media-track')).toHaveCount(1);
  await expect(read.locator('.media-cell').last()).toHaveAttribute('aria-label', '编辑阅读条目 23');
  await expect(read.locator('.library-cover-small-title').last()).toHaveText('阅读条目 23');
  // 离开末尾后再真正触底，验证不会请求第三页。
  await withScrollSettled(scroll, () => scroll.evaluate(el => { el.scrollLeft = 0; }));
  await withScrollSettled(scroll, () => scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; }));
  await expect.poll(() => scroll.evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBeLessThan(1);
  expect(calls).toEqual([1, 2, 2]);
  expect(await read.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(280);
  expect(await page.locator('[aria-label="目标首页卡片"]').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(280);
  await expect(page.locator('[aria-label="会员首页卡片"]')).toHaveCount(0);
  await expect(page.locator('[aria-label="纪念日首页卡片"]')).toHaveCount(0);
});

test('首页锁定卡片不读取业务内容、不自动弹密码输入框', async ({ page }) => {
  const calls = await setup(page, { locked: true });
  const read = page.locator('[aria-label="阅读首页卡片"]');
  await expect(read.getByRole('button', { name: '解锁阅读', exact: true })).toBeVisible();
  await expect(read.locator('.media-cell[role="button"]')).toHaveCount(0);
  expect(calls).toEqual([]);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});


test('没有授权菜单的卡片不发业务请求', async ({ page }) => {
  const calls = await setup(page, { readAccess: false });
  await expect(page.locator('[aria-label="阅读首页卡片"]')).toHaveCount(0);
  expect(calls).toEqual([]);
});

async function dragPinned(page, card, from, to, { hold = true, cancel = false } = {}) {
  const source = card.locator('.business-row').nth(from);
  await source.scrollIntoViewIfNeeded();
  // 短滑后浏览器可能仍在惯性滚动；CDP 不会像 locator 操作一样等待触点稳定。
  let position = '', stableAt = Date.now();
  await expect.poll(async () => {
    const next = JSON.stringify(await source.boundingBox());
    if (next !== position) { position = next; stableAt = Date.now(); }
    return Date.now() - stableAt;
  }, { intervals: [50], message: '等待滚动结束后再开始长按' }).toBeGreaterThanOrEqual(150);
  const start = await source.boundingBox();
  const end = await card.locator('.business-row').nth(to).boundingBox();
  const client = await page.context().newCDPSession(page);
  const x = start.x + start.width / 2, y = start.y + start.height / 2;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  if (hold) {
    await expect(card.locator('.business-dragging')).toHaveCount(1);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: end.y + end.height / 2 }] });
  await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  await client.detach();
}

test('首页目标长按拖动保存字符串顺序，短滑和取消不排序且拖后不误开弹窗', async ({ page }) => {
  await setup(page, { twoGoals: true });
  const orders = [];
  await page.route('**/api/goals/pinned-order', async route => {
    orders.push(route.request().postDataJSON());
    await route.fulfill({ json: { code: 0, data: null } });
  });
  const card = page.locator('[aria-label="目标首页卡片"]');
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole('button', { name: /固定操作/ })).toHaveCount(0);
  await dragPinned(page, card, 0, 1, { hold: false });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(orders).toEqual([]);
  await dragPinned(page, card, 0, 1, { cancel: true });
  expect(orders).toEqual([]);
  await dragPinned(page, card, 1, 0);
  await expect.poll(() => orders).toEqual([{ ids: ['9223372036854775802', '9223372036854775801'] }]);
  await expect(card.locator('.record-title').first()).toHaveText('第二个目标');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/(?:pages\/home\/index)?$/);
});

test('首页目标排序失败恢复原顺序，可再次拖动保存', async ({ page }) => {
  await setup(page, { twoGoals: true });
  let fail = true, requests = 0;
  await page.route('**/api/goals/pinned-order', async route => {
    requests++;
    await route.fulfill({ json: fail ? { code: 1, message: '模拟排序失败' } : { code: 0, data: null } });
  });
  const card = page.locator('[aria-label="目标首页卡片"]');
  await card.scrollIntoViewIfNeeded();
  await dragPinned(page, card, 1, 0);
  await expect(card.getByRole('button', { name: '重试目标：模拟排序失败', exact: true })).toBeVisible();
  await expect(card.locator('.record-title').first()).toHaveText('固定目标');
  fail = false;
  await dragPinned(page, card, 1, 0);
  await expect(card.locator('.record-title').first()).toHaveText('第二个目标');
  await expect.poll(() => requests).toBe(2);
});

test('首页目标进入独立页编辑、新增和取消固定，保存失败保留输入且成功局部更新', async ({ page }) => {
  await setup(page, { twoGoals: true });
  let fail = true, written;
  let goals = [
    { id: '9223372036854775801', title: '固定目标', type: 1, content: '保留行动计划', tags: ['运动'], status: 'on_hold', isPinned: 1 },
    { id: '9223372036854775802', title: '第二个目标', type: 1, status: 'in_progress', isPinned: 1 },
  ];
  await page.route('**/api/goals?*', route => route.fulfill({ json: { code: 0, data: goals.filter(row => row.isPinned === 1) } }));
  await page.route('**/api/goals', async route => {
    written = route.request().postDataJSON();
    if (fail) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
    const saved = { ...goals.find(row => row.id === written.id), ...written, id: written.id || '9223372036854775803' };
    goals = [saved, ...goals.filter(row => row.id !== saved.id)];
    await route.fulfill({ json: { code: 0, data: saved } });
  });
  const card = page.locator('[aria-label="目标首页卡片"]');
  await card.getByRole('button', { name: '编辑固定目标', exact: true }).click();
  const dialog = page.locator('.record-edit-page');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/tasks\/goal-edit/);
  await dialog.locator('[aria-label="标题"] input').fill('更新目标');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toContainText('模拟保存失败');
  await expect(dialog.locator('[aria-label="标题"] input')).toHaveValue('更新目标');
  fail = false;
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText('更新目标');
  expect(written).toEqual({ id: '9223372036854775801', title: '更新目标' });
  expect(goals[0]).toMatchObject({ content: '保留行动计划', tags: ['运动'] });
  await card.getByRole('button', { name: '编辑更新目标', exact: true }).click();
  await dialog.locator('[role="switch"][aria-label="添加到首页"]').click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(card.locator('.business-row')).toHaveCount(1);
  expect(written).toEqual({ id: '9223372036854775801', isPinned: 0 });
  await card.getByRole('button', { name: '新增目标', exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.locator('[aria-label="标题"] input').fill('首页新目标');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(card).toContainText('首页新目标');
  expect(written.isPinned).toBe(1);
  expect(written).not.toHaveProperty('content');
  await expect(page).toHaveURL(/#\/(?:pages\/home\/index)?$/);
});

async function setupMembershipCreate(page) {
  const state = { requests: [], writes: [], failSave: false, failProviders: false, holdSave: null };
  await setup(page, { navigate: false, requests: state.requests });
  const members = [
    { id: '9223372036854775805', name: '模拟音乐会员', isPinned: 1, category: 'music', expiryDate: '2099-11-30', autoRenew: 1, status: 'active' },
    { id: '9223372036854775806', name: '已有模拟会员', isPinned: 1, category: 'other', expiryDate: '2099-12-31', autoRenew: 0, status: 'active' },
  ];
  const providers = [
    { id: '9007199254740993', name: '模拟视频平台', code: 'fixture_video', category: 'video', isEnabled: 1 },
    { id: '9007199254740994', name: '模拟音乐平台', code: 'fixture_music', category: 'music', isEnabled: 1 },
  ];
  await page.route('**/api/membership/list', route => {
    state.requests.push('GET /membership/list');
    return route.fulfill({ json: { code: 0, data: members } });
  });
  await page.route('**/api/membership/stats', route => route.fulfill({ json: {
    code: 0, message: null, data: { activeCount: members.length, expiringCount: 0, renewingCount: 0, expiredCount: 0, expiringThisMonthCount: 0, renewingThisMonthCount: 0, monthlyAmount: 0 },
  } }));
  await page.route('**/api/membership/providers', route => route.fulfill({ json: state.failProviders
    ? { code: 1, message: '模拟平台加载失败' } : { code: 0, data: providers }
  }));
  await page.route('**/api/membership', async route => {
    const body = route.request().postDataJSON();
    state.writes.push({ method: route.request().method(), body });
    if (state.holdSave) await state.holdSave;
    if (state.failSave) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
    const saved = { ...body, id: '9223372036854775807' };
    members.push(saved);
    return route.fulfill({ json: { code: 0, data: saved } });
  });
  await page.goto('/#/pages/home/index');
  await expect(page.getByLabel('会员首页卡片', { exact: true })).toContainText('已有模拟会员');
  return state;
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`从首页进入订阅列表新增并固定，返回后局部刷新 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setupMembershipCreate(page), home = page.url();
    const card = page.getByLabel('会员首页卡片', { exact: true });
    const renewing = card.getByRole('button', { name: '编辑模拟音乐会员', exact: true });
    await expect(renewing.getByLabel('自动续费', { exact: true })).toHaveText('自动');
    await expect(card.getByText('自动', { exact: true })).toHaveCount(1);
    await card.screenshot({ path: info.outputPath('membership-card.png') });
    await card.getByRole('button', { name: '查看全部会员', exact: true }).click();
    await page.getByRole('button', { name: '新增订阅', exact: true }).click();
    const dialog = page.getByRole('region', { name: '新增订阅', exact: true });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/pages\/member\/edit$/);
    const pin = dialog.getByRole('switch', { name: '固定到首页' });
    await expect(pin).toHaveAttribute('aria-checked', 'false');
    await pin.click();
    await expect(pin).toHaveAttribute('aria-checked', 'true');
    const category = await dialog.getByRole('button', { name: '分类', exact: true }).boundingBox();
    const platform = await dialog.getByRole('button', { name: '选择会员平台', exact: true }).boundingBox();
    const name = dialog.locator('[aria-label="名称"] input');
    const nameBox = await name.boundingBox();
    expect(category.x).toBeLessThan(platform.x);
    expect(nameBox.y).toBeGreaterThan(category.y + category.height);
    await chooseCategory(page, '分类', '视频');
    await dialog.getByRole('button', { name: '选择会员平台', exact: true }).click();
    const choices = page.getByRole('dialog', { name: '选择会员平台', exact: true });
    await expect(choices.locator('.provider-option-name')).toHaveText(['其他', '模拟视频平台']);
    await choices.getByRole('button', { name: '选择平台：模拟视频平台', exact: true }).click();
    await expect(name).toHaveValue('模拟视频平台');
    await name.fill('首页新增模拟会员');
    const expiryDate = `${new Date().getFullYear() + 1}-12-31`;
    await selectCalendarDate(page, dialog.getByRole('button', { name: '到期日期', exact: true }), expiryDate);
    await page.screenshot({ path: info.outputPath('membership-create.png') });
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(900);
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.category-pager-active')).toContainText('首页新增模拟会员');
    const before = [...state.requests];
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(card).toContainText('首页新增模拟会员');
    await expect(page).toHaveURL(home);
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({ method: 'POST', body: {
      name: '首页新增模拟会员', isPinned: 1, category: 'video', providerId: '9007199254740993', expiryDate,
    } });
    expect(state.writes[0].body.id).toBeUndefined();
    expect(state.requests.slice(before.length)).toEqual(['GET /membership/list']);
  });
}

test('订阅列表新增失败恢复、分类切换及取消后重开', async ({ page }) => {
  const state = await setupMembershipCreate(page);
  await page.getByRole('button', { name: '查看全部会员', exact: true }).click();
  state.failProviders = true;
  const add = page.getByRole('button', { name: '新增订阅', exact: true });
  await add.click();
  const dialog = page.getByRole('region', { name: '新增订阅', exact: true });
  await expect(dialog.getByText('模拟平台加载失败', { exact: true })).toBeVisible();
  state.failProviders = false;
  await dialog.getByRole('button', { name: '重试平台加载', exact: true }).click();
  await chooseCategory(page, '分类', '视频');
  await dialog.getByRole('button', { name: '选择会员平台', exact: true }).click();
  await page.getByRole('button', { name: '选择平台：模拟视频平台', exact: true }).click();
  const name = dialog.locator('[aria-label="名称"] input');
  await expect(name).toHaveValue('模拟视频平台');
  await chooseCategory(page, '分类', '音乐');
  await expect(name).toHaveValue('');
  await dialog.getByRole('button', { name: '选择会员平台', exact: true }).click();
  await page.getByRole('button', { name: '选择平台：模拟音乐平台', exact: true }).click();
  await name.fill('保留自定义名称');
  await chooseCategory(page, '分类', '视频');
  await expect(name).toHaveValue('保留自定义名称');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('请输入会员名称和到期日期');
  expect(state.writes).toHaveLength(0);
  await selectCalendarDate(page, dialog.getByRole('button', { name: '到期日期', exact: true }), '2030-01-31');
  state.failSave = true;
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('模拟保存失败');
  await expect(name).toHaveValue('保留自定义名称');
  state.failSave = false;
  let release;
  state.holdSave = new Promise(resolve => { release = resolve; });
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(2);
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeDisabled();
  release();
  await expect(dialog).toHaveCount(0);
  expect(state.writes[1].body.providerId).toBeNull();
  await add.click();
  await expect(name).toHaveValue('');
  await name.fill('取消的草稿');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await add.click();
  await expect(name).toHaveValue('');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  expect(state.writes).toHaveLength(2);
  await expect(page).toHaveURL(/pages\/member\/index$/);
});

for (const kind of ['read', 'movie', 'member']) {
  test(`首页 ${kind} 条目从首页进入编辑，保存后同步卡片`, async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    // 固定日期，验证已过期的固定订阅仍在首页，可延长有效期并取消固定。
    if (kind === 'member') await page.clock.install({ time: new Date('2026-10-29T04:00:00Z') });
    await setup(page);
    const label = kind === 'read' ? '阅读' : kind === 'movie' ? '观影' : '会员';
    const base = kind === 'read' ? '/read-record' : kind === 'movie' ? '/movie' : '/membership';
    let row = kind === 'member'
      ? { id: '9223372036854775807', name: '首页编辑会员', isPinned: 1, provider: '测试平台', category: 'other', startDate: '2026-01-01', expiryDate: '2026-10-28', status: 'expired', autoRenew: 1, billingCycle: 'month', monthlyAmount: 20, price: 20, remark: '保留会员备注', color: '#722ed1' }
      : { id: '9223372036854775807', title: '首页编辑作品', type: 1, status: 'in_progress', totalProgress: 100, currentProgress: 30, author: '原作者', director: '原导演', remark: '保留完整详情备注', url: '', fileId: '', coverImgUrl: '' };
    let written;
    let reloadedCompleted = false;
    if (kind === 'member') {
      await page.route('**/api/membership/list', route => route.fulfill({ json: { code: 0, data: [row] } }));
      await page.route('**/api/membership/' + row.id, route => route.fulfill({ json: { code: 0, data: row } }));
      await page.route('**/api/membership/stats', route => route.fulfill({ json: { code: 0, data: {} } }));
      await page.route('**/api/membership/providers', route => route.fulfill({ json: { code: 0, data: [] } }));
    } else {
      await page.route('**/api' + base + '/page?*', route => {
        const selectedStatuses = new URL(route.request().url()).searchParams.getAll('statuses');
        if (row.status === 'completed' && selectedStatuses.includes('completed')) reloadedCompleted = true;
        const items = !selectedStatuses.length || selectedStatuses.includes(row.status) ? [row] : [];
        return route.fulfill({ json: { code: 0, data: { items, total: items.length } } });
      });
      await page.route('**/api' + base + '/' + row.id, route => route.fulfill({ json: { code: 0, data: row } }));
    }
    await page.route('**/api' + base, route => {
      written = route.request().postDataJSON();
      row = { ...row, ...written };
      if (kind === 'member') row.status = 'active';
      return route.fulfill({ json: { code: 0, data: row } });
    });
    await page.reload();
    const card = page.locator(`[aria-label="${label}首页卡片"]`);
    if (kind === 'member') await expect(card).toContainText('已过期 1 天');
    await card.getByRole('button', { name: '编辑' + (row.title || row.name), exact: true }).click();
    const editor = page.locator('.record-edit-page');
    await expect(editor).toBeVisible();
    await expect(page).toHaveURL(kind === 'read' ? /read-edit\?id=9223372036854775807$/ : /(?:movie-edit|member\/edit)\?id=9223372036854775807$/);
    if (kind === 'member') {
      await selectCalendarDate(page, editor.getByRole('button', { name: '到期日期', exact: true }), '2027-01-01');
      await expect(editor.locator('.calendar-trigger[aria-label="到期日期"]')).toContainText('2027-01-01');
    } else {
      await expect(editor.locator(`[aria-label="${kind === 'read' ? '书名' : '片名'}"] input`)).toHaveValue(row.title);
      await editor.getByRole('button', { name: kind === 'read' ? '读完' : '看过', exact: true }).click();
    }
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(written.id).toBe('9223372036854775807');
    await expect(page).toHaveURL(/#\/(?:pages\/home\/index)?$/);
    if (kind === 'member') {
      expect(written).toEqual({ id: row.id, expiryDate: '2027-01-01' });
      expect(row).toMatchObject({ isPinned: 1, remark: '保留会员备注' });
      await expect(card).toContainText('2027-01-01');
      await card.getByRole('button', { name: '编辑首页编辑会员', exact: true }).click();
      const pin = editor.getByRole('switch', { name: '固定到首页' });
      await expect(pin).toHaveAttribute('aria-checked', 'true');
      await pin.click();
      await editor.getByRole('button', { name: '保存', exact: true }).click();
      await expect(editor).toHaveCount(0);
      await expect(card).toHaveCount(0);
      expect(written).toEqual({ id: row.id, isPinned: 0 });
      expect(row.autoRenew).toBe(1);
    } else {
      expect(written).toEqual({ id: row.id, status: 'completed' });
      expect(row).toMatchObject({ status: 'completed', remark: '保留完整详情备注' });
      await expect.poll(() => reloadedCompleted).toBe(true);
      await expect(card.getByRole('button', { name: '编辑首页编辑作品', exact: true })).toBeVisible();
    }
  });
}

test('成功写入后返回首页只更新受影响的目标卡片', async ({ page }) => {
  const requests = [];
  const reads = await setup(page, { requests });
  await expect(page.locator('[aria-label="阅读首页卡片"] .media-cell[role="button"]')).toHaveCount(20);
  let goal;
  await page.route('**/api/goals', async route => {
    goal = { type: 1, isPinned: 1, status: 'on_hold', ...route.request().postDataJSON() };
    return route.fulfill({ json: { code: 0, data: goal } });
  });
  await page.route('**/api/goals?*', route => {
    requests.push('GET /goals');
    return route.fulfill({ json: { code: 0, data: [goal] } });
  });
  const card = page.locator('[aria-label="目标首页卡片"]');
  const count = path => requests.filter(item => item === 'GET ' + path).length;
  const before = Object.fromEntries(['/goals', '/dashboard/tasks', '/quick-nav/candidates'].map(path => [path, count(path)]));
  await card.getByRole('button', { name: '编辑固定目标', exact: true }).click();
  const dialog = page.locator('.record-edit-page');
  await dialog.locator('[aria-label="标题"] input').fill('返回仍显示更新后的目标');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => count('/goals')).toBe(before['/goals'] + 1);
  await expect(card).toContainText('返回仍显示更新后的目标');
  await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '关于', exact: true }).click();
  await expect(page).toHaveURL(/pages\/about\/index/);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
    await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
  await expect(card).toContainText('返回仍显示更新后的目标');
  await expect(page.locator('.business-card .business-skeleton')).toHaveCount(0);
  expect(count('/goals')).toBe(before['/goals'] + 1);
  // 通过个人页离开/返回会读取用户信息；首页仍只更新受影响业务区域。
  for (const path of ['/dashboard/tasks', '/quick-nav/candidates']) expect(count(path)).toBe(before[path]);
  expect(reads).toEqual([1]);
});


test('首页多张业务卡片及下拉刷新共用一次候选菜单请求', async ({ page }) => {
  const requests = [];
  await setup(page, { requests });
  const reading = page.locator('[aria-label="阅读首页卡片"]');
  await expect(reading.locator('.media-cell[role="button"]')).toHaveCount(20);
  const count = () => requests.filter(item => item === 'GET /quick-nav/candidates').length;
  expect(count()).toBe(1);
  const goalReads = requests.filter(item => item === 'GET /goals').length;
  await page.locator('.dashboard-scroll .uni-scroll-view-scrollbar-hidden').first().evaluate(el => { el.scrollTop = 0 });
  await pullDown(page, '.dashboard-scroll');
  await expect.poll(() => requests.filter(item => item === 'GET /goals').length).toBeGreaterThan(goalReads);
  await expect(page.locator('[aria-label="目标首页卡片"]')).toContainText('固定目标');
  expect(count()).toBe(1);
});

test('菜单依赖缓存到期后刷新失败保留已展示目标和阅读，局部重试恢复', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({width:390,height:1000});
  await setup(page);
  const goal=page.locator('[aria-label="目标首页卡片"]');
  const reading=page.locator('[aria-label="阅读首页卡片"]');
  await expect(reading.locator('.media-cell[role="button"]')).toHaveCount(20);
  await page.route('**/api/quick-nav/candidates?*', route => route.fulfill({json:{code:1,message:'模拟菜单加载失败'}}));
  // 只推进业务时钟，避免实际等待缓存到期或触发无关的周期任务。
  await page.clock.setFixedTime(new Date(Date.now() + 61000));
  await page.locator('.dashboard-scroll .uni-scroll-view-scrollbar-hidden').first().evaluate(el=>{el.scrollTop=0});
  await pullDown(page,'.dashboard-scroll');
  await expect(goal.getByRole('button',{name:/^重试目标：/})).toBeVisible();
  await expect(goal).toContainText('固定目标');
  await expect(reading.locator('.media-cell[role="button"]')).toHaveCount(20);
  await page.unroute('**/api/quick-nav/candidates?*');
  // 固定时钟还需跨过下拉手势的防误触窗口，模拟用户稍后点击重试。
  await page.clock.setFixedTime(new Date(Date.now() + 63000));
  await goal.getByRole('button',{name:/^重试目标：/}).click();
  await expect(goal.getByRole('button',{name:/^重试目标：/})).toHaveCount(0);
  await expect(goal).toContainText('固定目标');
});


// 真实触摸连续移动、越界及取消，检查截图中空白/裁切对应的行距和滚动范围。
for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`目标连续拖动和纪念日滑动后布局稳定 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, { twoGoals: true, anniversaryCount: 5 });
    const orders = [];
    await page.route('**/api/goals/pinned-order', route => {
      orders.push(route.request().postDataJSON());
      return route.fulfill({ json: { code: 0, data: null } });
    });
    const goal = page.locator('[aria-label="目标首页卡片"]');
    const anniversary = page.locator('[aria-label="纪念日首页卡片"]');
    await goal.scrollIntoViewIfNeeded();
    const size = await goal.boundingBox();
    const scroll = goal.locator('.uni-scroll-view-scrollbar-hidden').first();
    const cdp = await page.context().newCDPSession(page);
    const box = await goal.locator('.business-row').last().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    for (const cancel of [true, false]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await expect(goal.locator('.business-dragging')).toHaveCount(1);
      for (let i = 1; i <= 12; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 20 }] });
      }
      await expect.poll(() => goal.locator('.business-dragging').evaluate(el => Number(new DOMMatrix(getComputedStyle(el).transform).m42))).toBe(-64);
      expect((await goal.boundingBox()).height).toBe(size.height);
      expect(await scroll.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0);
      await page.screenshot({ path: info.outputPath(cancel ? 'drag-cancel.png' : 'drag.png') });
      await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
      await expect(goal.locator('.business-dragging')).toHaveCount(0);
      const rows = await goal.locator('.business-row').evaluateAll(nodes => nodes.map(el => ({ y: el.getBoundingClientRect().y, height: el.getBoundingClientRect().height, offset: new DOMMatrix(getComputedStyle(el).transform).m42 })));
      expect(rows.every(row => row.height === 64 && row.offset === 0)).toBe(true);
      expect(rows[1].y - rows[0].y).toBe(64);
      expect((await goal.boundingBox()).height).toBe(size.height);
      if (cancel) expect(orders).toEqual([]);
    }
    await expect.poll(() => orders.length).toBe(1);
    await expect(goal.locator('.record-title').first()).toHaveText('第二个目标');
    await anniversary.scrollIntoViewIfNeeded();
    const anniversarySize = await anniversary.boundingBox();
    const a = await anniversary.locator('.business-row').nth(1).boundingBox();
    const ax = a.x + a.width / 2, ay = a.y + a.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ax, y: ay }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ax, y: ay - i * 10 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const anniversaryScroll = anniversary.locator('.uni-scroll-view-scrollbar-hidden').first();
    await expect.poll(() => anniversaryScroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect((await anniversary.boundingBox()).height).toBe(anniversarySize.height);
    const rowYs = await anniversary.locator('.business-row').evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().y));
    expect(rowYs.slice(1).every((y, i) => y - rowYs[i] === 64)).toBe(true);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('settled.png') });
    await cdp.detach();
  });
}

test('目标拖动到边缘自动滚动，移动到末项只保存一次且松手后恢复滚动范围', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await setup(page, { goalCount: 6, anniversaryCount: 1 });
  const orders = [];
  await page.route('**/api/goals/pinned-order', route => {
    orders.push(route.request().postDataJSON());
    return route.fulfill({ json: { code: 0, data: null } });
  });
  const goal = page.locator('[aria-label="目标首页卡片"]');
  await goal.scrollIntoViewIfNeeded();
  const scroll = goal.locator('.uni-scroll-view-scrollbar-hidden').first();
  const viewport = await goal.locator('.business-scroll').boundingBox();
  const first = await goal.locator('.business-row').first().boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const x = first.x + first.width / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: first.y + first.height / 2 }] });
  await expect(goal.locator('.business-dragging')).toHaveCount(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: viewport.y + viewport.height - 5 }] });
  const maxScroll = await scroll.evaluate(el => el.scrollHeight - el.clientHeight);
  expect(maxScroll).toBeGreaterThan(0);
  await expect.poll(() => scroll.evaluate(el => el.scrollTop), { timeout: 5000 }).toBe(maxScroll);
  expect(orders).toEqual([]);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => orders.length).toBe(1);
  expect(orders[0].ids).toEqual(['9223372036854775801', '9223372036854775802', '9223372036854775803', '9223372036854775804', '9223372036854775805', '9223372036854775800']);
  expect(await scroll.evaluate(el => el.scrollHeight)).toBe(6 * 64);
  await expect(goal.locator('.record-title').last()).toHaveText('模拟目标 1');
  await cdp.detach();
});


for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`纪念日长按排序支持取消、失败恢复且不干扰目标 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, { twoGoals: true, anniversaryCount: 2 });
    let fail = true;
    const orders = [], goalOrders = [];
    await page.route('**/api/anniversaryRecords/pinned-order', route => {
      orders.push(route.request().postDataJSON());
      return route.fulfill({ json: fail ? { code: 1, message: '模拟纪念日排序失败' } : { code: 0, data: null } });
    });
    await page.route('**/api/goals/pinned-order', route => {
      goalOrders.push(route.request().postDataJSON());
      return route.fulfill({ json: { code: 0, data: null } });
    });
    const card = page.locator('[aria-label="纪念日首页卡片"]');
    await card.scrollIntoViewIfNeeded();
    const initialHeight = (await card.boundingBox()).height;
    await dragPinned(page, card, 1, 0, { hold: false });
    expect(orders).toEqual([]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await dragPinned(page, card, 1, 0, { cancel: true });
    expect(orders).toEqual([]);
    await expect(card.locator('.record-title').first()).toHaveText('模拟纪念日 1');
    await dragPinned(page, card, 1, 0);
    await expect(card.getByRole('button', { name: '重试纪念日：模拟纪念日排序失败', exact: true })).toBeVisible();
    await expect(card.locator('.record-title').first()).toHaveText('模拟纪念日 1');
    fail = false;
    const dropTime = await page.evaluate(() => Date.now());
    await page.clock.setFixedTime(dropTime);
    await dragPinned(page, card, 1, 0);
    await expect(card.locator('.record-title').first()).toHaveText('模拟纪念日 2');
    await expect.poll(() => orders.length).toBe(2);
    expect(orders.every(order => JSON.stringify(order.ids) === JSON.stringify(['9223372036854775701', '9223372036854775700']))).toBe(true);
    expect(goalOrders).toEqual([]);
    await expect(page.locator('[aria-label="目标首页卡片"] .record-title').first()).toHaveText('固定目标');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const geometry = await card.locator('.business-row').evaluateAll(nodes => nodes.map(el => ({ y: el.getBoundingClientRect().y, height: el.getBoundingClientRect().height, offset: new DOMMatrix(getComputedStyle(el).transform).m42 })));
    expect(geometry.every(row => row.height === 64 && row.offset === 0)).toBe(true);
    expect(geometry[1].y - geometry[0].y).toBe(64);
    expect((await card.boundingBox()).height).toBe(initialHeight);
    await page.screenshot({ path: info.outputPath('anniversary-sorted.png') });
    // 截图、写入耗时不会挤占拖动结束后的误点保护窗口。
    const edit = card.getByRole('button', { name: '编辑模拟纪念日 2', exact: true });
    await edit.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.clock.setFixedTime(dropTime + 450);
    await page.route('**/api/anniversaryRecords/9223372036854775701', route => route.fulfill({ json: { code: 0, data: { id: '9223372036854775701', title: '模拟纪念日 2', isPinned: 1, targetDate: '2027-01-01', icon: '🎉' } } }));
    await edit.click();
    await expect(page.getByRole('dialog', { name: '编辑纪念日', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '取消', exact: true }).click();
  });
}

test('纪念日拖动到边缘自动滚动，松手仅保存纪念日顺序', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await setup(page, { twoGoals: true, anniversaryCount: 6 });
  const orders = [];
  await page.route('**/api/anniversaryRecords/pinned-order', route => {
    orders.push(route.request().postDataJSON());
    return route.fulfill({ json: { code: 0, data: null } });
  });
  const card = page.locator('[aria-label="纪念日首页卡片"]');
  await card.scrollIntoViewIfNeeded();
  const viewport = await card.locator('.business-scroll').boundingBox();
  const first = await card.locator('.business-row').first().boundingBox();
  const scroll = card.locator('.uni-scroll-view-scrollbar-hidden').first();
  const cdp = await page.context().newCDPSession(page);
  const x = first.x + first.width / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: first.y + first.height / 2 }] });
  await expect(card.locator('.business-dragging')).toHaveCount(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: viewport.y + viewport.height - 5 }] });
  const maxScroll = await scroll.evaluate(el => el.scrollHeight - el.clientHeight);
  expect(maxScroll).toBeGreaterThan(0);
  await expect.poll(() => scroll.evaluate(el => el.scrollTop), { timeout: 5000 }).toBe(maxScroll);
  expect(orders).toEqual([]);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => orders.length).toBe(1);
  expect(orders[0].ids).toEqual(['9223372036854775701', '9223372036854775702', '9223372036854775703', '9223372036854775704', '9223372036854775705', '9223372036854775700']);
  expect(await scroll.evaluate(el => el.scrollHeight)).toBe(6 * 64);
  await expect(card.locator('.record-title').last()).toHaveText('模拟纪念日 1');
  await cdp.detach();
});

for (const width of [360, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`目标卡片完整展示三行且刷新保持高度 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, { navigate: false });
    const rows = Array.from({ length: 3 }, (_, index) => ({
      id: '922337203685477580' + index,
      title: ['模拟系统架构设计师', '模拟电影 TOP250', '模拟早睡 24点前睡觉次数超过100并持续记录每一天'][index],
      status: 'in_progress', isPinned: 1, currentValue: index * 25, targetValue: 100, endDate: '2029-09-06',
    }));
    let release;
    let pending = new Promise(resolve => { release = resolve; });
    let fail = false;
    await page.route('**/api/goals?*', async route => {
      await pending;
      await route.fulfill({ json: fail ? { code: 1, message: '模拟目标加载失败' } : { code: 0, data: rows } });
    });
    const card = page.locator('[aria-label="目标首页卡片"]');
    try {
      await page.goto('/#/pages/home/index');
      await expect(card.locator('.business-skeleton')).toHaveCount(3);
      const updating = card.locator('.business-heading').getByRole('status', { name: '正在加载目标', exact: true });
      await expect(updating).toHaveCount(0);
      const loadingHeight = (await card.boundingBox()).height;
      release();
      await expect(card.locator('.business-row')).toHaveCount(3);
      await card.scrollIntoViewIfNeeded();
      const loaded = await card.boundingBox();
      expect(loaded.height).toBe(loadingHeight);
      const geometry = await card.locator('.business-scroll').evaluate(scroll => {
        const bounds = scroll.getBoundingClientRect();
        return [...scroll.querySelectorAll('.business-row')].map(row => {
          const rect = row.getBoundingClientRect();
          return { height: rect.height, visible: rect.top >= bounds.top && rect.bottom <= bounds.bottom };
        });
      });
      expect(geometry.every(row => row.height === 64 && row.visible)).toBe(true);
      await page.screenshot({ path: info.outputPath('three-goals.png'), fullPage: true });
      pending = new Promise(resolve => { release = resolve; });
      await card.getByRole('button', { name: '刷新目标', exact: true }).click();
      await expect(updating).toBeVisible();
      await expect(updating.locator('.refresh-dot')).toHaveCount(3);
      await expect(card.locator('.business-heading .loading-track')).toHaveCount(0);
      expect((await card.boundingBox()).height).toBe(loaded.height);
      await expect(card.locator('.business-row')).toHaveCount(3);
      await expect(card.locator('.business-skeleton')).toHaveCount(0);
      await card.screenshot({ path: info.outputPath('refreshing-goals.png') });
      fail = true;
      release();
      await expect(card.getByRole('button', { name: '重试目标：模拟目标加载失败' })).toBeVisible();
      await expect(updating).toHaveCount(0);
      expect((await card.boundingBox()).height).toBe(loaded.height);
      fail = false;
      await card.getByRole('button', { name: '重试目标：模拟目标加载失败' }).click();
      await expect(card.getByRole('button', { name: '重试目标：模拟目标加载失败' })).toHaveCount(0);
      expect((await card.boundingBox()).height).toBe(loaded.height);
      rows.splice(1);
      await card.getByRole('button', { name: '刷新目标', exact: true }).click();
      await expect(card.locator('.business-row')).toHaveCount(1);
      expect((await card.boundingBox()).height).toBe(width < 768 ? loaded.height - 128 : loaded.height);
      rows.length = 0;
      await card.getByRole('button', { name: '刷新目标', exact: true }).click();
      await expect(card).toHaveCount(0);
    } finally {
      release();
      await page.unrouteAll({ behavior: 'wait' });
    }
  });
}
