import { request } from "./api.ts";
import { menuVisuals } from './menu-visuals.ts'
// #ifdef MP-WEIXIN
import { loadQuickNavCandidates } from './quick-nav-candidates.ts'
// #endif
export { cacheLifeCatalog, readCachedLifeCatalog } from './life-catalog-cache.ts';
import {
  buildCatalog,
  quickLinkPayload,
  readQuickLinks,
} from "./life-catalog.ts";

export async function loadLifeCatalog(preload = false) {
  // #ifdef MP-WEIXIN
  if (preload) {
    // 与首页共享候选菜单。后台请求遇到菜单锁时交给实际打开页面后的请求处理。
    const silent = (path: string) => request(path, 'GET', null, true, null, true)
    const [candidates, preferences] = await Promise.all([
      loadQuickNavCandidates(silent), silent('/menu/preferences?client=mobile'),
    ])
    return buildCatalog(candidates, preferences)
  }
  // #endif
  const [candidates, preferences] = await Promise.all([
    request("/quick-nav/candidates?client=mobile"),
    request("/menu/preferences?client=mobile"),
  ]);
  void menuVisuals.load(request)
  return buildCatalog(candidates, preferences);
}
export async function loadLifeQuickLinks() {
  return readQuickLinks(await request("/quick-nav/my?client=mobile"));
}
export async function saveLifeQuickLinks(items) {
  return readQuickLinks(
    await request("/quick-nav/my?client=mobile", "POST", { items: quickLinkPayload(items) }),
  );
}
