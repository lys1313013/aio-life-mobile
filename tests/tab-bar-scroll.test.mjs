import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { transformSync } from 'esbuild'
import { ref } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const spacing = require('../src/styles/spacing.json')
const tabs = require('../src/services/tab-bar.generated.json')
const source = readFileSync('src/services/tab-bar-scroll.ts', 'utf8')
const layout = readFileSync('src/services/navigation-layout.ts', 'utf8')
const { weixinTabSafeBottom, tabBarHeight } = await import('data:text/javascript;base64,' + Buffer.from(layout).toString('base64'))

function compile(platform) {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const code = preprocess(source, context, { type: 'js' }).replace(/^import .*\n/gm, '').replace(/export /g, '')
  return transformSync(code, { loader: 'ts', define: { 'import.meta.hot': 'hot' } }).code
}

function navigation(info = { screenHeight: 844, screenTop: 0, windowHeight: 844, safeAreaInsets: { bottom: 34 } }) {
  const hooks = {}
  let route
  const service = new Function('ref', 'spacing', 'tabs', 'onShow', 'onHide', 'onReady', 'provide', 'getCurrentPages', 'uni', 'onResize', 'weixinTabSafeBottom', 'tabBarHeight',
    compile('mp-weixin') + '\nreturn { useTabBarScroll, createTabScrollState }')(
    ref, spacing, tabs, fn => { hooks.show = fn }, fn => { hooks.hide = fn }, fn => { hooks.ready = fn },
    (key, value) => { hooks[key] = value }, () => [{ route }],
    { getWindowInfo: () => info }, fn => { hooks.resize = fn }, weixinTabSafeBottom, tabBarHeight)
  return {
    create: service.createTabScrollState,
    page(index) {
      const state = service.useTabBarScroll()
      const { show, hide, ready, resize, tabSafeBottom, tabSelection, tabCompact } = hooks
      return { ...state, hide, ready, resize, tabSafeBottom, tabSelection, tabCompact, show() { route = tabs[index].pagePath; show() } }
    },
  }
}

test('H5 热更新与缓存 Tab 共享收放状态，完整刷新仍从展开开始', () => {
  const load = new Function('ref', 'hot', compile('h5') + '\nreturn tabCompact')
  const hot = { data: {} }
  const cached = load(ref, hot)
  cached.value = true
  const current = load(ref, hot)
  assert.equal(current.value, true)
  current.value = false
  assert.equal(cached.value, false)
  current.value = true
  assert.equal(load(ref, { data: {} }).value, false)
  assert.equal(load(ref, undefined).value, false)
})

test('底栏累计滚动位移，过滤微抖和下拉越界，反向滚动和回顶均展开', () => {
  const { create } = navigation()
  const scroll = create()
  let compact = false
  const update = offset => (compact = scroll.update(offset, compact))
  assert.deepEqual([-42, 1, 4, 10, 15, 14, 21, 24].map(update),
    [false, false, false, false, false, false, false, true])
  assert.deepEqual([25, 45, 52, 51, 50, NaN, 49, 41, 40].map(update),
    [true, true, true, true, true, true, true, true, false])
  assert.equal(update(100), true)
  assert.equal(update(-1), false)
  assert.equal(update(0), false)
})

test('微信底栏只避让窗口内的手势区，调整窗口和重新显示时同步拖动边界', () => {
  const info = { screenHeight: 844, screenTop: 20, windowHeight: 824, safeAreaInsets: { bottom: 0 } }
  const page = navigation(info).page(0)
  function check(expected) {
    assert.equal(page.tabSafeBottom.value, expected)
    assert.equal(page.tabBarInset(), spacing.tabBarHeight + expected)
  }
  check(0)
  info.safeAreaInsets.bottom = 28
  page.resize()
  check(14)
  info.windowHeight -= 12
  page.resize()
  check(8)
  page.hide()
  info.windowHeight -= 16
  page.show()
  check(0)
  info.windowHeight = 824
  info.safeAreaInsets.bottom = 48
  page.resize()
  check(48 - spacing.tabBarMaxDrop)
})

test('微信「全部」切到「我」从原位置起滑，缓存底栏往返不先闪回自己的选中项', () => {
  const nav = navigation()
  const all = nav.page(2)
  all.show()
  assert.equal(all.tabSelection.value, 2)
  all.ready()
  all.hide()
  const profile = nav.page(3)
  profile.show()
  assert.equal(profile.tabSelection.value, 2)
  profile.ready()
  assert.equal(profile.tabSelection.value, 3)
  profile.hide()
  assert.equal(all.tabSelection.value, 3)
  all.show()
  assert.equal(all.tabSelection.value, 2)
  all.hide()
  assert.equal(profile.tabSelection.value, 2)
  profile.show()
  assert.equal(profile.tabSelection.value, 3)
})

test('微信切页只移动选中项，四页共用尺寸，隐藏页和新页面初始滚动不改变底栏', () => {
  const nav = navigation()
  const home = nav.page(0), time = nav.page(1), all = nav.page(2), profile = nav.page(3)
  home.show()
  home.ready()
  assert.equal(home.tabSelection.value, 0)
  assert.equal(home.tabBarInset(), spacing.tabBarHeight + 18)
  home.onTabScroll({ detail: { scrollTop: 90 } })
  assert.equal(home.tabBarInset(), spacing.tabBarCompactHeight + spacing.tabBarBottom + 18)
  home.hide()
  all.show()
  assert.equal(all.tabSelection.value, 0)
  all.ready()
  home.onTabScroll({ detail: { scrollTop: 0 } })
  all.onTabScroll({ detail: { scrollTop: 0 } })
  assert.equal(all.tabCompact.value, true)
  all.hide()
  assert.equal(all.tabSelection.value, 2)
  profile.show()
  assert.equal(profile.tabSelection.value, 2)
  profile.ready()
  profile.onTabScroll({ detail: { scrollTop: 1 } })
  profile.onTabScroll({ detail: { scrollTop: 0 } })
  profile.onTabPull({ detail: { dy: spacing.detail } })
  assert.equal(profile.tabCompact.value, true)
  profile.hide()
  home.show()
  assert.equal(home.tabSelection.value, 0)
  assert.equal(home.tabCompact.value, true)
  home.hide()
  home.show()
  assert.equal(home.tabSelection.value, 0)
  home.onTabScroll({ detail: { scrollTop: 90 - spacing.page } })
  assert.equal(home.tabCompact.value, false)
  home.hide()
  time.show()
  time.ready()
  assert.equal(time.tabCompact.value, false)
  time.onTabScroll({ detail: { scrollTop: 50 } })
  time.hide()
  profile.show()
  assert.equal(profile.tabCompact.value, true)
  profile.onTabPull({ detail: { dy: spacing.page } })
  assert.equal(profile.tabCompact.value, false)
  profile.hide()
  home.show()
  home.onTabScroll({ detail: { scrollTop: 90 } })
  assert.equal(home.tabCompact.value, false)
  home.onTabScroll({ detail: { scrollTop: 90 + spacing.page } })
  assert.equal(home.tabCompact.value, true)
})

test('微信平板横竖屏和分屏切换时，拖动边界跟随底栏收放和安全区', () => {
  const info = { windowWidth: 768, windowHeight: 1024, safeAreaInsets: { bottom: 20 } }
  const home = navigation(info).page(0)
  home.show()
  assert.equal(home.tabBarInset(), spacing.tabBarTabletHeight + 10)
  home.onTabScroll({ detail: { scrollTop: 90 } })
  for (const [width, height, expected] of [
    [1024, 768, spacing.tabBarTabletCompactHeight],
    [512, 768, spacing.tabBarCompactHeight],
    [844, 390, spacing.tabBarCompactHeight],
    [1376, 1032, spacing.tabBarTabletCompactHeight],
    [1440, 900, spacing.tabBarCompactHeight],
  ]) {
    info.windowWidth = width
    info.windowHeight = height
    home.resize()
    assert.equal(home.tabBarInset(), expected + spacing.tabBarBottom + 10)
  }
})

test('手机和平板底栏收放时都给图标和文字留出至少 44px 的触控区', () => {
  const roles = require('../src/styles/typography.json').roles
  for (const [height, icon, label] of [
    [spacing.tabBarHeight - spacing.tabBarBottom, spacing.tabBarIcon, roles['navigation-tab']],
    [spacing.tabBarCompactHeight, spacing.tabBarCompactIcon, roles['navigation-tab']],
    [spacing.tabBarTabletHeight - spacing.tabBarBottom, spacing.tabBarTabletIcon, roles['label-strong']],
    [spacing.tabBarTabletCompactHeight, spacing.tabBarTabletCompactIcon, roles['label-strong']],
  ]) {
    const target = height - spacing.micro * 2
    assert.ok(target >= spacing.controlMin)
    assert.ok(target - 2 * spacing.tight >= icon + spacing.micro + label.lineHeight)
  }
})
