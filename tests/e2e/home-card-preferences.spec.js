const { expectPhoneConfirmation } = require('./support/confirmation');
const { waitForMotion } = require('./support/motion');
const { expectPageAlignment } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { homeCardFixture } = require('./home-card-fixture');
const fs = require('node:fs/promises');
const path = require('node:path');
async function setup(page) {
  const state = { items: homeCardFixture(), calls: [], fail: false };
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({type:'string',data:'home-card-fixture'})));
  const respond = async route => {
    const method = route.request().method(), url = new URL(route.request().url());
    if (method !== 'GET') {
      state.calls.push({ method, path: url.pathname, body: route.request().postData() ? route.request().postDataJSON() : null });
      if (state.fail) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
      if (method === 'DELETE') state.items = homeCardFixture();
      else if (url.pathname.endsWith('/order')) {
        const { group, keys } = route.request().postDataJSON();
        state.items = state.items.map(item => item.group === group ? { ...item, sortOrder: keys.indexOf(item.cardKey) } : item).sort((a,b) => a.group.localeCompare(b.group) || a.sortOrder-b.sortOrder);
      } else {
        const key = decodeURIComponent(url.pathname.split('/').at(-1));
        state.items = state.items.map(item => item.cardKey === key ? { ...item, isEnabled: route.request().postDataJSON().isEnabled } : item);
      }
    }
    return route.fulfill({ json: { code: 0, data: state.items } });
  };
  await page.route('**/api/user/info', route => route.fulfill({ json: { code: 0, data: { id: 'fixture-home-card-user', nickname: '测试用户' } } }));
  // GitHub 主页入口新增绑定读取；该用例仅验证卡片启停，所有读取保持模拟。
  await page.route('**/api/userbinds/list', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/auth/secondary-lock/menus', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/menu/visuals?*', route => route.fulfill({ json: { code: 0, data: { menus: [], cards: {} } } }));
  await page.route('**/api/home/cards', respond);
  await page.route('**/api/home/cards/*', respond);
  await page.goto('/#/pages/home-settings/index');
  await expect(page.locator('.preference-row')).toHaveCount(16);
  await waitForMotion(page);
  return state;
}
async function touchDrag(page, from, to) {
  await from.scrollIntoViewIfNeeded();
  const a = await from.boundingBox(), b = await to.boundingBox();
  await waitForMotion(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints:1 });
  await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:a.x+a.width/2,y:a.y+a.height/2}]});
  await expect(page.locator('.row-dragging')).toHaveCount(1);
  const heights = await page.locator('.preference-row').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height));
  for (let i=1;i<=8;i++) await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:a.x+a.width/2,y:a.y+a.height/2+(b.y-a.y)*i/8}]});
  expect(await page.locator('.preference-row').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height))).toEqual(heights);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
}
async function expectCompactRows(page) {
  await expect(page.locator('.row-dragging,.insert-before,.insert-after')).toHaveCount(0);
  for (const group of await page.locator('.preference-group').all()) {
    await expect.poll(() => group.locator('.preference-row').evaluateAll(rows => rows.every((row, index) => {
      const rect = row.getBoundingClientRect();
      return getComputedStyle(row).transform === 'none' && (index === 0 || Math.abs(rect.top - rows[index - 1].getBoundingClientRect().bottom) < 1);
    }))).toBe(true);
  }
}
test('开关即时保存、失败回退、拖动排序和刷新恢复', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const state = await setup(page);
  const first = page.locator('.preference-row').first();
  const toggle = first.getByRole('switch');
  const toggleBox = await toggle.boundingBox();
  await page.mouse.move(toggleBox.x + toggleBox.width / 2, toggleBox.y + toggleBox.height / 2);
  await page.mouse.down();
  try {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(toggle).toHaveCSS('opacity', '1');
    await expect(toggle).not.toHaveClass(/button-hover|[\w-]+-pressed/);
  } finally { await page.mouse.up(); }
  await expect.poll(() => state.items[0].isEnabled).toBe(0);
  await expect(toggle).toHaveAttribute('aria-readonly', 'false');
  state.fail = true;
  await first.getByRole('switch').click();
  await expect(page.getByText('模拟保存失败', { exact: true })).toBeVisible();
  await expect(first.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  expect(state.items[0].isEnabled).toBe(0);
  state.fail = false;
  await touchDrag(page, first.locator('.drag-handle'), page.locator('.preference-row').nth(2).locator('.drag-handle'));
  await expect.poll(() => state.calls.filter(call => call.path.endsWith('/order')).length).toBe(1);
  expect(state.calls.at(-1).body).toEqual({group:'overview',keys:['overview.github','overview.exercise','overview.leetcode','overview.shanbay','overview.read']});
  await page.reload();
  await expect(page.locator('.card-name').first()).toHaveText('GitHub');
  await page.getByRole('button', { name: '恢复默认', exact:true }).click();
  const dialog = page.getByRole('dialog', { name: '恢复默认', exact: true });
  await expectPhoneConfirmation(dialog);
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.locator('.card-name').first()).toHaveText('每日一题');
  expect(state.items.every(item=>item.isEnabled)).toBe(true);

});
test('卡片开关按行即时切换，跨行并发且失败只回退当前行', async ({ page, apiMock }) => {
  const items = homeCardFixture();
  const [firstItem, secondItem] = items;
  const attempts = [];
  let releaseFirst, releaseSecond;
  const firstResponse = new Promise(resolve => { releaseFirst = resolve; });
  const secondResponse = new Promise(resolve => { releaseSecond = resolve; });
  const ok = data => ({ json: { code: 0, message: null, data } });
  const changed = (item, isEnabled) => items.map(row => row === item ? { ...row, isEnabled } : row);
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'home-card-fixture' })));
  apiMock({
    'GET /api/user/info': ok({ id: '6', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/userbinds/list': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/home/cards': ok(items),
    ['PUT /api/home/cards/' + firstItem.cardKey]: async request => {
      attempts.push(firstItem.cardKey);
      expect(request.postDataJSON()).toEqual({ isEnabled: 0 });
      await firstResponse;
      return { json: { code: 1, message: '第一张卡片保存失败', data: null } };
    },
    ['PUT /api/home/cards/' + secondItem.cardKey]: async request => {
      attempts.push(secondItem.cardKey);
      expect(request.postDataJSON()).toEqual({ isEnabled: 0 });
      await secondResponse;
      return ok(changed(secondItem, 0));
    },
  });
  try {
    await page.goto('/#/pages/home-settings/index');
    const first = page.getByRole('switch', { name: '显示' + firstItem.title, exact: true });
    const second = page.getByRole('switch', { name: '显示' + secondItem.title, exact: true });
    await first.click();
    await expect(first).toHaveAttribute('aria-checked', 'false');
    await expect(first).toHaveAttribute('aria-readonly', 'true');
    await expect(first).toHaveAttribute('aria-busy', 'false');
    await expect(first).toHaveCSS('opacity', '1');
    const reset = page.getByRole('button', { name: '恢复默认', exact: true });
    await expect(reset).toHaveAttribute('aria-disabled', 'true');
    await expect(reset).toHaveCSS('opacity', '1');
    await first.press('Enter');
    await second.click();
    await expect(second).toHaveAttribute('aria-checked', 'false');
    await expect.poll(() => attempts).toEqual([firstItem.cardKey, secondItem.cardKey]);
    releaseSecond();
    await expect(second).toHaveAttribute('aria-readonly', 'false');
    await expect(first).toHaveAttribute('aria-checked', 'false');
    releaseFirst();
    await expect(page.getByText('第一张卡片保存失败', { exact: true })).toBeVisible();
    await expect(first).toHaveAttribute('aria-checked', 'true');
    await expect(second).toHaveAttribute('aria-checked', 'false');
    await expect(reset).toBeEnabled();
    expect(attempts).toEqual([firstItem.cardKey, secondItem.cardKey]);
  } finally {
    releaseFirst();
    releaseSecond();
  }
});
for (const width of [390,820,1440]) for (const dark of [false,true]) {
  test(`布局 ${width} ${dark?'dark':'light'}`, async ({page}) => {
    await page.setViewportSize({width,height:960});
    await page.addInitScript(dark => localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({type:'string',data:dark?'dark':'light'})),dark);
    const state = await setup(page);
    const first = page.locator('[data-card-key="section.time"]');
    const third = page.locator('[data-card-key="section.watched"]');
    await expectPageAlignment(page, first, page.getByRole('button', { name: '恢复默认', exact: true }));
    await touchDrag(page, first.locator('.drag-handle'), third.locator('.drag-handle'));
    await expect.poll(() => state.calls.filter(call => call.path.endsWith('/order')).length).toBe(1);
    await expect(page.locator('.preference-group').nth(1).locator('.card-name').first()).toHaveText('快捷导航');
    await expectCompactRows(page);
    await expect(page.getByRole('switch').first()).toBeEnabled();
    await touchDrag(page, first.locator('.drag-handle'), page.locator('[data-card-key="section.links"] .drag-handle'));
    await expect.poll(() => state.calls.filter(call => call.path.endsWith('/order')).length).toBe(2);
    await expect(page.locator('.preference-group').nth(1).locator('.card-name').first()).toHaveText('时迹');
    await expectCompactRows(page);
    await expect(page.getByRole('switch').first()).toBeEnabled();
    state.fail = true;
    await touchDrag(page, first.locator('.drag-handle'), third.locator('.drag-handle'));
    await expect(page.getByText('模拟保存失败', { exact: true })).toBeVisible();
    await expect(page.locator('.preference-group').nth(1).locator('.card-name').first()).toHaveText('时迹');
    await expectCompactRows(page);
    const output = path.resolve('artifacts/home-card-preferences'); await fs.mkdir(output,{recursive:true});
    await page.screenshot({path:path.join(output,`mobile-${width}-${dark?'dark':'light'}.png`),fullPage:true});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('.drag-handle').first()).toBeVisible();
  });
}

test('全部关闭不请求业务，GitHub 详情可独立于概览启用', async ({page}) => {
  const state = await setup(page);
  const calls = [];
  page.on('request', req => { const url=new URL(req.url()); if(url.pathname.startsWith('/api/')) calls.push(url.pathname); });
  await page.route('**/api/dashboard/tasks', route=>route.fulfill({json:{code:0,data:[{type:'GITHUB',title:'GitHub',icon:'mdi:github'}]}}));
  for(const suffix of ['', '?*']) await page.route('**/api/github/recent-commits'+suffix, route=>route.fulfill({json:{code:0,data:[{id:'test',repo:'fixture',message:'模拟提交',date:'2026-10-04T10:00:00'}]}}));
  state.items=state.items.map(item=>({...item,isEnabled: 0}));
  await page.goto('/#/pages/home/index');
  await expect(page.locator('.dashboard-content')).toBeVisible();
  await page.waitForTimeout(200);
  expect(calls.filter(path=>path.startsWith('/api/dashboard/card/')||path==='/api/github/recent-commits'||path==='/api/thought/dashboard')).toEqual([]);
  await expect(page.locator('.section-cell,.business-cell,.overview-cell')).toHaveCount(0);
  state.items=state.items.map(item=>({...item,isEnabled:item.cardKey==='section.github' ? 1 : 0}));
  await page.reload();
  await expect(page.getByText('模拟提交',{exact:true})).toBeVisible();
  await expect(page.locator('.overview-cell')).toHaveCount(0);
  expect(calls.filter(path=>path.startsWith('/api/dashboard/card/'))).toEqual([]);
});
