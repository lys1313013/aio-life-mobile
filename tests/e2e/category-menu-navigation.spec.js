const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');
const ok = data => ({ json: { code: 0, message: null, data } });
const dictionaries = [
  ['exercise_type', '运动分类', '运动类型'], ['exp_type', '支出分类', '支出类型'],
  ['income_type', '收入分类', '收入类型'], ['pay_type', '支付方式', '支付类型'],
  ['device_type', '设备分类', '设备类型'], ['household_type', '生活用品分类', '生活用品类型'],
];
const grouped = type => type === 'exercise_type' || type === 'household_type';
const exerciseRoot = { id: '11', dictType: 'exercise_type', dictLabel: '走跑与户外', isEnabled: 1, sortOrder: 0 };
const exerciseChild = { ...exerciseRoot, id: '12', parentId: exerciseRoot.id, dictLabel: '跑步' };
const general = { id: '1508', name: 'exerciseCategoryConfig', path: '/my-hub/exercise/category-config', meta: { visibleClients: 3, title: '通用分类', icon: 'lucide:settings-2' } };
const personal = { id: '1303', name: 'CategoryConfig', path: '/time/my-categories', meta: { visibleClients: 3, title: '时迹分类', icon: 'mdi:tag-multiple-outline' } };
const adminMenus = [
  ['1304', '/time/category-admin', '时迹分类'],
  ['1913', '/system/wardrobe-categories', '衣橱分类'],
].map(([id, path, title]) => ({ id, path, meta: { menuId: id, visibleClients: 3, title, hideInMenu: true } }));
const tracker = { id: '1301', name: 'TimeTracker', path: '/time/time-tracker', meta: { visibleClients: 3, title: '时迹' } };
function menus(admin = true) {
  return [
    { id: '1300', path: '/time', meta: { visibleClients: 3, title: '时间' }, children: [tracker] },
    { id: '2201', path: '/profile/category-management', meta: { visibleClients: 3, title: '分类管理', hideInMenu: true }, children: [general, personal] },
    ...(admin ? [{ id: '1900', path: '/system', meta: { visibleClients: 3, title: '系统管理' }, children: adminMenus }] : []),
  ];
}
async function setup(page, apiMock, admin = true, menuHandler) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'category-menu-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '9223372036854775807', nickname: '模拟分类用户', roles: admin ? ['admin'] : ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/menu/all': menuHandler || ok(menus(admin)),
    'GET /api/menu/visuals': ok({ menus: admin ? [...menus().filter(row => row.path === '/system'), ...adminMenus].map(row => ({ menuId: row.id, path: row.path, title: row.meta.title })) : [], cards: {} }),
    'GET /api/quick-nav/my': ok([]),
    'GET /api/quick-nav/candidates': ok([general, personal, tracker, ...(admin ? adminMenus : [])].map(row => ({ menuId: row.id, path: row.path, title: row.meta.title }))),
    'GET /api/menu/preferences': ok({ menus: menus(admin).map(group => ({ id: group.id, title: group.meta.title, children: group.children.map(row => ({ id: row.id, title: row.meta.title, children: [] })) })), hiddenMenuIds: [] }),
    'GET /api/userDictType/getByDictType': request => {
      const type = new URL(request.url()).searchParams.get('dictType');
      return ok({ dictDetailList: type === 'exercise_type' ? [exerciseRoot, exerciseChild] : [] });
    },
    'GET /api/exerciseRecord/types': ok([exerciseRoot, exerciseChild]),
    'GET /api/userDictType/dictTypeEnum': ok(dictionaries.map(([value, , label]) => ({ value, label, maxLevel: grouped(value) ? 2 : 1 }))),
    'GET /api/system/membership-providers': ok([{ id: '41', name: '模拟视频平台', code: 'mock_video', category: 'video', iconKey: null, isEnabled: 1, sortOrder: 0 }]),
    'GET /api/membership/provider-icons': ok([]),
    'GET /api/system/wardrobe-categories': ok([{ id: '31', parentId: null, name: '模拟公共衣橱分类', sortOrder: 0 }]),
    'GET /api/userDictData/admin/query': request => {
      const dictType = new URL(request.url()).searchParams.get('dictType');
      return ok({ items: [{ id: '21', dictLabel: '公共' + dictType, dictType, isEnabled: 1, preset: true, sortOrder: 0 }], total: 1 });
    },
    'GET /api/userDictData/query': request => {
      const params = new URL(request.url()).searchParams;
      const dictType = params.get('dictType');
      if (dictType === 'exercise_type') {
        const parent = params.get('parentId');
        if (parent) expect(parent).toBe(exerciseRoot.id);
        return ok({ items: [parent ? exerciseChild : exerciseRoot], total: 1 });
      }
      return ok({ items: [{ id: '11', dictLabel: '模拟' + dictType, dictType, isEnabled: 1, sortOrder: 0 }], total: 1 });
    },
    'GET /api/timeTrackerCategory/list': ok([{ id: '12', parentId: '0', name: '模拟个人时迹分类', userId: '9223372036854775807', isEnabled: 1 }]),
    'GET /api/timeTrackerCategory/hidden': ok([]),
    'GET /api/timeTrackerCategory/admin/list': ok([{ id: '13', parentId: '0', name: '模拟公共时迹分类', preset: true, isEnabled: 1 }]),
  });
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`无衣橱权限时按业务分组，六类字典直接进入对应列表 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, apiMock, false);
    await page.goto('/#/pages/profile/index');
    await expect(page.getByRole('button', { name: '分类管理（管理员）', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '分类管理', exact: true }).click();
    await expect(page).toHaveURL(/pages\/categories\/directory/);
    const entries = page.locator('.directory-row[role="button"]');
    await expect(page.locator('.directory-heading')).toHaveText(['日常记录', '财务', '物品']);
    await expect(entries).toHaveText(['时迹分类', ...dictionaries.map(([, name]) => name)]);
    await expect(page.locator('html')).not.toHaveClass(/aio-page-motion/);
    await page.screenshot({ path: info.outputPath('category-directory.png') });
    for (const [type, name] of dictionaries) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page).toHaveURL('/#/pages/records/categories?dictType=' + type);
      await expect(page.locator('.navigation-title:visible')).toHaveText(name);
      await expect(page.locator('.category-type-tab')).toHaveCount(0);
      const label = type === 'exercise_type' ? exerciseRoot.dictLabel : '模拟' + type;
      if (type === 'exercise_type') {
        await expect(page.getByRole('tab', { name: label, exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: '查看分类跑步', exact: true })).toBeVisible();
        await waitForMotion(page);
        await page.screenshot({ path: info.outputPath('exercise-categories.png') });
        await page.getByRole('button', { name: '管理' + label, exact: true }).click();
        const panel = page.getByRole('dialog', { name: '管理' + label, exact: true });
        await expect(panel.getByRole('button', { name: '编辑分类', exact: true })).toBeVisible();
        await expect(panel.getByRole('switch', { name: '启用分类：跑步', exact: true })).toBeChecked();
        await panel.getByRole('button', { name: '关闭', exact: true }).click();
        await expect(panel).toHaveCount(0);
      } else {
        await expect(page.getByText(label, { exact: true })).toBeVisible();
        const edit = grouped(type) ? '编辑分类' : '编辑分类：' + label;
        await expect(page.getByRole('button', { name: edit, exact: true })).toBeVisible();
      }
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await expect(page).toHaveURL('/#/pages/categories/directory');
    }
    await page.getByRole('button', { name: '时迹分类', exact: true }).click();
    await expect(page.getByRole('button', { name: '编辑分类：模拟个人时迹分类', exact: true })).toBeVisible();
  });
}
test('全部目录不重复展示个人和管理员分类，旧缓存也生效', async ({ page, apiMock }) => {
  await setup(page, apiMock);
  await page.goto('/#/pages/life/index');
  await expect(page.getByRole('button', { name: '时迹', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /通用分类|时迹分类|用户字典管理|衣橱分类|会员平台/ })).toHaveCount(0);
});
test('我中管理员分类紧随个人分类，九项直达各自的公共分类', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await setup(page, apiMock);
  await page.goto('/#/pages/profile/index');
  const button = name => page.getByRole('button', { name, exact: true });
  await expect(page.locator('.profile-menu .menu-label')).toHaveText(['账号与安全', 'AI 接入', '消息通知', '分类管理', '分类管理（管理员）', '设置']);
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('admin-entry.png') });
  await button('分类管理（管理员）').click();
  await expect(page.locator('.navigation-title:visible')).toHaveText('分类管理（管理员）');
  await expect(page.locator('.directory-row[role="button"]')).toHaveText(['时迹分类', ...dictionaries.map(([, name]) => name), '衣橱分类', '会员平台']);
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('admin-directory.png') });
  for (const [type, name] of dictionaries) {
    await button(name).click();
    await expect(page).toHaveURL('/#/pages/admin/index?kind=user-dict&dictType=' + type);
    await expect(page.locator('.admin-dict-heading')).toHaveText(name);
    await expect(page).toHaveTitle(name);
    await expect(page.getByText('公共' + type, { exact: true })).toBeVisible();
    await expect(page.getByRole('group', { name: '字典分类' })).toHaveCount(0);
    await button('返回').click();
    await expect(page).toHaveURL('/#/pages/categories/directory?admin=1');
  }
  await page.getByRole('group', { name: '物品' }).getByRole('button', { name: '会员平台', exact: true }).click();
  await expect(page).toHaveURL('/#/pages/admin/membership-providers');
  await expect(button('编辑平台：模拟视频平台')).toBeVisible();
  await button('返回').click();
  await expect(page).toHaveURL('/#/pages/categories/directory?admin=1');
  await button('衣橱分类').click();
  await expect(page.getByText('模拟公共衣橱分类', { exact: true })).toBeVisible();
  await button('返回').click();
  await button('时迹分类').click();
  await expect(page).toHaveURL(/pages\/categories\/index\?admin=1/);
  await expect(page.getByText('模拟公共时迹分类', { exact: true })).toBeVisible();
});
for (const suffix of ['', '&dictType=unknown', '&dictType=constructor']) {
  test('缺少或非法分类参数只返回管理员分类目录 ' + suffix, async ({ page, apiMock }) => {
    await setup(page, apiMock);
    const requests = [];
    page.on('request', request => {
      if (request.url().includes('/api/userDict')) requests.push(request.url());
    });
    await page.goto('/#/pages/admin/index?kind=user-dict' + suffix);
    await expect(page).toHaveURL('/#/pages/categories/directory?admin=1');
    await expect(page.locator('.directory-row[role="button"]')).toHaveText(['时迹分类', ...dictionaries.map(([, name]) => name), '衣橱分类', '会员平台']);
    expect(requests).toEqual([]);
  });
}
test('管理员目录按服务端授权显示，普通账号直达不能打开', async ({ page, apiMock }) => {
  await setup(page, apiMock, false);
  await page.goto('/#/pages/categories/directory?admin=1');
  await expect(page.getByRole('alert')).toContainText('当前账号没有管理员权限');
  await expect(page.locator('.directory-row[role="button"]')).toHaveCount(0);
});
test('管理员仅有系统管理目录时显示六个公共字典分类和会员平台', async ({ page, apiMock }) => {
  await setup(page, apiMock, true, ok([{ id: '1900', path: '/system', meta: { menuId: '1900', title: '系统管理' } }]));
  await page.goto('/#/pages/categories/directory?admin=1');
  await expect(page.locator('.directory-row[role="button"]')).toHaveText([...dictionaries.map(([, name]) => name), '会员平台']);
});
test('管理员仅有公共时迹权限时不补用户字典和衣橱', async ({ page, apiMock }) => {
  await setup(page, apiMock, true, ok([adminMenus[0]]));
  await page.goto('/#/pages/categories/directory?admin=1');
  await expect(page.locator('.directory-row[role="button"]')).toHaveText(['时迹分类']);
});
test('分类目录加载失败可重试且无授权菜单不补入口', async ({ page, apiMock }) => {
  let fail = true;
  await setup(page, apiMock, false, () => fail ? { json: { code: 1, message: '模拟目录加载失败' } } : ok([]));
  await page.goto('/#/pages/categories/directory');
  await expect(page.getByRole('alert')).toContainText('模拟目录加载失败');
  fail = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByText('暂无可用分类', { exact: true })).toBeVisible();
  await expect(page.locator('.directory-row[role="button"]')).toHaveCount(0);
});

test('仅授权时迹时隐藏其他分组，无效分类链接回到目录', async ({ page, apiMock }) => {
  await setup(page, apiMock, false, ok([personal]));
  await page.goto('/#/pages/records/categories?dictType=unknown');
  await expect(page).toHaveURL('/#/pages/categories/directory');
  await expect(page.locator('.directory-heading')).toHaveText(['日常记录']);
  await expect(page.locator('.directory-row[role="button"]')).toHaveText(['时迹分类']);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`分类详情下拉失败保留内容，导航新增不遮挡末行 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    const items = Array.from({ length: 18 }, (_, index) => ({
      id: String(41 + index), dictType: 'device_type', dictLabel: '模拟分类 ' + (index + 1),
      dictValue: 'mock-' + index, isEnabled: 1, sortOrder: index, color: '#3478f6',
    }));
    let release, reads = 0;
    let pending = new Promise(resolve => { release = resolve; });
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'category-detail-fixture'));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/userDictType/dictTypeEnum': ok([{ value: 'device_type', label: '设备类型', maxLevel: 1 }]),
      'GET /api/userDictData/query': async () => {
        const attempt = ++reads;
        await pending;
        return attempt === 2 ? { json: { code: 1, message: '模拟加载失败' } } : ok({ items, total: items.length });
      },
    });
    try {
      await page.goto('/#/pages/records/categories?dictType=device_type');
      const list = page.locator('.categories-page');
      const rows = list.locator('.category-row:not(.category-row-skeleton)');
      await expect(list.locator('.page-state-placeholder')).toBeVisible();
      await expect(page.locator('.mobile-page-scroll .uni-scroll-view-scrollbar-hidden').first()).toHaveCSS('scrollbar-width', 'none');
      await page.screenshot({ path: info.outputPath('loading.png') });
      release();
      await expect(rows).toHaveCount(18);
      const height = (await list.boundingBox()).height;
      pending = new Promise(resolve => { release = resolve; });
      await pullDown(page, '.mobile-page-scroll');
      await expect(list.locator('.page-state')).toHaveAttribute('aria-busy', 'true');
      await expect(list.locator('.page-state-placeholder')).toHaveCount(0);
      expect((await list.boundingBox()).height).toBeCloseTo(height, 0);
      release();
      await expect(list.getByRole('alert')).toHaveAccessibleName(/模拟加载失败/);
      await expect(rows).toHaveCount(18);
      const retry = list.getByRole('button', { name: '重试', exact: true });
      await retry.scrollIntoViewIfNeeded();
      await expect(page.locator('.page-navigation')).toBeInViewport();
      await retry.click();
      await expect(list.getByRole('alert')).toHaveCount(0);
      await expect(list.locator('.page-state')).toHaveAttribute('aria-busy', 'false');
      expect(reads).toBe(3);
      const add = page.locator('.page-navigation').getByRole('button', { name: '新增分类', exact: true });
      const addBox = await add.boundingBox();
      expect(addBox.height).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(addBox.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(addBox.y + addBox.height).toBeLessThanOrEqual((await rows.first().boundingBox()).y);
      await expect(rows.last()).not.toBeInViewport();
      await page.mouse.move(width / 2, 450);
      await page.mouse.wheel(0, 10000);
      await expect.poll(async () => {
        const last = await rows.last().boundingBox();
        return Math.abs(900 - last.y - last.height - spacing.page);
      }).toBeLessThan(1);
      expect(await add.boundingBox()).toEqual(addBox);
      await expect(rows.last().getByRole('switch')).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath('list-bottom.png') });
      await rows.last().getByRole('button', { name: '编辑分类：模拟分类 18', exact: true }).click();
      await expect(page.getByRole('dialog', { name: '编辑分类' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { release(); }
  });
}
