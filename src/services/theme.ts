import { computed, reactive } from 'vue'
import colors from '../theme.json'
import tabs from './tab-bar.generated.json'

export type ThemeAppearance = 'light' | 'dark'
export type ThemeMode = 'system' | ThemeAppearance
const storageKey = 'aio-life-mobile.theme.v1'

function createThemeRuntime() {
  return {
    theme: reactive({ mode: 'system' as ThemeMode, system: 'light' }),
    initialized: false,
    apply: applyNativeTheme
  }
}

function getThemeRuntime(): ReturnType<typeof createThemeRuntime> {
  // #ifdef WEB
  // Vite 只重建当前页时，缓存 Tab 和系统主题监听仍引用旧模块。
  // 保留同一个响应式对象和注册状态，监听回调使用最新的配色及菜单。
  if (import.meta.hot) {
    const shared = import.meta.hot.data.themeRuntime ??= createThemeRuntime()
    shared.apply = applyNativeTheme
    return shared
  }
  // #endif
  return createThemeRuntime()
}

const runtime = getThemeRuntime()
export const theme = runtime.theme
export const isDark = computed(
  () => (theme.mode === 'system' ? theme.system : theme.mode) === 'dark'
)
// 微信 page-meta 与页面外壳共用当前主题，避免系统主题与手动主题不一致。
export const pageBackgroundColor = computed(
  () => (isDark.value ? colors.dark : colors.light).backgroundColor
)
export function themePalette(appearance?: ThemeAppearance) {
  return isThemeDark(appearance) ? colors.dark : colors.light
}

// 与底栏资源生成器的深色文件名一致；微信页面底栏和 H5 / App 共用。
export function tabIconPath(path: string, dark: boolean): string {
  return dark ? path.replace(/\.png$/, '-dark.png') : path
}

// #ifdef MP-WEIXIN
// 路由相同也可能是 reLaunch 后的新窗口，按页面实例记录，不延长其生命周期。
type WindowTheme = { dark: boolean; navigation: boolean; background: boolean }
let windowThemes = new WeakMap<object, WindowTheme>()

// iPhone 录屏中，同一页的深浅色交替间隔可达 1.1 秒。只合并微信的外观通知，
// 首屏读取和用户手动选择保持同步，避免每次通知都重绘页面并回写原生窗口。
function listenForIosWeixinTheme(apply: (appearance: ThemeAppearance) => void) {
  const settleMs = 1250
  let hidden = false
  let timer: ReturnType<typeof setTimeout> | undefined
  function schedule() {
    if (hidden) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      const current = uni.getAppBaseInfo().theme
      if ((current === 'light' || current === 'dark') && current !== theme.system) {
        apply(current)
      }
    }, settleMs)
  }
  uni.onAppHide(() => {
    hidden = true
    clearTimeout(timer)
  })
  uni.onAppShow(() => {
    if (!hidden) return
    hidden = false
    schedule()
  })
  uni.onThemeChange(schedule)
}

function applyWindowTheme(dark: boolean, backgroundColor: string) {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1]
  if (!page) return
  let state = windowThemes.get(page)
  if (!state || state.dark !== dark) {
    state = { dark, navigation: false, background: false }
    windowThemes.set(page, state)
  }
  // 在调用前占位，合并 onLoad、onShow 和标题栏挂载。失败仅释放本次配色的对应项。
  if (!state.navigation) {
    state.navigation = true
    uni.setNavigationBarColor({
      frontColor: dark ? '#ffffff' : '#000000',
      backgroundColor,
      animation: { duration: 0, timingFunc: 'linear' },
      fail: () => { state.navigation = false },
    })
  }
  if (!state.background) {
    state.background = true
    uni.setBackgroundColor({
      backgroundColor,
      backgroundColorTop: backgroundColor,
      backgroundColorBottom: backgroundColor,
      fail: () => { state.background = false },
    })
  }
}
// #endif

function applyNativeTheme() {
  const dark = isDark.value
  const palette = dark ? colors.dark : colors.light
  // #ifdef APP
  uni.setAppTheme({ theme: theme.mode === 'system' ? 'auto' : theme.mode })
  // #endif
  // #ifdef WEB
  // Web 原生选择器使用页面表面色，不跟随底栏的玻璃材质。
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  document.documentElement.style.setProperty('--aio-picker-background', palette.surfaceColor)
  document.documentElement.style.setProperty('--aio-native-text', dark ? '#eeeeef' : '#27272a')
  document.documentElement.style.setProperty('--aio-native-surface-rgb', dark ? '28, 30, 34' : '255, 255, 255')
  document.documentElement.style.setProperty('--aio-native-border', dark ? '#45474d' : '#d4d4d8')
  document.documentElement.style.setProperty('--aio-native-accent', dark ? '#9bbcff' : '#1d4ed8')
  document.documentElement.style.setProperty('--aio-native-active', dark ? '#303846' : '#edf3ff')
  // #endif
  // #ifndef MP-WEIXIN
  uni.setTabBarStyle({
    color: palette.tabColor,
    selectedColor: palette.tabSelectedColor,
    backgroundColor: palette.tabBackgroundColor,
    borderStyle: dark ? 'black' : 'white',
    fail: () => {}
  })
  tabs.forEach((tab, index) => {
    let iconPath = tabIconPath(tab.iconPath, dark)
    let selectedIconPath = tabIconPath(tab.selectedIconPath, dark)
    // #ifdef WEB
    // PNG 路径不随配色改变，按生成图标的颜色区分 H5 缓存。
    iconPath = '/' + iconPath.replace(/^\/+/, '') + '?v=' + palette.tabColor.slice(1)
    selectedIconPath = '/' + selectedIconPath.replace(/^\/+/, '') + '?v=' + palette.tabSelectedColor.slice(1)
    // #endif
    uni.setTabBarItem({
      index,
      iconPath,
      selectedIconPath,
      fail: () => {}
    })
  })
  uni.setNavigationBarColor({
    frontColor: dark ? '#ffffff' : '#000000',
    backgroundColor: palette.backgroundColor,
    fail: () => {}
  })
  // #endif
  // #ifdef MP-WEIXIN
  applyWindowTheme(dark, palette.backgroundColor)
  // #endif
}

export function initializeTheme() {
  if (runtime.initialized) return
  runtime.initialized = true
  theme.system = uni.getAppBaseInfo().theme === 'dark' ? 'dark' : 'light'
  // #ifdef APP
  theme.system = uni.getDeviceInfo().osTheme === 'dark' ? 'dark' : 'light'
  // #endif
  try {
    const saved = uni.getStorageSync(storageKey)
    if (saved === 'light' || saved === 'dark' || saved === 'system')
      theme.mode = saved
  } catch (_) {
    /* 存储不可读时仍可跟随系统 */
  }
  // #ifndef MP-WEIXIN
  // 微信 onLaunch 时页面栈尚未就绪，由首个页面应用原生配色。
  runtime.apply()
  // #endif
  // #ifndef APP
  function applyHostTheme(appearance: ThemeAppearance) {
    // #ifdef MP-WEIXIN
    // 宿主切换主题可能重置缓存窗口的原生颜色，手动主题也须重新覆盖。
    if (theme.system !== appearance) windowThemes = new WeakMap()
    // #endif
    theme.system = appearance
    runtime.apply()
  }
  // #ifdef MP-WEIXIN
  if (uni.getDeviceInfo().platform === 'ios') {
    listenForIosWeixinTheme(applyHostTheme)
    return
  }
  // #endif
  uni.onThemeChange(event => applyHostTheme(event.theme))
  // #endif
  // #ifdef APP
  uni.onOsThemeChange((event) => {
    theme.system = event.osTheme
    runtime.apply()
  })
  // #endif
}

export function setThemeMode(mode: ThemeMode) {
  try {
    uni.setStorageSync(storageKey, mode)
  } catch (_) {
    throw new Error('无法保存主题，请检查设备存储后重试')
  }
  theme.mode = mode
  runtime.apply()
}

// 简单类选择器兼容 Vapor；所有页面共用同一份响应式主题。
function classNames(value): string[] {
  if (typeof value === 'string') return value.split(' ').filter(Boolean)
  if (Array.isArray(value)) return value.flatMap(classNames)
  if (value && typeof value === 'object')
    return Object.keys(value).filter((name) => value[name])
  return []
}
export function isThemeDark(appearance?: ThemeAppearance) {
  return appearance == null ? isDark.value : appearance === 'dark'
}

export function themeClass(classes, appearance?: ThemeAppearance) {
  return isThemeDark(appearance)
    ? classNames(classes)
        .map((name) => name + '-dark')
        .join(' ')
    : ''
}

export function refreshNativeTheme() {
  runtime.apply()
}
