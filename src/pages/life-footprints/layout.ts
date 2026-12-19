import { navigationLayout, weixinWindowBottom } from '../../services/navigation-layout.ts';
import spacing from '../../styles/spacing.json';

export type Panel = 'timeline' | 'stats' | '';

/** 地图始终铺满窗口。投影、错误提示和地图工具共用面板以外的可见范围。 */
export function footprintLayout(info, capsule, panel: Panel, expanded: boolean) {
  const { windowWidth: width, windowHeight: height } = info;
  const nav = navigationLayout(info, capsule, spacing);
  const top = capsule
    ? nav.statusBarHeight + (nav.navigationHeight - spacing.controlMin) / 2
    : nav.statusBarHeight + spacing.page;
  const safe = capsule ? weixinWindowBottom(info) ?? 0 : info.safeAreaInsets?.bottom || 0;
  const controlsTop = top + spacing.controlMin + spacing.inline;
  const dockBottom = Math.max(safe + spacing.page, spacing.overlayBlock + spacing.inline);
  const wide = width >= 720 || (width >= 560 && width > height);
  const sideWidth = Math.min(400, Math.round(width * 0.44));
  const sheetHeight = Math.round(height * (panel === 'stats' ? 0.62 : 0.45));
  const sheet = !expanded && wide;
  const panelHeight = expanded ? height : wide ? height - controlsTop - spacing.page - safe : sheetHeight;
  const insets = {
    top: controlsTop,
    left: panel && wide ? spacing.page + sideWidth + spacing.inline : 0,
    bottom: panel && !wide ? sheetHeight + spacing.inline
      : panel ? safe + spacing.page : dockBottom + spacing.controlMin + spacing.inline,
  };
  return {
    wide, top, statusBarHeight: nav.statusBarHeight, right: nav.rightInset, dockBottom, insets,
    zoom: height - insets.top - insets.bottom >= spacing.controlMin * 4 + spacing.inline,
    feed: {
      left: (sheet ? spacing.page : 0) + 'px',
      bottom: (sheet ? safe + spacing.page : 0) + 'px',
      width: (sheet ? sideWidth : width) + 'px',
      height: panelHeight + 'px',
      paddingTop: (expanded ? controlsTop : 0) + 'px',
      paddingBottom: (sheet ? 0 : safe) + 'px',
    },
  };
}
