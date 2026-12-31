const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { dismissModal } = require('./modal');
const { picker } = require('./qa-domains-ui');
const { chooseCategory } = require('./support/category-field');
const { setup, id } = require('./qa-records-fixtures');
const entries = [{ menuId: 'member', path: '/membership', title: '订阅' }];
const providers = [{ id: '9007199254740993', name: '腾讯视频', code: 'tencent_video', category: 'video', iconKey: 'tencent_video', sortOrder: 0, isEnabled: 1 }, { id: '9007199254740994', name: '网易云音乐', code: 'netease_music', category: 'music', iconKey: 'netease_music', sortOrder: 1, isEnabled: 1 }, { id: '9007199254740995', name: 'Claude', code: 'claude', category: 'AI', iconKey: 'claude', sortOrder: 2, isEnabled: 1 }, { id: '195034', name: 'OpenCode Go', code: 'opencode_go', category: 'AI', iconKey: 'opencode_go', sortOrder: 3, isEnabled: 1 }];
const toolOptions = [
  ['195049', 'typora', 'Typora'], ['195050', 'dida365', '滴答清单'],
  ['195051', 'obsidian', 'Obsidian'], ['195052', 'notion', 'Notion'],
].map(([id, code, name], index) => ({ id, name, code, category: 'tool', iconKey: code, sortOrder: 186 + index, isEnabled: 1 }));
const aiOptions = [
  ['chatgpt', 'ChatGPT'], ['claude', 'Claude'], ['gemini', 'Gemini / Google AI'],
  ['grok', 'Grok'], ['poe', 'Poe'], ['kimi', 'Kimi'], ['cursor', 'Cursor'],
  ['github_copilot', 'GitHub Copilot'], ['glm_coding_plan', '智谱 GLM Coding Plan'],
  ['midjourney', 'Midjourney'], ['jimeng', '即梦 AI'], ['suno', 'Suno'],
  ['aliyun_bailian', '阿里云百炼'], ['volcengine_ark', '火山引擎·火山方舟'], ['opencode_go', 'OpenCode Go'],
].map(([code, name], index) => ({ id: '800' + index, name, code, category: 'AI', iconKey: code, sortOrder: index, isEnabled: 1 }));
async function customProvider(page, choice, options, screenshot) {
  await page.getByRole('button', { name: '选择会员平台', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '选择会员平台', exact: true });
  await expect(dialog.locator('.provider-option-name')).toHaveText(options);
  await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toHaveCount(0);
  if (screenshot) {
    await waitForMotion(page);
    const bounds = await dialog.boundingBox();
    const buttons = await dialog.evaluate(panel => Array.from(panel.querySelectorAll('.provider-option'), node => node.getBoundingClientRect().toJSON()));
    expect(buttons).toHaveLength(options.length);
    for (let i = 0; i < buttons.length; i += 2) {
      const [left, right] = buttons.slice(i, i + 2);
      expect(left.x).toBeCloseTo(buttons[0].x, 0);
      expect(left.right).toBeLessThanOrEqual(bounds.x + bounds.width);
      if (right) {
        expect(left.y).toBeCloseTo(right.y, 0);
        expect(left.right).toBeLessThanOrEqual(right.x);
        expect(right.right).toBeLessThanOrEqual(bounds.x + bounds.width);
      }
      if (i > 0) expect(left.y).toBeGreaterThanOrEqual(buttons[i - 2].bottom);
    }
    expect(bounds.height).toBeLessThan(page.viewportSize().height * 0.6);
    await page.screenshot({ path: screenshot });
    await dismissModal(page);
    await page.getByRole('button', { name: '选择会员平台', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '选择其他平台', exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await dialog.getByRole('button', { name: choice === '其他' ? '选择其他平台' : '选择平台：' + choice, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
async function prepare(page, choices = providers) {
  const state = await setup(page);
  const catalog = process.env.MEMBERSHIP_LOGO_DIR
    ? JSON.parse(fs.readFileSync(path.join(process.env.MEMBERSHIP_LOGO_DIR, 'membership-icons.json'), 'utf8'))
    : providers.map(row => ({ key: row.iconKey, name: row.name, color: '#049BFF' }));
  const withColor = row => ({ ...row, iconColor: row.iconKey ? catalog.find(icon => icon.key === row.iconKey)?.color ?? '#049BFF' : null });
  const selected = withColor(providers[0]);
  state.members[0] = { ...state.members[0], providerId: selected.id, providerName: selected.name,
    providerIconKey: selected.iconKey, providerIconColor: selected.iconColor };
  await page.route('**/api/quick-nav/candidates?client=mobile', route => route.fulfill({ json: { code: 0, data: entries } }));
  await page.route('**/api/menu/preferences?client=mobile', route => route.fulfill({ json: { code: 0, data: { menus: entries.map(e => ({ id: e.menuId, title: e.title, children: [] })), hiddenMenuIds: [] } } }));
  await page.route('**/api/membership/providers', route => route.fulfill({ json: state.providersFail ? { code: 1, message: '模拟平台加载失败' } : { code: 0, data: choices.map(withColor) } }));
  await page.route('**/api/membership/provider-icons', route => route.fulfill({ json: { code: 0, data: catalog.map(row => ({ key: row.key, name: row.name, color: row.color, url: '/api/membership/provider-icons/' + row.key })) } }));
  await page.route('**/api/membership/provider-icons/*', route => {
    const url = new URL(route.request().url()); const key = url.pathname.split('/').at(-1).replaceAll('-', '_');
    const icon = catalog.find(row => row.key === key);
    const file = url.searchParams.get('dark') === 'true' && icon?.darkFile ? icon.darkFile : icon?.file || key + '.png';
    const logo = process.env.MEMBERSHIP_LOGO_DIR && path.join(process.env.MEMBERSHIP_LOGO_DIR, file);
    return logo && fs.existsSync(logo) ? route.fulfill({ path: logo, contentType: 'image/png' }) : route.fulfill({ status: 404, body: '' });
  });
  state.providers = providers.map(withColor);
  await page.route('**/api/system/membership-providers**', route => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ json: { code: 0, data: state.providers } });
    const body = req.method() === 'DELETE' ? null : req.postDataJSON(); state.writes.push({ path: new URL(req.url()).pathname, method: req.method(), body });
    const saved = req.method() === 'DELETE' ? null : withColor({ ...body, code: req.method() === 'POST' ? 'custom_fixture' : state.providers.find(row => req.url().endsWith('/' + row.id)).code, id: req.method() === 'POST' ? '9007199254740999' : new URL(req.url()).pathname.split('/').at(-1) });
    if (!state.fail) state.providers = [...state.providers.filter(row => !new URL(req.url()).pathname.endsWith('/' + row.id)), ...(saved ? [saved] : [])];
    return route.fulfill({ json: state.fail ? { code: 1, message: '模拟平台保存失败' } : { code: 0, data: saved } });
  });
  return state;
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`会员平台显示及选择 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
    const state = await prepare(page, [...providers.filter(row => row.category !== 'AI'), ...aiOptions, ...toolOptions]);
    await page.locator('uni-tabbar').getByText('全部', { exact: true }).click();
    await page.getByRole('button', { name: '订阅', exact: true }).click();
    await expect(page.locator('.member-page-active .member-card').getByRole('img', { name: '腾讯视频', exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: '编辑订阅：模拟会员', exact: true }).click();
    await expect(page.getByRole('button', { name: '选择会员平台', exact: true })).toContainText('腾讯视频');
    await waitForMotion(page);
    await page.screenshot({ path: `artifacts/membership-providers/member-${width}-${theme}.png` });
    await chooseCategory(page, '分类', 'AI');
    await customProvider(page, '其他', ['其他', ...aiOptions.map(row => row.name)], `artifacts/membership-providers/category-AI-${width}-${theme}.png`);
    await chooseCategory(page, '分类', '工具');
    await customProvider(page, 'Typora', ['其他', ...toolOptions.map(row => row.name)], `artifacts/membership-providers/category-tool-${width}-${theme}.png`);
    await expect(page.getByRole('button', { name: '选择会员平台', exact: true })).toContainText('Typora');
    await chooseCategory(page, '分类', '音乐');
    await customProvider(page, '网易云音乐', ['其他', '网易云音乐']);
    await expect(page.getByRole('button', { name: '分类', exact: true })).toContainText('音乐');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(state.writes.at(-1).body).toMatchObject({ id, providerId: providers[1].id, category: 'music' });
    expect(state.writes.at(-1).body).not.toHaveProperty('providerIconColor');
  });
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`会员平台管理 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
    const state = await prepare(page);
    await page.route('**/api/user/info', route => route.fulfill({ json: { code: 0, data: { id: '6', nickname: '模拟管理员', roles: ['admin'] } } }));
    await page.goto('/#/pages/admin/membership-providers');
    await page.reload();
    await page.getByRole('button', { name: '编辑平台：腾讯视频', exact: true }).click();
    await expect(page.getByRole('textbox', { name: '平台编码', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '删除平台', exact: true })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await waitForMotion(page);
    await page.screenshot({ path: `artifacts/membership-providers/admin-${width}-${theme}.png` });
    await page.getByRole('button', { name: '选择网易云音乐图标', exact: true }).click();
    await chooseCategory(page, '分类', '购物');
    await picker(page, '状态', '停用');
    state.fail = true;
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('模拟平台保存失败');
    state.fail = false;
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(state.writes.at(-1)).toMatchObject({ method: 'PUT', body: { category: 'shopping', isEnabled: 0, iconKey: 'netease_music' } });
    expect(state.writes.at(-1).body).not.toHaveProperty('code');
    expect(state.writes.at(-1).body).not.toHaveProperty('iconColor');
    expect(state.providers.find(row => row.id === providers[0].id).code).toBe('tencent_video');
    await expect(page.getByRole('button', { name: '编辑平台：腾讯视频', exact: true })).toContainText('停用');
    await waitForMotion(page);
    await page.screenshot({ path: `artifacts/membership-providers/admin-list-${width}-${theme}.png` });
    await expect(page.getByRole('button', { name: '筛选会员平台' })).toHaveCount(0);
    const tab = name => page.getByRole('group', { name: '会员平台分类' }).getByRole('button', { name, exact: true });
    await expect(tab('全部')).toContainText('4');
    await expect(tab('视频')).toContainText('0');
    await expect(tab('购物')).toContainText('1');
    await tab('音乐').click();
    await expect(tab('音乐')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '编辑平台：腾讯视频' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '编辑平台：网易云音乐' })).toBeVisible();
    await page.getByRole('button', { name: '展开搜索' }).click();
    await page.getByRole('searchbox', { name: '搜索平台' }).fill('TENCENT');
    await expect(tab('全部')).toContainText('1');
    await expect(tab('音乐')).toContainText('0');
    await expect(page.locator('.category-pager-active')).toContainText('没有匹配的会员平台');
    await tab('购物').click();
    await expect(page.getByRole('button', { name: '编辑平台：腾讯视频' })).toContainText('停用');
  });
}

test('平台加载失败可重试，解除平台显式发送null，旧文本保留', async ({ page }) => {
  const state = await prepare(page); state.providersFail = true;
  await page.locator('uni-tabbar').getByText('全部', { exact: true }).click();
  await page.getByRole('button', { name: '订阅', exact: true }).click();
  await page.getByRole('button', { name: '编辑订阅：模拟会员', exact: true }).click();
  await expect(page.getByText('模拟平台加载失败', { exact: true })).toBeVisible();
  state.providersFail = false;
  await page.getByRole('button', { name: '重试平台加载', exact: true }).click();
  await expect(page.getByText('模拟平台加载失败', { exact: true })).toHaveCount(0);
  await customProvider(page, '其他', ['其他', '腾讯视频']);
  await expect(page.getByRole('button', { name: '选择会员平台', exact: true })).toHaveText('其他');
  await expect(page.locator('[aria-label="其他"] input')).toHaveValue('模拟平台');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.writes.at(-1).body.providerId).toBeNull();
});

test('平台新增、删除失败保留弹窗并重试', async ({ page }) => {
  const state = await prepare(page);
  await page.route('**/api/user/info', route => route.fulfill({ json: { code: 0, data: { id: '6', nickname: '模拟管理员', roles: ['admin'] } } }));
  await page.goto('/#/pages/admin/membership-providers'); await page.reload();
  const shopping = page.getByRole('group', { name: '会员平台分类' }).getByRole('button', { name: '购物' });
  await shopping.click();
  await expect(page.locator('.category-pager-active')).toContainText('暂无会员平台');
  await page.getByRole('button', { name: '新增会员平台', exact: true }).click();
  await expect(page.getByRole('button', { name: '分类', exact: true })).toContainText('购物');
  await page.getByRole('textbox', { name: '平台名称', exact: true }).fill('模拟新增平台');
  await expect(page.getByRole('textbox', { name: '平台编码', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.writes.at(-1)).toMatchObject({ method: 'POST', body: { name: '模拟新增平台', category: 'shopping', iconKey: null, isEnabled: 1 } });
  expect(state.writes.at(-1).body).not.toHaveProperty('code');
  await expect(shopping).toContainText('1');
  await page.getByRole('button', { name: '编辑平台：模拟新增平台', exact: true }).click();
  await page.getByRole('button', { name: '删除平台', exact: true }).click();
  state.fail = true;
  const dialog = page.getByRole('dialog', { name: '删除平台', exact: true });
  await expect(dialog.getByRole('button')).toHaveText(['取消', '确定']);
  const confirm = dialog.getByRole('button', { name: '确定', exact: true });
  await expect(confirm).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('模拟平台保存失败');
  const deletion = { method: 'DELETE', path: '/api/system/membership-providers/9007199254740999' };
  expect(state.writes.at(-1)).toMatchObject(deletion);
  state.fail = false;
  await confirm.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(shopping).toContainText('0');
  expect(state.writes.filter(write => write.method === 'DELETE')).toMatchObject([deletion, deletion]);
  await expect(page.getByRole('button', { name: '编辑平台：模拟新增平台', exact: true })).toHaveCount(0);
});
