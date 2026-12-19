const { test, expect } = require('./support/test');
const { chooseCategory } = require('./support/category-field');

const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const categories = [
  { id: '9223372036854775701', name: '模拟竞赛', color: '#427bea', icon: 'lucide:book-open' },
  { id: '9223372036854775702', name: '模拟竞赛', color: '#168251', icon: 'lucide:dumbbell' },
  ...Array.from({ length: 15 }, (_, index) => ({ id: String(300 + index), name: '模拟项目' + index })),
  { id: '9223372036854775703', name: '模拟绘画大赛' },
];
const rows = [
  { id: '31', title: '模拟个人奖', categoryId: categories[0].id, honorDate: '2026-10-01', tags: [] },
  { id: '32', title: '模拟团队奖', categoryId: categories.at(-1).id, honorDate: '2026-10-02', tags: [] },
];

async function prepare(page, apiMock) {
  const writes = [];
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'honor-category-fixture'));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['user'] }),
    'GET /api/honorCategories': ok(categories),
    'GET /api/honorRecords': ok(rows),
    'PUT /api/honorRecords': request => {
      writes.push(request.postDataJSON());
      return ok(null);
    },
  });
  await page.goto('/#/pages/records/honor');
  await expect(button(page, '编辑荣誉：模拟个人奖')).toBeVisible();
  return writes;
}

test('荣誉筛选搜索长列表，只在确定后应用，取消重置保留已选分类', async ({ page, apiMock }) => {
  await prepare(page, apiMock);
  const filter = button(page, '筛选荣誉');
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  await filter.click();
  await button(sheet, '分类').click();
  const picker = page.getByRole('dialog', { name: '选择分类', exact: true });
  await picker.getByRole('textbox', { name: '搜索分类' }).fill('绘画');
  await expect(button(picker, '模拟竞赛')).toHaveCount(0);
  await button(picker, '模拟绘画大赛').click();
  await expect(button(sheet, '分类')).toHaveText('模拟绘画大赛');
  await expect(button(page, '编辑荣誉：模拟个人奖')).toHaveCount(1);
  await button(sheet, '确定').click();
  await expect(button(page, '编辑荣誉：模拟个人奖')).toHaveCount(0);
  await expect(button(page, '编辑荣誉：模拟团队奖')).toBeVisible();
  await filter.click();
  await button(sheet, '重置').click();
  await expect(button(sheet, '分类')).toHaveText('全部分类');
  await button(sheet, '关闭筛选').click();
  await expect(sheet).toHaveCount(0);
  await filter.click();
  await expect(button(sheet, '分类')).toHaveText('模拟绘画大赛');
});

test('荣誉编辑保留自定义分类草稿，同名选项按字符串 ID 提交', async ({ page, apiMock }) => {
  const writes = await prepare(page, apiMock);
  await button(page, '编辑荣誉：模拟个人奖').click();
  const field = button(page, '分类');
  const picker = page.getByRole('dialog', { name: '选择分类', exact: true });
  await field.click();
  const matching = picker.getByRole('button', { name: '模拟竞赛', exact: true });
  await expect(matching).toHaveCount(2);
  await picker.getByRole('button', { name: '模拟竞赛', pressed: false }).click();
  await expect(picker).toHaveCount(0);
  await button(page, '保存').click();
  await expect(button(page, '编辑荣誉：模拟个人奖')).toBeVisible();
  expect(writes[0]).toMatchObject({ id: '31', categoryId: categories[1].id });

  await button(page, '编辑荣誉：模拟个人奖').click();
  await chooseCategory(page, '分类', '自定义');
  const custom = page.getByRole('textbox', { name: '自定义分类' });
  await custom.fill('模拟志愿服务');
  await chooseCategory(page, '分类', '模拟绘画大赛');
  await expect(custom).toHaveCount(0);
  await chooseCategory(page, '分类', '自定义');
  await expect(custom).toHaveValue('模拟志愿服务');
  await button(page, '保存').click();
  await expect(button(page, '编辑荣誉：模拟个人奖')).toBeVisible();
  expect(writes[1]).toMatchObject({ categoryId: null, customCategory: '模拟志愿服务' });
});
