import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
const source = await readFile(
  new URL("../src/services/life-catalog.ts", import.meta.url),
  "utf8",
);
const {
  buildCatalog,
  catalogSections,
  searchMenus,
  nativeDestination,
  nativeMenuTitle,
  lockedMenuPaths,
  readQuickLinks,
  visibleQuickLinks,
  quickLinkPayload,
  QUICK_NAV_MAX,
} = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
);
const item = (menuId, path, title = path) => ({ menuId, path, title });
const menu = (id, title, children = []) => ({ id, title, children });
test('导航标题按菜单入口及页面模式解析，附加查询不改变菜单，子页不继承标题', () => {
  const menus = [
    item('1', '/record/movie', '电影院'), item('2', '/record/read', ' 我的书架 '),
    item('3', '/profile/category-management', '分类管理'), item('4', '/system', '系统管理'),
    item('5', '/system/menu', '菜单配置'), item('6', '/record/exercise', '运动'),
    item('7', '/profile', '个人中心'), item('8', '/my-hub/device', '   '),
    item('9', '/wardrobe', '衣橱'),
  ];
  const title = url => nativeMenuTitle(url, menus);
  assert.equal(title('/pages/records/library?title=xxx&kind=read'), '我的书架');
  assert.equal(title('/pages/records/library?kind=movie'), '电影院');
  assert.equal(title('/pages/categories/index'), '');
  assert.equal(title('/pages/categories/index?admin=1'), '');
  assert.equal(title('/pages/admin/index?kind=menus'), '菜单配置');
  assert.equal(title('/pages/records/exercise'), '运动');
  for (const url of ['/pages/records/library', '/pages/admin/index?kind=users', '/pages/records/read-edit?id=2',
    '/pages/records/ranking?kind=read', '/pages/profile/index', '/pages/goods/devices',
    '/pages/goods/wardrobe', '/pages/goods/wardrobe-edit?id=2', '/pages/goods/wardrobe-outfit']) assert.equal(title(url), '');
});

test('分类详情沿用原菜单和上级锁，导航标题由类型决定', () => {
  const path = '/profile/category-management';
  const menus = [{ path, meta: { menuId: '2201' } }];
  for (const type of ['exercise_type', 'exp_type', 'income_type', 'pay_type', 'device_type', 'household_type']) {
    const url = '/pages/records/categories?dictType=' + type;
    assert.equal(nativeMenuTitle(url, [item('2201', path, '通用分类')]), '');
    assert.deepEqual(lockedMenuPaths(url, menus, ['1508']), []);
    assert.deepEqual(lockedMenuPaths(url, menus, ['2201']), [path]);
    assert.deepEqual(lockedMenuPaths(url, menus, ['1303']), []);
  }
});

test("生活用品按服务端配置显示在资产下，支持原生跳转并尊重个人隐藏设置", () => {
  const entries = [item("1703", "/membership"), item("1704", "/household")];
  const prefs = { menus: [menu("1700", "资产", [menu("1703", "订阅"), menu("1704", "生活用品")])], hiddenMenuIds: [] };
  const [assets] = catalogSections(buildCatalog(entries, prefs));
  assert.equal(assets.title, "资产");
  assert.deepEqual(assets.items.map(i => i.title), ["订阅", "生活用品"]);
  assert.equal(nativeDestination(assets.items[1].path), "/pages/goods/household");
  prefs.hiddenMenuIds.push("1704");
  assert.deepEqual(catalogSections(buildCatalog(entries, prefs))[0].items.map(i => i.title), ["订阅"]);
});
test("按菜单树授权、隐藏父级、过滤危险路径，ID 不转数字", () => {
  const entries = [item("9223372036854775807", "/record/read", "阅读"),
    item("hidden", "/record/memo"), item("admin", "/system/menu"),
    item("bad", "//evil.test"), item("orphan", "/record/think"),
    item("home", "/analytics"), item("workspace", "/workspace"), item("about", "/vben-admin/about")];
  const prefs = { menus: [menu("parent", "隐藏目录", [menu("hidden", "笔记")]),
    menu("9223372036854775807", "阅读"), menu("admin", "权限菜单"), menu("bad", "危险地址"),
    menu("home", "主页"), menu("workspace", "工作台"), menu("about", "关于")], hiddenMenuIds: ["parent"] };
  assert.deepEqual(buildCatalog(entries, prefs).map((i) => i.menuId), ["9223372036854775807", "admin"]);
  assert.throws(() => buildCatalog([item(9223372036854775807, "/record/read")], prefs));
  assert.throws(() => buildCatalog(null, prefs));
  assert.throws(() => buildCatalog([], { menus: [menu(123, "错误")], hiddenMenuIds: [] }));
  assert.deepEqual(buildCatalog(entries, { menus: [], hiddenMenuIds: [] }), []);
});
test("分组、重名组、嵌套、顺序和名称来自配置，搜索直达且无重复入口", () => {
  const entries = [item("1", "/finance/expense", "旧名称"), item("2", "/finance/bank-cards", "银行卡"),
    item("3", "/coding/github", "GitHub"), item("4", "/record/read", "阅读")];
  const prefs = { menus: [menu("root", "自定义生活", [menu("3", "GitHub"),
    menu("nested", "我的账本", [menu("deep", "收支", [menu("1", "日常支出")]), menu("2", "银行卡")])]),
    menu("other", "自定义生活", [menu("4", "阅读")])], hiddenMenuIds: [] };
  const catalog = buildCatalog(entries, prefs);
  assert.deepEqual(catalog.map((i) => i.menuId), ["3", "1", "2", "4"]);
  const sections = catalogSections(catalog);
  assert.deepEqual(sections.map((s) => [s.menuId, s.title]), [["root", "自定义生活"], ["other", "自定义生活"]]);
  assert.equal(sections[0].items[1].title, "我的账本");
  assert.equal(sections[0].items[1].children[0].children[0].title, "日常支出");
  assert.equal(sections[0].items[1].children[1].menuId, "2");
  assert.equal(catalogSections(catalog, " 支出 ")[0].items[0].menuId, "1");
  assert.equal(catalogSections(catalog, "GITHUB")[0].items[0].menuId, "3");
  assert.deepEqual(catalogSections(catalog, "我的账本")[0].items.map((i) => i.menuId), ["1", "2"]);
  assert.deepEqual(catalogSections(catalog, "不存在"), []);
  prefs.hiddenMenuIds = ["1", "2"];
  assert.deepEqual(catalogSections(buildCatalog(entries, prefs))[0].items.map((i) => i.menuId), ["3"]);
});
test("顶层叶子无额外组名，配置改变后同步名称和顺序", () => {
  const entries = [item("1", "/finance/expense", "支出"), item("2", "/coding/github", "GitHub")];
  const prefs = { menus: [menu("1", "支出"), menu("2", "GitHub")], hiddenMenuIds: [] };
  assert.equal(catalogSections(buildCatalog(entries, prefs))[0].title, "");
  prefs.menus = [menu("new", "用户配置的新分组", [menu("2", "GitHub"), menu("1", "支出")])];
  const sections = catalogSections(buildCatalog(entries, prefs));
  assert.equal(sections[0].title, "用户配置的新分组");
  assert.deepEqual(sections[0].items.map((i) => i.menuId), ["2", "1"]);
});
test("首页和关于使用自定义路径或嵌套分组时仍排除，不误伤名称包含首页的业务", () => {
  const entries = [item("home", "/custom-home", "旧名称"),
    item("main", "/", "旧名称"), item("about", "/custom-about", "旧名称"),
    item("business", "/record/home-notes", "首页设计笔记")];
  const prefs = { menus: [menu("home", "首页"), menu("group", "导航", [
    menu("main", "主页"), menu("about", "关于")]), menu("business", "首页设计笔记")], hiddenMenuIds: [] };
  const catalog = buildCatalog(entries, prefs);
  assert.deepEqual(catalog.map((entry) => entry.menuId), ["business"]);
  assert.deepEqual(catalogSections(catalog).map((section) => section.title), [""]);
});
test("常用项显示授权启用项，保存保留停用和目录外配置、顺序及长 ID", () => {
  const saved = readQuickLinks([
    { menuId: "9223372036854775807", isEnabled: 0, sortOrder: 4 },
    { menuId: "a", isEnabled: 1, sortOrder: 1 },
    { menuId: "revoked", isEnabled: 1, sortOrder: 2 },
  ]);
  assert.deepEqual(
    visibleQuickLinks(saved, [item("a", "/record/read")]).map((i) => i.menuId),
    ["a"],
  );
  assert.deepEqual(quickLinkPayload(saved), [
    { menuId: "a", isEnabled: 1, sortOrder: 0 },
    { menuId: "revoked", isEnabled: 1, sortOrder: 1 },
    { menuId: "9223372036854775807", isEnabled: 0, sortOrder: 2 },
  ]);
  assert.equal(QUICK_NAV_MAX, 15);
  assert.equal(quickLinkPayload(Array.from({ length: 15 }, (_, i) => ({ menuId: String(i), isEnabled: 1 }))).length, 15);
  assert.throws(() =>
    quickLinkPayload(
      Array.from({ length: 16 }, (_, i) => ({ menuId: String(i), isEnabled: 1 })),
    ),
  );
  assert.throws(() => quickLinkPayload([{ menuId: "1" }, { menuId: "1" }]));
  assert.deepEqual(quickLinkPayload([]), []);
  assert.equal(nativeDestination("/time/time-tracker"), "/pages/time/index");
  assert.equal(nativeDestination("/finance/expense"), "/pages/finance/expense");
});

test("成就图鉴从我进入，全部目录和搜索仅保留荣誉", () => {
  const entries = [item("1513", "/profile/achievement", "成就图鉴"), item("1510", "/my-hub/honor", "荣誉")];
  const prefs = { menus: [menu("1513", "成就图鉴"), menu("1500", "记录", [menu("1510", "荣誉")])], hiddenMenuIds: [] };
  const catalog = buildCatalog(entries, prefs);
  assert.equal(nativeDestination("/profile/achievement"), "/pages/records/achievement");
  assert.deepEqual(catalog.map(entry => entry.menuId), ["1510"]);
  assert.deepEqual(catalogSections(catalog, "成就"), []);
});

test("消息、AI 和密钥固定直达，菜单目录不再按这七个路径二次过滤", () => {
  const fixed = [
    ["/message", "/pages/messages/index"],
    ["/mcp/tools", "/pages/mcp/index"],
    ["/mcp/api-keys", "/pages/mcp/api-keys"],
  ];
  for (const [path, page] of fixed) {
    assert.equal(nativeDestination(path), page);
    assert.deepEqual(lockedMenuPaths(page, [{ path, meta: { menuId: "old" } }], ["old"]), []);
  }
  const paths = [...fixed.map(([path]) => path), "/time/my-categories", "/time/category-admin",
    "/my-hub/exercise/category-config", "/system/wardrobe-categories"];
  const rows = paths.map((path, index) => item(String(index), path, "模拟" + index));
  const catalog = buildCatalog(rows, { menus: rows.map(row => menu(row.menuId, row.title)), hiddenMenuIds: [] });
  assert.equal(catalog.length, paths.length);
  assert.deepEqual(catalogSections(catalog, "模拟")[0].items, catalog);
  assert.deepEqual(catalogSections([], "模拟"), []);
});

test("会员平台继承系统管理菜单锁，不再提供独立菜单", () => {
  const url = "/pages/admin/membership-providers";
  const menus = [{ path: "/system", meta: { menuId: "1900" } }, { path: "/membership", meta: { menuId: "1703" } }];
  assert.equal(nativeDestination("/system/membership-providers"), "");
  assert.deepEqual(lockedMenuPaths(url, menus, ["1900"]), ["/system"]);
  assert.deepEqual(lockedMenuPaths(url, menus, ["1703"]), []);
  assert.deepEqual(lockedMenuPaths("/pages/member/index", menus, ["1900"]), []);
});

test('搜索词来自菜单，精确名称、完整别名、名称包含、别名包含、分组依次命中', () => {
  const entries = [
    { title: "一", parentTitle: "记账", menuId: "1" },
    { title: "二", searchKeywords: ["日常记账"], menuId: "2" },
    { title: "记账本", menuId: "3" },
    { title: "支出", searchKeywords: ["记账", "记一笔"], parentTitle: "财务", menuId: "4" },
    { title: "记账", menuId: "5" },
    { title: "收入", searchKeywords: ["记账"], menuId: "6" },
  ];
  const ids = (query, snapshot) => searchMenus(entries, query, snapshot).map(row => row.menuId);
  assert.deepEqual(ids(" 记账 "), ["5", "4", "6", "3", "2", "1"]);
  assert.deepEqual(ids("财务   记一笔"), ["4"]);
  assert.deepEqual(ids("记账", new Map([["4", []]])), []);
  assert.deepEqual(ids("ＶｉＰ", new Map([["4", ["vip"]]])), ["4"]);
  assert.equal(searchMenus(entries, " "), entries);
});
