const { test, expect } = require('./support/test');

const ok = data => ({ json: { code: 0, message: null, data } });
const tool = (name, description, properties = {}, required = []) => ({
  name, description, inputSchema: { type: 'object', properties, required },
});

// 不声明 /mcp/tools/call，任何复制操作误触执行都应使测试失败。
async function openTools(page, apiMock) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'mcp-prompt-fixture');
    // 并行用例各自记录剪贴板写入，不读取或覆盖系统剪贴板。
    window.promptCopies = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.promptCopies.push(text); } },
    });
  });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/mcp/tools': ok([
      tool('api_search', '模拟接口说明'),
      tool('task_save', '模拟添加任务', { title: { type: 'string' } }, ['title']),
      tool('dashboard_pending_reminders', '模拟未完成提醒'),
      tool('fixture_tool', '模拟其他工具'),
    ]),
  });
  await page.goto('/#/pages/mcp/index');
  const list = page.locator('.mcp-page-active');
  await expect(list.getByText('今日提醒', { exact: true })).toBeVisible();
  return list;
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const copies = page => page.evaluate(() => window.promptCopies);

for (const onlyTools of [false, true]) {
  test(`我页默认提供 AI 接入和密钥管理，${onlyTools ? '仅配置连接器菜单' : '未配置任何菜单'}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'profile-mcp-fixture'));
    const menus = onlyTools
      ? [{ menuId: '2301', path: '/mcp/tools', title: '连接器（MCP）', icon: 'carbon:cube', iconColor: '#447788' }]
      : [];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/message/unread-count': ok({ count: 0 }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus, cards: {}, bindingRequiredPaths: [] }),
      'GET /api/mcp/tools': ok([tool('task_list', '模拟待办')]),
      'GET /api/api-key/list': ok([]),
    });
    await page.goto('/#/pages/profile/index');
    const accountGroup = page.locator('.profile-menu').filter({ has: button(page, '账号与安全') });
    await expect(accountGroup.locator('.menu-label')).toHaveText(['账号与安全', 'AI 接入']);
    await button(accountGroup, 'AI 接入').click();
    await expect(page).toHaveURL(/\/pages\/mcp\/index$/);
    await expect(page.locator('.mcp-page-active').getByText('待办清单', { exact: true })).toBeVisible();
    await button(page, '连接配置').click();
    await button(page.getByRole('dialog', { name: '连接配置' }), '管理 API Key').click();
    await expect(button(page, '创建 API Key')).toBeEnabled();
    await button(page, '返回').click();
    await expect(page).toHaveURL(/\/pages\/mcp\/index$/);
    await button(page, '返回').click();
    await expect(page).toHaveURL(/\/pages\/profile\/index$/);
    await button(page, '账号与安全').click();
    await expect(page.locator('.account-entry .entry-label')).toHaveText(['账号绑定', /密码$/, '菜单锁', 'API Key 管理', '注销账号']);
    await button(page, 'API Key 管理').click();
    await expect(page).toHaveURL(/\/pages\/mcp\/api-keys$/);
    await expect(button(page, '创建 API Key')).toBeEnabled();
    await button(page, '返回').click();
    await expect(page).toHaveURL(/\/pages\/profile-settings\/account-security$/);
  });
}

test('MCP 连接弹窗只复制当前选中的内容，接入示例只用密钥占位符', async ({ page, apiMock, baseURL }) => {
  await openTools(page, apiMock);
  await button(page, '复制接入提示词').click();
  await expect(button(page, '接入提示词已复制')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, '连接配置').click();
  const guide = page.getByRole('dialog', { name: '连接配置' });
  const copySelection = async (label, action) => {
    const tab = guide.getByRole('tab', { name: label, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(guide.getByRole('button', { name: /^复制/ })).toHaveCount(1);
    await button(guide, action).click();
    await expect(button(guide, '已复制')).toBeVisible();
    const lastCopy = (await copies(page)).at(-1);
    await expect(guide.getByRole('tabpanel', { name: label })).toHaveText(lastCopy);
  };
  await expect(guide.getByRole('tab', { name: '服务地址' })).toHaveAttribute('aria-selected', 'true');
  await copySelection('服务地址', '复制地址');
  await copySelection('接入提示词', '复制提示词');
  await copySelection('JSON 配置', '复制 JSON');
  const [prompt, address, guidePrompt, config] = await copies(page);
  expect(address).toBe(new URL('/api/mcp', baseURL).href);
  expect(prompt).toBe([
    '请帮我在当前客户端接入 AIO Life，MCP 服务名为 aio-life，使用 Streamable HTTP。',
    '服务地址：' + address,
    '请求头：Authorization: Bearer <your-api-key>',
    '配置后列出可用工具以验证连接。',
  ].join('\n'));
  expect(guidePrompt).toBe(prompt);
  expect(prompt).not.toContain('mcp-prompt-fixture');
  expect(JSON.parse(config).mcpServers['aio-life']).toEqual({
    type: 'streamable-http', url: address, headers: { Authorization: 'Bearer <your-api-key>' },
  });
  await expect(button(guide, '管理 API Key')).toBeVisible();
});

test('MCP 列表直接复制示例，详情复制写入提示词时排除表单草稿', async ({ page, apiMock }) => {
  const list = await openTools(page, apiMock);
  await button(list, '复制提示词：今日提醒').click();
  await expect(button(list, '提示词已复制：今日提醒')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [read] = await copies(page);
  expect(read).toContain('dashboard_pending_reminders');
  expect(read).toContain('列出今天未完成的提醒事项。');

  await button(list, '输入参数并调用 task_save').click();
  const dialog = page.getByRole('dialog', { name: 'task_save' });
  const input = dialog.locator('[aria-label="title"] input');
  await input.fill('仅留在表单的模拟内容');
  await button(dialog, '复制提示词').click();
  await expect(button(dialog, '提示词已复制')).toBeVisible();
  const [, write] = await copies(page);
  expect(write).toContain('task_save');
  expect(write).toContain('等我确认后再提交');
  expect(write).not.toContain('仅留在表单的模拟内容');
  await expect(input).toHaveValue('仅留在表单的模拟内容');
  await expect(dialog.getByText(write, { exact: true })).toBeVisible();
});

test('MCP 按示例或英文名搜索，未知工具只复制用途说明请求', async ({ page, apiMock }) => {
  const list = await openTools(page, apiMock);
  await button(page, '展开搜索').click();
  const search = page.getByRole('searchbox', { name: '搜索工具', exact: true });
  await search.fill('提醒事项');
  await expect(button(list, '复制提示词：今日提醒')).toBeVisible();
  await expect(list.locator('.tool-row')).toHaveCount(1);
  await search.fill('API_SEARCH');
  await expect(list.getByText('搜索接口', { exact: true })).toBeVisible();
  await search.fill('fixture_tool');
  await button(list, '复制提示词：fixture_tool').click();
  await expect.poll(() => copies(page)).toEqual([expect.stringMatching(/fixture_tool.*无需执行/)]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
