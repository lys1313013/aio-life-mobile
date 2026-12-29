import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../src/services/life-catalog.ts', import.meta.url), 'utf8');
const { lockedMenuPaths, matchesNativeMenu } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('人物详情、新增和编辑沿用关系图谱的菜单锁', () => {
  const detail = '/pages/relationship/person?id=9223372036854775807';
  const add = '/pages/relationship/person-edit';
  const edit = add + '?id=9223372036854775807';
  const tree = [{ path: '/relationship', meta: { menuId: 'graph' } }];
  for (const url of [detail, add, edit]) {
    assert.equal(matchesNativeMenu(url, '/relationship/graph'), true);
    assert.deepEqual(lockedMenuPaths(url, tree, ['graph']), ['/relationship']);
  }
});

test('个人分类分组和系统管理员时迹分类不互相继承菜单锁', () => {
  const menus = [
    { id: '2201', path: '/profile/category-management', meta: { menuId: '2201' }, children: [
      { id: '1303', path: '/time/my-categories', meta: { menuId: '1303' } },
    ] },
    { id: '1900', path: '/system', meta: { menuId: '1900' }, children: [
      { id: '1903', path: '/system/user-dict', meta: { menuId: '1903', hideInMenu: true } },
      { id: '1913', path: '/system/wardrobe-categories', meta: { menuId: '1913', hideInMenu: true } },
      { id: '1304', path: '/time/category-admin', meta: { menuId: '1304' } },
    ] },
  ];
  assert.deepEqual(lockedMenuPaths('/pages/categories/directory?admin=1', menus, ['2201']), []);
  assert.deepEqual(lockedMenuPaths('/pages/admin/index?kind=user-dict&dictType=exp_type', menus, ['1900']), ['/system/user-dict']);
  assert.deepEqual(lockedMenuPaths('/pages/admin/wardrobe-categories', menus, ['1913']), ['/system/wardrobe-categories']);
  assert.equal(matchesNativeMenu('/pages/categories/index?admin=1', '/time/my-categories'), false);
  assert.equal(matchesNativeMenu('/pages/categories/index', '/time/category-admin'), false);
  assert.deepEqual(lockedMenuPaths('/pages/categories/index?admin=1', menus, ['2201']), []);
  assert.deepEqual(lockedMenuPaths('/pages/categories/index', menus, ['1900']), []);
  assert.deepEqual(lockedMenuPaths('/pages/categories/index', menus, ['2201']), ['/time/my-categories']);
  assert.deepEqual(lockedMenuPaths('/pages/categories/index?admin=1', menus, ['1900']), ['/time/category-admin']);
});

test('完整字符串 ID 与父菜单锁，兼容新旧 Web 路由', () => {
  const tree = [{ path: '/my-hub', meta: { menuId: '9223372036854775807' }, children: [
    { path: '/my-hub/memo', meta: { menuId: 'memo' } },
    { path: '/my-hub/think', meta: { menuId: 'think' } },
  ] }];
  assert.deepEqual(lockedMenuPaths('/pages/records/notes?kind=memo&editId=5', tree, ['9223372036854775807']), ['/my-hub/memo']);
  assert.deepEqual(lockedMenuPaths('/pages/records/notes?kind=think', tree, ['memo']), []);
  assert.deepEqual(lockedMenuPaths('/pages/records/notes?kind=memo', tree, ['9223372036854775806']), []);
  assert.equal(matchesNativeMenu('/pages/records/notes?kind=memo', '/record/memo'), true);
  assert.throws(() => lockedMenuPaths('/pages/records/notes?kind=memo', tree, [123]));
});

test('共用页面按模式隔离菜单锁，详情/新增参数保留', () => {
  assert.equal(matchesNativeMenu('/pages/records/library?kind=movie', '/record/read'), false);
  assert.equal(matchesNativeMenu('/pages/records/ranking?kind=movie&listId=12', '/record/movie'), true);
  assert.equal(matchesNativeMenu('/pages/records/ranking?kind=read&completed=1', '/my-hub/read-record'), true);
  assert.equal(matchesNativeMenu('/pages/records/ranking?kind=read&completed=1', '/record/movie'), false);
  assert.equal(matchesNativeMenu('/pages/records/library?kind=read&create=1', '/record/read'), true);
  assert.equal(matchesNativeMenu('/pages/records/read-edit', '/record/read'), true);
  assert.equal(matchesNativeMenu('/pages/records/read-edit?id=9223372036854775807', '/my-hub/read-record'), true);
  assert.equal(matchesNativeMenu('/pages/records/read-edit?id=9223372036854775807', '/record/movie'), false);
  assert.equal(matchesNativeMenu('/pages/admin/index?kind=menus', '/system/user'), false);
  assert.equal(matchesNativeMenu('/pages/tasks/todo?projectId=123&taskId=456', '/task-center/todo'), true);
});

test('新增系统管理页面继承父菜单锁并隔离各自叶菜单', () => {
  const tree = [{ path: '/system', meta: { menuId: 'system' }, children: [
    { path: '/system/bank-card-covers', meta: { menuId: 'covers' } },
    { path: '/system/storage', meta: { menuId: 'storage' } },
  ] }];
  assert.deepEqual(lockedMenuPaths('/pages/admin/bank-card-covers', tree, ['system']), ['/system/bank-card-covers']);
  assert.deepEqual(lockedMenuPaths('/pages/admin/storage', tree, ['system']), ['/system/storage']);
  assert.deepEqual(lockedMenuPaths('/pages/admin/storage', tree, ['covers']), []);
});

test('财务日历详情继承原业务菜单锁，概览同时覆盖收支底层菜单', () => {
  const tree = [{ path: '/finance-management', meta: { menuId: 'finance' }, children: [
    { path: '/finance-management/dashboard', meta: { menuId: 'dashboard' } },
    { path: '/finance-management/expense', meta: { menuId: 'expense' } },
    { path: '/finance-management/income', meta: { menuId: 'income' } },
  ] }]
  assert.deepEqual(lockedMenuPaths('/pages/finance/calendar-details?kind=expense&bucket=2026-09-01', tree, ['expense']), ['/finance-management/expense'])
  assert.deepEqual(lockedMenuPaths('/pages/finance/calendar-details?kind=income', tree, ['expense']), [])
  assert.deepEqual(lockedMenuPaths('/pages/finance/calendar-details?kind=finance', tree, ['finance']), ['/finance-management/dashboard', '/finance-management/expense', '/finance-management/income'])
  assert.equal(matchesNativeMenu('/pages/finance/calendar-details?kind=invalid', '/finance-management/expense'), false)
})

test('笔记整页编辑继承笔记菜单锁，不能命中闪念权限', () => {
  assert.equal(matchesNativeMenu('/pages/records/note-edit?id=9223372036854775807', '/record/memo'), true);
  assert.equal(matchesNativeMenu('/pages/records/note-edit', '/record/think'), false);
});

test('新增独立编辑入口继承对应业务菜单锁，观影与阅读隔离', () => {
  const editors = [
    ['body-profile/edit', '/record/body-profile'],
    ['finance/expense-edit', '/finance-management/expense'],
    ['finance/expense-tags', '/finance-management/expense'],
    ['finance/expense-edit', '/finance/expense'],
    ['finance/expense-tags', '/finance/expense'],
    ['finance/card-edit', '/finance-management/bank-cards'],
    ['tasks/goal-edit', '/task/goal'],
    ['tasks/task-edit', '/task/todo'],
    ['tasks/task-edit', '/task-center/todo'],
    ['life-footprints/edit', '/record/life-footprints'],
    ['records/movie-edit', '/record/movie'],
    ['records/video-edit', '/record/videoWatch'],
    ['records/activity-edit', '/record/event-records'],
    ['records/activity-edit', '/my-hub/event-record'],
    ['records/honor-edit', '/record/honor'],
    ['goods/device-edit', '/record/device'],
    ['goods/wardrobe-edit', '/wardrobe'],
    ['goods/household-edit', '/household'],
    ['goods/wardrobe-categories', '/wardrobe'],
    ['member/edit', '/membership'],
  ];
  for (const [editor, path] of editors) {
    const route = '/pages/' + editor + '?id=9223372036854775807';
    const menus = [{ path, meta: { menuId: 'records-fixture' } }];
    assert.equal(matchesNativeMenu(route, path), true, editor);
    assert.deepEqual(lockedMenuPaths(route, menus, ['records-fixture']), [path]);
  }
  assert.equal(matchesNativeMenu('/pages/records/movie-edit', '/record/read'), false);
});

test('时迹桌面新增与详情继承时迹及其父级菜单锁', () => {
  const tree = [{ path: '/time', meta: { menuId: 'parent' }, children: [
    { path: '/time/time-tracker', meta: { menuId: 'leaf' } },
  ] }];
  for (const query of ['date=2026-12-25', 'id=9223372036854775807']) {
    const url = '/pages/time/edit?' + query;
    for (const lock of ['parent', 'leaf']) assert.deepEqual(lockedMenuPaths(url, tree, [lock]), ['/time/time-tracker']);
  }
});

test('每日状态的月历和统计使用记录菜单的二级锁', () => {
  const tree = [{ path: '/record', meta: { menuId: '1500' }, children: [
    { path: '/record/daily-status', meta: { menuId: '1514' } },
  ] }];
  for (const url of ['/pages/daily-status/index', '/pages/daily-status/stats?month=2026-12']) {
    assert.equal(matchesNativeMenu(url, '/record/daily-status'), true);
    assert.deepEqual(lockedMenuPaths(url, tree, ['1514']), ['/record/daily-status']);
    // 父菜单的锁沿树继承，解锁检查使用命中的页面路径。
    assert.deepEqual(lockedMenuPaths(url, tree, ['1500']), ['/record/daily-status']);
    assert.deepEqual(lockedMenuPaths(url, tree, ['1501']), []);
  }
});
