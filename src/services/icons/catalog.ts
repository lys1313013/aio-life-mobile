import catalog from './catalog.generated.json'

interface LocalIcon {
  body: string;
  width: number;
  height: number;
  left?: number;
  top?: number;
}

export const exerciseIconPresets = catalog.exercisePresets
export const dictIconPresets: Record<string, { icon: string; label: string }[]> = catalog.dictIconPresets
export const anniversaryIcons = catalog.anniversaryIcons
export const anniversaryIconPresets = anniversaryIcons.base.filter(item => item.quick)
export const defaultAnniversaryIcon = anniversaryIconPresets[0].icon

const icons: Record<string, LocalIcon> = catalog.icons
const anniversaryGlyphs: Record<string, LocalIcon> = catalog.anniversaryGlyphs

// 额外图形只在纪念日使用，不改变通用分类的图标枚举。
export function localIcon(name: string) {
  return icons[name] || anniversaryGlyphs[name]
}

// H5 和微信产物会由构建插件将扩展目录和图形拆到同一个异步模块。
type SplitCatalog = {
  isDeferredAnniversaryIcon?: (icon: string) => boolean
  loadAnniversaryGlyphs: () => Promise<void>
  installAnniversaryGlyphs: (payload: unknown) => void
}
const split = catalog as unknown as SplitCatalog
export const isDeferredAnniversaryIcon = split.isDeferredAnniversaryIcon

export async function installAnniversaryGlyphs() {
  // #ifdef MP-WEIXIN
  const payload = await require.async('../../pages/records/anniversary-glyphs.js')
  split.installAnniversaryGlyphs(payload)
  // #endif
  // #ifdef WEB
  await split.loadAnniversaryGlyphs()
  // #endif
}

export default { icons }
