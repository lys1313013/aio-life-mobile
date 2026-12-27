export function readNavigationCapsule() {
  // #ifdef MP-WEIXIN
  const platform = uni.getDeviceInfo().platform;
  const desktop = platform === 'windows' || platform === 'mac' || platform === 'ohos_pc';
  return { ...uni.getMenuButtonBoundingClientRect(), desktop };
  // #endif
  // #ifndef MP-WEIXIN
  return null;
  // #endif
}

// 几何约束：状态栏不可覆盖，导航控件至少 44px，微信胶囊按实际位置避让。
export function navigationLayout(windowInfo, capsule, spacing, spacerOnly = false) {
  const statusBarHeight = Math.max(0, windowInfo.statusBarHeight || 0);
  const windowWidth = windowInfo.windowWidth || 375;
  // 无胶囊且没有标题、操作栏时，只需避让状态栏。
  if (spacerOnly && !capsule) return { statusBarHeight, navigationHeight: 0, rightInset: spacing.page };
  const validCapsule = capsule && capsule.height > 0 && capsule.width > 0
    && capsule.top >= statusBarHeight && capsule.left > spacing.page
    && capsule.right <= windowWidth;
  // 电脑微信的独立标题栏在内容窗口之外，不能把宿主返回的模拟胶囊再算进页面。
  // 窗口从顶部开始且胶囊覆盖首行中心时，仍保留其点击区域。
  if (capsule?.desktop && (windowInfo.screenTop > 0 || !validCapsule
    || capsule.top >= spacing.controlMin / 2)) {
    return { statusBarHeight: 0, navigationHeight: spacerOnly ? 0 : spacing.controlMin, rightInset: spacing.page };
  }
  const navigationHeight = validCapsule
    ? Math.max(spacing.controlMin, capsule.height + (capsule.top - statusBarHeight) * 2)
    : 48;
  // API 尚未返回有效尺寸时也保留常规胶囊宽度，避免控件进入系统点击区。
  const rightInset = capsule
    ? (validCapsule ? windowWidth - capsule.left + spacing.inline : 96 + spacing.inline)
    : spacing.page;
  return { statusBarHeight, navigationHeight, rightInset };
}

// 与 _tab-bar.scss 的 tablet 断点保持一致，返回包含悬空间距的高度。
export function tabBarHeight(info, spacing, compact = false) {
  const tablet = info.windowWidth >= spacing.tabBarTabletMinSide
    && info.windowHeight >= spacing.tabBarTabletMinSide && info.windowWidth <= spacing.tabBarTabletMaxWidth;
  if (compact) return (tablet ? spacing.tabBarTabletCompactHeight : spacing.tabBarCompactHeight) + spacing.tabBarBottom;
  return tablet ? spacing.tabBarTabletHeight : spacing.tabBarHeight;
}

// 旋转时微信可能已经更新屏幕尺寸，安全区仍是上一方向的矩形。
// 如果矩形越界或把超过四分之一窗口算作手势区，保留上一帧有效值。
export function weixinWindowBottom(info) {
  const inset = info.safeAreaInsets?.bottom ?? 0;
  if (!Number.isFinite(inset) || inset < 0 || info.safeArea?.right > info.screenWidth) return null;
  const outside = Math.max(0, (info.screenHeight ?? info.windowHeight) - (info.screenTop ?? 0) - info.windowHeight);
  const overlap = Math.max(0, inset - outside);
  return overlap > info.windowHeight / 4 ? null : overlap;
}

// 悬浮底栏至少保留一半的窗口内手势区，限制大安全区下的下移量。
export function weixinTabSafeBottom(info, spacing, previous = 0) {
  const overlap = weixinWindowBottom(info);
  if (overlap === null) return previous;
  return overlap - Math.min(Math.floor(overlap / 2), spacing.tabBarMaxDrop);
}

// 首次绘制与后续测量共用导航的换行规则，页面可在异步测量前预留正文高度。
export function navigationContentLayout(windowInfo, capsule, spacing, options) {
  const layout = navigationLayout(windowInfo, capsule, spacing, options.spacerOnly);
  const windowWidth = windowInfo.windowWidth || 375;
  const contentMaxWidth = options.contentMaxWidth ?? spacing.contentMax;
  const outer = Math.max(0, (windowWidth - contentMaxWidth) / 2);
  const leftInset = spacing.page + Math.max(outer, windowInfo.safeAreaInsets?.left || 0);
  const rightInset = Math.max(layout.rightInset, spacing.page + Math.max(outer, windowInfo.safeAreaInsets?.right || 0));
  // 无标题且没有其他正文时，返回按钮与操作组之间不预留标题两侧的间距。
  const actionsOnly = options.title === '' && !options.contentMinWidth && options.actionsMinWidth > 0;
  const backWidth = options.back ? spacing.controlMin + (actionsOnly ? 0 : spacing.detail) : 0;
  const availableWidth = windowWidth - leftInset - rightInset - backWidth;
  const actionsWidth = (actionsOnly ? 0 : spacing.inline) + options.actionsMinWidth;
  const wrapActions = options.actionsMinWidth > 0 && availableWidth < (options.contentMinWidth ?? 0) + actionsWidth;
  const actionsHeight = spacing.controlMin + (options.compactActions ? 0 : spacing.detail);
  return { ...layout, leftInset, rightInset, availableWidth, actionsOnly, wrapActions, actionsHeight,
    headerHeight: layout.navigationHeight + (wrapActions ? actionsHeight : 0) };
}
