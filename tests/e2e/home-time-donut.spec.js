const { test, expect } = require('./support/test');
const { homeCardFixture } = require('./home-card-fixture');
const { pullDown } = require('./gestures');
const { dismissModal } = require('./modal');
const spacing = require('../../src/styles/spacing.json');
const palette = require('../../src/theme.json');
const { icons } = require('../../src/services/icons/catalog.generated.json');
const { stableBox } = require('./support/geometry');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const imageRenderer = process.env.AIO_TEST_TIME_DONUT_IMAGE === '1';
const surfaceSelector = imageRenderer ? '.time-date-active .time-donut-image img' : '.time-date-active .time-donut-canvas canvas';
const formatSource = readFileSync(resolve(__dirname, '../../src/services/dashboard-format.ts'), 'utf8');
const donutRotation = import(`data:text/javascript;base64,${Buffer.from(formatSource).toString('base64')}`)
  .then(({ summaryDonutRotation }) => summaryDonutRotation(groups.map((group, index) => ({ ...group, id: String(index) }))));

// 与问题截图相同的六分类比例，尤其覆盖聚集在左上角的小扇区。
const groups = [
  { name: '休息', icon: 'lucide:moon', minutes: 476, color: '#faad14' },
  { name: '项目', icon: 'lucide:briefcase', minutes: 437, color: '#722ed1' },
  { name: '吃饭', icon: 'lucide:utensils', minutes: 145, color: '#fa8c16' },
  { name: '娱乐', icon: 'lucide:gamepad-2', minutes: 62, color: '#eb2f96' },
  { name: '交通', icon: 'lucide:car', minutes: 15, color: '#2f54eb' },
  { name: '卫生', icon: 'lucide:bath', minutes: 11, color: '#13c2c2' },
];
async function setup(page, extra = {}, initialTotal = '19h6m') {
  let minute = 0;
  const fixtures = {
    '/user/info': { id: 'donut-fixture', nickname: '模拟用户' },
    '/message/unread-count': { count: 0 },
    '/auth/secondary-lock/menus': [], '/menu/all': [],
    '/menu/visuals': { menus: [], cards: {} },
    '/quick-nav/candidates': [], '/quick-nav/my': [], '/dashboard/tasks': [],
    '/home/cards': homeCardFixture().map(item => ({ ...item, isEnabled: Number(item.cardKey === 'section.time') })),
    '/timeTrackerCategory/list': groups.map((item, index) => ({ ...item, id: String(index) })),
    '/timeTrackerCategory/all': groups.map((item, index) => ({ ...item, id: String(index) })),
    '/timeRecord/query': groups.map((item, index) => {
      const startMinute = minute; minute += item.minutes;
      return { id: String(index), categoryId: String(index), startMinute, endMinute: minute - 1 };
    }),
    ...extra,
  };
  for (const [path, data] of Object.entries(fixtures)) {
    const handler = typeof data === 'function' ? data : route => route.fulfill({ json: { code: 0, message: null, data } });
    await page.route('**/api' + path, handler);
    await page.route('**/api' + path + '?*', handler);
  }
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'donut-fixture' })));
  await page.goto('/#/pages/home/index');
  if (initialTotal !== null) await expect(page.locator('.time-date-active .donut-total')).toHaveText(initialTotal);
  return fixtures;
}

async function expectRingAligned(page) {
  // 卡片重排会重建微信图片，等当前日期的图像加载完成再测量。
  if (imageRenderer) await page.locator(surfaceSelector).evaluate(node => node.decode());
  await expect.poll(() => page.locator('.time-date-active .donut').evaluate(node => {
    const chart = node.getBoundingClientRect();
    const canvas = node.querySelector('.time-donut-canvas canvas, .time-donut-image img').getBoundingClientRect();
    const total = node.querySelector('.donut-total').getBoundingClientRect();
    return Math.max(Math.abs(canvas.x - chart.x), Math.abs(canvas.y - chart.y),
      Math.abs(canvas.width - chart.width), Math.abs(canvas.height - chart.height),
      Math.abs(total.x + total.width / 2 - chart.x - chart.width / 2),
      Math.abs(total.y + total.height / 2 - chart.y - chart.height / 2));
  })).toBeLessThan(1);
}

async function ringPixels(surface) {
  return surface.evaluate(async (node, { groups, rotation }) => {
    let canvas = node;
    if (node.tagName === 'IMG') {
      await node.decode();
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = 352;
      canvas.getContext('2d').drawImage(node, 0, 0, 352, 352);
    }
    const ctx = canvas.getContext('2d'), scale = canvas.width / 176;
    const total = groups.reduce((sum, row) => sum + row.minutes, 0);
    let start = -Math.PI / 2 + rotation, wrong = 0, gaps = 0;
    for (const group of groups) {
      const end = start + group.minutes / total * Math.PI * 2;
      // 小扇区仅数像素宽，检查中点以避开边缘抗锯齿；主要分类检查多个内部像素。
      const samples = group.minutes < 30 ? [0.5] : [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6];
      for (const sample of samples) {
        const angle = start + (end - start) * sample;
        const pixel = ctx.getImageData(Math.floor((88 + Math.cos(angle) * 44.5) * scale), Math.floor((88 + Math.sin(angle) * 44.5) * scale), 1, 1).data;
        const hex = '#' + [...pixel].slice(0, 3).map(value => value.toString(16).padStart(2, '0')).join('');
        if (hex !== group.color) wrong++;
      }
      start = end;
    }
    for (let sample = 0; sample < 1440; sample++) {
      const angle = sample / 1440 * Math.PI * 2;
      const pixel = ctx.getImageData(Math.floor((88 + Math.cos(angle) * 44.5) * scale), Math.floor((88 + Math.sin(angle) * 44.5) * scale), 1, 1).data;
      if (pixel[3] < 254) gaps++;
    }
    return { wrong, gaps };
  }, { groups, rotation: await donutRotation });
}

async function expectTimeTitleIcon(card, { icon, iconColor }) {
  const image = card.getByRole('button', { name: '查看时迹', exact: true }).locator('.category-icon-image img');
  await expect.poll(async () => {
    const src = await image.getAttribute('src');
    return Buffer.from(src.split(',')[1], 'base64').toString('utf8');
  }).toContain(icons[icon].body.replaceAll('currentColor', iconColor));
}

for (const width of [440, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页时迹标题在移动菜单缺项时跟随菜单配置和下拉刷新 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    apiMock({});
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const time = { cardKey: 'section.time', group: 'section', title: '时迹', isEnabled: 1, sortOrder: 0,
      icon: 'mdi:history', iconColor: '#4776ed' };
    // 仅 /home/cards 带有时迹菜单派生的图标，移动菜单接口只返回公共缺省值。
    await setup(page, {
      '/home/cards': [time],
      '/menu/visuals': { menus: [], cards: {
        'section.time': { menuId: null, path: null, icon: 'lucide:layout-dashboard', iconColor: null },
      } },
    });
    const card = page.locator('[data-card-key="section.time"] .dashboard-section');
    await expectTimeTitleIcon(card, time);
    await card.screenshot({ path: info.outputPath('time-menu.png') });
    Object.assign(time, { icon: 'mdi:clock-outline', iconColor: '#16865b' });
    await pullDown(page, '.dashboard-scroll');
    await expectTimeTitleIcon(card, time);
    await expect(card.locator('.time-date-active .donut-total')).toHaveText('19h6m');
    await expect(card.getByRole('button', { name: '刷新时迹', exact: true })).toBeEnabled();
    await card.screenshot({ path: info.outputPath('time-menu-changed.png') });
  });
}

for (const width of [320, 390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页时迹明细图标与刷新布局 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    apiMock({});
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const cards = homeCardFixture().map(item => ({ ...item, isEnabled: Number(['section.time', 'section.links'].includes(item.cardKey)) }));
    // 时迹由底栏进入，移动菜单列表不含该入口，卡片仍引用服务端派生的菜单外观。
    const timeVisual = { menuId: '1301', path: '/time/time-tracker', icon: 'mdi:history', iconColor: '#4776ed' };
    const longName = '阅读与学习'.repeat(10);
    let release;
    let pending = new Promise(resolve => { release = resolve; });
    const card = page.locator('[data-card-key="section.time"] .dashboard-section');
    const rows = card.locator('.time-date-active .time-record');
    const geometry = () => page.locator('[data-card-key="section.time"], [data-card-key="section.links"]')
      .evaluateAll(nodes => nodes.map(node => [node.offsetHeight, node.offsetTop]));
    const refresh = page.getByRole('button', { name: '刷新时迹', exact: true });
    const records = [[541, 762], [532, 9], [504, 28], [471, 33], [21, 450], [0, 21]]
      .map(([startMinute, minutes], index) => ({ id: String(index), categoryId: String(index), startMinute, endMinute: startMinute + minutes - 1 }));
    const categories = [groups[1], groups[4], groups[2], groups[5], groups[0], { name: longName, color: '#5879ce' }]
      .map((item, index) => ({ ...item, id: String(index) }));
    try {
      await setup(page, {
        '/home/cards': cards,
        '/menu/visuals': { menus: [], cards: { 'section.time': timeVisual } },
        '/timeTrackerCategory/all': categories,
        '/timeRecord/query': async route => route.fulfill({ json: await pending }),
      }, null);
      await expect(card.locator('.time-card-skeleton')).toBeVisible();
      await expectTimeTitleIcon(card, timeVisual);
      await expect(card.locator('.skeleton-record')).toHaveCount(5);
      const initial = await geometry();
      expect(initial).toHaveLength(2);
      release({ code: 1, message: '模拟时迹读取失败' });
      const retry = page.getByRole('button', { name: '重试时迹', exact: true });
      await expect(retry).toBeVisible();
      expect(await geometry()).toEqual(initial);
      const add = card.getByRole('button', { name: '新增时迹', exact: true });
      const glass = node => {
        const style = getComputedStyle(node);
        return [style.backgroundColor, style.backgroundImage, style.backdropFilter];
      };
      const tabGlass = await page.getByRole('navigation', { name: '底部导航' }).evaluate(glass);
      for (const count of [0, 1, 5, records.length]) {
        pending = new Promise(resolve => { release = resolve; });
        const previous = await rows.count();
        await (count === 0 ? retry : refresh).click();
        await expect(count === 0 ? refresh : card.locator('.dashboard-action')).toHaveAttribute('aria-busy', 'true');
        await expect(rows).toHaveCount(previous);
        if (count === 1) await expect(card.getByText('今日暂无记录', { exact: true })).toBeVisible();
        expect(await geometry()).toEqual(initial);
        release({ code: 0, message: null, data: records.slice(0, count) });
        await expect(card.locator('.dashboard-action')).toHaveAttribute('aria-busy', 'false');
        await expect(rows).toHaveCount(count);
        // 仅有加号和带待记录时长时共用底栏玻璃，行内胶囊的投影更短。
        expect(await add.locator('.action-content').evaluate(glass)).toEqual(tabGlass);
        if (!count) {
          await expect(card.locator('.time-date-active .empty-label')).toHaveText('今日暂无记录');
          await expect(add).toBeEnabled();
          await card.screenshot({ path: info.outputPath('time-empty.png') });
        } else {
          await expect(card.locator('.time-date-active .empty-label')).toHaveCount(0);
        }
        if (count >= 5) {
          await expect(rows.first().locator('.time-record-content')).toBeInViewport({ ratio: 1 });
          await expect(rows.nth(4).locator('.time-record-content')).toBeInViewport({ ratio: 1 });
        }
        expect(await geometry()).toEqual(initial);
      }
      await expect(rows.locator('.category-icon-image')).toHaveCount(records.length);
      await expect(rows.first()).toHaveAccessibleName('编辑时迹 09:01 12h42m 项目');
      await expect(rows.first()).not.toContainText('项目');
      await expect(rows.last()).toHaveAccessibleName('编辑时迹 00:00 21m ' + longName);
      const layout = await rows.evaluateAll(nodes => {
        const pane = nodes[0].closest('.time-date-active');
        const viewport = pane.getBoundingClientRect();
        const labels = Array.from(pane.querySelectorAll('.donut-label'), el => el.getBoundingClientRect());
        const center = rect => (rect.top + rect.bottom) / 2;
        const anchors = pane.querySelectorAll('.axis-label');
        return {
          listHeight: pane.querySelector('.recent-times').getBoundingClientRect().height,
          labelsFit: labels.length > 0 && labels.every(label => label.top >= viewport.top && label.bottom <= viewport.bottom),
          centers: [anchors[0], pane.querySelector('.donut'), anchors[1]].map(el => center(el.getBoundingClientRect())),
          rows: nodes.map(node => {
            const box = node.getBoundingClientRect();
            const clock = node.querySelector('.record-clock').getBoundingClientRect();
            const duration = node.querySelector('.record-duration').getBoundingClientRect();
            const icon = node.querySelector('.category-icon').getBoundingClientRect();
            return {
              height: box.height, center: center(box), columns: [clock.left, duration.right, icon.left],
              offsets: [clock, duration, icon].map(rect => center(rect) - center(box)),
              gaps: [duration.left - clock.right, icon.left - duration.right],
              fits: clock.left >= box.left - 1 && icon.right <= box.right + 1 &&
                node.querySelector('.record-duration').scrollWidth <= duration.width + 1,
            };
          }),
        };
      });
      expect(layout.labelsFit).toBe(true);
      expect(layout.listHeight).toBe(width >= 1024 ? 212 : width >= 640 ? 182 : 172);
      for (const row of layout.rows) {
        expect(row.fits).toBe(true);
        expect(row.columns).toEqual(layout.rows[0].columns);
        expect(row.gaps).toEqual([spacing.detail, spacing.inline]);
        expect(Math.abs(row.height * 5 - layout.listHeight)).toBeLessThan(1);
        for (const offset of row.offsets) expect(Math.abs(offset)).toBeLessThan(1);
      }
      expect(Math.abs(layout.centers[0] - layout.rows[0].center)).toBeLessThan(1);
      expect(Math.abs(layout.centers[2] - layout.rows[4].center)).toBeLessThan(1);
      // 此组标注上方多出约 21px，环图整体下移 5px，五行保持等距。
      expect(layout.centers[1] - layout.rows[2].center).toBeCloseTo(5, 0);
      for (let i = 1; i < 5; i++) {
        expect(layout.rows[i].center - layout.rows[i - 1].center).toBeCloseTo(layout.listHeight / 5, 0);
      }
      await card.screenshot({ path: info.outputPath('time-icons.png') });
      // 行高可能带小数，滚动后检查实际图标与时刻，不把按钮透明边缘算作可见内容。
      const lastIcon = rows.last().locator('.category-icon');
      await expect(lastIcon).not.toBeInViewport();
      await rows.last().scrollIntoViewIfNeeded();
      await expect(lastIcon).toBeInViewport({ ratio: 1 });
      await expect(rows.last().locator('.record-clock')).toBeInViewport({ ratio: 1 });
      await expect(rows.first().locator('.category-icon')).not.toBeInViewport();
    } finally { release({ code: 0, message: null, data: [] }); }
  });
}

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页时迹加号可新增保存并再次编辑 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    let saved = null;
    let fixtures;
    apiMock({
      'GET /api/timeRecord/recommendNext': { json: { code: 0, message: null, data: {
        records: [], recommend: { categoryId: '0', startMinute: 1200, endMinute: 1259 },
      } } },
      'GET /api/timeRecord/relateTypes': { json: { code: 0, message: null, data: [] } },
      'GET /api/userDictType/getByDictType': { json: { code: 0, message: null, data: { dictDetailList: [] } } },
      'POST /api/timeRecord': request => {
        saved = { ...request.postDataJSON(), id: 'added-fixture' };
        fixtures['/timeRecord/query'].push(saved);
        return { json: { code: 0, message: null, data: saved.id } };
      },
      'GET /api/timeRecord/added-fixture': () => ({ json: { code: 0, message: null, data: saved } }),
    });
    fixtures = await setup(page);
    const add = page.getByRole('button', { name: '新增时迹', exact: true });
    await add.click();
    const editor = page.getByRole('dialog', { name: '记录时间', exact: true });
    await expect(editor.locator('.compact-fields')).toBeVisible();
    await editor.screenshot({ path: info.outputPath('time-create.png') });
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.locator('.time-date-active .donut-total')).toHaveText('20h6m');
    expect(saved).toMatchObject({ categoryId: '0', startMinute: 1200, endMinute: 1259 });
    // 新记录排在最前；验证修正引用后，内容区编辑与页头新增都可继续使用。
    await page.locator('.time-date-active').getByRole('button', { name: '编辑时迹 20:00 1h 休息', exact: true }).locator('.category-icon').click();
    await expect(page.getByRole('dialog', { name: '编辑时迹', exact: true }).locator('.compact-fields')).toBeVisible();
    await dismissModal(page);
    await add.click();
    await expect(editor.locator('.compact-fields')).toBeVisible();
    await dismissModal(page);
    expect(errors).toEqual([]);
  });

  test(`${imageRenderer ? '微信图片分支' : 'H5'}首页目标进度环靠右且随卡片滚动 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    apiMock({});
    await page.setViewportSize({ width, height: 300 });
    await page.emulateMedia({ colorScheme: theme });
    const percents = [0, 25, 87, 100];
    await setup(page, {
      '/home/cards': homeCardFixture().map(item => ({ ...item, isEnabled: Number(['section.time', 'section.goal'].includes(item.cardKey)) })),
      '/quick-nav/candidates': [{ path: '/task-center/goal' }],
      '/goals': percents.map((percent, index) => ({ id: String(index), title: '模拟目标 ' + index,
        type: 1, status: 'in_progress', isPinned: 1, targetValue: 100, currentValue: percent, endDate: '2099-12-31' })),
    });
    const card = page.locator('.business-card[aria-label="目标首页卡片"]');
    const rings = card.getByRole('progressbar');
    const surfaceSelector = imageRenderer ? 'img' : 'canvas';
    await expect(rings).toHaveCount(4);
    if (imageRenderer) await expect(card.locator('canvas')).toHaveCount(0);
    for (let index = 0; index < percents.length; index++) {
      const ring = card.getByRole('progressbar', { name: `模拟目标 ${index}进度`, exact: true });
      await expect(ring.locator('.goal-progress-value')).toHaveText(percents[index] + '%');
      await expect(ring.locator('.goal-progress-track')).toHaveCSS('border-top-width', '5px');
      const trailing = await ring.evaluate(node => {
        const chart = node.getBoundingClientRect();
        const row = node.parentElement;
        const copy = row.querySelector('.record-copy').getBoundingClientRect();
        return copy.right <= chart.left && Math.abs(chart.right - row.getBoundingClientRect().right) < 1;
      });
      expect(trailing).toBe(true);
      await expect.poll(async () => {
        const count = await ring.locator(surfaceSelector).evaluate(async node => {
          let canvas = node;
          if (node.tagName === 'IMG') {
            await node.decode();
            canvas = document.createElement('canvas');
            canvas.width = canvas.height = 112;
            canvas.getContext('2d').drawImage(node, 0, 0, 112, 112);
          }
          const ctx = canvas.getContext('2d'), scale = canvas.width / 56;
          let painted = 0;
          for (let step = 0; step < 360; step++) {
            const angle = -Math.PI / 2 + (step + 0.5) * Math.PI / 180;
            if (ctx.getImageData(Math.floor((28 + Math.cos(angle) * 24.5) * scale),
              Math.floor((28 + Math.sin(angle) * 24.5) * scale), 1, 1).data[3] > 128) painted++;
          }
          return painted;
        });
        return Math.abs(count - percents[index] * 3.6);
      }).toBeLessThan(12);
    }
    const scroller = page.locator('.dashboard-scroll > .uni-scroll-view > .uni-scroll-view');
    await scroller.evaluate(node => { node.scrollTop = 120; });
    await expect.poll(() => scroller.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    for (const ring of await rings.all()) {
      const chart = await ring.boundingBox(), surface = await ring.locator(surfaceSelector).boundingBox();
      expect(Math.abs(chart.x - surface.x) + Math.abs(chart.y - surface.y)).toBeLessThan(1);
    }
    await page.setViewportSize({ width, height: 900 });
    await card.screenshot({ path: info.outputPath('goal-rings.png') });
  });

  if (imageRenderer) test(`微信时迹图片被弹窗正常覆盖且加载失败可恢复 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, {
      '/timeRecord/recommendNext': { records: [], recommend: { categoryId: '0', startMinute: 1200, endMinute: 1259 } },
      '/timeRecord/relateTypes': [], '/userDictType/getByDictType': { dictDetailList: [] },
    });
    const image = page.locator(surfaceSelector);
    await expect.poll(() => ringPixels(image)).toEqual({ wrong: 0, gaps: 0 });
    const renderer = page.locator('.time-date-active .time-donut-renderer');
    const before = await stableBox(renderer);
    await page.getByRole('button', { name: '新增时迹', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '记录时间', exact: true }).locator('.compact-fields')).toBeVisible();
    // 图像和普通文字一起处于遮罩下，不需要打开弹窗时销毁原生画布。
    await expect(image).toHaveCount(1);
    await expect(page.locator('.time-donut-renderer canvas')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('image-under-modal.png') });
    await dismissModal(page);
    await expectRingAligned(page);
    // 模拟框架 image 的解码失败回调，再验证重试会真实重建并加载图像。
    await renderer.locator('.time-donut-image').evaluate(node => {
      node.__vueParentComponent.emit('error', { detail: { errMsg: '模拟图片解码失败' } });
    });
    await renderer.getByLabel('重试时迹图表', { exact: true }).click();
    await expect.poll(() => ringPixels(image)).toEqual({ wrong: 0, gaps: 0 });
    await expect(page.locator('.time-donut-retry')).toHaveCount(0);
    expect(await stableBox(renderer)).toEqual(before);
  });

  test(`首页时迹圆环连续且小分类比例正确 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    // 离页进入“我”也必须完整模拟，未声明接口由严格 mock 拦截，避免请求真实后端。
    apiMock({});
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const fixtures = await setup(page);
    const canvas = page.locator(surfaceSelector);
    if (imageRenderer) await expect(page.locator('.time-donut-renderer canvas')).toHaveCount(0);
    await expectRingAligned(page);
    await expect.poll(() => ringPixels(canvas)).toEqual({ wrong: 0, gaps: 0 });
    await expectRingAligned(page);
    await page.locator('.time-date-active .donut').screenshot({ path: info.outputPath('donut.png') });
    await expect(page.locator('.time-date-active .donut-label')).toHaveCount(4);
    await expect(page.locator('.time-date-active .donut-label-left')).toHaveCount(2);
    await expect(page.locator('.time-date-active .donut-label-right')).toHaveCount(2);
    await expect(page.locator('.time-donut-retry')).toHaveCount(0);
    // 离页再返回不残留半环，空日期不展示图表或空明细列。
    await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
    await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
    await expect.poll(() => ringPixels(canvas)).toEqual({ wrong: 0, gaps: 0 });
    fixtures['/timeRecord/query'].splice(0);
    await page.reload();
    const pane = page.locator('.time-date-active');
    const label = pane.locator('.empty-label');
    await expect(label).toHaveText('今日暂无记录');
    await expect(pane.locator('.timeline-labels, .donut, .recent-times, img, canvas')).toHaveCount(0);
    const rgb = palette[theme].secondaryTextColor.match(/[\da-f]{2}/gi).map(pair => parseInt(pair, 16));
    await expect(label).toHaveCSS('color', `rgb(${rgb.join(', ')})`);
    const [area, text] = await Promise.all([stableBox(pane), stableBox(label)]);
    expect(text.x + text.width / 2).toBeCloseTo(area.x + area.width / 2, 0);
    expect(text.y + text.height / 2).toBeCloseTo(area.y + area.height / 2, 0);
    expect(errors).toEqual([]);
  });

  test(`时迹圆环滚动和卡片重排后仍与总时长对齐 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 300 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    let cards = homeCardFixture().map(item => ({ ...item, isEnabled: Number(['section.time', 'section.links', 'section.thoughts'].includes(item.cardKey)) }));
    await page.route('**/api/home/cards/order', route => {
      const { keys } = route.request().postDataJSON();
      cards = cards.map(item => item.group === 'section' ? { ...item, sortOrder: keys.indexOf(item.cardKey) } : item)
        .sort((a, b) => a.group.localeCompare(b.group) || a.sortOrder - b.sortOrder);
      return route.fulfill({ json: { code: 0, data: cards } });
    });
    await setup(page, {
      '/home/cards': cards,
      '/tasks/watched': [],
      '/thought/dashboard': [{ id: 'layout-thought', content: '用于检查滚动和重排后的圆环位置', createTime: '2026-10-06 10:00' }],
    });
    const scroller = page.locator('.dashboard-scroll > .uni-scroll-view > .uni-scroll-view');
    await scroller.evaluate(node => { node.scrollTop = 100; });
    await expect.poll(() => scroller.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await expectRingAligned(page);
    await page.screenshot({ path: info.outputPath('after-scroll.png') });
    await scroller.evaluate(node => { node.scrollTop = 0; });
    await page.locator('[data-card-key="section.time"]').press('Alt+ArrowDown');
    await expect.poll(() => page.locator('.home-order-section:visible').evaluateAll(nodes => nodes.map(node => node.dataset.cardKey))).toEqual(['section.links', 'section.time', 'section.thoughts']);
    await expectRingAligned(page);
    await page.locator('.time-date-active .donut').scrollIntoViewIfNeeded();
    await page.locator('.time-date-active .donut').screenshot({ path: info.outputPath('donut-after-reorder.png') });
  });
}


test.describe('首页时迹日期横滑', () => {
  test.use({ hasTouch: true });

  async function swipe(page, dx, dy = 0, cancel = false, inspect = null) {
    const surface = page.locator('.time-date-active');
    await surface.scrollIntoViewIfNeeded();
    const box = await surface.boundingBox();
    const x = box.x + (dx < 0 ? box.width * 0.8 : box.width * 0.2);
    const y = box.y + box.height / 2;
    const client = await page.context().newCDPSession(page);
    // uni-h5 的 swiper 用 Date.now() 计算速度。固定手势时钟，避免 CDP 往返耗时改变翻页结果。
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
    try {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 6; step++) {
        await page.clock.runFor(20);
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6 }],
        });
        if (inspect && step === 3) {
          const dragged = await surface.boundingBox();
          expect(Math.abs(dragged.x - box.x - dx / 2)).toBeLessThan(12);
          await inspect();
        }
      }
      await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
      // 推进 360ms 吸附动画和后续帧，短滑、取消也必须回到稳定位置。
      await page.clock.runFor(400);
    } finally {
      await page.clock.resume();
      await client.detach();
    }
  }

  for (const [today, previous, older] of [['2026-03-01', '2026-02-28', '2026-02-27'], ['2026-01-01', '2025-12-31', '2025-12-30']]) {
    test(`右滑前一天、左滑回今天，跨月跨年及失败恢复 ${today}`, async ({ page }, info) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.clock.install({ time: new Date(today + 'T12:00:00') });
      const dates = [];
      let fail = true;
      await setup(page, { '/timeRecord/query': route => {
        const date = new URL(route.request().url()).searchParams.get('date');
        dates.push(date);
        return route.fulfill({ json: date === older && fail
          ? { code: 1, message: '模拟日期加载失败' }
          : { code: 0, data: date === previous ? [] : [{ id: date, categoryId: '0', startMinute: 0, endMinute: 59 }] } });
      } }, '1h');
      const pane = date => page.locator(`.time-date-page[data-date="${date}"]`);
      const title = page.locator('[data-card-key="section.time"] .section-title');
      const dateCaption = page.locator('[data-card-key="section.time"] .section-caption');
      await expect(pane(previous).locator('.empty-label')).toHaveText('暂无记录');
      // 明细上的右滑不能误开编辑；纵向、短滑及取消均不切换日期。
      await swipe(page, -20);
      await swipe(page, -5, -60);
      await swipe(page, 120, 0, true);
      await swipe(page, -120);
      expect(dates).toEqual([today, previous]);
      await swipe(page, 120, 0, false, async () => {
        await expect(pane(previous).locator('.time-card-skeleton')).toHaveCount(0);
      });
      await expect(title).toHaveText('时迹');
      await expect(dateCaption).toHaveText(previous);
      await expect(page.locator('.time-date-active')).toHaveAttribute('data-date', previous);
      await expect(page.locator('.time-date-active .empty-label')).toHaveText('暂无记录');
      await page.locator('[data-card-key="section.time"] .dashboard-section').screenshot({ path: info.outputPath('time-empty-history.png') });
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(() => dates).toEqual([today, previous, older]);

      // 新增沿用卡片日期，并只获取该日的推荐时段。
      let recommendedDate = '';
      await page.route('**/api/timeRecord/recommendNext?*', route => {
        recommendedDate = new URL(route.request().url()).searchParams.get('date');
        return route.fulfill({ json: { code: 0, data: { records: [], recommend: { categoryId: '0', startMinute: 600, endMinute: 659 } } } });
      });
      await page.route('**/api/timeRecord/relateTypes', route => route.fulfill({ json: { code: 0, data: [] } }));
      await page.route('**/api/userDictType/getByDictType?*', route => route.fulfill({ json: { code: 0, data: { dictDetailList: [] } } }));
      await page.getByRole('button', { name: '新增时迹', exact: true }).click();
      const editor = page.getByRole('dialog', { name: '记录时间', exact: true });
      await editor.getByRole('button', { name: '记录日期', exact: true }).click();
      await expect(page.getByRole('dialog', { name: /日历$/ }).getByRole('button', { name: previous, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await dismissModal(page);
      await expect(editor.locator('.compact-fields')).toBeVisible();
      expect(recommendedDate).toBe(previous);
      await dismissModal(page);

      // 每分钟时钟及卡片刷新均保留历史日期。
      await page.clock.fastForward(61000);
      await expect(dateCaption).toHaveText(previous);
      await page.getByRole('button', { name: '刷新时迹 ' + previous, exact: true }).press('Enter');
      await expect.poll(() => dates.filter(date => date === previous)).toHaveLength(2);
      await expect(page.getByRole('button', { name: '新增时迹', exact: true })).toBeEnabled();

      await swipe(page, 120);
      await expect(page.getByRole('button', { name: '时迹更新失败，点击重试' })).toBeVisible();
      await expect(dateCaption).toHaveText(previous);
      fail = false;
      await page.getByRole('button', { name: '时迹更新失败，点击重试' }).click();
      await expect(dateCaption).toHaveText(older);
      await expect(page.locator('.time-date-active .donut-total')).toHaveText('1h');
      await expect(page.getByRole('button', { name: '新增时迹', exact: true })).toBeEnabled();
      await swipe(page, -120);
      await expect(dateCaption).toHaveText(previous);
      // 当天可能随翻到更早日期被移出窗口，返回前一天时会在后台补齐。
      await expect(pane(today).locator('.donut-total')).toHaveText('1h');
      const todayRequests = dates.filter(date => date === today).length;
      await swipe(page, -120);
      await expect(title).toHaveText('时迹');
      await expect(dateCaption).toHaveCount(0);
      await expect(page.locator('.time-date-active .donut-total')).toHaveText('1h');
      expect(dates.filter(date => date === today)).toHaveLength(todayRequests);
      if (imageRenderer) {
        const image = page.locator(surfaceSelector);
        await expect(image).toBeVisible();
        // 滑动复位后检查真实图像像素，不能只检查总时长文字。
        await expect.poll(() => image.evaluate(async node => {
          await node.decode();
          const canvas = document.createElement('canvas'); canvas.width = canvas.height = 176;
          const context = canvas.getContext('2d'); context.drawImage(node, 0, 0);
          return [...context.getImageData(132, 88, 1, 1).data];
        })).toEqual([250, 173, 20, 255]);
        await page.locator('.time-date-active .donut').screenshot({ path: info.outputPath('donut-after-date-swipe.png') });
      }
      const count = dates.length;
      await swipe(page, -120);
      expect(dates).toHaveLength(count);

      // 桌面沿用设备页的鼠标拖动；拖出后松手不误开明细，再用触控板返回。
      const surface = page.locator('.time-date-active');
      const box = await surface.boundingBox();
      const x = box.x + box.width * 0.2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + box.width * 0.7, y, { steps: 8 });
      expect((await surface.boundingBox()).x - box.x).toBeGreaterThan(box.width * 0.5);
      await page.mouse.up();
      await expect(dateCaption).toHaveText(previous);
      await expect(page.locator('.time-date-active')).toHaveAttribute('data-date', previous);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '新增时迹', exact: true })).toBeEnabled();
      // 等待页窗口复位后才开始下一次手势，不抢占吸附动画。
      await expect.poll(async () => Math.abs((await surface.boundingBox()).x - box.x)).toBeLessThan(1);
      await page.mouse.move(x, y);
      await page.mouse.wheel(100, 0);
      await expect(dateCaption).toHaveCount(0);
      await expect(page.locator('.time-date-active .donut-total')).toHaveText('1h');
    });
  }

  for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
    test(`相邻日复用预取并在左滑过程中保留已加载内容 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
      const today = '2026-03-01', previous = '2026-02-28', older = '2026-02-27';
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.clock.install({ time: new Date(today + 'T12:00:00') });
      let releasePrevious;
      const previousPending = new Promise(resolve => { releasePrevious = resolve; });
      const dates = [];
      const reply = data => ({ json: { code: 0, data } });
      apiMock({
        'GET /api/user/info': reply({ id: 'time-prefetch-fixture', nickname: '模拟用户' }),
        'GET /api/message/unread-count': reply({ count: 0 }),
        'GET /api/auth/secondary-lock/menus': reply([]),
        'GET /api/menu/all': reply([]),
        'GET /api/menu/visuals': reply({ menus: [], cards: {} }),
        'GET /api/quick-nav/candidates': reply([]),
        'GET /api/dashboard/tasks': reply([]),
        'GET /api/home/cards': reply(homeCardFixture().map(item => ({ ...item, isEnabled: Number(item.cardKey === 'section.time') }))),
        'GET /api/timeTrackerCategory/all': reply(groups.map((item, index) => ({ ...item, id: String(index) }))),
        'GET /api/timeRecord/query': async request => {
          const date = new URL(request.url()).searchParams.get('date');
          dates.push(date);
          if (date === previous) await previousPending;
          if (date === older) return reply([]);
          expect([today, previous]).toContain(date);
          let minute = 0;
          const spans = date === today ? [60, 90, 45, 180, 210] : [480, 120, 90, 240, 30];
          return reply(spans.map((duration, index) => {
            const startMinute = minute;
            minute += duration;
            return { id: date + '-' + index, categoryId: String(index), startMinute, endMinute: minute - 1 };
          }));
        },
      });
      await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'time-prefetch-fixture' })));
      await page.goto('/#/pages/home/index');
      const active = page.locator('.time-date-active');
      const todayPane = page.locator(`.time-date-page[data-date="${today}"]`);
      const section = page.locator('[data-card-key="section.time"] .dashboard-section');
      await expect(active.locator('.donut-total')).toHaveText('9h45m');
      await expect.poll(() => dates).toEqual([today, previous]);
      const step = (await active.boundingBox()).width * 0.62;
      try {
        await swipe(page, step);
        await expect(active.locator('.time-card-skeleton')).toBeVisible();
        expect(dates).toEqual([today, previous]);
        await section.screenshot({ path: info.outputPath('adjacent-day-loading.png') });
      } finally { releasePrevious(); }
      await expect(active.locator('.donut-total')).toHaveText('16h');
      await expect(active).toHaveAttribute('data-date', previous);
      await expect(todayPane.locator('.donut-total')).toHaveText('9h45m');
      await swipe(page, -step, 0, false, async () => {
        await expect(todayPane.locator('.time-card-skeleton')).toHaveCount(0);
        await expect(todayPane.locator('.time-record')).toHaveCount(5);
        await section.screenshot({ path: info.outputPath('cached-day-during-swipe.png') });
      });
      await expect(active).toHaveAttribute('data-date', today);
      await expect(active.locator('.donut-total')).toHaveText('9h45m');
      expect(dates.filter(date => date !== older)).toEqual([today, previous]);
    });
  }

  test('手动刷新后重新读取邻日的跨日记录', async ({ page, apiMock }) => {
    const today = '2026-03-01', previous = '2026-02-28';
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.install({ time: new Date(today + 'T12:00:00') });
    const reply = data => ({ json: { code: 0, data } });
    const record = { id: 'moved', categoryId: '0', startMinute: 60, endMinute: 119 };
    const fixed = { id: 'fixed', categoryId: '0', startMinute: 0, endMinute: 59 };
    const dates = [];
    let moved = false;
    apiMock({
      'GET /api/user/info': reply({ id: 'time-refresh-fixture', nickname: '模拟用户' }),
      'GET /api/message/unread-count': reply({ count: 0 }),
      'GET /api/auth/secondary-lock/menus': reply([]),
      'GET /api/menu/all': reply([]),
      'GET /api/menu/visuals': reply({ menus: [], cards: {} }),
      'GET /api/dashboard/tasks': reply([]),
      'GET /api/home/cards': reply(homeCardFixture().map(item => ({ ...item, isEnabled: Number(item.cardKey === 'section.time') }))),
      'GET /api/timeTrackerCategory/all': reply([{ id: '0', name: '休息', color: '#faad14' }]),
      'GET /api/timeRecord/query': request => {
        const date = new URL(request.url()).searchParams.get('date');
        dates.push(date);
        if (date === today) return reply(moved ? [fixed, record] : [fixed]);
        return reply(date === previous && !moved ? [record] : []);
      },
    });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1',
      JSON.stringify({ type: 'string', data: 'time-refresh-fixture' })));
    await page.goto('/#/pages/home/index');
    const active = page.locator('.time-date-active');
    await expect(active.locator('.donut-total')).toHaveText('1h');
    await expect(page.locator(`.time-date-page[data-date="${previous}"] .donut-total`)).toHaveText('1h');

    moved = true;
    await page.getByRole('button', { name: '刷新时迹', exact: true }).press('Enter');
    await expect(active.locator('.donut-total')).toHaveText('2h');
    await expect(page.getByRole('button', { name: '新增时迹', exact: true })).toBeEnabled();
    await swipe(page, (await active.boundingBox()).width * 0.62);
    await expect(active).toHaveAttribute('data-date', previous);
    await expect(page.locator('[data-card-key="section.time"] .section-caption')).toHaveText(previous);
    await expect(active.locator('.empty-label')).toHaveText('暂无记录');
    expect(dates.filter(date => date === previous)).toEqual([previous, previous]);
  });
});
