const { trackImageSources, expectImageSource } = require('./support/image-source');
const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const path = require('node:path');

const ok = data => ({ json: { code: 0, message: null, data } });
const response = (items, extra = {}) => ok({ items, wornCode: null, refreshing: false, updatedAt: '2026-12-20 10:25:00', failedSources: [], ...extra });
const items = ['初次翻阅', '猫咪书友', '纸上旅行', '私人图书馆', '经典书架', '七日书香', '秉灯夜读', '沉浸书海', '月月有书']
  .map((name, index) => ({
    name, code: '0' + (index + 1), category: index === 2 || index === 8 ? '隐藏成就' : '阅读', menuPaths: ['/record/read'], condition: index === 4 ? '读完豆瓣图书 Top 250 中的 25 本' : '阅读 ' + (index + 1) + ' 本书',
    current: index === 3 ? null : index === 4 ? 23 : 3, target: index === 4 ? 25 : index + 1, unit: '本',
    hidden: index === 2 || index === 8, lockedMenuPath: index === 7 ? '/record/read' : null, unlocked: index < 3,
    unread: index < 2, trackingSince: null, unlockedOn: index === 2 ? '2018-02-18' : index < 2 ? '2026-12-0' + (index + 1) : null,
  }));
const button = (page, name) => page.getByRole('button', { name, exact: true });
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { release, promise };
}

async function setup(page, apiMock, endpoints, width, theme) {
  await trackImageSources(page);
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript(value => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'achievement-fixture');
    localStorage.setItem('aio-life-mobile.theme.v1', value);
  }, theme);
  const badges = {};
  for (const item of items.filter(item => (!item.hidden || item.unlocked) && !item.lockedMenuPath)) {
    badges['GET /api/achievement-badges/' + item.code + '.png'] = {
      path: path.join(__dirname, '../../src/static/book.png'),
      contentType: 'image/png',
    };
  }
  apiMock({
    'GET /api/user/info': ok({ id: '123456789012345678', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/menu/visuals': ok({
      menus: [{ menuId: '1513', path: '/profile/achievement', title: '成就图鉴', icon: 'ph:star-duotone', iconColor: '#C17A19' }],
      cards: {},
    }),
    'GET /api/achievements': response(items),
    'POST /api/achievements/refresh': response(items),
    'POST /api/achievements/seen': ok(null),
    ...badges,
    ...endpoints,
  });
}

async function open(page, apiMock, endpoints, width = 390, theme = 'light', direct = false) {
  await setup(page, apiMock, endpoints, width, theme);
  if (direct) {
    await page.goto('/#/pages/records/achievement');
    return;
  }
  await page.goto('/#/pages/profile/index');
  await button(page, '成就图鉴').click();
  await expect(page).toHaveURL(/#\/pages\/records\/achievement$/);
}

async function expectTransparentPendant(pendant) {
  const art = pendant.locator('.worn-art');
  await expect(pendant).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(art).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(art).toHaveCSS('border-top-width', '0px');
  await expect(art).toHaveCSS('border-radius', '0px');
}

test('我页的星章只读公开数量，主动佩戴后才显示头像挂件，可从挂件摘下', async ({ page, apiMock }) => {
  let refreshes = 0;
  let wornCode = null;
  const writes = [];
  const introduction = '自信人生二百年，会当水击三千里。'.repeat(2);
  await setup(page, apiMock, {
    'GET /api/user/info': ok({ id: '123456789012345678', nickname: '很长的昵称'.repeat(6), introduction, roles: [] }),
    'GET /api/achievements': () => response(items, { wornCode }),
    'POST /api/achievements/refresh': () => { refreshes++; return response(items, { wornCode }); },
    'PUT /api/achievements/02/wear': request => {
      const payload = request.postDataJSON();
      writes.push(payload);
      wornCode = payload.worn ? '02' : null;
      return ok({ wornCode });
    },
  }, 320, 'dark');
  await page.goto('/#/pages/profile/index');
  const entry = button(page, '成就图鉴');
  const pendant = button(page, '查看佩戴的徽章');
  await expect(entry).toHaveText('2');
  await expect(entry).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.profile-menu .menu-row')).toHaveCount(5);
  await expect(page.locator('.profile-intro')).toHaveText(introduction);
  await expect(pendant).toHaveCount(0);
  expect(refreshes).toBe(0);
  const star = await entry.boundingBox();
  const edit = await button(page, '编辑资料').boundingBox();
  expect(star.x + star.width).toBeLessThanOrEqual(edit.x);
  expect(star.height).toBeGreaterThanOrEqual(44);
  await entry.click();
  await button(page, '猫咪书友，2026-12-02').last().click();
  await button(page, '佩戴').click();
  await expect(button(page, '摘下')).toBeVisible();
  await button(page, '关闭').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, '返回').click();
  await expectImageSource(pendant.locator('img'), '/api/achievement-badges/02.png');
  await expectTransparentPendant(pendant);
  await expect(entry).toHaveText('2');
  const profile = page.url();
  const beforeOpen = refreshes;
  await pendant.click();
  const detail = page.getByRole('dialog', { name: '猫咪书友' });
  await expect(detail).toBeVisible();
  await expect(page).toHaveURL(profile);
  await expect(detail).toContainText('阅读 2 本书');
  await button(detail, '收藏').click();
  await expect(button(detail, '取消收藏')).toBeVisible();
  await expect(button(detail, '分享')).toBeVisible();
  await button(page, '摘下').click();
  await expect(button(page, '佩戴')).toBeVisible();
  await button(page, '关闭').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(profile);
  await expect(entry).toHaveText('2');
  await expect(pendant).toHaveCount(0);
  expect(refreshes).toBe(beforeOpen);
  await entry.click();
  await expect(page).toHaveURL(/#\/pages\/records\/achievement$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, '猫咪书友，2026-12-02').last().click();
  await expect(button(page, '取消收藏')).toBeVisible();
  expect(writes).toEqual([{ worn: true }, { worn: false }]);
});

test('新设备无本地选择时读取远端佩戴状态，再次进入我页同步其他设备的更换', async ({ page, apiMock }) => {
  let wornCode = '01';
  await setup(page, apiMock, {
    'GET /api/achievements': () => response(items, { wornCode }),
    'POST /api/achievements/refresh': () => response(items, { wornCode }),
  }, 390, 'light');
  await page.goto('/#/pages/profile/index');
  const pendant = button(page, '查看佩戴的徽章');
  const image = pendant.locator('img');
  await expectImageSource(image, '/api/achievement-badges/01.png');
  await expectTransparentPendant(pendant);
  await button(page, '成就图鉴').click();
  await expect(page.locator('.summary-count')).toHaveText('2');
  wornCode = '02';
  await button(page, '返回').click();
  await expectImageSource(image, '/api/achievement-badges/02.png');
});

test('图鉴菜单上锁时我页不自动查询或弹出验证，数量隐藏', async ({ page, apiMock }) => {
  let reads = 0;
  await setup(page, apiMock, {
    'GET /api/auth/secondary-lock/menus': ok(['1513']),
    'GET /api/auth/secondary-lock/unlocks': ok({}),
    'GET /api/menu/all': ok([{ path: '/profile/achievement', meta: { menuId: '1513' } }]),
    'GET /api/achievements': () => { reads++; return response(items); },
  }, 390, 'light');
  await page.goto('/#/pages/profile/index');
  await expect(button(page, '成就图鉴').locator('.category-icon')).toBeVisible();
  await expect(page.locator('.achievement-count')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(reads).toBe(0);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test('图鉴延迟加载、刷新、收藏与分享 ' + width + ' ' + theme, async ({ page, apiMock }, testInfo) => {
    const initial = gate(), refresh = gate();
    const notices = [];
    await page.addInitScript(() => {
      window.badgeShares = [];
      Object.defineProperty(navigator, 'canShare', { value: () => true });
      Object.defineProperty(navigator, 'share', { value: async ({ title, text, files }) => {
        window.badgeShares.push({ title, text, files: files?.map(file => [file.name, file.type]) });
      } });
    });
    await open(page, apiMock, {
      'GET /api/achievements': async () => { await initial.promise; return response(items); },
      'POST /api/achievements/refresh': async () => { await refresh.promise; return response(items); },
      'POST /api/achievements/seen': request => { notices.push(request.postDataJSON()); return ok(null); },
    }, width, theme);
    const skeleton = page.locator('.placeholder-summary');
    await expect(skeleton).toBeVisible();
    const start = await skeleton.boundingBox();
    initial.release();
    const summary = page.locator('.summary');
    await expect(summary).toBeVisible();
    await expect(summary).not.toContainText('同步中');
    await waitForMotion(page);
    const position = await summary.boundingBox();
    expect(Math.abs(start.height - position.height)).toBeLessThan(3);
    const reading = page.locator('.badge-section').filter({ has: page.getByText('阅读', { exact: true }) });
    const card = button(reading, '初次翻阅，2026-12-01');
    await expect(card).toBeVisible();
    const before = await card.boundingBox();
    refresh.release();
    await expect.poll(() => notices).toEqual([{ codes: ['01', '02'] }]);
    await expect(summary.getByText('同步中…')).toBeHidden();
    await expect(summary).not.toContainText('2026-12-20 10:25:00');
    await expect(page.getByText('月月有书')).toHaveCount(0);
    await expect(page.getByText('沉浸书海')).toHaveCount(0);
    await expect(page.getByText('未揭晓')).toHaveCount(0);
    await expect(page.locator('.summary-count')).toHaveText('2');
    await expect(summary).toContainText('/ 7 枚');
    const hidden = page.locator('.badge-section').filter({ hasText: '隐藏成就' });
    await expect(hidden.locator('.slot')).toHaveCount(1);
    await expect(hidden).toContainText('纸上旅行');
    await expect(page.locator('.highlights').getByRole('button', { name: /纸上旅行/ })).toHaveCount(0);
    await expect(button(page, '待验证，点击解锁')).toBeVisible();
    await expect(button(page, '私人图书馆，暂无进度')).toBeVisible();
    expect(await card.boundingBox()).toEqual(before);
    await expect(page.getByText('新解锁 2 枚徽章')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('album.png') });
    const historyTab = button(page, '历程');
    const tabTop = (await historyTab.boundingBox()).y;
    await historyTab.click();
    await expect(page.getByText('2026', { exact: true })).toBeVisible();
    await expect(page.getByText('最近解锁')).toBeVisible();
    await expect(page.getByText('即将达成')).toBeVisible();
    expect((await historyTab.boundingBox()).y).toBe(tabTop);
    await button(page, '图鉴').click();
    await expect(card).toBeVisible();
    expect((await historyTab.boundingBox()).y).toBe(tabTop);
    await card.click();
    await button(page, '收藏').click();
    await expect(button(page, '取消收藏')).toBeVisible();
    await button(page, '分享').click();
    expect(await page.evaluate(() => window.badgeShares)).toEqual([{
      title: '初次翻阅', text: '我解锁了「初次翻阅」\n阅读 1 本书\n2026-12-01',
      files: [['初次翻阅.png', 'image/png']],
    }]);
    await expect(button(page, '取消收藏')).toBeVisible();
    await button(page, '关闭').click();
    await button(page, '筛选成就').click();
    await button(page, '已收藏').click();
    await button(page, '确定').click();
    await expect(card).toBeVisible();
    await expect(page.getByText('纸上旅行')).toHaveCount(0);
    const filteredTabTop = (await historyTab.boundingBox()).y;
    await historyTab.click();
    await expect(page.getByText('2026', { exact: true })).toBeVisible();
    expect((await historyTab.boundingBox()).y).toBe(filteredTabTop);
    const discovery = button(page, '纸上旅行，隐藏成就 · 2018-02-18');
    await expect(discovery).toBeVisible();
    await discovery.scrollIntoViewIfNeeded();
    await expectImageSource(discovery.locator('.pin img'), '/api/achievement-badges/03.png');
    await expect(page.getByText('未揭晓')).toHaveCount(0);
    expect(notices).toHaveLength(1);
    // H5 还会用徽章图绘制背景，等在途图片响应完成后再移除模拟路由。
    await page.unrouteAll({ behavior: 'wait' });
  });
}

const distance = (a, b) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);

async function pauseFlights(page) {
  await page.evaluate(() => {
    document.addEventListener('transitionrun', event => {
      if (!event.target.matches('.badge-flight') || event.propertyName !== 'transform') return;
      const root = event.target.closest('.modal-mask');
      root.getAnimations({ subtree: true }).forEach(animation => animation.pause());
    });
  });
}

async function waitForFlight(page, returning = false) {
  const selector = returning ? '.badge-return' : '.badge-flight';
  await page.waitForFunction(key => document.querySelector(key)?.getAnimations()
    .some(animation => animation.transitionProperty === 'transform' && animation.playState === 'paused'), selector);
}

async function seekFlight(flight, fraction) {
  await flight.evaluate((el, progress) => {
    const time = el.getAnimations().find(animation => animation.transitionProperty === 'transform').effect.getTiming().duration * progress;
    const root = el.closest('.modal-mask');
    root.getAnimations({ subtree: true }).forEach(animation => { animation.currentTime = time; });
  }, fraction);
}

async function finishOpening(flight) {
  await flight.evaluate(el => el.closest('.modal-mask').getAnimations({ subtree: true }).forEach(animation => animation.finish()));
}

async function copyState(page) {
  return page.locator('.copy-line').evaluateAll(lines => lines.map(line => {
    const style = getComputedStyle(line);
    return { opacity: Number(style.opacity), offset: new DOMMatrix(style.transform).m42, top: line.getBoundingClientRect().top };
  }));
}

for (const section of ['highlights', 'grid']) {
  test('徽章从点击位置放大回弹，连续缩回原格且不受裁切 ' + section, async ({ page, apiMock }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, apiMock, {}, 390, 'light', true);
    const name = '猫咪书友，2026-12-02';
    const card = page.locator('.badge-section').filter({ has: page.getByText('阅读', { exact: true }) });
    const target = page.locator('.badge-image');
    const flight = page.locator('.badge-flight');
    const art = flight.locator('.flight-art');
    await pauseFlights(page);
    const item = button(section === 'highlights' ? page.locator('.highlights') : card, name);
    await item.scrollIntoViewIfNeeded();
    await waitForMotion(page);
    const pin = item.locator('.pin');
    const start = await pin.boundingBox();
    await item.click();
    await expect(flight).toBeVisible();
    await waitForFlight(page);
    await waitForMotion(page);
    const dialog = page.getByRole('dialog', { name: '猫咪书友' });
    const panel = dialog.locator('.modal-panel');
    await expect(panel).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(panel).toHaveCSS('box-shadow', 'none');
    await expect(dialog.locator('.modal-surface')).toHaveCount(0);
    await expect(pin).toHaveCSS('opacity', '0');
    await expect(target).toHaveCSS('opacity', '0');
    await expect(art).toHaveCSS('opacity', '1');
    await expect(flight.locator('.spark')).toHaveCount(4);
    expect((await copyState(page)).map(line => line.opacity)).toEqual([0, 0, 0, 0]);
    await expect(button(dialog, '佩戴')).toHaveCount(0);
    const end = await target.boundingBox();
    const actions = await Promise.all(['关闭', '收藏', '分享'].map(label => button(dialog, label).boundingBox()));
    const [close, favorite, share] = actions;
    for (const box of actions) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y + box.height).toBeLessThan(end.y);
    }
    expect(close.x + close.width).toBeLessThan(end.x);
    expect(favorite.x).toBeGreaterThan(end.x + end.width / 2);
    expect(favorite.x + favorite.width).toBeLessThanOrEqual(share.x);
    expect(share.x + share.width).toBeLessThanOrEqual(page.viewportSize().width);
    const frames = [];
    const sizes = [];
    for (const progress of [0, 0.25, 0.53, 0.72, 0.87, 0.999]) {
      await seekFlight(flight, progress);
      frames.push(await flight.boundingBox());
      const image = await art.boundingBox();
      sizes.push(image.width);
      expect(image.y).toBeGreaterThan(close.y + close.height);
      await expect(art).toBeInViewport({ ratio: 0.99 });
      const lines = await copyState(page);
      const [title, condition, progressLine] = lines;
      if (progress <= 0.53) expect(lines.map(line => line.opacity)).toEqual([0, 0, 0, 0]);
      if (progress === 0.72) {
        expect(title.opacity).toBeGreaterThan(0);
        expect(condition.opacity).toBe(0);
        expect(progressLine.opacity).toBe(0);
      }
      if (progress === 0.87) {
        expect(title.opacity).toBeLessThan(1);
        expect(title.opacity).toBeGreaterThan(condition.opacity);
        expect(condition.opacity).toBeGreaterThan(progressLine.opacity);
        expect(progressLine.opacity).toBeGreaterThan(0);
        expect(title.offset).toBeGreaterThan(0);
        expect(title.offset).toBeLessThan(condition.offset);
        expect(condition.offset).toBeLessThan(progressLine.offset);
      }
      if (title.opacity > 0) expect(title.top).toBeGreaterThan(image.y + image.height);
      await page.screenshot({ path: testInfo.outputPath(section + '-' + progress + '.png') });
    }
    expect(distance(frames[0], start)).toBeLessThan(1);
    expect(Math.abs(frames[0].width - Math.min(start.width, start.height))).toBeLessThan(1);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].width).toBeGreaterThan(frames[i - 1].width);
      expect(distance(frames[i], end)).toBeLessThan(distance(frames[i - 1], end));
    }
    // 外层单向移动，图案越过最终尺寸，再缩小、轻弹、落定。
    expect(sizes[2]).toBeGreaterThan(end.width * 1.1);
    expect(sizes[3]).toBeLessThan(end.width);
    expect(sizes[4]).toBeGreaterThan(end.width);
    expect(Math.abs(sizes[5] - end.width)).toBeLessThan(1);
    await finishOpening(flight);
    await expect(flight).toHaveCSS('opacity', '0');
    await expect(target).toHaveCSS('opacity', '1');
    await expect(button(dialog, '佩戴')).toBeEnabled();
    expect((await copyState(page)).map(line => [line.opacity, line.offset])).toEqual([[1, 0], [1, 0], [1, 0], [1, 0]]);
    const settled = await target.boundingBox();
    expect(distance(frames.at(-1), settled)).toBeLessThan(1);
    expect(Math.abs(frames.at(-1).width - settled.width)).toBeLessThan(1);
    await page.screenshot({ path: testInfo.outputPath(section + '-settled.png') });
    if (section === 'highlights') await button(page, '关闭').click();
    else await dialog.click({ position: { x: 20, y: 120 } });
    await waitForFlight(page, true);
    await expect(pin).toHaveCSS('opacity', '0');
    await expect(target).toHaveCSS('opacity', '0');
    await expect(flight).toHaveCSS('opacity', '1');
    const shade = page.locator('.detail-shade');
    const back = [];
    for (const progress of [0, 0.08, 0.14, 0.5, 0.82, 0.999]) {
      await seekFlight(flight, progress);
      await expect(flight.locator('.spark')).toHaveCount(0);
      const box = await flight.boundingBox();
      const image = await art.boundingBox();
      await expect(art).toBeInViewport({ ratio: 0.99 });
      if (progress === 0) {
        expect(distance(image, settled)).toBeLessThan(1);
        expect(Math.abs(image.width - settled.width)).toBeLessThan(1);
      }
      const [title] = await copyState(page);
      if (title.opacity > 0) expect(title.top).toBeGreaterThan(image.y + image.height);
      if (progress === 0.14) expect(image.width).toBeGreaterThan(settled.width);
      if (progress === 0.5) {
        expect((await copyState(page)).map(line => line.opacity)).toEqual([0, 0, 0, 0]);
        await expect(page.locator('.detail-toolbar')).toHaveCSS('opacity', '0');
        await page.screenshot({ path: testInfo.outputPath(section + '-return.png') });
      }
      if (back.length) {
        expect(box.width).toBeLessThan(back.at(-1).width);
        expect(distance(box, start)).toBeLessThan(distance(back.at(-1), start));
      }
      back.push(box);
    }
    expect(distance(back.at(-1), start)).toBeLessThan(1);
    expect(Math.abs(back.at(-1).width - Math.min(start.width, start.height))).toBeLessThan(1);
    expect(await shade.evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(0.01);
    await expect(pin).toHaveCSS('opacity', '0');
    await flight.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
    await expect(dialog).toHaveCount(0);
    await expect(pin).toHaveCSS('opacity', '1');
    expect(await pin.boundingBox()).toEqual(start);
  });
}

test('标题刚浮现就关闭，文字从当前状态淡出，进度不会补闪', async ({ page, apiMock }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, apiMock, {}, 390, 'light', true);
  await pauseFlights(page);
  const flight = page.locator('.badge-flight');
  await page.locator('#badge-02').click();
  await waitForFlight(page);
  await seekFlight(flight, 0.8);
  const before = await copyState(page);
  expect(before[0].opacity).toBeGreaterThan(0);
  expect(before[0].opacity).toBeLessThan(1);
  expect(before[2].opacity).toBe(0);
  await button(page, '关闭').click();
  await waitForFlight(page, true);
  for (const progress of [0, 0.05, 0.25, 0.999]) {
    await seekFlight(flight, progress);
    const lines = await copyState(page);
    lines.forEach((line, i) => expect(line.opacity).toBeLessThanOrEqual(progress >= 0.25 ? 0 : before[i].opacity));
    await expect(flight.locator('.spark')).toHaveCount(0);
  }
  await flight.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('放大途中点关闭就从当前帧折返，减少动态效果时直接开关', async ({ page, apiMock }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, apiMock, {}, 390, 'light', true);
  await pauseFlights(page);
  const pin = page.locator('#highlight-02');
  const flight = page.locator('.badge-flight');
  await pin.click();
  await waitForFlight(page);
  await seekFlight(flight, 0.53);
  expect(await flight.locator('.spark-left').evaluate(el => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.9);
  const midway = await flight.boundingBox();
  await button(page, '关闭').click();
  await waitForFlight(page, true);
  await expect(flight.locator('.spark')).toHaveCount(0);
  await seekFlight(flight, 0);
  const start = await flight.boundingBox();
  expect(distance(start, midway)).toBeLessThan(1);
  expect(Math.abs(start.width - midway.width)).toBeLessThan(1);
  await seekFlight(flight, 0.999);
  expect(distance(await flight.boundingBox(), await pin.boundingBox())).toBeLessThan(1);
  await flight.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
  await expect(flight).toHaveCount(0);
  await expect(pin).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pin.click();
  await expect(page.locator('.badge-image')).toHaveCSS('opacity', '1');
  await expect(page.locator('.badge-image img')).toHaveCount(1);
  await expect(flight).toHaveCount(0);
  expect((await copyState(page)).map(line => [line.opacity, line.offset])).toEqual([[1, 0], [1, 0], [1, 0], [1, 0]]);
  await button(page, '关闭').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('未解锁徽章全程低亮无星光，转屏后按新位置收回', async ({ page, apiMock }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, apiMock, {}, 390, 'dark', true);
  const pin = page.locator('#highlight-05');
  const flight = page.locator('.badge-flight');
  const dim = async image => {
    await expect(image).toHaveCSS('opacity', '0.54');
    await expect(image).toHaveCSS('filter', 'saturate(0.25)');
    await expect(flight.locator('.spark')).toHaveCount(0);
  };
  await dim(pin);
  const original = await pin.boundingBox();
  await pauseFlights(page);
  await pin.click();
  await waitForFlight(page);
  await seekFlight(flight, 0.53);
  await dim(flight.locator('.flight-art'));
  await expect(pin).toHaveCSS('opacity', '0');
  await expect(page.locator('.badge-image')).toHaveCSS('opacity', '0');
  await finishOpening(flight);
  await expect(page.locator('.detail-progress')).toHaveCSS('opacity', '1');
  await dim(page.locator('.badge-image'));
  await expect(page.locator('.detail-progress')).toHaveText('23 / 25 本');
  await expect(button(page, '佩戴')).toHaveCount(0);
  await expect(button(page, '收藏')).toHaveCount(0);
  await expect(button(page, '分享')).toHaveCount(0);
  await page.setViewportSize({ width: 844, height: 390 });
  await waitForMotion(page);
  const moved = await pin.boundingBox();
  expect(distance(moved, original)).toBeGreaterThan(50);
  await page.keyboard.press('Escape');
  await waitForFlight(page, true);
  await seekFlight(flight, 0.14);
  await dim(flight.locator('.flight-art'));
  await seekFlight(flight, 0.999);
  expect(distance(await flight.boundingBox(), moved)).toBeLessThan(1);
  await dim(flight.locator('.flight-art'));
  await flight.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await dim(pin);
  expect(await pin.boundingBox()).toEqual(moved);
});

test('取消分享保持详情，不支持系统分享时复制文案', async ({ page, apiMock }) => {
  await page.addInitScript(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
      throw new DOMException('取消', 'AbortError');
    } });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => window.copied.push(text) } });
  });
  await open(page, apiMock, {});
  await button(page, '初次翻阅，2026-12-01').last().click();
  await button(page, '分享').click();
  await expect(button(page, '分享')).toBeEnabled();
  await expect(page.getByText('分享失败，请重试')).toHaveCount(0);
  expect(await page.evaluate(() => window.copied)).toEqual([]);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await button(page, '分享').click();
  await expect.poll(() => page.evaluate(() => window.copied)).toEqual(['我解锁了「初次翻阅」\n阅读 1 本书\n2026-12-01']);
  await expect(page.locator('.detail-progress')).toHaveCSS('opacity', '1');
});

test('图鉴错误重试，空态下拉后同步单枚长文本成就', async ({ page, apiMock }) => {
  const pending = gate();
  let reads = 0, writes = 0;
  const first = { ...items[0], unread: false, condition: '阅读一篇很长很长的文章，做完笔记并留下此刻的感悟。'.repeat(3) };
  await open(page, apiMock, {
    'GET /api/achievements': () => {
      if (++reads === 1) return { json: { code: 1, message: '模拟暂不可用', data: null } };
      return response(reads === 2 ? [] : [first]);
    },
    'POST /api/achievements/refresh': async () => {
      if (++writes === 1) return response([]);
      await pending.promise;
      return response([], { refreshing: true });
    },
  }, 390, 'light', true);
  await button(page, '重试').click();
  await expect(page.getByText('暂无可展示的成就')).toBeVisible();
  await expect.poll(() => writes).toBe(1);
  await waitForMotion(page);
  await pullDown(page, '.mobile-page-scroll');
  await expect.poll(() => writes).toBe(2);
  await expect(page.getByText('暂无可展示的成就')).toBeVisible();
  pending.release();
  await button(page, '初次翻阅，2026-12-01').last().click();
  // 文字提前占位。等待图片完成加载和动画交接，再检查长文案及关闭后的列表。
  await expect(page.locator('.detail-progress')).toHaveCSS('opacity', '1');
  await expect(page.getByText(first.condition)).toBeVisible();
  await expect(page.locator('.badge-image')).toBeInViewport({ ratio: 0.99 });
  await button(page, '关闭').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#badge-01')).toHaveCSS('opacity', '1');
});

test('来源菜单验证过期，立即收起详情并遮蔽已解锁记录', async ({ page, apiMock }) => {
  await page.clock.install();
  const visible = [{ ...items[0], unread: false }, items[2]];
  await open(page, apiMock, {
    'GET /api/auth/secondary-lock/menus': ok(['88']),
    'GET /api/auth/secondary-lock/unlocks': ok({ '/record/read': 1800000 }),
    'GET /api/menu/all': ok([{ path: '/record/read', meta: { menuId: '88' } }]),
    'GET /api/achievements': response(visible),
    'POST /api/achievements/refresh': response(visible),
  }, 390, 'light', true);
  const hiddenHeading = page.locator('.section-name').filter({ hasText: '隐藏成就' });
  await expect(hiddenHeading).toBeVisible();
  await button(page, '纸上旅行，2018-02-18').click();
  await expect(button(page, '分享')).toBeVisible();
  await expect(page.getByText('隐藏成就 · 2018-02-18', { exact: true })).toBeVisible();
  await page.clock.fastForward(29 * 60 * 1000);
  await expect(button(page, '待验证，点击解锁')).toBeVisible();
  await expect(button(page, '分享')).toHaveCount(0);
  await expect(hiddenHeading).toHaveCount(0);
  await expect(page.getByText('纸上旅行')).toHaveCount(0);
  await expect(page.getByText('初次翻阅')).toHaveCount(0);
});
