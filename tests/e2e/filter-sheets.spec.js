const { wardrobePage } = require('./support/wardrobe-page');
const { chooseCategory } = require('./support/category-field');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const paged = items => ok({ items, total: items.length });
const date = '2026-10-19';
const categories = [
  { id: '11', name: '模拟学习', color: '#427bea', isTrackTime: 1, isEnabled: 1 },
  { id: '12', name: '模拟运动', color: '#168251', isTrackTime: 1, isEnabled: 1 },
];
const feedback = [
  { id: '11', feedbackType: 'BUG', status: 'PENDING', title: '模拟待处理反馈', createTime: date, commentCount: 0 },
  { id: '12', feedbackType: 'SUGGESTION', status: 'RESOLVED', title: '模拟已解决反馈', createTime: date, commentCount: 1 },
];

async function prepare(page, apiMock, extra = {}) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'filter-sheets-fixture'));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟管理员', roles: ['admin'] }),
    'GET /api/goals': request => {
      const type = new URL(request.url()).searchParams.get('type');
      const goals = [
        { id: '31', type: 3, status: 'in_progress', title: '模拟月目标', targetValue: 4, currentValue: 1, tags: [] },
        { id: '32', type: 4, status: 'in_progress', title: '模拟季目标', targetValue: 4, currentValue: 2, tags: [] },
      ];
      return ok(goals.filter(goal => !type || String(goal.type) === type));
    },
    'GET /api/honorCategories': ok([{ id: '11', name: '模拟个人荣誉' }, { id: '12', name: '模拟团队荣誉' }]),
    'GET /api/honorRecords': ok([
      { id: '11', title: '模拟个人奖项', categoryId: '11', honorDate: date, level: 'city', tags: [] },
      { id: '12', title: '模拟团队奖项', categoryId: '12', honorDate: date, level: 'national', tags: [] },
    ]),
    'GET /api/milestones': ok([
      { id: '11', type: 'work', title: '模拟工作里程碑', date, tags: ['项目'] },
      { id: '12', type: 'life', title: '模拟生活里程碑', date, tags: ['家庭'] },
    ]),
    'GET /api/feedback/my': request => {
      const status = new URL(request.url()).searchParams.get('status');
      return paged(feedback.filter(row => !status || row.status === status));
    },
    'GET /api/feedback/admin/list': paged(feedback.map(row => ({ ...row, userName: '模拟用户', priority: 'LOW' }))),
    'GET /api/system/logs/access': paged([
      { id: '11', username: '模拟账号一', accessType: 'Web', success: true, createTime: date },
      { id: '12', username: '模拟账号二', accessType: '小程序', success: false, createTime: date },
    ]),
    'GET /api/system/logs/operation': paged([
      { id: '21', username: '模拟账号一', functionName: '模拟操作', success: true, createTime: date },
    ]),
    'GET /api/timeTrackerCategory/all': ok(categories),
    'GET /api/timeRecord/queryByDateRange': ok([
      { id: '11', categoryId: '11', date, startMinute: 540, endMinute: 599 },
      { id: '12', categoryId: '12', date, startMinute: 600, endMinute: 659 },
    ]),
    ...extra,
  });
}

// 点击前开始观察，按动画进度取实际位置，避免慢机器错过起始帧。
async function sampleSlide(page, click, { leaving = false, pause = false } = {}) {
  const [samples] = await Promise.all([
    page.waitForFunction(({ leaving, pause }) => {
      const panel = document.querySelector('[role="dialog"][aria-label="筛选"]');
      const animation = panel?.getAnimations()[0];
      if (!animation || !!panel.closest('[data-modal-leaving]') !== leaving || getComputedStyle(panel).opacity === '0') return false;
      const time = animation.currentTime;
      const duration = animation.effect.getTiming().duration;
      const frames = [0, 0.25, 0.5].map(progress => {
        animation.currentTime = duration * progress;
        const { y, height, width } = panel.getBoundingClientRect();
        return { y, height, width };
      });
      if (pause) animation.pause();
      animation.currentTime = pause ? duration / 4 : time;
      return frames;
    }, { leaving, pause }, { timeout: 5000 }),
    click(),
  ]);
  return samples.jsonValue();
}

const slidingSheets = [
  { route: 'finance/expense', trigger: '筛选支出', ready: '暂无记录', api: {
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '1', dictLabel: '模拟分类' }] }),
    'GET /api/expense/statisticsByMonth': ok([]),
    'GET /api/expense/query': ok({ items: [], total: 0, totalAmount: '0.00' }),
  } },
  { route: 'records/feedback', trigger: '筛选反馈', ready: '模拟待处理反馈' },
  { route: 'goods/wardrobe', trigger: '筛选', ready: '暂无衣物', api: {
    'GET /api/wardrobe/items': request => ok(wardrobePage([], request)),
    'GET /api/wardrobe/categories': ok([{ id: '1', name: '上衣', children: [] }]),
    'GET /api/wardrobe/stats': ok({ totalCount: 0, totalValue: 0, seasonCount: {}, categoryCount: {} }),
  } },
  { route: 'goods/household', trigger: '筛选', ready: '暂无生活用品', api: {
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '1', dictLabel: '模拟日用品' }] }),
    'GET /api/household/items': paged([]),
  } },
];
for (const entry of slidingSheets) {
  test(`筛选面板从屏幕下沿整体滑入 ${entry.route}`, async ({ page, apiMock }) => {
    const height = 844;
    await page.setViewportSize({ width: 390, height });
    await prepare(page, apiMock, entry.api);
    await page.goto('/#/pages/' + entry.route);
    await expect(page.getByText(entry.ready, { exact: true })).toBeVisible();
    const trigger = page.getByRole('button', { name: entry.trigger, exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const [start, early, middle] = await sampleSlide(page, () => trigger.click());
    await expect(sheet).toHaveCSS('transform', 'none');
    const end = await sheet.boundingBox();
    expect(start.y).toBeCloseTo(height, 0);
    expect(start.y).toBeGreaterThan(early.y);
    expect(early.y).toBeGreaterThan(middle.y);
    expect(middle.y).toBeGreaterThan(end.y);
    expect(end.height).toBeLessThanOrEqual(675);
    expect(end.y + end.height).toBeCloseTo(height, 0);
    for (const frame of [start, early, middle]) {
      expect(frame.height).toBeCloseTo(end.height, 0);
      expect(frame.width).toBeCloseTo(end.width, 0);
    }
    await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
    await expect(page.locator('.modal-mask')).toHaveCount(0);
  });
}

for (const entry of slidingSheets.filter(item => item.route.startsWith('goods/'))) {
  test(`横屏筛选可滚到末项，转回手机竖屏和大屏时按窗口限高 ${entry.route}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 640, height: 320 });
    const options = Array.from({ length: 44 }, (_, i) => ({ id: String(i + 1), name: '分类' + (i + 1) }));
    await prepare(page, apiMock, {
      ...entry.api,
      'GET /api/wardrobe/categories': ok(options.map(item => ({ ...item, children: [] }))),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: options.map(({ id, name }) => ({ id, dictLabel: name })) }),
    });
    await page.goto('/#/pages/' + entry.route);
    await expect(page.getByText(entry.ready, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: entry.trigger, exact: true }).click();
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const last = sheet.getByRole('button', { name: options.at(-1).name, exact: true });
    const apply = sheet.getByRole('button', { name: '确定', exact: true });
    await expect(sheet).toHaveCSS('transform', 'none');
    expect((await stableBox(sheet)).height).toBe(256);
    if (entry.route === 'goods/wardrobe') {
      const seasons = sheet.getByRole('group', { name: '衣物季节筛选' });
      await expect(seasons.getByRole('button')).toHaveText(['春', '夏', '秋', '冬']);
      for (const tab of await seasons.getByRole('button').all()) {
        const icon = tab.locator('.category-tab-leading');
        await expect(icon).toBeInViewport({ ratio: 1 });
        const [left, label] = await Promise.all([stableBox(icon), stableBox(tab.locator('.category-tab-label'))]);
        expect(left.x + left.width).toBeLessThan(label.x);
      }
      await page.screenshot({ path: 'artifacts/wardrobe-filter/landscape-seasons.png' });
    }
    await expect(last).not.toBeInViewport();
    await sheet.locator('.options').hover();
    await page.mouse.wheel(0, (await stableBox(last)).y);
    await expect(last).toBeInViewport({ ratio: 1 });
    await last.click();
    await expect(last).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByRole('textbox', { name: '搜索分类' })).toBeInViewport({ ratio: 1 });
    await expect(apply).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 440, height: 960 });
    await expect(sheet).toHaveCSS('height', '768px');
    await page.setViewportSize({ width: 768, height: 900 });
    await expect(sheet).toHaveCSS('height', '720px');
    await page.setViewportSize({ width: 1440, height: 1100 });
    await expect(sheet).toHaveCSS('height', '768px');
    await expect(last).toHaveAttribute('aria-pressed', 'true');
    await apply.click();
    await expect(sheet).toBeHidden();
  });
}

test('筛选滑入中点遮罩从当前位置收回，减少动态效果时直接展开', async ({ page, apiMock }) => {
  await prepare(page, apiMock);
  await page.goto('/#/pages/records/feedback');
  const trigger = page.getByRole('button', { name: '筛选反馈', exact: true });
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  const mask = page.locator('.modal-mask');
  await expect(page.getByText('模拟待处理反馈', { exact: true })).toBeVisible();
  const [, paused] = await sampleSlide(page, () => trigger.click(), { pause: true });
  const [start, , middle] = await sampleSlide(page, () => mask.click({ position: { x: 8, y: 8 } }), { leaving: true });
  expect(start.y).toBeCloseTo(paused.y, 0);
  expect(middle.y).toBeGreaterThan(start.y);
  await expect(mask).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.click();
  await expect(sheet).toHaveCSS('opacity', '1');
  expect(await sheet.evaluate(panel => panel.getAnimations().length)).toBe(0);
  await expect(sheet).toBeInViewport({ ratio: 1 });
});

const pages = [
  { route: 'tasks/goals', trigger: '筛选目标', ready: '模拟月目标', field: '类型', search: true },
  { route: 'records/honor', trigger: '筛选荣誉', ready: '模拟个人奖项', field: '分类', search: true },
  { route: 'records/milestones', trigger: '筛选里程碑', ready: '模拟工作里程碑', field: '标签' },
  { route: 'records/feedback', trigger: '筛选反馈', ready: '模拟待处理反馈', field: '状态', before: '提交反馈' },
  { route: 'admin/index?kind=feedback', trigger: '筛选反馈管理', ready: '模拟待处理反馈', field: '状态' },
  { route: 'admin/index?kind=access', trigger: '日期筛选', ready: '模拟账号一', field: '开始日期', before: '导出日志' },
  { route: 'admin/index?kind=operation', trigger: '日期筛选', ready: '模拟操作', field: '开始日期', before: '导出日志' },
  { route: 'time/dashboard', trigger: '筛选分类', choice: '模拟学习' },
];

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`统一筛选入口和面板 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await prepare(page, apiMock);
    for (const entry of pages) await test.step(entry.route, async () => {
      await page.goto('/#/pages/' + entry.route);
      await page.reload();
      const trigger = page.getByRole('button', { name: entry.trigger, exact: true });
      if (entry.ready) await expect(page.getByText(entry.ready, { exact: true }).first()).toBeVisible();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      const position = await stableBox(trigger);
      expect(position.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(position.height).toBeGreaterThanOrEqual(spacing.controlMin);
      if (entry.before || entry.search) {
        const before = await page.getByRole('button', { name: entry.before || '展开搜索', exact: true }).boundingBox();
        expect(before.x + before.width).toBeLessThanOrEqual(position.x);
      }
      await trigger.click();
      const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await expect(sheet.getByText('筛选', { exact: true })).toBeVisible();
      for (const name of ['重置', '确定']) {
        await expect(sheet.getByRole('button', { name, exact: true })).toHaveText(name);
      }
      if (entry.field) await expect(sheet.locator(`[aria-label="${entry.field}"]`)).toBeVisible();
      if (entry.choice) await expect(sheet.getByRole('button', { name: entry.choice, exact: true })).toBeVisible();
      // 两次读数都可能在滑入前的第一帧。先等入场完成，再检查面板确实贴底。
      await waitForMotion(page);
      const panel = await stableBox(sheet);
      expect(panel.width).toBeLessThanOrEqual(Math.min(width, 480));
      expect(panel.height).toBeLessThanOrEqual(720);
      expect(panel.y + panel.height).toBeCloseTo(page.viewportSize().height, 0);
      await page.screenshot({ path: info.outputPath(entry.route.replace(/[^a-z0-9-]/g, '-') + '.png') });
      await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
      await expect(sheet).toBeHidden();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  });
}

test('反馈状态仅在确定后生效，重置后恢复完整列表', async ({ page, apiMock }) => {
  await prepare(page, apiMock);
  await page.goto('/#/pages/records/feedback');
  const pending = page.getByText('模拟待处理反馈', { exact: true });
  const resolved = page.getByText('模拟已解决反馈', { exact: true });
  const trigger = page.getByRole('button', { name: '筛选反馈', exact: true });
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  await expect(pending).toBeVisible();
  await trigger.click();
  await chooseCategory(page, '状态', '已解决');
  await expect(pending).toBeVisible();
  await expect(trigger).not.toHaveAttribute('aria-description', '已启用筛选');
  await sheet.getByRole('button', { name: '确定', exact: true }).click();
  await expect(pending).toBeHidden();
  await expect(resolved).toBeVisible();
  await expect(trigger).toHaveAccessibleDescription('已启用筛选');
  await trigger.click();
  await sheet.getByRole('button', { name: '重置', exact: true }).click();
  await sheet.getByRole('button', { name: '确定', exact: true }).click();
  await expect(pending).toBeVisible();
  await expect(resolved).toBeVisible();
});

test.describe('筛选跟手拖动', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const { dragSheet, touchFrom } = require('./support/filter-drag');

  for (const household of [false, true]) {
    test((household ? '生活用品' : '反馈') + '回弹保留草稿，下滑取消不刷新', async ({ page, apiMock }) => {
      let reads = 0;
      const entry = slidingSheets.find(item => item.route === (household ? 'goods/household' : 'records/feedback'));
      await prepare(page, apiMock, {
        ...entry.api,
        [household ? 'GET /api/household/items' : 'GET /api/feedback/my']: () => {
          reads++;
          return paged(household ? [] : feedback);
        },
      });
      await page.goto('/#/pages/' + entry.route);
      await expect(page.getByText(entry.ready, { exact: true })).toBeVisible();
      const trigger = page.getByRole('button', { name: entry.trigger, exact: true });
      const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
      const field = sheet.getByRole('button', { name: household ? '使用中' : '状态', exact: true });
      const draft = selected => household
        ? expect(field).toHaveAttribute('aria-pressed', String(selected))
        : expect(field).toContainText(selected ? '已解决' : '全部状态');
      await trigger.click();
      if (household) await field.tap();
      else await chooseCategory(page, '状态', '已解决');
      await dragSheet(sheet);
      await draft(true);
      await dragSheet(sheet, { cancel: true });
      await draft(true);
      await dragSheet(sheet, { dismiss: true });
      await trigger.tap();
      await draft(false);
      await sheet.getByRole('button', { name: '关闭筛选' }).tap();
      await expect(page.locator('.modal-mask')).toHaveCount(0);
      expect(reads).toBe(1);
    });
  }

  test('横向、向上起手及多指不触发关闭，嵌套选择器不跟随拖动', async ({ page, apiMock }) => {
    await prepare(page, apiMock);
    await page.goto('/#/pages/records/feedback');
    await expect(page.getByText('模拟待处理反馈')).toBeVisible();
    await page.getByRole('button', { name: '筛选反馈' }).tap();
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    await expect(sheet).toHaveCSS('transform', 'none');
    const grip = sheet.locator('.modal-sheet-grip');
    for (const motion of [[65, 5], [0, -42]]) {
      await touchFrom(grip, async send => {
        await send('touchMove', motion);
        await send('touchMove', [0, 90]);
        await expect(sheet).toHaveCSS('transform', 'none');
        await send('touchEnd');
      });
    }
    await touchFrom(grip, async send => {
      await send('touchMove', [0, 65]);
      await send('touchStart', [0, 65], [60, 95]);
      await send('touchEnd');
    });
    await expect(sheet).toHaveCSS('transform', 'none');
    await sheet.getByRole('button', { name: '状态' }).tap();
    const picker = page.getByRole('dialog', { name: '选择状态' });
    await expect(picker).toHaveCSS('transform', 'none');
    await expect(picker.locator('.modal-sheet-grip')).toHaveCount(0);
    await touchFrom(picker.getByText('状态', { exact: true }), async send => {
      await send('touchMove', [0, 90]);
      await expect(picker).toHaveCSS('transform', 'none');
      await send('touchEnd');
    });
    await picker.getByRole('button', { name: '关闭', exact: true }).tap();
    await expect(sheet).toBeVisible();
  });

  test('同页作品详情保持普通底部弹窗行为', async ({ page, apiMock }) => {
    await prepare(page, apiMock, {
      'GET /api/movie/rankings/12/items': ok([
        { workId: '101', subjectId: '300000', rank: 1, title: '模拟作品', completed: false, finishDate: null },
      ]),
    });
    await page.goto('/#/pages/records/ranking?kind=movie&listId=12&workId=101');
    await page.getByRole('button', { name: '第1名，模拟作品' }).tap();
    const detail = page.getByRole('dialog', { name: '作品详情' });
    await expect(detail.locator('.modal-sheet-grip')).toHaveCount(0);
    await touchFrom(detail.getByText('模拟作品', { exact: true }), async send => {
      await send('touchMove', [0, 70]);
      await expect(detail).toHaveCSS('transform', 'none');
      await send('touchEnd');
    });
    await detail.getByRole('button', { name: '关闭', exact: true }).tap();
    await expect(detail).toHaveCount(0);
  });

  test('进场中从当前位置接手下拖，取消后正常回弹', async ({ page, apiMock }) => {
    await prepare(page, apiMock);
    await page.goto('/#/pages/records/feedback');
    await expect(page.getByText('模拟待处理反馈')).toBeVisible();
    const trigger = page.getByRole('button', { name: '筛选反馈' });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const [, paused] = await sampleSlide(page, () => trigger.tap(), { pause: true });
    await touchFrom(sheet.locator('.modal-sheet-handle'), async send => {
      await send('touchMove', [0, 40]);
      await expect.poll(async () => (await sheet.boundingBox()).y).toBeCloseTo(paused.y + 40, 0);
      await send('touchCancel');
    });
    await expect(sheet).toHaveCSS('transform', 'none');
    await expect(sheet).toBeInViewport({ ratio: 1 });
  });

  test('退场中重新打开不继承旧位移和草稿', async ({ page, apiMock }) => {
    await prepare(page, apiMock);
    await page.goto('/#/pages/time/dashboard');
    const trigger = page.getByRole('button', { name: '筛选分类' });
    await trigger.tap();
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const option = sheet.getByRole('button', { name: '模拟学习' });
    await option.tap();
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await touchFrom(sheet.locator('.modal-sheet-grip'), async send => {
      await send('touchMove', [0, 90]);
      await send('touchEnd');
      await trigger.tap();
    });
    await expect(sheet).toHaveCSS('transform', 'none');
    await expect(option).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.modal-mask')).toHaveCount(1);
    await dragSheet(sheet, { from: sheet.locator('.modal-sheet-grip') });
  });

  const scrollable = [
    ...slidingSheets.filter(item => item.route.startsWith('goods/')),
    { route: 'time/dashboard', trigger: '筛选分类', scroll: '.modal-scroll' },
  ];
  for (const entry of scrollable) {
    test(entry.route + '内容区触摸滚动不拖动面板', async ({ page, apiMock }) => {
      const rows = Array.from({ length: 100 }, (_, i) => ({ id: String(i + 1), name: '分类' + (i + 1) }));
      await prepare(page, apiMock, {
        ...entry.api,
        'GET /api/timeTrackerCategory/all': ok(rows.map(row => ({ ...categories[0], ...row }))),
        'GET /api/wardrobe/categories': ok(rows.map(row => ({ ...row, children: [] }))),
        'GET /api/userDictType/getByDictType': ok({ dictDetailList: rows.map(({ id, name }) => ({ id, dictLabel: name })) }),
      });
      await page.goto('/#/pages/' + entry.route);
      if (entry.ready) await expect(page.getByText(entry.ready, { exact: true })).toBeVisible();
      await page.getByRole('button', { name: entry.trigger, exact: true }).tap();
      const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
      await expect(sheet).toHaveCSS('transform', 'none');
      const first = sheet.getByRole('button', { name: '分类1', exact: true });
      await expect(first).toBeInViewport();
      const before = (await first.boundingBox()).y;
      for (const direction of [1, -1]) {
        await touchFrom(sheet.locator(entry.scroll || '.options'), async send => {
          for (const dy of [35, 75, 120]) await send('touchMove', [0, direction * dy]);
          await expect(sheet).toHaveCSS('transform', 'none');
          await send('touchEnd');
        });
      }
      await expect.poll(async () => (await first.boundingBox()).y).toBeLessThan(before - 40);
      await expect(sheet).toBeVisible();
    });
  }
});
