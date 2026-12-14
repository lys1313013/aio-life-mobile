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

async function compile(path, platform) {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const source = preprocess(await read(path), context, { type: 'js' })
    .replace(/^import .*\n/gm, '').replace(/export /g, '')
  return transformSync(source, { loader: 'ts', define: { 'import.meta.hot': 'hot' } }).code
}

async function loadTheme(platform, { uni, hot, palette = colors } = {}) {
  const code = await compile('src/services/theme.ts', platform)
  return new Function('computed', 'reactive', 'colors', 'tabs', 'uni', 'hot', 'document',
    code + '\nreturn { theme, pageBackgroundColor, isDark, initializeTheme, setThemeMode, refreshNativeTheme };')(
      computed, reactive, palette, tabs, uni, hot, { documentElement: { style: { setProperty() {} } } })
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
  const { mergeThemeJSONToAppJSON } = require('miniprogram-ci/dist/modules/corecompiler/original/json/theme')
  const { appJSONLight, appJSONDark } = mergeThemeJSONToAppJSON(colors, { window: mp.globalStyle })
  for (const [config, palette] of [[appJSONLight, colors.light], [appJSONDark, colors.dark]]) {
    for (const key of ['backgroundColorContent', 'navigationBarBackgroundColor', 'backgroundColor', 'backgroundColorTop', 'backgroundColorBottom']) {
      assert.equal(config.window[key], palette.backgroundColor, key)
    }
  }
  for (const [path, components] of [
    ['pages/home/index', ['time-record-editor', 'record-create-modal', 'watched-task-edit-modal', 'secondary-unlock']],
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
    assert.equal(nodes[1].tag, 'TabPage', tab.pagePath)
  }
})

async function nativeThemeLifecycle(platform) {
  const backgrounds = [], loads = [], shows = [], ticks = []
  const { theme, isDark, refreshNativeTheme } = await loadTheme(platform, { uni: {
    setBackgroundColor: ({ backgroundColor, backgroundColorTop, backgroundColorBottom }) =>
      backgrounds.push({ backgroundColor, backgroundColorTop, backgroundColorBottom }),
    setNavigationBarColor: () => {},
  } })
  new Function('computed', 'nextTick', 'onLoad', 'onShow', 'isDark', 'refreshNativeTheme',
    await compile('src/services/refresh-theme.ts', platform) + '\nuseRefreshTheme();')(
      computed, callback => ticks.push(callback), callback => loads.push(callback),
      callback => shows.push(callback), isDark, refreshNativeTheme)
  return { theme, backgrounds, loads, shows, ticks }
}

test('微信首次加载和显示立即设置当前窗口底色，不等待渲染；缓存页面读取最新主题', async () => {
  const h = await nativeThemeLifecycle('mp-weixin')
  for (const [mode, system, expected] of [
    ['light', 'dark', 'light'], ['dark', 'light', 'dark'],
    ['system', 'dark', 'dark'], ['system', 'light', 'light'],
  ]) {
    Object.assign(h.theme, { mode, system })
    for (const callbacks of [h.loads, h.shows]) {
      h.backgrounds.length = 0
      callbacks.forEach(callback => callback())
      const color = colors[expected].backgroundColor
      assert.deepEqual(h.backgrounds, [{ backgroundColor: color, backgroundColorTop: color, backgroundColorBottom: color }])
      assert.equal(h.ticks.length, 0, '原生底色不能排队到 nextTick')
    }
  }
})

test('H5 继续在页面渲染后同步原生样式，不添加微信加载钩子', async () => {
  // 只验证调度边界，不执行 H5 的 DOM/底栏 API。
  const h = await nativeThemeLifecycle('h5')
  assert.equal(h.loads.length, 0)
  h.shows.forEach(callback => callback())
  assert.equal(h.ticks.length, 1)
  assert.equal(h.backgrounds.length, 0)
})
