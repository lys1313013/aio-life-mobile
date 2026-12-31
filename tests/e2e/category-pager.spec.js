const { conversationApi } = require('./fixtures-messages');
const { task, project } = require('./task-fixture');
const { test, expect } = require('./support/test');
const { stableBox, expectSwipeEdges } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');
const ok = data => ({ json: { code: 0, data } });
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
const scenarios = [
  { name: '待办', route: 'tasks/todo', tabs: '.column-tab', rows: '.task-card', secondCount: 1,
    handlers: {
      'GET /api/tasks/projects': ok({ items: [project()], total: 1 }),
      'GET /api/tasks': ok({ items: [task({ id: '21', title: '模拟工作计划' }), task({ id: '22', title: '模拟生活计划', status: 1 })], total: 2 }),
    }, request: 'GET /api/tasks/projects' },
  { name: 'MCP', route: 'mcp/index', tabs: '.group-tab', rows: '.tool-row', secondCount: 1,
    handlers: { 'GET /api/mcp/tools': ok([{ name: 'time_record_queryByDateRange', description: '模拟工具', inputSchema: { type: 'object', properties: {} } }, { name: 'goal_query', description: '模拟目标工具', inputSchema: { type: 'object', properties: {} } }]) }, request: 'GET /api/mcp/tools' },
  { name: '会员平台', route: 'admin/membership-providers', tabs: '.pager-tabs .category-tab', rows: '.provider-item', secondCount: 1,
    handlers: {
      'GET /api/user/info': ok({ id: '1', nickname: '模拟管理员', roles: ['admin'] }),
      'GET /api/system/membership-providers': ok([
        { id: '11', name: '模拟会员平台', code: 'fixture_video', category: 'video', iconKey: null, isEnabled: 1, sortOrder: 0 },
        { id: '12', name: '模拟 AI 平台', code: 'fixture_ai', category: 'AI', iconKey: null, isEnabled: 1, sortOrder: 1 },
      ]),
      'GET /api/membership/provider-icons': ok([]),
    }, request: 'GET /api/system/membership-providers' },
  { name: '消息', route: 'messages/index', tabs: '.filter-tabs [role=tab]', rows: '.conversation', secondCount: 0,
    handlers: {
      ...conversationApi([{ id: '31', type: 1, senderId: '2', receiverId: '1', content: '模拟已读会话', isRead: true, createTime: '2026-10-01 12:00:00' }]),
    }, request: 'GET /api/message/conversations' },
];
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) for (const scenario of scenarios) {
  test(`统一分类分页 ${scenario.name} ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark', reducedMotion: 'reduce' });
    await page.addInitScript(mode => localStorage.setItem('aio-life-mobile.theme.v1', mode), theme);
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'category-pager-fixture'));
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    let pending = gate(), delayed = true, fail = false, reads = 0;
    const handler = scenario.handlers[scenario.request];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      ...scenario.handlers,
      [scenario.request]: async request => { reads++; if (delayed) await pending.promise; if (fail) return { json: { code: 1, message: '模拟加载失败' } }; return typeof handler === 'function' ? handler(request) : handler; },
    });
    await page.goto('/#/pages/' + scenario.route);
    const pager = page.locator('.category-pager'), active = page.locator('.category-pager-active');
    await expect(active.locator('.page-state-placeholder').first()).toBeVisible();
    if (['MCP', '消息'].includes(scenario.name)) expect(await active.locator(scenario.name === 'MCP' ? '.tool-skeleton' : '.conversation-skeleton').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
    await page.screenshot({ path: info.outputPath('loading.png') });
    delayed = false; pending.release();
    await expect(active.locator('.page-state-placeholder')).toHaveCount(0);
    await expect(active.locator(scenario.rows).first()).toBeVisible();
    await expect.poll(() => page.locator('.category-pager-page').evaluateAll(nodes => nodes.every((node, i) => node.inert === (i !== 0)))).toBe(true);
    const firstTab = page.locator(scenario.tabs).first();
    const lens = page.locator('.pager-tabs .category-glass-overlay .category-glass-lens');
    await expect(page.locator('.pager-tabs .category-glass-frame')).toHaveCount(0);
    const start = await stableBox(lens);
    expect(start.height).toBe(spacing.compactRowMin - spacing.detail);
    expect(start.x).toBeCloseTo((await firstTab.boundingBox()).x + spacing.detail, 0);
    await page.screenshot({ path: info.outputPath('categories.png') });
    await firstTab.focus(); await firstTab.press('ArrowRight');
    await expect(page.locator(scenario.tabs).nth(1)).toBeFocused();
    await expect.poll(() => page.locator('.category-pager-page').evaluateAll(nodes => nodes.every((node, i) => node.inert === (i !== 1)))).toBe(true);
    await page.locator(scenario.tabs).nth(1).press('Home');
    await expect(firstTab).toBeFocused();
    await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(start.x, 0);
    const bounds = await pager.boundingBox();
    await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
    expect(bounds.height).toBeGreaterThan(150);
    const x = bounds.x + bounds.width * .8, y = bounds.y + 40;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - bounds.width * .65, y, { steps: 12 });
    const panes = page.locator('.category-pager-page');
    expect((await panes.nth(0).boundingBox()).x).toBeLessThan(bounds.x);
    expect((await panes.nth(1).boundingBox()).x).toBeLessThan(bounds.x + bounds.width);
    const next = await page.locator(scenario.tabs).nth(1).boundingBox();
    const progress = (bounds.x - (await stableBox(panes.first())).x) / bounds.width;
    await expect.poll(async () => (await lens.boundingBox()).x)
      .toBeCloseTo(start.x + (next.x + spacing.detail - start.x) * progress, 0);
    const dragging = await page.screenshot({ path: info.outputPath('dragging.png') });
    if (scenario.name === '会员平台' && width === 390) {
      await expectSwipeEdges(active.locator('.provider-item').first(), dragging, spacing.inline);
    }
    await page.mouse.up();
    await expect(page.locator(scenario.tabs).nth(1)).toHaveAttribute(scenario.name === '消息' ? 'aria-selected' : 'aria-pressed', 'true');
    await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(next.x + spacing.detail, 0);
    await expect(active.locator('.page-state-placeholder')).toHaveCount(0);
    await expect(active.locator(scenario.rows)).toHaveCount(scenario.secondCount);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
    const before = reads;
    if (scenario.name === '会员平台' && width === 390) {
      await page.mouse.move(bounds.x + bounds.width * .15, y);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 12 });
      const reverse = await page.screenshot({ path: info.outputPath('dragging-back.png') });
      await expectSwipeEdges(active.locator('.provider-item').first(), reverse, spacing.inline);
      await page.mouse.up();
      await expect(firstTab).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await page.locator(scenario.tabs).first().click();
    await expect(active.locator(scenario.rows).first()).toBeVisible();
    await page.locator(scenario.tabs).nth(1).click();
    await expect(active.locator(scenario.rows)).toHaveCount(scenario.secondCount);
    expect(reads).toBe(before);
    await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
    const oldHeight = (await active.boundingBox()).height;
    const touch = await page.context().newCDPSession(page);
    try {
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      pending = gate(); delayed = true; fail = true;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 8; step++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + step * 18 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(() => reads).toBeGreaterThan(before);
      await expect(active.locator('.page-state').first()).toHaveAttribute('aria-busy', 'true');
      await expect(active.locator('.page-state-placeholder')).toHaveCount(0);
      expect((await active.boundingBox()).height).toBeCloseTo(oldHeight, 0);
      delayed = false; pending.release();
      await expect(active.getByRole('alert')).toBeVisible();
      fail = false;
      const retry = active.getByRole('button', { name: '重试', exact: true });
      await retry.click();
      await expect(active.getByRole('alert')).toHaveCount(0);
      await expect(active.locator('.page-state').first()).toHaveAttribute('aria-busy', 'false');
    } finally { pending.release(); await touch.detach(); }
    const tabs = page.locator(scenario.tabs);
    const tabBackgrounds = await tabs.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
    if (scenario.name === '待办') {
      await active.getByRole('button', { name: '编辑任务：模拟生活计划', exact: true }).click();
      const title = page.getByRole('textbox', { name: '任务名称', exact: true });
      await title.fill('保留输入草稿');
      await expect(title).toHaveValue('保留输入草稿');
      const editor = page.getByRole('region', { name: '编辑任务' });
      await expect(editor).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(tabs.first()).toBeHidden();
      await editor.getByRole('button', { name: '取消' }).click();
      await expect(editor).toHaveCount(0);
      await expect(active).toContainText('模拟生活计划');
      await page.getByRole('button', { name: '筛选与排序' }).click();
    } else if (scenario.name === 'MCP') await active.locator('.tool-row').click();
    else if (scenario.name === '会员平台') await active.getByRole('button', { name: '编辑平台：模拟 AI 平台' }).click();
    if (scenario.name !== '消息') {
      await expect(page.getByRole('dialog')).toBeVisible();
      for (const [index, background] of tabBackgrounds.entries()) {
        await expect(tabs.nth(index)).toBeDisabled();
        await expect(tabs.nth(index)).toHaveCSS('background-color', background);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('.category-pager-scroll .uni-scroll-view-scrollbar-hidden').evaluateAll(nodes => nodes.every(node => getComputedStyle(node).scrollbarWidth === 'none'))).toBe(true);
    await page.screenshot({ path: info.outputPath('loaded.png') });
    expect(errors).toEqual([]);
  });
}
