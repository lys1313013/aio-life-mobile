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
    item('3', '/time/my-categories', '个人分类'), item('4', '/time/category-admin', '公共分类'),
    item('5', '/system/menu', '菜单配置'), item('6', '/record/exercise', '运动'),
    item('7', '/profile', '个人中心'), item('8', '/my-hub/device', '   '),
    item('9', '/wardrobe', '衣橱'),
  ];
  const title = url => nativeMenuTitle(url, menus);
  assert.equal(title('/pages/records/library?title=xxx&kind=read'), '我的书架');
  assert.equal(title('/pages/records/library?kind=movie'), '电影院');
  assert.equal(title('/pages/categories/index'), '个人分类');
  assert.equal(title('/pages/categories/index?admin=1'), '公共分类');
  assert.equal(title('/pages/admin/index?kind=menus'), '菜单配置');
  assert.equal(title('/pages/records/exercise'), '运动');
  for (const url of ['/pages/records/library', '/pages/admin/index?kind=users', '/pages/records/read-edit?id=2',
    '/pages/records/ranking?kind=read', '/pages/profile/index', '/pages/goods/devices',
    '/pages/goods/wardrobe', '/pages/goods/wardrobe-edit?id=2', '/pages/goods/wardrobe-outfit']) assert.equal(title(url), '');
});

test('分类详情沿用原菜单和上级锁，导航标题由类型决定', () => {
  const path = '/my-hub/exercise/category-config';
  const menus = [{ path: '/profile/category-management', meta: { menuId: '2201' }, children: [
    { path, meta: { menuId: '1508' } },
  ] }];
  for (const type of ['exercise_type', 'exp_type', 'income_type', 'pay_type', 'device_type', 'household_type']) {
    const url = '/pages/records/categories?dictType=' + type;
    assert.equal(nativeMenuTitle(url, [item('1508', path, '通用分类')]), '');
    assert.deepEqual(lockedMenuPaths(url, menus, ['1508']), [path]);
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

test("消息中心不在全部目录和搜索中显示，也不保留空卡片", () => {
  const message = item("9", "/message", "消息中心");
  const catalog = buildCatalog([message], { menus: [menu("9", message.title)], hiddenMenuIds: [] });
  assert.deepEqual(catalogSections(catalog), []);
  assert.deepEqual(catalogSections(catalog, "消息"), []);
  assert.equal(nativeDestination(message.path), "/pages/messages/index");
  assert.equal(visibleQuickLinks([{ menuId: "9", isEnabled: 1 }], catalog)[0].path, message.path);
});

test("个人和管理员分类都移出全部目录和搜索，保留原生映射", () => {
  const entries = [item("1508", "/my-hub/exercise/category-config", "通用分类"), item("1303", "/time/my-categories", "时迹分类"), item("1304", "/time/category-admin", "时迹分类")];
  const prefs = { menus: [menu("personal", "分类管理", [menu("1508", "通用分类"), menu("1303", "时迹分类")]), menu("system", "系统管理", [menu("1304", "时迹分类")])], hiddenMenuIds: [] };
  const catalog = buildCatalog(entries, prefs);
  assert.equal(catalog.length, 3);
  assert.deepEqual(catalogSections(catalog), []);
  assert.deepEqual(catalogSections(catalog, "分类"), []);
  assert.equal(visibleQuickLinks([{menuId:"1303",isEnabled:1,sortOrder:0}], catalog)[0].menuId, "1303");
});

test("会员平台继承系统管理菜单锁，不再提供独立菜单", () => {
  const url = "/pages/admin/membership-providers";
  const menus = [{ path: "/system", meta: { menuId: "1900" } }, { path: "/membership", meta: { menuId: "1703" } }];
  assert.equal(nativeDestination("/system/membership-providers"), "");
  assert.deepEqual(lockedMenuPaths(url, menus, ["1900"]), ["/system"]);
  assert.deepEqual(lockedMenuPaths(url, menus, ["1703"]), []);
  assert.deepEqual(lockedMenuPaths("/pages/member/index", menus, ["1900"]), []);
});

test("AI 接入和密钥从全部目录与搜索移除，保留原生路由、快捷导航和菜单锁", () => {
  const tools = item("2301", "/mcp/tools", "连接器（MCP）");
  const keys = item("2304", "/mcp/api-keys", "API Key 管理");
  const prefs = {
    menus: [menu("2300", "AI 接入", [menu("2301", tools.title), menu("2304", keys.title)]), menu("7", "阅读")],
    hiddenMenuIds: [],
  };
  const catalog = buildCatalog([tools, keys, item("7", "/record/read")], prefs);
  assert.deepEqual(catalogSections(catalog).map(section => section.items.map(row => row.title)), [["阅读"]]);
  for (const query of ["AI 接入", "连接器", "mcp", "API Key"]) {
    assert.deepEqual(catalogSections(catalog, query), []);
  }
  const locks = [{ path: "/ai", meta: { menuId: "2300" }, children: [
    { path: tools.path, meta: { menuId: tools.menuId } },
    { path: keys.path, meta: { menuId: keys.menuId } },
  ] }];
  for (const [entry, url] of [[tools, "/pages/mcp/index"], [keys, "/pages/mcp/api-keys"]]) {
    assert.equal(nativeDestination(entry.path), url);
    assert.deepEqual(lockedMenuPaths(url, locks, ["2300"]), [entry.path]);
    assert.deepEqual(lockedMenuPaths(url, locks, [entry.menuId]), [entry.path]);
    assert.equal(visibleQuickLinks([{ menuId: entry.menuId, isEnabled: 1 }], catalog)[0].path, entry.path);
  }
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
