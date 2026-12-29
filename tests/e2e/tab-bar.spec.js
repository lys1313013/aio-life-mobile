const { task: mockTask } = require('./task-fixture');
const { test, expect } = require('./support/test');
const { withScrollSettled } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const { dashboardFixture } = require('./fixtures');
const spacing = require('../../src/styles/spacing.json');
const roles = require('../../src/styles/typography.json').roles;
const colors = require('../../src/theme.json');
const tabs = require('../../src/services/tab-bar.generated.json');

const ok = data => ({ json: { code: 0, message: null, data } });
async function openHome(page, apiMock, width, colorScheme, deviceResponse) {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 720 });
  await page.emulateMedia({ colorScheme });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'tab-navigation-fixture'));
  const cards = dashboardFixture('/api/home/cards').filter(card =>
    !['section.goal', 'section.anniversary', 'section.reading', 'section.membership', 'section.movie'].includes(card.cardKey));
  const links = dashboardFixture('/api/quick-nav/my');
  const responses = {
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', introduction: '认真生活，慢慢记录。' }),
    'GET /api/home/cards': ok(cards),
    'GET /api/userbinds/list': ok([]),
    'GET /api/timeRecord/queryByDateRange': request => {
      const { searchParams } = new URL(request.url());
      const start = searchParams.get('startDate'), end = searchParams.get('endDate');
      expect(start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(start <= end).toBe(true);
      return ok(dashboardFixture('/api/timeRecord/query').map(row => ({ ...row, date: start })));
    },
    'GET /api/quick-nav/candidates': ok(links),
    'GET /api/menu/preferences': ok({ menus: links.map(link => ({ id: link.menuId, title: link.title, children: [] })), hiddenMenuIds: [] }),
    'GET /api/tasks/watched': ok(['整理本周阅读笔记', '晚饭后散步', '准备周末出行清单'].map((content, i) =>
      mockTask({ id: String(i + 1), title: content, isStarred: 1, projectName: '日常计划' }))),
  };
  for (const name of [
    'message/unread-count', 'auth/secondary-lock/menus', 'menu/visuals', 'dashboard/tasks',
    'dashboard/card/LEETCODE', 'dashboard/card/GITHUB', 'dashboard/card/EXERCISE', 'dashboard/card/SHANBAY',
    'quick-nav/my', 'thought/dashboard', 'timeTrackerCategory/list', 'timeTrackerCategory/all', 'timeRecord/query',
    'exerciseRecord/dashboardSummary', 'github/recent-commits',
  ]) responses['GET /api/' + name] = ok(dashboardFixture('/api/' + name));
  if (deviceResponse) {
    cards.push({ cardKey: 'section.device', title: '设备', group: 'section', isEnabled: 1, sortOrder: cards.at(-1).sortOrder + 1 });
    responses['GET /api/home/sections/device'] = deviceResponse;
    const items = [
      ['任务', '待办', '/task/todo'], ['计划', '目标', '/task/goal'], ['财务', '收入', '/finance/income'],
      ['记录', '闪念', '/record/think'], ['阅读', '书库', '/record/read'], ['运动', '锻炼', '/record/exercise'],
      ['物品', '设备', '/my-hub/device'],
    ].map(([group, title, path], i) => ({ group, title, path, menuId: String(i + 1) }));
    responses['GET /api/quick-nav/candidates'] = ok(items);
    responses['GET /api/menu/preferences'] = ok({ hiddenMenuIds: [], menus: items.map(item => ({
      id: 'group-' + item.menuId, title: item.group, children: [{ id: item.menuId, title: item.title }],
    })) });
  }
  apiMock(responses);
  await page.goto('/');
  await expect(page.getByText('整理本周阅读笔记', { exact: true })).toBeVisible();
  await expect(page.locator('.exercise-item')).toHaveCount(3);
  await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
  await waitForMotion(page);
}

async function checkBar(page, bar, index, compact, inset = 0) {
  await expect(bar.getByRole('link', { name: tabs[index].text, exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(bar.locator('.uni-tabbar__label')).toHaveText(tabs.map(item => item.text));
  const viewport = page.viewportSize();
  const tablet = Math.min(viewport.width, viewport.height) >= spacing.tabBarTabletMinSide && viewport.width <= spacing.tabBarTabletMaxWidth;
  const maxWidth = tablet ? spacing.tabBarTabletMax : spacing.tabBarMax;
  const expandedHeight = tablet ? spacing.tabBarTabletHeight : spacing.tabBarHeight;
  const compactHeight = tablet ? spacing.tabBarTabletCompactHeight : spacing.tabBarCompactHeight;
  const icon = tablet ? spacing.tabBarTabletIcon : spacing.tabBarIcon;
  const compactIcon = tablet ? spacing.tabBarTabletCompactIcon : spacing.tabBarCompactIcon;
  const tabLabel = roles[tablet ? 'label-strong' : 'navigation-tab'];
  const height = compact ? compactHeight : expandedHeight - spacing.tabBarBottom;
  await expect(bar.locator('.uni-tabbar__label').first()).toHaveCSS('font-size', tabLabel.size + 'px');
  await expect.poll(async () => (await bar.boundingBox())?.height).toBeCloseTo(height, 2);
  await waitForMotion(page);
  const scroll = page.locator('.ui-tab-scroll:visible > .uni-scroll-view > .uni-scroll-view');
  await expect(scroll).toHaveCSS('scroll-padding-bottom', (expandedHeight + inset) + 'px');
  const box = await bar.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(spacing.page);
  expect(box.width).toBeLessThanOrEqual(maxWidth);
  const expectedWidth = Math.min(viewport.width * spacing.tabBarWidthRatio, maxWidth) * (compact ? spacing.tabBarCompactRatio : 1);
  expect(box.width).toBeCloseTo(Math.max(spacing.tabBarMin, expectedWidth), 1);
  expect(box.x * 2 + box.width).toBeCloseTo(viewport.width, 0);
  expect(box.y + box.height).toBeCloseTo(viewport.height - spacing.tabBarBottom - inset, 0);
  const state = await bar.evaluate(nav => {
    const lens = getComputedStyle(nav, '::before');
    const items = [...nav.querySelectorAll('.uni-tabbar__item')].map(item => {
      const { x, y, width, height } = item.getBoundingClientRect();
      const icon = item.querySelector('.uni-tabbar__icon').getBoundingClientRect();
      const label = item.querySelector('.uni-tabbar__label').getBoundingClientRect();
      return { width, height, icon: [icon.width, icon.height], labelHeight: label.height, gap: label.top - icon.bottom,
        hit: item.contains(document.elementFromPoint(x + width / 2, y + height / 2)) };
    });
    const glass = getComputedStyle(nav);
    // 伪元素的计算样式为变换前的值，换算到与按钮相同的屏幕坐标系。
    const { a: sx, d: sy } = new DOMMatrix(glass.transform);
    const label = getComputedStyle(nav.querySelector('[aria-current="page"] .uni-tabbar__label'));
    return { sx, sy, offset: new DOMMatrix(lens.transform).m41 * sx, width: parseFloat(lens.width) * sx,
      height: parseFloat(lens.height) * sy, items,
      blur: glass.backdropFilter, tint: [glass.backgroundColor, lens.backgroundColor], label: label.color };
  });
  expect(state.blur).toContain('blur(');
  for (const color of state.tint) {
    const [red, green, blue, alpha] = color.match(/[\d.]+/g).map(Number);
    expect([green, blue]).toEqual([red, red]);
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThan(0.6);
  }
  expect(new Set(state.label.match(/\d+/g)).size).toBe(1);
  for (const item of state.items) {
    expect(item.height).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(item.width).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(item.hit).toBe(true);
    for (const size of item.icon) expect(size).toBeCloseTo(compact ? compactIcon : icon, 2);
    expect(item.labelHeight).toBeCloseTo(tabLabel.lineHeight, 2);
    expect(item.gap).toBeCloseTo(spacing.micro, 2);
  }
  const item = state.items[index];
  expect(state.width).toBeCloseTo(item.width - 2 * spacing.detail * state.sx, 1);
  expect(state.height).toBeCloseTo(item.height - 2 * spacing.tight * state.sy, 1);
  expect(state.offset).toBeCloseTo(item.width * index, 0);
  return box;
}

async function checkTimeLayout(page, bar) {
  const { width, height } = page.viewportSize();
  const scroll = await page.locator('.time-scroll').boundingBox();
  expect(scroll.y + scroll.height).toBeCloseTo(height, 0);
  await expect(page.locator('.day-track')).toHaveCount(7);
  for (const item of await page.locator('.timeline, .day-track').all()) {
    const box = await item.boundingBox();
    expect(box.y + box.height).toBeCloseTo(bar.y, 0);
  }
  const button = page.getByRole('button', { name: '新增时迹', exact: true });
  const navigation = page.getByRole('navigation', { name: '底部导航' });
  const surface = el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.backgroundImage, style.backdropFilter, style.boxShadow];
  };
  expect(await button.evaluate(surface)).toEqual(await navigation.evaluate(surface));
  const add = await button.boundingBox();
  expect(add.y + add.height).toBeCloseTo(bar.y - spacing.page, 0);
  const card = page.locator('.time-statistics .mini-chart');
  await expect(card).toBeVisible();
  await expect(page.locator('.time-stats-panel .summary-grid')).toHaveCount(0);
  if (width > 1024) return;

  // 底栏左侧要能看到趋势图，不能是时间框的空白或被父容器裁切。
  await expect(card).toBeInViewport();
  const box = await card.boundingBox();
  expect(box.y).toBeCloseTo(bar.y + spacing.section, 0);
  expect(box.y + box.height).toBeGreaterThan(height);
  expect(await card.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), {
    x: box.x + Math.min(box.width, bar.x - box.x) / 2, y: (box.y + height) / 2,
  })).toBe(true);
}

for (const width of [440, 768, 1440]) for (const scheme of ['light', 'dark']) {
  test(`首页、时迹、全部滚到底后卡片与底栏间距一致 ${width} ${scheme}`, async ({ page, apiMock }) => {
    const pending = Promise.withResolvers();
    await openHome(page, apiMock, width, scheme, () => pending.promise);
    const bar = page.getByRole('navigation', { name: '底部导航' });
    const device = page.locator('[aria-label="设备首页卡片"] .dashboard-section');
    async function checkEnd(name, ...cards) {
      for (const card of cards) await expect(card).toBeVisible();
      const list = page.locator('.ui-tab-scroll:visible > .uni-scroll-view > .uni-scroll-view');
      const remaining = await list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight);
      if (remaining > 0) {
        await page.mouse.move(spacing.detail, page.viewportSize().height / 2);
        await page.mouse.wheel(0, remaining);
      }
      await expect.poll(() => list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(1);
      await expect(bar).toHaveClass(/aio-tab-compact/);
      await waitForMotion(page);
      // 宽屏下时间轴与统计并排，实际最靠近底栏的卡片随记录和分类数量变化。
      const boxes = await Promise.all(cards.map(card => card.boundingBox()));
      const bottom = Math.max(...boxes.map(box => box.y + box.height));
      expect((await bar.boundingBox()).y - bottom).toBeCloseTo(spacing.inline, 0);
      await page.screenshot({ path: `artifacts/tab-glass/${width}-${scheme}-end-${name}.png` });
      return boxes[0];
    }
    await expect(device.getByRole('status', { name: '正在加载设备' })).toBeVisible();
    const loading = await checkEnd('loading', device);
    pending.resolve(ok({ refreshInterval: 600, items: ['平板电脑', '笔记本电脑', '无线耳机'].map((name, i) =>
      ({ id: String(i + 1), name, fileId: null, typeIcon: null, typeColor: null, usageDays: 90, dailyCost: 3.5 })) }));
    await expect(device).toContainText('无线耳机');
    expect((await checkEnd('home', device)).height).toBeCloseTo(loading.height, 0);
    await bar.getByRole('link', { name: '时迹' }).click();
    await expect(page.locator('.time-statistics .mini-chart')).toBeVisible();
    await checkEnd('time', page.getByRole('figure', { name: '时间分布', exact: true }), page.locator('.timeline'));
    const add = await page.getByRole('button', { name: '新增时迹' }).boundingBox();
    const right = await page.locator('.time-statistics .stat-value, .time-statistics .stat-track')
      .evaluateAll(items => items.map(item => item.getBoundingClientRect().right));
    expect(right.length).toBeGreaterThan(0);
    expect(Math.max(...right)).toBeLessThanOrEqual(add.x - spacing.inline);
    await page.getByRole('button', { name: '筛选分类' }).click();
    const filter = page.getByRole('dialog', { name: '筛选', exact: true });
    await filter.getByRole('button', { name: '筛选 学习' }).click();
    await filter.getByRole('button', { name: '确定' }).click();
    await expect(page.getByRole('figure', { name: '时间分布', exact: true })).toHaveCount(0);
    await waitForMotion(page);
    const chart = page.locator('.time-statistics .mini-chart');
    if (width <= 1024) {
      // 筛选会缩短列表、自动向上回滚并展开底栏，重新从内容区滚到底。
      const list = page.locator('.time-scroll > .uni-scroll-view > .uni-scroll-view');
      await page.mouse.move(spacing.detail, page.viewportSize().height / 2);
      await page.mouse.wheel(0, -spacing.controlMin);
      await expect.poll(() => list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeGreaterThanOrEqual(spacing.page * 2);
      await checkEnd('filtered', chart);
    }
    const plot = await chart.locator('.mini-chart-viewport').boundingBox();
    expect(plot.x + plot.width).toBeLessThanOrEqual(add.x - spacing.inline);
    await expect.poll(() => chart.locator('.chart-x-label').evaluateAll((labels, edge) =>
      labels.length > 0 && labels.every(label => label.getBoundingClientRect().right <= edge), plot.x + plot.width + 1)).toBe(true);
    await bar.getByRole('link', { name: '全部' }).click();
    await checkEnd('life', page.locator('.life-section').filter({ hasText: '物品' }));
  });
}

for (const width of [320, 390, 440, 768, 1440]) for (const scheme of ['light', 'dark']) {
  test(`玻璃底栏滚动收放、末行避让和切换 ${width} ${scheme}`, async ({ page, apiMock }) => {
    await openHome(page, apiMock, width, scheme);
    const bar = page.getByRole('navigation', { name: '底部导航' });
    const scroller = page.locator('.dashboard-scroll');
    const home = await scroller.boundingBox();
    expect(home.y + home.height).toBe(page.viewportSize().height);
    const normal = await checkBar(page, bar, 0, false);
    const capture = state => page.screenshot({ path: `artifacts/tab-glass/${width}-${scheme}-${state}.png` });
    await capture('home');
    // 从页边距滚动，避免卡片内的独立滚动区接管事件。
    await page.mouse.move(spacing.detail, home.y + home.height / 2);
    await page.mouse.wheel(0, 130);
    const small = await checkBar(page, bar, 0, true);
    expect(small.width).toBeLessThan(normal.width);
    expect(await scroller.boundingBox()).toEqual(home);
    await capture('compact');
    const list = scroller.locator(':scope > .uni-scroll-view > .uni-scroll-view');
    const remaining = await list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight);
    if (remaining > 0) await page.mouse.wheel(0, remaining);
    await expect.poll(() => list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(1);
    const lastCard = page.locator('.dashboard-section').filter({ hasText: '最近提交' });
    await expect.poll(async () => {
      const box = await lastCard.boundingBox();
      return box.y + box.height;
    }).toBeLessThanOrEqual(normal.y);
    await capture('end');
    await page.mouse.wheel(0, -60);
    expect(await checkBar(page, bar, 0, false)).toEqual(normal);
    await capture('restored');
    for (const [index, ready, name] of [
      [1, page.getByRole('button', { name: '新增时迹' }), 'time'],
      [2, page.getByRole('button', { name: '展开搜索' }), 'life'],
      [3, page.getByText('模拟用户', { exact: true }), 'profile'],
      [0, scroller, 'returned'],
    ]) {
      await bar.getByText(tabs[index].text, { exact: true }).click();
      await expect(ready).toBeVisible();
      await checkBar(page, bar, index, false);
      if (index === 1) await checkTimeLayout(page, normal);
      await capture(name);
    }
  });
}

for (const scheme of ['light', 'dark']) {
  test(`平板横竖屏与分屏切换时底栏随可用空间调整 ${scheme}`, async ({ page, apiMock }) => {
    await openHome(page, apiMock, 768, scheme);
    const bar = page.getByRole('navigation', { name: '底部导航' });
    for (const [width, height] of [[768, 1024], [1024, 768], [512, 768], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const box = await checkBar(page, bar, 0, false);
      expect(box.width).toBe(width === 768 || width === 1024 ? spacing.tabBarTabletMax : spacing.tabBarMax);
      await page.screenshot({ path: `artifacts/tab-glass/${width}x${height}-${scheme}.png` });
    }
  });
}

test('缓存的首页和我跟随系统，手动切换后四页、底栏和图标保持同一主题', async ({ page, apiMock }) => {
  await openHome(page, apiMock, 440, 'light');
  const bar = page.getByRole('navigation', { name: '底部导航' });
  const tab = index => bar.getByRole('link', { name: tabs[index].text, exact: true });
  const rgb = hex => hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ');
  async function checkTheme(index, appearance) {
    const palette = colors[appearance];
    const shell = page.locator('.tab-shell:visible');
    await expect(tab(index)).toHaveAttribute('aria-current', 'page');
    await waitForMotion(page);
    const background = 'rgb(' + rgb(palette.backgroundColor) + ')';
    await expect(shell).toHaveCSS('background-color', background);
    await expect(shell.locator(index === 0 ? '.dashboard-page' : '.tab-page')).toHaveCSS('background-color', background);
    await expect(bar).toHaveCSS('background-color', new RegExp('^rgba?\\(' + rgb(palette.tabBackgroundColor) + '[,)]'));
    await expect(tab(index).locator('.uni-tabbar__label')).toHaveCSS('color', 'rgb(' + rgb(palette.tabSelectedColor) + ')');
    const icon = tab(index).locator('img');
    const iconPath = tabs[index].selectedIconPath.replace(/\.png$/, appearance === 'dark' ? '-dark.png' : '.png');
    await expect(icon).toHaveAttribute('src', '/' + iconPath + '?v=' + palette.tabSelectedColor.slice(1));
    await expect.poll(() => icon.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  }
  await checkTheme(0, 'light');
  await tab(3).click();
  await checkTheme(3, 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await checkTheme(3, 'dark');
  await tab(0).click();
  await checkTheme(0, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await tab(3).click();
  await checkTheme(3, 'light');
  await page.getByRole('button', { name: '切换到深色模式' }).click();
  await expect(page.getByRole('button', { name: '切换到浅色模式' })).toBeEnabled();
  await waitForMotion(page);
  await checkTheme(3, 'dark');
  for (const index of [0, 1, 2, 3, 0]) {
    await tab(index).click();
    await checkTheme(index, 'dark');
  }
  await page.reload();
  await checkTheme(0, 'dark');
});

test('窄屏收起后调整视口时保持最小宽度，越过临界点后按比例缩放', async ({ page, apiMock }) => {
  await openHome(page, apiMock, 320, 'dark');
  const bar = page.getByRole('navigation', { name: '底部导航' });
  await page.mouse.move(spacing.detail, 400);
  await page.mouse.wheel(0, 150);
  const small = await checkBar(page, bar, 0, true);
  await page.setViewportSize({ width: 344, height: 812 });
  const narrow = await checkBar(page, bar, 0, true);
  expect(narrow.width).toBeCloseTo(small.width, 1);
  await page.setViewportSize({ width: 360, height: 812 });
  expect((await checkBar(page, bar, 0, true)).width).toBeGreaterThan(narrow.width);
});

test('底栏收放不改变布局，宽高同步且无回弹，中途反向从当前尺寸展开', async ({ page, apiMock }) => {
  await openHome(page, apiMock, 440, 'dark');
  const bar = page.getByRole('navigation', { name: '底部导航' });
  const normal = await checkBar(page, bar, 0, false);
  const recording = await bar.evaluateHandle(nav => {
    const icon = nav.querySelector('.uni-tabbar__icon');
    const label = nav.querySelector('.uni-tabbar__label');
    const samples = [];
    const state = { samples, reverse: null };
    const read = () => {
      const { width, height, bottom } = nav.getBoundingClientRect();
      return { width, height, bottom, layout: [nav.offsetWidth, nav.offsetHeight, icon.offsetWidth, icon.offsetHeight],
        labelWidth: label.getBoundingClientRect().width };
    };
    samples.push(read());
    // 在浏览器实际触发的过渡中按进度取样，不依赖测试机器的帧率。
    nav.addEventListener('transitionrun', function sample(event) {
      if (event.target !== nav || event.pseudoElement || event.propertyName !== 'transform') return;
      const transitions = nav.getAnimations({ subtree: true });
      if (samples.length > 1) {
        nav.removeEventListener('transitionrun', sample);
        for (const animation of transitions) animation.currentTime = 0;
        state.reverse = read();
        return;
      }
      for (const animation of transitions) animation.pause();
      const seek = fraction => {
        for (const animation of transitions) animation.currentTime = animation.effect.getTiming().duration * fraction;
        return read();
      };
      for (let i = 1; i <= 20; i++) samples.push(seek(i / 20));
      state.interrupted = seek(.35);
    });
    return state;
  });
  await page.mouse.move(spacing.detail, 400);
  await page.mouse.wheel(0, 150);
  await page.waitForFunction(state => !!state.interrupted, recording);
  const { samples, interrupted } = await recording.jsonValue();
  const last = samples.at(-1);
  expect(last.width).toBeCloseTo(normal.width * .85, 2);
  expect(last.height).toBeCloseTo(spacing.tabBarCompactHeight, 2);
  for (const [i, sample] of samples.entries()) {
    expect(sample.layout).toEqual(samples[0].layout);
    expect(sample.bottom).toBeCloseTo(samples[0].bottom, 2);
    expect(Math.abs(sample.labelWidth - samples[0].labelWidth)).toBeLessThan(.2);
    if (i > 0) expect(sample.width).toBeLessThan(samples[i - 1].width);
    expect((normal.width - sample.width) / (normal.width - last.width))
      .toBeCloseTo((normal.height - sample.height) / (normal.height - last.height), 3);
  }
  expect(interrupted.width).toBeGreaterThan(last.width);
  expect(interrupted.width).toBeLessThan(normal.width);
  await page.mouse.wheel(0, -80);
  await page.waitForFunction(state => !!state.reverse, recording);
  const reverse = await recording.evaluate(state => state.reverse);
  expect(reverse.width).toBeCloseTo(interrupted.width, 2);
  expect(reverse.height).toBeCloseTo(interrupted.height, 2);
  await recording.dispose();
  expect(await checkBar(page, bar, 0, false)).toEqual(normal);
});

test.describe('触屏底栏', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 3 });
  for (const scheme of ['dark', 'light']) {
    test(`手势收缩与安全区、切到我保持尺寸，主动下拉展开 ${scheme}`, async ({ page, apiMock }) => {
      const cdp = await page.context().newCDPSession(page);
      const inset = 34;
      try {
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: inset } });
        await openHome(page, apiMock, 390, scheme);
        const bar = page.getByRole('navigation', { name: '底部导航' });
        const shots = state => page.screenshot({
          clip: { x: 0, y: page.viewportSize().height - 210, width: 390, height: 210 },
          path: `artifacts/tab-glass/phone-${scheme}-${state}.png`,
        });
        const expanded = await checkBar(page, bar, 0, false, inset);
        await shots('expanded');
        // 底栏收缩结束时首页可能仍在惯性滚动，此时第一次轻触只会停下滚动。
        await withScrollSettled(page.locator('.dashboard-scroll'), async () => {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 8, y: 600 }] });
          for (let y = 580; y >= 420; y -= 20) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 8, y }] });
          }
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        });
        const compact = await checkBar(page, bar, 0, true, inset);
        await shots('compact');
        // 同时检测切换过程中的瞬间放大和切换后的最终位置。
        const measurement = await bar.evaluateHandle(nav => {
          const initial = nav.getBoundingClientRect(), changes = [];
          // ResizeObserver 不包含 transform 引起的视觉变化，按显示帧检查。
          let frame;
          function measure() {
            const { width, height } = nav.getBoundingClientRect();
            if (width !== initial.width || height !== initial.height) changes.push({ width, height });
            frame = requestAnimationFrame(measure);
          }
          measure();
          return () => { cancelAnimationFrame(frame); return changes; };
        });
        for (const i of [3, 0, 3]) {
          await bar.getByRole('link', { name: tabs[i].text, exact: true }).tap();
          if (i === 3) await expect(page.getByText('模拟用户', { exact: true })).toBeVisible();
          expect(await checkBar(page, bar, i, true, inset)).toEqual(compact);
        }
        expect(await measurement.evaluate(finish => finish())).toEqual([]);
        await measurement.dispose();
        await shots('profile-compact');
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 8, y: 300 }] });
        for (const y of [310, 320, 330, 340]) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 8, y }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        expect(await checkBar(page, bar, 3, false, inset)).toEqual(expanded);
        await shots('profile-expanded');
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
        await expect(bar).toHaveCSS('transition-duration', '0s');
        await bar.getByRole('link', { name: '时迹', exact: true }).press('Enter');
        await checkBar(page, bar, 1, false, inset);
        await checkTimeLayout(page, expanded);
        await shots('time-expanded');
      } finally {
        await cdp.detach();
      }
    });
  }
});
