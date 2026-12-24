import { webLink } from "./dashboard-format.ts";
import { nativeDestination } from "./life-catalog.ts";
import { canPushPage, pushPage } from "./page-push.ts";

let quickNavEditorRequested = false;

export function openQuickNavEditor() {
  quickNavEditorRequested = true;
  uni.switchTab({
    url: "/pages/life/index",
    fail: () => { quickNavEditorRequested = false; },
  });
}
export function takeQuickNavEditorRequest() {
  const requested = quickNavEditorRequested;
  quickNavEditorRequested = false;
  return requested;
}
// 非 Web 端没有对应页面时，返回待确认复制的地址，由当前页面展示确认框。
export function openBusinessLink(path: string): string {
  if (!canPushPage()) return '';
  const native = nativeDestination(path);
  if (native) {
    if (['/pages/home/index', '/pages/time/index', '/pages/life/index', '/pages/profile/index'].includes(native)) uni.switchTab({ url: native });
    else pushPage({ url: native });
    return '';
  }
  const url = webLink(path);
  if (!url) {
    uni.showToast({ title: "暂不支持此链接", icon: "none" });
    return '';
  }
  // 只传递页面地址，网页版自行校验登录、权限与二级锁。
  // #ifdef WEB
  window.open(url, "_blank", "noopener,noreferrer");
  return "";
  // #endif
  // #ifndef WEB
  return url;
  // #endif
}
