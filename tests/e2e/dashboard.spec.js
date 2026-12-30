const { task: mockTask } = require('./task-fixture');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { dashboardFixture } = require('./fixtures.js');
async function setup(page, override) {
  await page.route(`${test.info().project.use.baseURL}/api/**`, async route => {
    const path = new URL(route.request().url()).pathname;
    if (override && await override(route, path)) return;
    let data = dashboardFixture(path);
    if (path === '/api/auth/login') data = { accessToken: 'dashboard-fixture' };
    if (path === '/api/user/info') data = { id: '1', nickname: '测试用户' };
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('test');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
}
async function swipeCardUp(page, selector) {
  const card = page.locator(selector);
  // 首屏分区并行加载时卡片还会移动。分页中的局部等待不影响手势。
  await expect(card).toBeVisible();
  await expect(page.locator('.dashboard-section').getByRole('status', { name: /^正在加载(?!更多)/ })).toHaveCount(0);
  await card.evaluate(el => el.scrollIntoView({block:'center'}));
  const scroller = card.locator('.uni-scroll-view[style]').first();
  const box = await stableBox(scroller);
  const before = await scroller.evaluate(el => el.scrollTop);
  const bottom = await scroller.evaluate(el => el.scrollHeight - el.clientHeight);
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    // Linux headless 下 synthesizeScrollGesture(touch) 不可靠；使用真实触摸序列，
    // 同时覆盖 scrolltolower 和内容不足一屏时的 touchend 分页分支。
    const x = box.x + box.width / 2, y = box.y + box.height - 20;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (box.height - 40) * step / 8 }] });
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (bottom > before + 1) {
      await expect.poll(() => scroller.evaluate(el => el.scrollTop), { message: '卡片触摸手势应实际滚动内部列表' }).toBeGreaterThan(before);
    }
  } finally {
    await client.detach();
  }
}
test('统计卡和内容卡独立失败、重试恢复，隐藏闪念不暴露原文', { tag: '@core' }, async ({ page }) => {
  let cards = 0, thoughts = 0;
  await setup(page, async (route, path) => {
    if ((path === '/api/dashboard/card/GITHUB' && ++cards === 1) || (path === '/api/thought/dashboard' && ++thoughts === 1)) {
      await route.fulfill({ json: { code: 1, message: '模拟分区加载失败' } }); return true;
    }
  });
  await expect(page.getByRole('img', { name: /^今日已记录 1h\s*30m$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试GitHub', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '重试GitHub', exact: true }).click();
  await expect(page.getByRole('button', { name: '刷新GitHub', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '重试闪念' }).click();
  await expect(page.getByText('记录想法，让行动更清晰。')).toBeVisible();
  await expect(page.getByText('内容已隐藏')).toBeVisible();
  await expect(page.getByText('PRIVATE HIDDEN CONTENT')).toHaveCount(0);
  expect(cards).toBe(2); expect(thoughts).toBe(2);
});
test('首页并行接口的 401 清理登录态，只跳转一次', { tag: '@core' }, async ({ page }) => {
  const rejected = page.waitForResponse(response => response.status() === 401
    && ['/api/dashboard/card/GITHUB', '/api/thought/dashboard'].includes(new URL(response.url()).pathname));
  await setup(page, async (route, path) => {
    if (path === '/api/dashboard/card/GITHUB' || path === '/api/thought/dashboard') {
      await route.fulfill({ status: 401, body: '未授权' }); return true;
    }
  });
  await rejected;
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('欢迎回来', { exact: true })).toBeVisible();
});
test('空账号不伪造统计和记录，不请求未绑定 GitHub，手机可滚动到页面底部', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let github = 0;
  await setup(page, async (route, path) => {
    if (path === '/api/github/recent-commits') github++;
    const empty = { '/api/dashboard/tasks': [], '/api/quick-nav/my': [], '/api/thought/dashboard': [], '/api/tasks/watched': [], '/api/exerciseRecord/dashboardSummary': { days: [] }, '/api/timeRecord/query': [] };
    if (path in empty) { await route.fulfill({ json: { code: 0, data: empty[path] } }); return true; }
  });
  await expect(page.locator('.time-date-active').getByText('暂无记录', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '添加常用功能', exact: true })).toBeVisible();
  await expect(page.locator('.quick-link')).toHaveCount(0);
  await page.getByText('闪念', { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByText('暂无固定的闪念')).toBeVisible();
  await expect(page.getByText('最近提交', { exact: true })).toHaveCount(0);
  await expect(page.getByText('运动', { exact: true })).toHaveCount(0);
  expect(github).toBe(0);
});
test('运动分页失败保留已有记录，重试使用同一游标', { tag: '@core' }, async ({ page }) => {
  let next = 0;
  await setup(page, async (route, path) => {
    if (path !== '/api/exerciseRecord/dashboardSummary') return false;
    const cursor = new URL(route.request().url()).searchParams.get('lastDate');
    if (cursor) {
      expect(cursor).toBe('2026-09-28');
      if (++next === 1) { await route.fulfill({ json: { code: 1, message: '模拟运动分页失败' } }); return true; }
      await route.fulfill({ json: { code: 0, data: { days: [{ date: '2026-09-27', items: [{ exerciseTypeId: '2', typeLabel: '骑行', count: 15 }] }], hasMore: false } } }); return true;
    }
    await route.fulfill({ json: { code: 0, data: { ...dashboardFixture(path), hasMore: true, lastDate: '2026-09-28' } } }); return true;
  });
  await swipeCardUp(page, '.exercise-scroll');
  await expect(page.locator('.exercise-main').filter({ hasText: /^跑步\s*5$/ })).toBeAttached();
  await page.getByRole('button', { name: '加载失败，重试更多运动' }).click();
  await expect(page.locator('.exercise-main').filter({ hasText: /^骑行\s*15$/ })).toBeAttached();
  expect(next).toBe(2);
});

test('首页关注待办失败可重试，完成保留到刷新且可取消完成',async({page})=>{
  let fail=true,reads=0;const writes=[];const detail=mockTask({title:'模拟关注待办',isStarred:1,status:1});
  await page.route(new URL('/api/**',test.info().project.use.baseURL).href,async route=>{
    const path=new URL(route.request().url()).pathname;let data=dashboardFixture(path);
    if(path==='/api/auth/login')data={accessToken:'dashboard-action-fixture'};
    if(path==='/api/user/info')data={id:'fixture-user',nickname:'模拟首页'};
    if(path==='/api/tasks/watched'){reads++;data=detail.status===2?[]:[detail]}
    if(path==='/api/tasks/'+detail.id+'/state'&&route.request().method()==='PUT'){
      const payload=route.request().postDataJSON();writes.push(payload);
      if(fail)return route.fulfill({json:{code:1,message:'模拟更新失败'}});
      detail.status=payload.status;detail.version++;data=detail;
    }
    return route.fulfill({json:{code:0,data:data??[]}});
  });
  await page.goto('/');await page.locator('[aria-label="账号"] input').fill('fixture');await page.locator('[aria-label="密码"] input').fill('fixture-password');await page.getByRole('button',{name:'登录',exact:true}).click();
  await page.getByRole('button',{name:'完成待办',exact:true}).click();await expect(page.getByRole('button',{name:'重试待办：模拟更新失败',exact:true})).toBeVisible();
  fail=false;await page.getByRole('button',{name:'重试待办：模拟更新失败',exact:true}).click();await page.getByRole('button',{name:'完成待办',exact:true}).click();
  await expect(page.getByRole('button',{name:'标记未完成',exact:true})).toBeVisible();
  await expect(page.locator('.task-check')).toHaveAttribute('aria-disabled','false');
  expect(reads).toBe(2);
  await expect(page.locator('.task-copy .completed')).toHaveText(detail.title);
  await expect.poll(()=>writes.at(-1)).toEqual({version:1,status:2});
  await page.getByRole('button',{name:'标记未完成',exact:true}).click();
  await expect(page.getByRole('button',{name:'完成待办',exact:true})).toBeVisible();
  await expect.poll(()=>writes.at(-1)).toEqual({version:2,status:1});
  await expect(page.locator('.task-check')).toHaveAttribute('aria-disabled','false');
  expect(reads).toBe(2);
  const home=page.url();
  await page.getByRole('button',{name:'编辑待办 模拟关注待办',exact:true}).click();
  const editor=page.getByRole('dialog',{name:'编辑待办',exact:true});
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('textbox',{name:'内容',exact:true})).toHaveValue(detail.title);
  await expect(page).toHaveURL(home);
  await editor.getByRole('button',{name:'取消',exact:true}).click();
  await page.getByRole('button',{name:'完成待办',exact:true}).click();
  await expect(page.getByRole('button',{name:'标记未完成',exact:true})).toBeVisible();
  await expect(page.locator('.task-check')).toHaveAttribute('aria-disabled','false');
  expect(reads).toBe(2);
  await page.getByRole('button',{name:'刷新待办',exact:true}).click();
  await expect(page.getByRole('button',{name:'编辑待办 模拟关注待办',exact:true})).toHaveCount(0);
  expect(reads).toBe(3);
});

for (const width of [390, 768, 1440]) {
  test(`运动卡片在 ${width}px 内上滑分页，加载不撑高卡片、无重复请求`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    let next = 0, finish;
    const initial = Array.from({ length: 7 }, (_, i) => ({ date: `2026-09-${30-i}`, items: [{ exerciseTypeId: '1', typeLabel: '俯卧撑', count: 82, deltaCount: 57, color: '#3b82f6', trend: [30, 40, 25, 70, 82].map((count, j) => ({date: `2026-09-${20+j}`, count})) }] }));
    await setup(page, async (route, path) => {
      if (path !== '/api/exerciseRecord/dashboardSummary') return false;
      const cursor = new URL(route.request().url()).searchParams.get('lastDate');
      if (!cursor) { await route.fulfill({json:{code:0,data:{days:initial,hasMore:true,lastDate:'2026-09-24'}}}); return true; }
      expect(cursor).toBe('2026-09-24'); next++;
      await new Promise(resolve => { finish = resolve; });
      await route.fulfill({json:{code:0,data:{days:[{date:'2026-09-23',items:[{exerciseTypeId:'2',typeLabel:'深蹲',count:50,deltaCount:-10}]}],hasMore:false}}}); return true;
    });
    const scroll = page.locator('.exercise-scroll');
    await expect(scroll).toBeVisible();
    await expect(scroll.locator('.uni-scroll-view[style]').first()).toHaveCSS('scrollbar-width', 'none');
    await scroll.evaluate(el => el.scrollIntoView({block:'center'}));
    const section = page.locator('.dashboard-section').filter({has:scroll});
    const before = await stableBox(section);
    await expect(page.getByRole('button',{name:'加载更多运动',exact:true})).toHaveCount(0);
    const row = scroll.locator('.exercise-item').first();
    const bounds = await row.evaluate(el => ['.exercise-date','.exercise-main','.exercise-delta','.trend'].map(selector => {const r=el.querySelector(selector).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};}));
    for(let i=1;i<bounds.length;i++){expect(bounds[i].left).toBeGreaterThanOrEqual(bounds[i-1].right);expect(Math.min(bounds[0].bottom,bounds[i].bottom)-Math.max(bounds[0].top,bounds[i].top)).toBeGreaterThan(0);}
    await swipeCardUp(page, '.exercise-scroll');
    await expect.poll(()=>next).toBe(1);
    await expect(page.getByRole('status',{name:'正在加载更多运动'})).toBeAttached();
    await swipeCardUp(page, '.exercise-scroll');
    expect(next).toBe(1);
    finish();
    await expect(scroll.locator('.exercise-name').filter({hasText:'深蹲'})).toBeAttached();
    const after = await stableBox(section);
    expect(after.height).toBe(before.height);
    expect(Math.abs(after.y-before.y)).toBeLessThan(2);
    await swipeCardUp(page, '.exercise-scroll');
    expect(next).toBe(1);
  });
}

test('最近提交在卡片内部上滑加载下一页', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  const pages=[];
  await setup(page, async (route,path)=>{
    if(path!=='/api/github/recent-commits')return false;
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('pageSize')).toBe('10'); expect(params.has('perPage')).toBe(false);
    const current=Number(params.get('page'));pages.push(current);
    await route.fulfill({json:{code:0,data:Array.from({length:current===1?10:1},(_,i)=>({id:`${current}-${i}`,repo:'fixture-repo',message:`模拟提交 ${current}-${i}`,date:'2026-09-30T12:00:00'}))}});return true;
  });
  await expect(page.locator('.commits-scroll')).toBeAttached();
  for(let i=0;i<4&&pages.length===1;i++)await swipeCardUp(page,'.commits-scroll');
  await expect(page.getByText('模拟提交 2-0',{exact:true})).toBeAttached();
  expect(pages).toEqual([1,2]);
  await expect(page.getByRole('button',{name:'加载更多提交',exact:true})).toHaveCount(0);
});

for (const [width, theme] of [[390, 'dark'], [320, 'light']]) {
  test(`运动折线长按显示日期和次数，松手或取消收起且不触发整卡排序 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    const { homeCardFixture } = require('./home-card-fixture');
    const cards = homeCardFixture().map(card => ({ ...card, isEnabled: Number(['section.exercise', 'section.thoughts'].includes(card.cardKey)) }));
    // 窄屏让运动排在第一张，另在短视口滚到顶部，覆盖提示框下置。
    if (width === 320) {
      cards.find(card => card.cardKey === 'section.exercise').sortOrder = 0;
      cards.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    const ok = data => ({ json: { code: 0, message: null, data } });
    const trend = [60, 103, 25, 25, 17].map((count, index) => ({ count, date: '2026-12-' + (21 + index) }));
    const days = [
      { date: '2026-12-25', items: [{ exerciseTypeId: '1', typeLabel: '散步', count: 17, deltaCount: -8, color: '#80bd13', trend }] },
      { date: '2026-12-24', items: [{ exerciseTypeId: '2', typeLabel: '俯卧撑', count: 32, trend: [{ date: '2026-12-24', count: 32 }] }] },
    ];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '测试用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/all': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/message/unread-count': ok({ count: 0 }),
      'GET /api/home/cards': ok(cards),
      'GET /api/dashboard/tasks': ok([]),
      'GET /api/thought/dashboard': ok([{ id: '1', content: '模拟闪念', createTime: '2026-12-25 12:00:00' }]),
      'GET /api/exerciseRecord/dashboardSummary': ok({ hasMore: false, days }),
    });
    await page.setViewportSize({ width, height: 740 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'exercise-trend-fixture'));
    await page.goto('/#/pages/home/index');
    await expect(page.getByText('模拟闪念')).toBeVisible();
    const touch = await page.context().newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const tip = page.getByRole('tooltip');
    const cases = days.map(day => ({ item: day.items[0], nearTop: false }));
    if (width === 320) cases.push({ item: days[0].items[0], nearTop: true });
    for (const { item, nearTop } of cases) {
      const chart = page.getByRole('img', { name: new RegExp(item.typeLabel + '最近') });
      await expect(chart).toBeVisible();
      if (nearTop) {
        await page.setViewportSize({ width, height: 320 });
        await chart.evaluate(el => el.scrollIntoView({ block: 'start' }));
      }
      const box = await stableBox(chart);
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await expect(tip).toBeVisible();
      await expect(tip.locator('.trend-date')).toHaveText(item.trend.map(p => p.date.slice(5)));
      await expect(tip.locator('.trend-count')).toHaveText(item.trend.map(p => String(p.count)));
      await expect(page.locator('.home-sort-lifted')).toHaveCount(0);
      const rect = await stableBox(tip);
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.y + rect.height).toBeLessThanOrEqual(page.viewportSize().height);
      if (nearTop) expect(rect.y).toBeGreaterThanOrEqual(box.y + box.height);
      else expect(rect.y + rect.height).toBeLessThanOrEqual(box.y);
      expect(await stableBox(chart)).toEqual(box);
      await page.screenshot({ path: info.outputPath('trend-' + item.exerciseTypeId + (nearTop ? '-top' : '') + '.png') });
      await touch.send('Input.dispatchTouchEvent', { type: item.trend.length === 1 ? 'touchCancel' : 'touchEnd', touchPoints: [] });
      await expect(tip).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await touch.detach();
  });
}
