// 目录只整理服务端返回的授权菜单，不凭空补齐入口。
export const QUICK_NAV_MAX = 15;
export const MCP_TOOLS_MENU = "/mcp/tools";
export const API_KEYS_MENU = "/mcp/api-keys";
export const adminCategoryPaths = {
  time: "/time/category-admin",
  general: "/system",
  wardrobe: "/system/wardrobe-categories",
};
// 系统管理提供公共字典和会员平台的授权，不作为分类页跳转，也不能从管理目录中过滤整个分组。
export const adminCategoryMenus = [adminCategoryPaths.time, adminCategoryPaths.wardrobe];
export const adminDictionaryPage = "/pages/admin/index?kind=user-dict";
export const adminProvidersPage = "/pages/admin/membership-providers";
const nativePages = {
  "/profile/achievement": "/pages/records/achievement",
  "/record/daily-status": "/pages/daily-status/index",
  "/record/life-footprints": "/pages/life-footprints/index",
  "/record/body-profile": "/pages/body-profile/index",
  "/time/dashboard": "/pages/time/dashboard",
  "/record/feedback": "/pages/records/feedback",
  "/my-hub/feedback": "/pages/records/feedback",
  "/record/device": "/pages/goods/devices",
  "/my-hub/device": "/pages/goods/devices",
  "/record/movie": "/pages/records/library?kind=movie",
  "/my-hub/movie": "/pages/records/library?kind=movie",
  "/record/read": "/pages/records/library?kind=read",
  "/my-hub/read-record": "/pages/records/library?kind=read",
  "/record/exercise": "/pages/records/exercise",
  "/my-hub/exercise": "/pages/records/exercise",
  "/my-hub/exercise/category-config": "/pages/records/categories",
  "/record/event-records": "/pages/records/activity",
  "/my-hub/event-record": "/pages/records/activity",
  "/record/videoWatch": "/pages/records/video",
  "/my-hub/videoWatch": "/pages/records/video",
  "/record/weread": "/pages/records/weread",
  "/my-hub/weread": "/pages/records/weread",
  "/wardrobe": "/pages/goods/wardrobe",
  "/household": "/pages/goods/household",
  "/task/todo": "/pages/tasks/todo",
  "/task-center/todo": "/pages/tasks/todo",
  "/task/goal": "/pages/tasks/goals",
  "/task-center/goal": "/pages/tasks/goals",
  "/finance/dashboard": "/pages/finance/index",
  "/finance/income": "/pages/finance/income",
  "/finance/expense": "/pages/finance/expense",
  "/finance/import": "/pages/finance/import",
  "/finance/bank-cards": "/pages/finance/cards",
  "/finance-management/dashboard": "/pages/finance/index",
  "/finance-management/income": "/pages/finance/income",
  "/finance-management/expense": "/pages/finance/expense",
  "/finance-management/import": "/pages/finance/import",
  "/finance-management/bank-cards": "/pages/finance/cards",
  "/profile/category-management": "/pages/categories/directory",
  "/time/my-categories": "/pages/categories/index",
  [adminCategoryPaths.time]: "/pages/categories/index?admin=1",
  [MCP_TOOLS_MENU]: "/pages/mcp/index",
  [API_KEYS_MENU]: "/pages/mcp/api-keys",
  "/relationship": "/pages/relationship/index",
  "/relationship/graph": "/pages/relationship/index",
  "/password-manager": "/pages/vault/index",
  "/record/password": "/pages/vault/index",
  "/passwordP": "/pages/vault/index",
  "/message": "/pages/messages/index",
  "/record/think": "/pages/records/notes?kind=think",
  "/record/memo": "/pages/records/notes?kind=memo",
  "/record/anniversary": "/pages/records/anniversary",
  "/record/milestone": "/pages/records/milestones",
  "/record/honor": "/pages/records/honor",
  "/my-hub/think": "/pages/records/notes?kind=think",
  "/my-hub/memo": "/pages/records/notes?kind=memo",
  "/my-hub/anniversary": "/pages/records/anniversary",
  "/my-hub/milestone": "/pages/records/milestones",
  "/my-hub/honor": "/pages/records/honor",
  "/system/user": "/pages/admin/index?kind=users",
  "/system/menu": "/pages/admin/index?kind=menus",
  "/system/feedback": "/pages/admin/index?kind=feedback",
  "/system/config": "/pages/admin/index?kind=config",
  "/system/wechat-bill-rules": "/pages/admin/wechat-bill-rules",
  [adminCategoryPaths.wardrobe]: "/pages/admin/wardrobe-categories",
  "/system/bank-card-covers": "/pages/admin/bank-card-covers",
  "/system/storage": "/pages/admin/storage",
  "/system/operation-log": "/pages/admin/index?kind=operation",
  "/system/access-log": "/pages/admin/index?kind=access",
  "/config-management/sysDictType": "/pages/admin/index?kind=dict-types",
  "/config-management/sysDictData": "/pages/admin/index?kind=dict-data",
  "/coding/github": "/pages/coding/github",
  "/coding/leetcode": "/pages/coding/leetcode",
  "/coding/csdn": "/pages/coding/csdn",
  "/membership": "/pages/member/index",
  "/vben-admin/about": "/pages/about/index"
}

export function nativeDestination(path) {
  if (nativePages[path]) return nativePages[path]
  if (["/time/time-tracker", "/time/timeTracker"].includes(path))
    return "/pages/time/index";
  if (["/", "/workspace"].includes(path)) return "/pages/home/index";
  if (path === "/profile") return "/pages/profile/index";
  return "";
}

const recordEditorMenus = {
  '/pages/annual-report/index': '/pages/profile/index',
  '/pages/time/edit': '/pages/time/index',
  '/pages/messages/weekly-analysis': '/pages/messages/index',
  '/pages/body-profile/edit': '/pages/body-profile/index',
  '/pages/tasks/goal-edit': '/pages/tasks/goals',
  '/pages/tasks/task-edit': '/pages/tasks/todo',
  '/pages/finance/expense-edit': '/pages/finance/expense',
  '/pages/finance/expense-tags': '/pages/finance/expense',
  '/pages/finance/card-edit': '/pages/finance/cards',
  '/pages/daily-status/stats': '/pages/daily-status/index',
  '/pages/life-footprints/edit': '/pages/life-footprints/index',
  '/pages/records/movie-edit': '/pages/records/library?kind=movie',
  '/pages/records/video-edit': '/pages/records/video',
  '/pages/records/activity-edit': '/pages/records/activity',
  '/pages/records/honor-edit': '/pages/records/honor',
  '/pages/goods/device-edit': '/pages/goods/devices',
  '/pages/goods/wardrobe-edit': '/pages/goods/wardrobe',
  '/pages/goods/wardrobe-outfit': '/pages/goods/wardrobe',
  '/pages/goods/household-edit': '/pages/goods/household',
  '/pages/goods/wardrobe-categories': '/pages/goods/wardrobe',
  '/pages/member/edit': '/pages/member/index',
};

// 编辑/详情参数不改变所属菜单；kind、admin 等页面模式仍需精确匹配。
export function matchesNativeMenu(url, path) {
  const [page, query = ''] = url.split('?');
  if (path === adminCategoryPaths.general) {
    return page === adminProvidersPage || matchesMenuDestination(page, query, adminDictionaryPage);
  }
  const destination = nativeDestination(path);
  if (!destination) return false;
  if (page === '/pages/records/ranking') {
    const kind = query.split('&').find(value => value.startsWith('kind='));
    return (kind === 'kind=read' || kind === 'kind=movie') && matchesNativeMenu('/pages/records/library?' + kind, path);
  }
  if (recordEditorMenus[page]) return matchesNativeMenu(recordEditorMenus[page], path);
  if (page === '/pages/records/read-edit') return matchesNativeMenu('/pages/records/library?kind=read', path);
  if (page === '/pages/records/note-edit') return matchesNativeMenu('/pages/records/notes?kind=memo', path);
  if (page === '/pages/relationship/person' || page === '/pages/relationship/person-edit') return matchesNativeMenu('/pages/relationship/index', path);
  // 日历明细继承所属业务菜单；收支概览同时要求收入、支出权限。
  if (page === '/pages/finance/calendar-details') {
    const kind = query.split('&').find(value => value.startsWith('kind='))?.slice(5);
    const targets = kind === 'finance' ? ['/pages/finance/index', '/pages/finance/income', '/pages/finance/expense'] : kind === 'income' || kind === 'expense' ? ['/pages/finance/' + kind] : [];
    return targets.some(target => matchesNativeMenu(target, path));
  }
  return matchesMenuDestination(page, query, destination);
}

function matchesMenuDestination(page, query, destination) {
  const [target, required = ''] = destination.split('?');
  if (page !== target) return false;
  const values = query.split('&');
  if ((target === '/pages/categories/index' || target === '/pages/categories/directory') && values.includes('admin=1') !== required.split('&').includes('admin=1')) return false;
  return !required || required.split('&').every((value) => values.includes(value));
}

// 只有菜单入口页使用菜单名称。编辑、榜单等页面继承权限，保留各自的标题。
export function nativeMenuTitle(url, menus) {
  const [page, query = ''] = url.split('?');
  // 六种分类共用授权菜单，标题由当前字典类型决定。
  if (page === '/pages/records/categories') return '';
  // 衣物和搭配共用无标题导航，菜单刷新也不回填浏览器标题。
  if (page === '/pages/goods/wardrobe') return '';
  for (const menu of menus) {
    // 底栏四个固定入口不随业务菜单改名。
    const destination = nativePages[menu?.path];
    if (typeof destination !== 'string' || !matchesMenuDestination(page, query, destination)) continue;
    if (typeof menu.title === 'string' && menu.title.trim()) return menu.title.trim();
  }
  return '';
}

export function isBusinessDestination(url) {
  // 首页外壳承载登录落地和底栏，首页数据仍由各卡片按菜单锁检查。
  return [...Object.keys(nativePages), adminCategoryPaths.general, '/time/time-tracker', '/profile']
    .some((path) => matchesNativeMenu(url, path));
}

export function lockedMenuPaths(url, menus, lockedIds) {
  if (!Array.isArray(menus) || !Array.isArray(lockedIds) || lockedIds.some((id) => typeof id !== 'string'))
    throw new Error('菜单锁数据异常，请重试');
  const ids = new Set(lockedIds);
  const paths = new Set();
  function visit(nodes, inherited = false) {
    for (const node of nodes) {
      const locked = inherited || ids.has(node.meta?.menuId);
      if (locked && matchesNativeMenu(url, node.path)) paths.add(node.path);
      if (node.children?.length) visit(node.children, locked);
    }
  }
  visit(menus);
  return [...paths];
}

// 叶子入口由候选接口补充路由，名称、父子关系和顺序均以菜单树为准。
export function buildCatalog(candidates, preferences) {
  const invalid = () => { throw new Error("功能目录数据异常，请重试"); };
  if (!Array.isArray(candidates) || !preferences ||
      !Array.isArray(preferences.menus) || !Array.isArray(preferences.hiddenMenuIds)) invalid();
  const byId = new Map();
  for (const item of candidates) {
    if (!item || typeof item.menuId !== "string" || !item.menuId ||
        typeof item.path !== "string" || typeof item.title !== "string") invalid();
    if (!byId.has(item.menuId)) byId.set(item.menuId, item);
  }
  const hidden = new Set(preferences.hiddenMenuIds);
  const seen = new Set();
  const result = [];
  function visit(nodes, ancestors = []) {
    for (const node of nodes) {
      if (!node || typeof node.id !== "string" || !node.id ||
          typeof node.title !== "string" ||
          (node.children != null && !Array.isArray(node.children))) invalid();
      if (hidden.has(node.id) || seen.has(node.id)) continue;
      seen.add(node.id);
      if (node.children?.length) {
        visit(node.children, [...ancestors, { menuId: node.id, title: node.title }]);
        continue;
      }
      const item = byId.get(node.id);
      if (!item || !item.path.startsWith("/") || item.path.startsWith("//") ||
          /[\\\s?#]/.test(item.path)) continue;
      // 首页由底栏进入；成就图鉴、关于与个人分类统一从“我”进入。
      // 菜单路径可由管理端调整，不能只依赖初始数据中的首页路径。
      const destination = nativeDestination(item.path);
      if (["/pages/home/index", "/pages/about/index", "/pages/records/achievement"].includes(destination) ||
          ["首页", "主页", "关于"].includes(node.title.trim())) continue;
      result.push({
        ...item,
        title: node.title,
        ancestors,
        parentTitle: ancestors.map((parent) => parent.title).join(" / "),
        icon: item.icon || "lucide:layout-dashboard",
        color: item.color || "",
        native: !!destination,
      });
    }
  }
  visit(preferences.menus);
  return result;
}

function normalized(value) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

// 与 Web 使用同一优先级。多词必须全部命中，同级保持服务端菜单顺序。
export function searchMenus(catalog, query, keywords = null) {
  const key = normalized(query);
  if (!key) return catalog;
  const words = key.split(" ");
  const results = [];
  for (const item of catalog) {
    if (keywords && !keywords.has(item.menuId)) continue;
    const title = normalized(item.title);
    const aliases = (keywords?.get(item.menuId) ?? item.searchKeywords ?? []).map(normalized);
    const parent = normalized(item.parentTitle || "");
    const parentAliases = (item.ancestors || []).flatMap(group => keywords?.get(group.menuId) || []).map(normalized);
    const score = word => {
      if (title === word) return 5;
      if (aliases.includes(word)) return 4;
      if (title.includes(word)) return 3;
      if (aliases.some(alias => alias.includes(word))) return 2;
      return parent.includes(word) || parentAliases.some(alias => alias.includes(word)) ? 1 : 0;
    };
    const rank = words.length === 1 ? score(key) : Math.max(score(key), Math.min(...words.map(score)));
    if (rank) results.push({ item, rank });
  }
  return results.sort((a, b) => b.rank - a.rank).map(row => row.item);
}

export function catalogSections(catalog, query = "", keywords = null) {
  const roots = [];
  const groups = new Map();
  // 快捷导航和菜单锁仍使用原目录，搜索只能缩小当前可展示范围。
  const visible = catalog.filter(item =>
    item.path !== MCP_TOOLS_MENU && item.path !== API_KEYS_MENU && !adminCategoryMenus.includes(item.path)
    && !["/pages/records/categories", "/pages/categories/index", "/pages/messages/index"].includes(nativeDestination(item.path)),
  );
  for (const item of searchMenus(visible, query, keywords)) {
    let siblings = roots;
    // 搜索结果直达叶子；平时完整保留服务端配置的子菜单层级。
    const ancestors = query.trim() ? item.ancestors.slice(0, 1) : item.ancestors;
    for (const parent of ancestors) {
      let group = groups.get(parent.menuId);
      if (!group) {
        group = { ...parent, icon: "lucide:folder", color: "", children: [] };
        groups.set(parent.menuId, group);
        siblings.push(group);
      }
      siblings = group.children;
    }
    siblings.push(item);
  }
  const sections = [];
  for (const root of roots) {
    if (root.children) {
      sections.push({ menuId: root.menuId, title: root.title, items: root.children });
    } else {
      // 顶层叶子不附加自定义组名，且保留它在树中的位置。
      const previous = sections[sections.length - 1];
      if (previous && !previous.title) previous.items.push(root);
      else sections.push({ menuId: root.menuId, title: "", items: [root] });
    }
  }
  return sections;
}

export function readQuickLinks(data) {
  if (
    !Array.isArray(data) ||
    data.length > QUICK_NAV_MAX ||
    data.some(
      (item) =>
        !item ||
        typeof item.menuId !== "string" ||
        !item.menuId ||
        ![0, 1].includes(item.isEnabled),
    )
  )
    throw new Error("常用功能数据异常，请重试");
  return [...data].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function visibleQuickLinks(saved, catalog) {
  return saved
    .filter((item) => item.isEnabled === 1)
    .flatMap((item) => {
      const entry = catalog.find(
        (candidate) => candidate.menuId === item.menuId,
      );
      return entry ? [entry] : [];
    });
}

export function quickLinkPayload(items) {
  if (items.length > QUICK_NAV_MAX) throw new Error(`常用功能最多 ${QUICK_NAV_MAX} 项`);
  if (new Set(items.map((item) => item.menuId)).size !== items.length)
    throw new Error("常用功能不能重复");
  return items.map((item, index) => ({
    menuId: item.menuId,
    isEnabled: item.isEnabled,
    sortOrder: index,
  }));
}
