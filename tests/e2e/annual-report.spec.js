const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const path = require('node:path');
const fs = require('node:fs/promises');

const ok = data => ({ json: { code: 0, message: null, data } });
const endpoint = 'GET /api/profile/annual-report';
const route = '/#/pages/annual-report/index';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const profile = { menuId: '2200', path: '/profile', title: '个人中心', icon: 'ph:user-duotone' };
const artifacts = process.env.ANNUAL_REPORT_ARTIFACTS;
function empty(year = 2026) {
  return {
    year, currentYear: 2026, through: year + (year === 2026 ? '-12-27' : '-12-31'),
    monthlyDays: Array(12).fill(0), first: null, activeDays: 0, streakDays: 0, streakStart: null,
    time: null, exercise: null, books: null, movies: null, moment: null, thoughts: 0, memos: 0,
    tasks: 0, goals: 0, events: 0, milestones: 0, lockedMenuPath: null, expiresInMillis: null,
    devices: null, clothes: null, outfits: 0, household: null, memberships: 0, footprints: null, statusDays: 0, honors: 0,
  };
}
function single(year = 2026) {
  return { ...empty(year), first: { date: year + '-01-03', sources: ['thought'] }, activeDays: 1, monthlyDays: [1, ...Array(11).fill(0)],
    streakDays: 1, streakStart: year + '-01-03', thoughts: 1 };
}
function full() {
  const monthlyDays = [14, 9, 20, 18, 24, 15, 17, 29, 19, 21, 18, 13];
  return {
    ...single(), activeDays: monthlyDays.reduce((a, b) => a + b), monthlyDays,
    streakDays: 21, streakStart: '2026-08-04', thoughts: 76, memos: 12, tasks: 42, goals: 3, events: 8, milestones: 2,
    moment: { date: '2026-08-16', sources: ['time', 'exercise', 'thought', 'task'] },
    time: { minutes: 32704, days: 153, categories: [
      { name: '专注工作', minutes: 13500 }, { name: '自由创作', minutes: 8439 }, { name: '学习', minutes: 4308 },
      { name: '家人', minutes: 2805 }, { name: '休闲', minutes: 1566 },
    ] },
    devices: { count: 4, firstDate: '2026-03-12', firstName: '微单相机' },
    clothes: { count: 23, firstDate: '2026-02-07', firstName: '柠檬黄风衣' }, outfits: 7,
    household: { count: 12, firstDate: '2026-02-21', firstName: '雾蓝色茶壶' }, memberships: 3,
    footprints: { count: 27, cities: 8 }, statusDays: 125, honors: 2,
    exercise: { days: 92, favorite: '骑行', favoriteDays: 47 },
    books: { count: 16, firstDate: '2026-02-01', firstTitle: '沿海岸线散步' },
    movies: { count: 24, firstDate: '2026-01-31', firstTitle: '橘色的列车' },
  };
}
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { release, promise };
}
function reportApi(apiMock, endpoints) {
  apiMock({
    'GET /api/user/info': ok({ id: '123456789012345678', nickname: '小雨', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [profile], cards: {} }),
    'GET /api/message/unread-count': ok({ count: 0 }),
    [endpoint]: ok(full()),
    ...endpoints,
  });
}
async function setup(page, apiMock, endpoints = {}, width = 390, height = 844, theme = 'light') {
  await page.setViewportSize({ width, height });
  await page.addInitScript(value => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'annual-report-fixture');
    localStorage.setItem('aio-life-mobile.theme.v1', value);
  }, theme);
  reportApi(apiMock, endpoints);
}
async function capture(page, name) {
  if (!artifacts) return;
  await waitForMotion(page);
  await page.screenshot({ path: path.join(artifacts, name + '.png') });
}
async function atScene(page, title) {
  const active = page.locator('.scene[aria-hidden="false"]');
  await expect(heading(active, title)).toBeVisible();
  await expect.poll(async () => {
    return active.evaluate(el => {
      const pane = el.closest('uni-swiper-item').getBoundingClientRect();
      const deck = el.closest('.annual-swiper').getBoundingClientRect();
      return Math.abs(pane.top - deck.top);
    });
  }, { message: '当前场景滑动到窗口中央' }).toBeLessThan(1);
}
async function expectCloseFooter(page) {
  const active = page.locator('.scene[aria-hidden="false"]');
  await expect.poll(() => active.evaluate(el => {
    const last = el.querySelector('.writing').lastElementChild.getBoundingClientRect();
    const foot = el.querySelector('.foot').getBoundingClientRect();
    const gap = foot.top - last.bottom;
    return { clear: gap >= 0, close: gap <= 32, fits: Math.abs(foot.bottom - innerHeight) < 1 };
  }), { message: '竖屏正文紧接翻页提示，页底随画面填满窗口' }).toEqual({ clear: true, close: true, fits: true });
}
async function swipe(page, direction = 1) {
  await waitForMotion(page);
  const client = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize();
  const point = i => ({ x: width * 0.36, y: height * (0.5 + direction * (0.25 - i * 0.0625)) });
  try {
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
    for (let i = 1; i <= 8; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(i)] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}

function lockedProfile(verified) {
  return {
    'GET /api/auth/secondary-lock/menus': ok(['2200']),
    'GET /api/auth/secondary-lock/unlocks': ok({}),
    'GET /api/menu/all': ok([{ path: '/profile', meta: { menuId: '2200' } }]),
    'POST /api/auth/secondary-verify': request => {
      verified.push(request.postDataJSON().menuPath);
      return ok(true);
    },
  };
}

async function confirmUnlock(dialog) {
  for (const n of ['1', '2', '3', '4']) await button(dialog, n).click();
  await button(dialog, '确认密码').click();
}

for (const locked of [false, true]) {
  test('未登录直达年报，' + (locked ? '登录并解锁' : '登录') + '后回到报告', async ({ page, apiMock }) => {
    const reads = [], verified = [];
    await page.setViewportSize({ width: 390, height: 844 });
    reportApi(apiMock, {
      'POST /api/auth/login': ok({ accessToken: 'annual-report-fixture' }),
      ...(locked ? lockedProfile(verified) : {}),
      [endpoint]: request => { reads.push(request.headers().authorization); return ok(full()); },
    });
    await page.goto(route);
    await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
    expect(reads).toEqual([]);
    await page.locator('[aria-label="账号"] input').fill('test');
    await page.locator('[aria-label="密码"] input').fill('fixture-password');
    await button(page, '登录').click();
    if (locked) {
      const dialog = page.getByRole('dialog', { name: '解锁菜单' });
      await expect(dialog).toBeVisible();
      expect(reads).toEqual([]);
      await confirmUnlock(dialog);
    }
    await atScene(page, '重返 2026');
    await expect(page).toHaveURL(/#\/pages\/annual-report\/index$/);
    expect(verified).toEqual(locked ? ['/profile'] : []);
    expect(reads).toEqual(['Bearer annual-report-fixture']);
  });
}

test('从我进入，滑动各站、切换关键词、预览并保存年度海报，再回到我', async ({ page, apiMock }) => {
  const queries = [];
  await setup(page, apiMock, {
    [endpoint]: request => { queries.push(new URL(request.url()).search); return ok(full()); },
  });
  await page.goto('/#/pages/profile/index');
  await button(page, '年度报告').click();
  await expect(page).toHaveURL(/#\/pages\/annual-report\/index$/);
  await atScene(page, '重返 2026');
  await expect(page.getByText('小雨，还记得 1 月 3 日吗？')).toBeVisible();
  await expectCloseFooter(page);
  await expect(page.getByText('这一年的故事，从一条闪念开始。')).toBeVisible();
  await expect(page.getByText('上滑开启旅程')).toBeVisible();
  await expect(page.getByRole('button', { name: /上一页|下一页|开启旅程/ })).toHaveCount(0);
  await expect(page.locator('.track, .stop, .uni-swiper-dots, [aria-label*="页，共"]')).toHaveCount(0);
  const train = page.locator('.scene[aria-hidden="false"] .railcar');
  const start = (await train.boundingBox()).x;
  await expect.poll(async () => Math.abs((await train.boundingBox()).x - start)).toBeGreaterThan(5);
  await capture(page, '01-cover');
  await swipe(page);
  await atScene(page, full().activeDays + ' 天');
  await expect(page.getByText('从 8 月 4 日起，连续记录了 21 天。')).toBeVisible();
  await expect(page.locator('.scene[aria-hidden="false"] .chart-bar-column')).toHaveCount(12);
  await capture(page, '02-days');
  await swipe(page);
  await atScene(page, '545 小时 4 分');
  await expect(page.getByText('自由创作')).toBeVisible();
  await expect(page.locator('.scene[aria-hidden="false"] .rank')).toHaveCount(5);
  await expect(page.getByText('休闲', { exact: true })).toBeVisible();
  await capture(page, '03-time');
  await swipe(page, -1);
  await atScene(page, full().activeDays + ' 天');
  await swipe(page);
  await atScene(page, '545 小时 4 分');
  for (const [title, name] of [['92 个运动日', '04-sport'], ['8 座城市', '05-lake'], ['40 个故事', '06-books'],
    ['4 台设备', '07-devices'], ['23 件衣物', '08-clothes'], ['12 件生活用品', '09-household'],
    ['8 月 16 日', '10-moment'], ['四季常在', '11-word']]) {
    await swipe(page);
    await atScene(page, title);
    await expectCloseFooter(page);
    if (name === '09-household') await expect(page.getByText('这一年，你还开通了 3 项订阅。')).toBeInViewport();
    await capture(page, name);
  }
  await button(page, '换个关键词').click();
  await atScene(page, '坚持');
  await button(page, '生成海报').click();
  const preview = page.getByRole('dialog', { name: '年度海报' });
  await expect(preview).toBeVisible();
  await expect(button(preview, '保存海报')).toBeEnabled();
  await capture(page, '12-poster');
  const downloaded = page.waitForEvent('download');
  await button(preview, '保存海报').click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('AIO-Life-2026.png');
  const bytes = await fs.readFile(await file.path());
  expect(bytes.readUInt32BE(16)).toBe(1260);
  expect(bytes.readUInt32BE(20)).toBe(2100);
  if (artifacts) await file.saveAs(path.join(artifacts, 'poster.png'));
  await button(preview, '关闭').click();
  await swipe(page, -1);
  await atScene(page, '8 月 16 日');
  await button(page, '返回').click();
  await expect(page).toHaveURL(/#\/pages\/profile\/index$/);
  expect(queries).toEqual(['']);
});

test('同日记录较多时缩短插画，页底跟随正文，窗口缩小时仍可读完再翻页', async ({ page, apiMock }) => {
  const moment = { date: '2026-02-21', sources: ['thought', 'memo', 'task', 'goal', 'event', 'milestone', 'status', 'honor'] };
  const data = { ...single(), first: moment, moment, monthlyDays: [0, 1, ...Array(10).fill(0)], streakStart: moment.date,
    memos: 2, tasks: 1, goals: 1, events: 1, milestones: 1, statusDays: 1, honors: 1 };
  await setup(page, apiMock, { [endpoint]: ok(data) }, 440, 956);
  await page.goto(route);
  await atScene(page, '重返 2026');
  await swipe(page);
  await atScene(page, '1 天');
  await swipe(page);
  await atScene(page, '2 月 21 日');
  await waitForMotion(page);
  const scene = page.locator('.scene[aria-hidden="false"]');
  const bounds = () => scene.evaluate(el => {
    const box = selector => el.querySelector(selector).getBoundingClientRect();
    return {
      fills: Math.abs(el.getBoundingClientRect().bottom - innerHeight) < 1,
      overlap: box('.scenery').bottom > box('.chapter-heading').top,
      clear: box('.writing').bottom <= box('.foot').top + 1,
      valley: Math.abs(box('.valley').bottom - innerHeight) < 1,
    };
  });
  const fit = { fills: true, overlap: true, clear: true, valley: true };
  await expect.poll(bounds).toEqual(fit);
  await expect(scene.getByText('收获了 1 份荣誉')).toBeInViewport();
  await capture(page, '440-town');
  await page.setViewportSize({ width: 320, height: 568 });
  await expect.poll(bounds).toEqual(fit);
  await expect(heading(scene, '2 月 21 日')).toBeInViewport({ ratio: 1 });
  await capture(page, '320-town');
  await page.setViewportSize({ width: 320, height: 480 });
  await expect.poll(() => scene.evaluate(el => el.getBoundingClientRect().height > el.closest('uni-swiper-item').clientHeight
    && Math.abs(el.closest('uni-swiper-item').getBoundingClientRect().bottom - innerHeight) < 1)).toBe(true);
  await swipe(page);
  await expect.poll(bounds).toEqual(fit);
  await expect(scene.getByText('收获了 1 份荣誉')).toBeInViewport({ ratio: 1 });
  await swipe(page);
  await atScene(page, '觉察');
});

// 所有动作推进相同的实际时间。若单独设置各自的进度，横摆和倾转在落地后继续播放也会误判通过。
function sampleLeaves(elements) {
  return elements.map(el => {
    const art = el.closest('.scenery').getBoundingClientRect();
    const blade = el.querySelector('.leaf');
    const bank = el.querySelector('.leaf-turn');
    const { duration, delay } = el.getAnimations()[0].effect.getTiming();
    const animations = el.getAnimations({ subtree: true }).map(effect => ({ effect, time: effect.currentTime }));
    const seek = progress => {
      for (const { effect } of animations) effect.currentTime = delay + duration * (2 + progress);
    };
    try {
      for (const { effect } of animations) effect.pause();
      // 检查飞行途中的转速，防止叶片在一个摆动周期末突然反向转过大半圈。
      const stepSeconds = duration / 1000 / 100;
      let lastAngle, peakSpeed = 0;
      for (let i = 1; i <= 90; i++) {
        seek(i / 100);
        const { a, b } = new DOMMatrixReadOnly(getComputedStyle(bank).transform);
        const angle = Math.atan2(b, a) * 180 / Math.PI;
        if (lastAngle != null) peakSpeed = Math.max(peakSpeed, Math.abs(angle - lastAngle) / stepSeconds);
        lastAngle = angle;
      }
      // 分别取循环边界两侧的帧，避开浏览器把整周期舍入到上一帧的情况。
      const frames = [0.001, 0.46, 0.92, 0.999].map(progress => {
        seek(progress);
        const rect = blade.getBoundingClientRect();
        return {
          x: rect.x + rect.width / 2, y: (rect.y + rect.height / 2 - art.y) / art.height,
          pose: getComputedStyle(bank).transform, opacity: Number(getComputedStyle(el).opacity),
        };
      });
      return { frames, peakSpeed };
    } finally {
      for (const { effect, time } of animations) { effect.currentTime = time; effect.play(); }
    }
  });
}

test('落叶随风倾转，落到站台或山路后停稳淡出，减少动态效果时隐藏', async ({ page, apiMock }) => {
  const data = { ...single(), time: { days: 1, minutes: 60, categories: [{ name: '学习', minutes: 60 }] },
    exercise: { days: 1, favorite: '骑行', favoriteDays: 1 } };
  await setup(page, apiMock, { [endpoint]: ok(data) }, 440, 956);
  await page.goto(route);
  await atScene(page, '重返 2026');
  await swipe(page);
  await atScene(page, '1 天');
  const leaves = page.locator('.scene[aria-hidden="false"] .descent');
  for (const [title, ground] of [['1 小时', 0.72], ['1 个运动日', 0.8]]) {
    await swipe(page);
    await atScene(page, title);
    await expectCloseFooter(page);
    await expect(leaves.first()).toBeVisible();
    for (const { frames, peakSpeed } of await leaves.evaluateAll(sampleLeaves)) {
      const [start, mid, landed, fading] = frames;
      expect(peakSpeed, '画面内叶片的摆角变化每秒小于半圈').toBeLessThan(180);
      expect(start.y).toBeLessThan(0);
      expect(start.opacity).toBeLessThan(0.01);
      expect(mid.y).toBeGreaterThan(0.25);
      expect(mid.y).toBeLessThan(0.6);
      expect(landed.y).toBeGreaterThan(ground);
      expect(Math.abs(mid.x - start.x)).toBeGreaterThan(20);
      expect(mid.pose).not.toBe(landed.pose);
      expect(fading.x).toBeCloseTo(landed.x);
      expect(fading.y).toBeCloseTo(landed.y);
      expect(fading.pose).toBe(landed.pose);
      expect(fading.opacity).toBeLessThan(landed.opacity);
      expect(fading.opacity).toBeLessThan(0.01);
    }
  }
  await capture(page, '440-leaves');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(leaves.first()).toBeHidden();
});

test('空报告没有换年和翻页入口，下拉跨年时仍查询服务端当年', async ({ page, apiMock }) => {
  const queries = [];
  await setup(page, apiMock, {
    [endpoint]: request => {
      queries.push(new URL(request.url()).search);
      return ok(queries.length === 1 ? empty() : { ...single(2027), currentYear: 2027, through: '2027-01-03' });
    },
  });
  await page.goto(route);
  await atScene(page, '等一趟列车');
  await expect(page.getByText('2026 年还没有可回顾的记录。')).toBeVisible();
  await expect(page.getByRole('button', { name: /年份/ })).toHaveCount(0);
  await expect(page.getByText(/年份|上滑开启旅程/)).toHaveCount(0);
  await capture(page, 'empty');
  await swipe(page, -1);
  await atScene(page, '重返 2027');
  await expect(button(page, '选择年份')).toHaveCount(0);
  expect(queries).toEqual(['', '']);
});

test('初次加载失败、重试恢复和下拉刷新失败不挪动已展示内容，拒绝访问时清空', async ({ page, apiMock }) => {
  const first = gate();
  const updating = gate();
  let reads = 0;
  await setup(page, apiMock, {
    [endpoint]: async () => {
      const count = ++reads;
      if (count === 1) await first.promise;
      if (count === 3) await updating.promise;
      if (count === 1 || count === 3) return { json: { code: 4, message: '年报暂不可用' } };
      if (count === 5) return { status: 403, json: { code: 403, message: '无权访问个人年度报告' } };
      return ok(count === 2 ? empty() : single());
    },
  });
  await page.goto(route);
  await expect(page.locator('.placeholder-visual')).toBeVisible();
  const start = await page.locator('.placeholder-start').boundingBox();
  first.release();
  await expect(page.getByText('年报暂不可用')).toBeVisible();
  await button(page, '重试').click();
  await atScene(page, '等一趟列车');
  const foot = page.locator('.scene[aria-hidden="false"] .foot');
  const previous = await foot.boundingBox();
  expect(Math.abs(previous.y - start.y)).toBeLessThan(1);
  await swipe(page, -1);
  await expect.poll(() => reads).toBe(3);
  await expect(foot).toBeVisible();
  expect(await foot.boundingBox()).toEqual(previous);
  updating.release();
  await expect(button(page, '重试')).toBeVisible();
  expect(await foot.boundingBox()).toEqual(previous);
  await button(page, '重试').click();
  await atScene(page, '重返 2026');
  await swipe(page, -1);
  await expect(page.getByText('无权访问个人年度报告')).toBeVisible();
  await expect(heading(page, '重返 2026')).toHaveCount(0);
});

test('下拉保留当前章节，异常数据允许重试，章节消失后回到封面', async ({ page, apiMock }) => {
  const updating = gate();
  let reads = 0;
  await setup(page, apiMock, {
    [endpoint]: async () => {
      const count = ++reads;
      if (count === 2) await updating.promise;
      const data = full();
      if (count === 2) data.time.minutes += 1;
      if (count === 3) data.monthlyDays = [];
      return ok(count === 4 ? single() : data);
    },
  });
  await page.goto(route);
  await atScene(page, '重返 2026');
  await swipe(page, -1);
  await expect.poll(() => reads).toBe(2);
  await swipe(page);
  await atScene(page, full().activeDays + ' 天');
  await swipe(page);
  await atScene(page, '545 小时 4 分');
  updating.release();
  await atScene(page, '545 小时 5 分');
  await swipe(page, -1);
  await atScene(page, full().activeDays + ' 天');
  await swipe(page, -1);
  await atScene(page, '重返 2026');
  await swipe(page, -1);
  await expect(page.getByRole('alert', { name: '更新失败：年度报告数据异常，请重试' })).toBeVisible();
  await swipe(page);
  await atScene(page, full().activeDays + ' 天');
  await swipe(page);
  await atScene(page, '545 小时 5 分');
  await button(page, '重试').click();
  await atScene(page, '重返 2026');
  await expect(page.getByText('自由创作')).toHaveCount(0);
  await swipe(page);
  await atScene(page, '1 天');
});

test('鼠标滚轮可往返，减少动态效果时不播放列车动画', async ({ page, apiMock }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page, apiMock, {}, 1280, 800);
  await page.goto(route);
  await atScene(page, '重返 2026');
  await expect(page.locator('.crossing')).toHaveCSS('animation-name', 'none');
  await page.mouse.move(620, 390);
  await page.mouse.wheel(0, 156);
  await atScene(page, full().activeDays + ' 天');
  await page.mouse.wheel(0, -156);
  await atScene(page, '重返 2026');
});

test('个人中心未获授权时不展示年报入口', async ({ page, apiMock }) => {
  await setup(page, apiMock, { 'GET /api/menu/visuals': ok({ menus: [{ ...profile, path: '/record/memo' }], cards: {} }) });
  await page.goto('/#/pages/profile/index');
  await expect(button(page, '账号与安全')).toBeVisible();
  await expect(button(page, '年度报告')).toHaveCount(0);
});

test('配乐默认关闭，点击才播放，返回后停止', async ({ page, apiMock }) => {
  await setup(page, apiMock);
  await page.addInitScript(() => {
    window.reportSounds = [];
    const start = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement && !window.reportSounds.includes(this)) window.reportSounds.push(this);
      return start.apply(this, arguments);
    };
  });
  await page.goto(route);
  await atScene(page, '重返 2026');
  expect(await page.evaluate(() => window.reportSounds.length)).toBe(0);
  await button(page, '播放配乐').click();
  await expect(button(page, '关闭配乐')).toBeVisible();
  const sounding = () => page.evaluate(() => window.reportSounds.some(sound => !sound.paused && sound.currentTime > 0));
  await expect.poll(sounding).toBe(true);
  await button(page, '关闭配乐').click();
  await expect.poll(sounding).toBe(false);
  await button(page, '播放配乐').click();
  await expect.poll(sounding).toBe(true);
  await button(page, '返回').click();
  await expect(page).toHaveURL(/#\/pages\/profile\/index$/);
  await expect.poll(sounding).toBe(false);
});

test('个人中心的菜单锁拦截进入，验证成功再进入年度报告', async ({ page, apiMock }) => {
  let reads = 0;
  const verified = [];
  await setup(page, apiMock, {
    ...lockedProfile(verified),
    [endpoint]: () => { reads++; return ok(single()); },
  });
  await page.goto('/#/pages/profile/index');
  await button(page, '年度报告').click();
  const dialog = page.getByRole('dialog', { name: '解锁菜单' });
  await expect(dialog).toBeVisible();
  expect(reads).toBe(0);
  await confirmUnlock(dialog);
  await atScene(page, '重返 2026');
  expect(verified).toEqual(['/profile']);
  expect(reads).toBe(1);
});

test('来源锁按需解锁，过期后关闭海报并移除已解锁的记录', async ({ page, apiMock }) => {
  await page.clock.install();
  const lock = { ...empty(), lockedMenuPath: '/record/think' };
  let verified = '';
  let reads = 0;
  await setup(page, apiMock, {
    'POST /api/auth/secondary-verify': request => {
      verified = request.postDataJSON().menuPath;
      return ok(true);
    },
    [endpoint]: () => {
      reads++;
      return ok(reads === 2 && verified === '/record/think' ? { ...single(), expiresInMillis: 60000 } : lock);
    },
  });
  await page.goto(route);
  await atScene(page, '等一趟列车');
  await button(page, '解锁更多记录').click();
  const dialog = page.getByRole('dialog', { name: '解锁菜单' });
  for (const n of ['5', '6', '7', '8']) await button(dialog, n).click();
  await button(dialog, '确认密码').click();
  await atScene(page, '重返 2026');
  await swipe(page);
  await atScene(page, '1 天');
  await swipe(page);
  await atScene(page, '一笔一划');
  await swipe(page);
  await atScene(page, '拾光');
  await expect(button(page, '换个关键词')).toHaveCount(0);
  await button(page, '生成海报').click();
  await expect(button(page, '保存海报')).toBeEnabled();
  await page.clock.fastForward(60000);
  await atScene(page, '等一趟列车');
  await expect(button(page, '保存海报')).toHaveCount(0);
  await expect(page.getByText('写下了 1 条闪念')).toHaveCount(0);
  expect(reads).toBe(3);
});

for (const [width, height] of [[320, 568], [820, 1180], [1440, 900]]) {
  for (const theme of ['light', 'dark']) {
    test('布局 ' + width + ' ' + theme + ' 加载、长文本、翻页和统计说明', async ({ page, apiMock }) => {
      const data = full();
      data.books.firstTitle = '穿过群山与湖畔的那条小路'.repeat(6);
      data.movies.firstTitle = 'AcrossTheBlueLake'.repeat(6);
      data.time.categories[0].name = '给自己的读书笔记和长篇创作'.repeat(4);
      const pending = gate();
      await setup(page, apiMock, { [endpoint]: async () => { await pending.promise; return ok(data); } }, width, height, theme);
      await page.goto(route);
      const prefix = width + '-' + theme + '-';
      await expect(page.locator('.placeholder-visual')).toBeVisible();
      await capture(page, prefix + 'loading');
      const frame = await page.locator('.placeholder-visual').boundingBox();
      const last = await page.locator('.placeholder-end').boundingBox();
      const y = (await page.locator('.placeholder-start').boundingBox()).y;
      pending.release();
      await atScene(page, '重返 2026');
      await capture(page, prefix + 'cover');
      const art = await page.locator('.scenery').first().boundingBox();
      expect(frame.y).toBe(0);
      expect(art.y).toBe(0);
      expect((await page.locator('.annual-swiper').boundingBox()).height).toBe(height);
      await expect(button(page, '选择年份')).toHaveCount(0);
      await expect.poll(async () => {
        const line = await page.locator('.scene[aria-hidden="false"] .prose .line').last().boundingBox();
        return Math.abs(line.y + line.height / 2 - last.y - last.height / 2);
      }, { message: '封面最后一行与骨架预留位置一致' }).toBeLessThan(1);
      expect(Math.abs(art.height - frame.height)).toBeLessThan(1);
      expect(Math.abs(art.width - frame.width)).toBeLessThan(1);
      await waitForMotion(page);
      const action = await page.locator('.hint').boundingBox();
      expect(Math.abs(action.y - y)).toBeLessThan(1);
      expect(action.y + action.height).toBeLessThanOrEqual(height);
      if (width < height) await expectCloseFooter(page);
      await expect(page.locator('.annual-deck .category-icon-dot')).toHaveCount(0);
      await button(page, '统计说明').click();
      await expect(page.getByText(/按北京时间统计本人可见的/)).toBeVisible();
      await expect(page.getByText(/生活用品、订阅、每日状态/)).toBeVisible();
      await expect(page.getByText('2026-01-01 至 2026-12-27')).toBeVisible();
      await expect(page.getByRole('dialog').locator('.description')).toHaveCount(1);
      await expect(page.getByText(/同一天只计|海报只展示/)).toHaveCount(0);
      await capture(page, prefix + 'info');
      await button(page, '关闭').click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await swipe(page);
      for (const [title, name] of [[data.activeDays + ' 天', 'months'], ['545 小时 4 分', 'time'],
        ['92 个运动日', 'exercise'], ['8 座城市', 'footprints'], ['40 个故事', 'books']]) {
        await atScene(page, title);
        const active = page.locator('.scene[aria-hidden="false"]');
        const sizes = await active.evaluate(el => ({ client: el.clientWidth, content: el.scrollWidth }));
        expect(sizes.content).toBeLessThanOrEqual(sizes.client + 1);
        await waitForMotion(page);
        const foot = await page.locator('.hint').boundingBox();
        expect(foot.y).toEqual(action.y);
        if (name === 'months') {
          // 模拟录屏里出现闪线的场景。渐变末端必须有同色层跨过插画的裁切边缘。
          const covered = await active.evaluate(el => {
            const art = el.querySelector('.art').getBoundingClientRect();
            const edge = el.querySelector('.wash-edge');
            const mask = edge.getBoundingClientRect();
            const sameColor = getComputedStyle(edge).backgroundColor === getComputedStyle(el).backgroundColor;
            return sameColor && (innerWidth > innerHeight
              ? mask.left < art.right && mask.right > art.right && mask.height >= art.height
              : mask.top < art.bottom && mask.bottom > art.bottom && mask.width >= art.width);
          });
          expect(covered).toBe(true);
          if (width < height) await expectCloseFooter(page);
          const months = await active.locator('.months').boundingBox();
          expect(months.y + months.height).toBeLessThanOrEqual(foot.y);
        }
        if (name !== 'exercise' && name !== 'footprints') await capture(page, prefix + name);
        if (name === 'time') {
          const bottom = active.locator('.rank').last();
          await bottom.scrollIntoViewIfNeeded();
          await expect.poll(async () => {
            const box = await bottom.boundingBox();
            return box.y + box.height;
          }).toBeLessThanOrEqual(foot.y);
        }
        if (name !== 'books') await page.keyboard.press('ArrowDown');
      }
      const lastLine = page.getByText(/AcrossTheBlueLake/);
      await lastLine.scrollIntoViewIfNeeded();
      const text = await lastLine.boundingBox();
      expect(text.y + text.height).toBeLessThanOrEqual(action.y + 1);
      await capture(page, prefix + 'books-end');
    });
  }
}
