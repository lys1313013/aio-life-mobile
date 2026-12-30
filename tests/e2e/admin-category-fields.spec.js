const { test, expect } = require('./support/test');
const { chooseCategory } = require('./support/category-field');

const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const secondId = '9223372036854775807';

async function open(page, apiMock, route, handlers) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'admin-category-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟管理员', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    ...handlers,
  });
  await page.goto('/#/pages/admin/' + route);
}

test('同名字典按编码筛选，新增时可搜索切换类型并提交对应的字符串 ID', async ({ page, apiMock }) => {
  const filters = [], writes = [];
  const types = [
    { id: '10', dictType: 'office', dictName: '设备' },
    { id: secondId, dictType: 'personal', dictName: '设备' },
    ...Array.from({ length: 16 }, (_, i) => ({ id: String(i + 20), dictType: 'fixture_' + i, dictName: '模拟分类' + i })),
  ];
  await open(page, apiMock, 'index?kind=dict-data', {
    'GET /api/sysDictType/query': ok({ items: types, total: types.length }),
    'GET /api/sysDictData/query': request => {
      filters.push(new URL(request.url()).searchParams.get('dictType'));
      return ok({ items: [], total: 0, typeCounts: [] });
    },
    'POST /api/sysDictData': request => {
      writes.push(request.postDataJSON());
      return ok(true);
    },
  });
  await expect(page.getByText('暂无字典数据')).toBeVisible();
  const typeFilter = button(page, '字典类型筛选');
  const tabs = page.getByRole('group', { name: '字典分类' });
  await button(tabs, '设备 · personal').click();
  await expect(button(tabs, '设备 · personal')).toHaveAttribute('aria-pressed', 'true');
  await typeFilter.click();
  const filterPicker = dialog(page, '选择字典类型筛选');
  await expect(filterPicker).toHaveCSS('height', '675px');
  await expect(button(filterPicker, '全部类型')).toHaveCount(0);
  await filterPicker.getByRole('textbox', { name: '搜索字典类型筛选' }).fill('office');
  await expect(button(filterPicker, '设备 · personal')).toHaveCount(0);
  await button(filterPicker, '设备 · office').click();
  await expect(filterPicker).toHaveCount(0);
  await expect(button(tabs, '设备 · office')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => filters).toEqual(['office', 'personal', 'office']);
  await button(page, '新增').click();
  const editor = dialog(page, '字典数据');
  await expect(button(editor, '字典类型')).toContainText('设备 · office');
  await button(editor, '字典类型').click();
  const picker = dialog(page, '选择字典类型');
  await expect(picker).toHaveCSS('height', '540px');
  await picker.getByRole('textbox', { name: '搜索字典类型' }).fill('personal');
  await expect(button(picker, '设备 · office')).toHaveCount(0);
  await button(picker, '设备 · personal').click();
  await expect(picker).toHaveCount(0);
  await editor.getByRole('textbox', { name: '实际值' }).fill('tablet');
  await editor.getByRole('textbox', { name: '展示值' }).fill('平板');
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ dictTypeId: secondId, dictValue: 'tablet', dictLabel: '平板' });
  await expect(button(tabs, '设备 · office')).toHaveAttribute('aria-pressed', 'true');
});

test('字典类型为空时不查询未分类数据，也不能新增字典数据', async ({ page, apiMock }) => {
  await open(page, apiMock, 'index?kind=dict-data', {
    'GET /api/sysDictType/query': ok({ items: [], total: 0 }),
  });
  await expect(page.getByText('暂无字典类型', { exact: true })).toBeVisible();
  await expect(button(page, '新增')).toBeDisabled();
  await expect(page.getByRole('group', { name: '字典分类' })).toHaveCount(0);
});

test('公共卡面按银行 ID 保存和组合筛选，停用银行仅供筛选或保留原值', async ({ page, apiMock }) => {
  const banks = [
    { id: '10', name: '模拟银行', code: 'WEST', isEnabled: 1 },
    { id: secondId, name: '模拟银行', code: 'EAST', isEnabled: 1 },
    { id: '30', name: '老银行', code: 'OLD', isEnabled: 0 },
  ];
  const fileId = 'b3863ef5-d24e-4120-964e-9cc49f01c879';
  const covers = banks.map((bank, i) => ({
    id: String(40 + i), name: bank.code + ' 卡面', bankId: bank.id, bankName: bank.name,
    fileId, cardType: 'debit', isEnabled: 1, sortOrder: i, usageCount: 0,
  }));
  const writes = [];
  await open(page, apiMock, 'bank-card-covers', {
    'GET /api/system/bank-card-covers/banks': ok(banks),
    'GET /api/system/bank-card-covers': ok(covers),
    ['GET /api/file/preview/' + fileId]: {
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="60"><rect width="96" height="60" fill="#31567a"/></svg>',
    },
    'PUT /api/system/bank-card-covers/40': request => {
      writes.push(request.postDataJSON());
      return ok({ ...covers[0], ...writes[0] });
    },
  });
  const filters = dialog(page, '筛选');
  const editor = dialog(page, '编辑公共卡面');
  const picker = dialog(page, '选择银行');
  await button(page, '编辑WEST 卡面').click();
  await button(editor, '银行').click();
  await expect(button(picker, '模拟银行 · WEST')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(picker, '老银行（已停用）')).toHaveCount(0);
  await button(picker, '模拟银行 · EAST').click();
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(writes.map(body => body.bankId)).toEqual([secondId]);
  await button(page, '筛选银行卡卡面').click();
  await chooseCategory(page, '银行', '模拟银行 · EAST');
  await button(filters, '关闭筛选').click();
  await expect(button(page, '编辑OLD 卡面')).toBeVisible();
  await button(page, '筛选银行卡卡面').click();
  await expect(button(filters, '银行')).toContainText('全部银行');
  await chooseCategory(page, '银行', '老银行（已停用）');
  await button(filters, '确定').click();
  await expect(button(page, '编辑WEST 卡面')).toHaveCount(0);
  await expect(button(page, '编辑EAST 卡面')).toHaveCount(0);
  await button(page, '编辑OLD 卡面').click();
  await button(editor, '银行').click();
  await expect(button(picker, '老银行（已停用）')).toHaveAttribute('aria-pressed', 'true');
});

test('系统配置按键前缀搜索，微信通知和扫码版本按各自的值保存', async ({ page, apiMock }) => {
  const rows = [
    { configKey: 'wechat.mini', configType: 'JSON', description: '微信小程序与订阅通知', configValue: '{}' },
    { configKey: 'feedback.notify_admin_ids', configType: 'JSON', description: '反馈通知管理员', configValue: '[]' },
  ];
  const prefixes = [], writes = [];
  await open(page, apiMock, 'index?kind=config', {
    'GET /api/feedback/admin/admin-users': ok([]),
    'GET /api/system-config/list': request => {
      const prefix = new URL(request.url()).searchParams.get('keyPrefix');
      prefixes.push(prefix);
      return ok(rows.filter(row => !prefix || row.configKey.startsWith(prefix)));
    },
    'PUT /api/system-config/wechat.mini': request => {
      const body = request.postDataJSON();
      writes.push(JSON.parse(body.configValue));
      return ok({ ...rows[0], ...body });
    },
  });
  const recipients = page.getByRole('group', { name: '反馈通知管理员', exact: true });
  await expect(recipients).toBeVisible();
  await page.getByRole('searchbox', { name: '配置键前缀' }).fill('wechat.');
  await button(page, '查询').click();
  await expect(recipients).toHaveCount(0);
  await expect(page.getByText('微信小程序与订阅通知', { exact: true })).toHaveCount(1);
  await button(page, '高级设置').click();
  await chooseCategory(page, '通知打开版本', '体验版');
  await chooseCategory(page, '网页扫码使用版本', '开发版');
  await button(page, '保存微信配置').click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ environment: 'trial', webScanEnvVersion: 'develop' });
  await button(page, '重置筛选').click();
  await expect(recipients).toBeVisible();
  expect(prefixes).toEqual([null, 'wechat.', null]);
});
