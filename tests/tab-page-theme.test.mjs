import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createRequire } from 'node:module'
import { computed, reactive } from 'vue'
import { transformSync } from 'esbuild'
import { parse } from '@vue/compiler-sfc'
import { baseParse } from '@vue/compiler-dom'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')

const read = path => readFile(path, 'utf8')
const colors = JSON.parse(await read('src/theme.json'))
const tabs = JSON.parse(await read('src/services/tab-bar.generated.json'))

test('两种主题的主操作和选中项共用黑白色，反色内容和信息色保持独立', () => {
  for (const [mode, accent, foreground, info] of [
    ['light', '#000000', '#ffffff', '#2563eb'],
    ['dark', '#ffffff', '#000000', '#7aa7ff'],
  ]) {
    const palette = colors[mode]
    assert.equal(palette.accentColor, accent)
    assert.equal(palette.tabSelectedColor, accent)
    assert.equal(palette.switchActiveColor, accent)
    assert.equal(palette.onAccentColor, foreground)
    assert.equal(palette.infoColor, info)
  }
})

async function compile(path, platform) {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const source = preprocess(await read(path), context, { type: 'js' })
    .replace(/^import .*\n/gm, '').replace(/export /g, '')
  return transformSync(source, { loader: 'ts', define: { 'import.meta.hot': 'hot' } }).code
}

async function loadTheme(platform, { uni, hot, getCurrentPages, palette = colors } = {}) {
  const code = await compile('src/services/theme.ts', platform)
  return new Function('computed', 'reactive', 'colors', 'tabs', 'uni', 'hot', 'getCurrentPages', 'document',
    code + '\nreturn { theme, pageBackgroundColor, isDark, initializeTheme, setThemeMode, refreshNativeTheme };')(
      computed, reactive, palette, tabs, uni, hot, getCurrentPages, { documentElement: { style: { setProperty() {} } } })
}

test('Tab 页面底色服从应用设置：手动主题优先于系统，缓存页面随主题实时更新', async () => {
  const { theme, pageBackgroundColor } = await loadTheme('h5')
  for (const system of ['dark', 'light']) {
    theme.system = system
    for (const mode of ['light', 'dark', 'system']) {
      theme.mode = mode
      const expected = mode === 'system' ? system : mode
      assert.equal(pageBackgroundColor.value, colors[expected].backgroundColor, `${system}/${mode}`)
    }
  }
})

test('H5 热更新后缓存页与新页面共用手动选择和系统监听，旧回调采用最新图标配色', async () => {
  const hot = { data: {} }, listeners = [], icons = []
  let saved = 'dark'
  const uni = {
    getAppBaseInfo: () => ({ theme: 'light' }),
    getStorageSync: () => saved,
    setStorageSync: (_, value) => { saved = value },
    onThemeChange: fn => listeners.push(fn),
    setTabBarStyle() {},
    setNavigationBarColor() {},
    setTabBarItem: item => { icons[item.index] = item },
  }
  const cached = await loadTheme('h5', { hot, uni })
  cached.initializeTheme()
  assert.equal(cached.isDark.value, true)
  const palette = { ...colors, dark: { ...colors.dark, tabSelectedColor: '#fafafa' } }
  const active = await loadTheme('h5', { hot, uni, palette })
  // 热更新不会重新触发应用启动，新模块在首次渲染时就要有正确主题。
  assert.equal(active.theme, cached.theme)
  assert.equal(active.pageBackgroundColor.value, colors.dark.backgroundColor)
  active.initializeTheme()
  assert.equal(listeners.length, 1)
  listeners[0]({ theme: 'light' })
  assert.equal(active.isDark.value, true)
  assert.equal(icons.length, tabs.length)
  assert.ok(icons.every(item => item.selectedIconPath.endsWith('-active-dark.png?v=fafafa')))
  active.setThemeMode('light')
  assert.equal(cached.pageBackgroundColor.value, colors.light.backgroundColor)
  listeners[0]({ theme: 'dark' })
  assert.equal(active.isDark.value, false)
  cached.setThemeMode('system')
  assert.equal(active.isDark.value, true)
  listeners[0]({ theme: 'light' })
  assert.equal(active.isDark.value, false)
  assert.equal(cached.isDark.value, false)
})

test('微信在页面脚本运行前可解析窗口底色，四个 Tab 延迟注入编辑及解锁弹窗', async () => {
  const pages = await read('src/pages.json')
  const config = platform => JSON.parse(preprocess(pages,
    initScopedPreContext(platform, {}, undefined, true).preUVueContext, { type: 'js' }))
  const mp = config('mp-weixin')
  assert.equal(mp.pages.find(page => page.path === 'pages/profile/index').style.navigationBarTitleText, '')
  assert.equal(mp.tabBar.list.find(tab => tab.pagePath === 'pages/profile/index').text, '我')
  const { mergeThemeJSONToAppJSON } = require('miniprogram-ci/dist/modules/corecompiler/original/json/theme')
  const { appJSONLight, appJSONDark } = mergeThemeJSONToAppJSON(colors, { window: mp.globalStyle })
  for (const [config, palette] of [[appJSONLight, colors.light], [appJSONDark, colors.dark]]) {
    for (const key of ['backgroundColorContent', 'navigationBarBackgroundColor', 'backgroundColor', 'backgroundColorTop', 'backgroundColorBottom']) {
      assert.equal(config.window[key], palette.backgroundColor, key)
    }
  }
  for (const [path, components] of [
    ['pages/home/index', ['time-record-editor', 'record-create-modal', 'watched-task-edit-modal', 'quick-nav-editor', 'anniversary-record-editor', 'secondary-unlock']],
    ['pages/time/index', ['time-record-editor', 'secondary-unlock']],
    ['pages/life/index', ['secondary-unlock']],
    ['pages/profile/index', ['secondary-unlock']],
  ]) {
    const style = mp.pages.find(page => page.path === path).style
    for (const name of components) assert.equal(style.componentPlaceholder[name], 'view', name)
    assert.equal(config('h5').pages.find(page => page.path === path).style.componentPlaceholder, undefined)
  }
})

test('四个 Tab 的微信背景配置位于页面首节点，同时覆盖窗口与页面根背景', async () => {
  for (const tab of tabs) {
    const { descriptor } = parse(await read('src/' + tab.pagePath + '.uvue'))
    const nodes = baseParse(descriptor.template.content).children.filter(node => node.type === 1)
    assert.equal(nodes[0].tag, 'page-meta', tab.pagePath)
    for (const name of ['background-color', 'background-color-top', 'background-color-bottom', 'root-background-color', 'page-style']) {
      const prop = nodes[0].props.find(prop => prop.type === 7 && prop.name === 'bind' && prop.arg?.content === name)
      assert.ok(prop?.exp?.content.includes('pageBackgroundColor'), tab.pagePath + ':' + name)
    }
    assert.equal(nodes[1].tag, 'WeixinTabWindow', tab.pagePath)
    assert.equal(nodes[2].tag, 'SecondaryUnlock', tab.pagePath)
  }
})

async function nativeThemeLifecycle(platform, device = 'android', mode = 'dark', initial = 'light') {
  const backgrounds = [], navigations = [], loads = [], shows = [], ticks = []
  let pages = [], hostChange, host = initial, hide, show
  const runtime = await loadTheme(platform, { getCurrentPages: () => pages, uni: {
    setBackgroundColor: options => backgrounds.push(options),
    setNavigationBarColor: options => navigations.push(options),
    getAppBaseInfo: () => ({ theme: host }),
    getDeviceInfo: () => ({ platform: device }),
    getStorageSync: () => mode,
    onThemeChange: cb => { hostChange = cb },
    onAppHide: cb => { hide = cb },
    onAppShow: cb => { show = cb },
    setStorageSync() {},
  } })
  const register = new Function('computed', 'nextTick', 'onLoad', 'onShow', 'isDark', 'refreshNativeTheme',
    await compile('src/services/refresh-theme.ts', platform) + '\nreturn useRefreshTheme;')(
      computed, callback => ticks.push(callback), callback => loads.push(callback),
      callback => shows.push(callback), runtime.isDark, runtime.refreshNativeTheme)
  register()
  return { ...runtime, register, backgrounds, navigations, loads, shows, ticks,
    enter(page) { pages = [page] },
    changeHost(theme) { host = theme; hostChange({ theme }) },
    hide() { hide() }, resume(theme) { host = theme; show() },
    setHostSilently(theme) { host = theme } }
}

test('iOS 微信按录屏节奏交替上报主题，页面和原生窗口仅切换到最终颜色一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await nativeThemeLifecycle('mp-weixin', 'ios', 'system', 'dark')
  h.initializeTheme()
  h.enter({})
  h.loads[0]()
  for (const [elapsed, color] of [[767, 'light'], [1100, 'dark'], [766, 'light'], [700, 'dark'], [734, 'light']]) {
    t.mock.timers.tick(elapsed)
    h.changeHost(color)
    assert.equal(h.isDark.value, true)
    assert.equal(h.backgrounds.length, 1)
    assert.equal(h.navigations.length, 1)
  }
  t.mock.timers.tick(1300)
  assert.equal(h.isDark.value, false)
  assert.deepEqual(h.backgrounds.map(b => b.backgroundColor), [colors.dark.backgroundColor, colors.light.backgroundColor])
  assert.deepEqual(h.navigations.map(n => n.frontColor), ['#ffffff', '#000000'])
})

test('iOS 微信忽略过期主题及后台回调，恢复前台时重新读取微信外观', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await nativeThemeLifecycle('mp-weixin', 'ios', 'system')
  h.initializeTheme()
  h.enter({})
  h.loads[0]()
  h.changeHost('dark')
  h.setHostSilently('light')
  t.mock.timers.tick(2000)
  assert.equal(h.isDark.value, false)
  h.changeHost('dark')
  h.hide()
  t.mock.timers.tick(2000)
  h.changeHost('light')
  h.changeHost('dark')
  t.mock.timers.tick(2000)
  assert.equal(h.backgrounds.length, 1)
  assert.equal(h.isDark.value, false)
  h.resume('dark')
  t.mock.timers.tick(2000)
  assert.equal(h.isDark.value, true)
  assert.equal(h.backgrounds.length, 2)
})

test('iOS 微信手动主题立即生效，晚到的系统变更不覆盖用户选择', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await nativeThemeLifecycle('mp-weixin', 'ios', 'system')
  h.initializeTheme()
  h.enter({})
  h.loads[0]()
  h.changeHost('dark')
  h.setThemeMode('dark')
  assert.equal(h.isDark.value, true)
  h.setThemeMode('light')
  assert.equal(h.isDark.value, false)
  t.mock.timers.tick(2000)
  assert.equal(h.theme.system, 'dark')
  assert.equal(h.isDark.value, false)
  assert.equal(h.navigations.at(-1).frontColor, '#000000')
  h.setThemeMode('system')
  assert.equal(h.isDark.value, true)
})

test('安卓微信继续立即跟随系统切换，不合并相邻事件', async () => {
  const h = await nativeThemeLifecycle('mp-weixin', 'android', 'system')
  h.initializeTheme()
  h.enter({})
  h.loads[0]()
  h.changeHost('dark')
  assert.equal(h.isDark.value, true)
  h.changeHost('light')
  assert.equal(h.isDark.value, false)
  assert.deepEqual(h.navigations.map(n => n.frontColor), ['#000000', '#ffffff', '#000000'])
})

test('微信按窗口同步原生颜色，首次加载立即生效，缓存页和挂载不重复设置', async () => {
  const h = await nativeThemeLifecycle('mp-weixin')
  h.initializeTheme()
  assert.equal(h.navigations.length, 0)
  const home = { route: tabs[0].pagePath }, time = { route: tabs[1].pagePath }
  h.enter(home)
  h.loads[0]()
  assert.equal(h.backgrounds.length, 1)
  const color = colors.dark.backgroundColor
  const { backgroundColor, backgroundColorTop, backgroundColorBottom } = h.backgrounds[0]
  assert.deepEqual([backgroundColor, backgroundColorTop, backgroundColorBottom], [color, color, color])
  assert.equal(h.navigations[0].frontColor, '#ffffff')
  assert.equal(h.navigations[0].backgroundColor, color)
  assert.equal(h.navigations[0].animation.duration, 0)
  h.shows[0]()
  h.refreshNativeTheme()
  assert.equal(h.ticks.length, 0)
  assert.equal(h.navigations.length, 1)
  assert.equal(h.backgrounds.length, 1)
  h.enter(time)
  h.register()
  h.loads[1]()
  h.shows[1]()
  h.enter(home)
  h.shows[0]()
  assert.equal(h.navigations.length, 2)
  assert.equal(h.backgrounds.length, 2)
  h.enter({ ...home })
  h.register()
  assert.notEqual(h.loads[0], h.loads[2], '重建后不能复用旧实例的钩子')
  assert.notEqual(h.shows[0], h.shows[2])
  h.loads[2]()
  h.shows[2]()
  assert.equal(h.navigations.length, 3)
  assert.equal(h.backgrounds.length, 3)
})

test('手动主题优先，宿主改变时覆盖所有窗口的旧配色，隐藏窗口再次显示时才同步', async () => {
  const h = await nativeThemeLifecycle('mp-weixin')
  h.initializeTheme()
  const home = {}, profile = {}
  h.enter(home)
  h.loads[0]()
  h.enter(profile)
  h.register()
  h.loads[1]()
  h.changeHost('dark')
  h.changeHost('light')
  assert.equal(h.navigations.length, 4)
  h.enter(home)
  h.shows[0]()
  assert.equal(h.navigations.length, 5)
  assert.equal(h.backgrounds.at(-1).backgroundColor, colors.dark.backgroundColor)
  h.setThemeMode('system')
  assert.equal(h.navigations.at(-1).frontColor, '#000000')
  assert.equal(h.backgrounds.at(-1).backgroundColor, colors.light.backgroundColor)
  h.enter(profile)
  h.shows[1]()
  assert.equal(h.backgrounds.length, 7)
  assert.equal(h.backgrounds.at(-1).backgroundColor, colors.light.backgroundColor)
  h.changeHost('dark')
  assert.equal(h.backgrounds.at(-1).backgroundColor, colors.dark.backgroundColor)
  h.setThemeMode('light')
  assert.equal(h.backgrounds.at(-1).backgroundColor, colors.light.backgroundColor)
})

test('原生调用失败只重试对应设置，迟到的失败不能清空新主题的已应用状态', async () => {
  const h = await nativeThemeLifecycle('mp-weixin')
  h.enter({})
  h.loads[0]()
  h.backgrounds[0].fail()
  h.shows[0]()
  assert.equal(h.navigations.length, 1)
  assert.equal(h.backgrounds.length, 2)
  h.navigations[0].fail()
  h.refreshNativeTheme()
  assert.equal(h.navigations.length, 2)
  assert.equal(h.backgrounds.length, 2)
  h.setThemeMode('dark')
  h.navigations[1].fail()
  h.backgrounds[1].fail()
  h.shows[0]()
  assert.equal(h.navigations.length, 3)
  assert.equal(h.backgrounds.length, 3)
})

test('H5 继续在页面渲染后同步原生样式，不添加微信加载钩子', async () => {
  // 只验证调度边界，不执行 H5 的 DOM/底栏 API。
  const h = await nativeThemeLifecycle('h5')
  assert.equal(h.loads.length, 0)
  h.shows.forEach(callback => callback())
  assert.equal(h.ticks.length, 1)
  assert.equal(h.backgrounds.length, 0)
})

async function themeReveal(bridge, initialDark = false) {
  const code = await compile('src/pages/profile/theme-transition.ts', 'app-ios')
  const isDark = { value: initialDark }
  const events = []
  const deps = {
    isDark,
    nextTick: async () => events.push('render'),
    prepareThemeReveal() { events.push('capture'); return true },
    playThemeReveal(dark, ms, done) { events.push([dark, ms]); done() },
    cancelThemeReveal() { events.push('cleanup') },
    ...bridge,
  }
  const api = new Function(...Object.keys(deps), code +
    '\nreturn { animateThemeChange, cancelNativeThemeChange }')(...Object.values(deps))
  const change = () => api.animateThemeChange(() => { events.push('save'); isDark.value = !isDark.value })
  return { ...api, events, change }
}

test('iOS 往返切换先截取旧外观，主题只提交一次，更新视图后再向目标方向播放', async () => {
  for (const initialDark of [true, false]) {
    const h = await themeReveal({}, initialDark)
    await h.change()
    assert.deepEqual(h.events, ['capture', 'save', 'render', [!initialDark, 800], 'cleanup'])
  }
})

test('iOS 减少动态效果、缺少快照能力及动画不可用时保留主题选择', async () => {
  for (const prepareThemeReveal of [() => false, () => { throw new Error('未装入桥接') }]) {
    const h = await themeReveal({ prepareThemeReveal })
    await h.change()
    assert.deepEqual(h.events, ['save'])
  }
  const h = await themeReveal({ playThemeReveal() { throw new Error('动画不可用') } })
  await h.change()
  assert.deepEqual(h.events, ['capture', 'save', 'render', 'cleanup'])
})

test('iOS 主题写入失败释放旧画面，离页取消会完成等待中的切换', async () => {
  const failed = await themeReveal({})
  await assert.rejects(failed.animateThemeChange(() => { throw new Error('写入失败') }), /写入失败/)
  assert.deepEqual(failed.events, ['capture', 'cleanup'])
  let complete
  const h = await themeReveal({
    playThemeReveal(_dark, _duration, done) { complete = done },
    cancelThemeReveal() { complete?.(); complete = undefined },
  })
  const switching = h.change()
  await Promise.resolve()
  assert.equal(typeof complete, 'function')
  h.cancelNativeThemeChange()
  await switching
  assert.equal(complete, undefined)
  assert.deepEqual(h.events, ['capture', 'save', 'render'])
})
