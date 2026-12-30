import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { transformSync } from 'esbuild'
import { computed, nextTick, ref, watch } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const spacing = require('../src/styles/spacing.json')
const source = readFileSync('src/services/tab-bar-scroll.ts', 'utf8')
const layout = readFileSync('src/services/navigation-layout.ts', 'utf8')
const { weixinTabSafeBottom, weixinWindowBottom, tabBarHeight } = await import('data:text/javascript;base64,' + Buffer.from(layout).toString('base64'))

function compile(platform) {
  const context = ['android', 'ios'].includes(platform) ? initScopedPreContext('app', {}, 'app-' + platform, true).preUVueContext
    : initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const code = preprocess(source, context, { type: 'js' }).replace(/^import .*\n/gm, '').replace(/export /g, '')
  return transformSync(code, { loader: 'ts', define: { 'import.meta.hot': 'hot' } }).code
}

function androidBar() {
  const info = { windowWidth: 400, windowHeight: 890, screenHeight: 890, safeAreaInsets: { bottom: 24 } }
  const hooks = {}, provided = {}, calls = []
  const provide = (key, value) => { provided[key] = value }
  const uni = { getWindowInfo: () => ({ ...info }), hideTabBar: options => calls.push(options) }
  const native = readFileSync('src/services/android-tab-bar.ts', 'utf8').replace(/^import .*$/gm, '').replace(/export /g, '')
  const script = transformSync(native, { loader: 'ts' }).code + '\n' + compile('android')
  const api = new Function('uni', 'ref', 'computed', 'nextTick', 'provide', 'spacing', 'tabBarHeight', 'weixinWindowBottom',
    script + '\nreturn { useTabBarScroll, androidTabLayout }')(uni, ref, computed, nextTick, provide, spacing, tabBarHeight, weixinWindowBottom)
  const tab = { initial: true }
  for (const key of ['Show', 'Ready', 'Hide', 'Resize']) {
    hooks[key] = []
    tab['on' + key] = fn => hooks[key].push(fn)
  }
  const state = api.useTabBarScroll(tab)
  return { info, calls, ...api, ...state, ...provided, run: name => hooks[name].forEach(fn => fn()) }
}

test('Android 原生栏隐藏成功才绘制玻璃底栏，失败保留系统导航，首屏 ready 可恢复', async () => {
  const page = androidBar()
  page.run('Show')
  assert.equal(page.calls[0].animation, false)
  assert.equal(page.androidTabBar.visible.value, false)
  page.calls[0].fail()
  page.calls[0].complete()
  assert.equal(page.appTabInset(), 0)
  assert.deepEqual(page.tabContentStyle(), {})
  page.run('Ready')
  page.calls[1].success()
  page.calls[1].complete()
  await nextTick()
  assert.equal(page.androidTabBar.visible.value, true)
  assert.equal(page.appTabInset(), spacing.tabBarHeight + 24)
  assert.equal(page.tabBarInset(), page.appTabInset())
  const end = page.tabContentStyle()
  assert.equal(end.paddingBottom, spacing.tabBarCompactHeight + spacing.tabBarBottom + 24 + spacing.inline + 'px')
  page.onTabScroll({ detail: { scrollTop: 60 } })
  assert.equal(page.tabBarInset(), spacing.tabBarCompactHeight + spacing.tabBarBottom + 24)
  assert.equal(page.appTabInset(), spacing.tabBarHeight + 24)
  assert.deepEqual(page.tabContentStyle(), end)
  page.run('Hide')
  page.onTabScroll({ detail: { scrollTop: 0 } })
  assert.equal(page.tabCompact.value, true)
  page.info.windowHeight -= 24
  page.run('Resize')
  assert.equal(page.appTabInset(), spacing.tabBarHeight)
  assert.equal(page.androidTabBar.layout.value.frame.bottom, spacing.tabBarBottom + 'px')
})

test('Android 四个入口在窄屏、手机横屏、平板和分屏保留点击区，收放不改变末行位置', () => {
  const { androidTabLayout } = androidBar()
  for (const [windowWidth, windowHeight, tablet] of [[320, 700, false], [400, 890, false], [890, 400, false],
    [600, 800, true], [1024, 768, true], [512, 768, false], [1440, 900, false]]) {
    const full = androidTabLayout({ windowWidth, windowHeight }, false)
    const small = androidTabLayout({ windowWidth, windowHeight }, true)
    assert.equal(full.inset, small.inset)
    assert.equal(full.contentBottom, small.contentBottom)
    assert.equal(full.contentBottom - small.dragInset, spacing.inline)
    assert.ok(parseFloat(small.frame.width) <= parseFloat(full.frame.width))
    for (const bar of [full, small]) {
      assert.equal(bar.tablet, tablet)
      const width = parseFloat(bar.frame.width)
      assert.ok(width <= windowWidth - spacing.page * 2)
      assert.ok(width <= (tablet ? spacing.tabBarTabletMax : spacing.tabBarMax))
      assert.ok((width - 2 * spacing.detail) / 4 >= spacing.controlMin)
      assert.ok(parseFloat(bar.frame.height) - 2 * spacing.micro >= spacing.controlMin)
    }
  }
})

function navigation(info = { screenHeight: 844, screenTop: 0, windowHeight: 844, safeAreaInsets: { bottom: 34 } }) {
  const hooks = {}
  const service = new Function('ref', 'spacing', 'provide', 'uni', 'weixinTabSafeBottom', 'tabBarHeight', 'nextTick',
    compile('mp-weixin') + '\nreturn { useTabBarScroll, createTabScrollState }')(
    ref, spacing,
    (key, value) => { hooks[key] = value },
    { getWindowInfo: () => info }, weixinTabSafeBottom, tabBarHeight, nextTick)
  return {
    create: service.createTabScrollState,
    page(initial = true) {
      const state = service.useTabBarScroll({
        initial,
        onShow: fn => { hooks.show = fn }, onHide: fn => { hooks.hide = fn }, onResize: fn => { hooks.resize = fn },
      })
      return { ...state, ...hooks }
    },
  }
}

test('预加载面板的布局滚动与下拉不改变当前页底栏', () => {
  const tabs = navigation(), home = tabs.page(), hidden = tabs.page(false)
  hidden.onTabScroll({ detail: { scrollTop: 90 } })
  assert.equal(home.tabCompact.value, false)
  home.onTabScroll({ detail: { scrollTop: 90 } })
  hidden.onTabPull({ detail: { dy: spacing.page } })
  assert.equal(home.tabCompact.value, true)
  hidden.show()
  hidden.onTabPull({ detail: { dy: spacing.page } })
  assert.equal(home.tabCompact.value, false)
})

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
  const page = navigation(info).page()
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

test('微信四页共用收放尺寸，隐藏页和新页面初始滚动不改变底栏', () => {
  const nav = navigation()
  const home = nav.page(), time = nav.page(), all = nav.page(), profile = nav.page()
  home.show()
  assert.equal(home.tabBarInset(), spacing.tabBarHeight + 18)
  home.onTabScroll({ detail: { scrollTop: 90 } })
  assert.equal(home.tabBarInset(), spacing.tabBarCompactHeight + spacing.tabBarBottom + 18)
  home.hide()
  all.show()
  home.onTabScroll({ detail: { scrollTop: 0 } })
  all.onTabScroll({ detail: { scrollTop: 0 } })
  assert.equal(all.tabCompact.value, true)
  all.hide()
  profile.show()
  profile.onTabScroll({ detail: { scrollTop: 1 } })
  profile.onTabScroll({ detail: { scrollTop: 0 } })
  profile.onTabPull({ detail: { dy: spacing.detail } })
  assert.equal(profile.tabCompact.value, true)
  profile.hide()
  home.show()
  assert.equal(home.tabCompact.value, true)
  home.hide()
  home.show()
  home.onTabScroll({ detail: { scrollTop: 90 - spacing.page } })
  assert.equal(home.tabCompact.value, false)
  home.hide()
  time.show()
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

test('iPad 旋转时新屏幕和旧安全区不能把底栏推向中间，视图更新后读取真实手势区', async () => {
  const info = { screenWidth: 1158, screenHeight: 756, windowWidth: 1158, windowHeight: 756, screenTop: 0,
    safeArea: { right: 1158, bottom: 736 }, safeAreaInsets: { bottom: 20 } }
  const home = navigation(info).page()
  const rect = () => ({ size: { windowWidth: info.windowWidth, windowHeight: info.windowHeight } })
  const check = bottom => {
    assert.equal(home.tabSafeBottom.value, bottom)
    assert.equal(home.tabBarInset(), spacing.tabBarTabletHeight + bottom)
  }
  check(10)
  Object.assign(info, { screenWidth: 756, screenHeight: 1158, windowWidth: 756, windowHeight: 1158 })
  info.safeAreaInsets.bottom = info.screenHeight - info.safeArea.bottom
  home.resize(rect())
  check(10)
  assert.equal(info.windowHeight - home.tabSafeBottom.value - spacing.tabBarBottom, 1138)
  info.safeArea = { right: 756, bottom: 1134 }
  info.safeAreaInsets.bottom = 24
  await nextTick()
  check(12)
  Object.assign(info, { screenWidth: 1158, screenHeight: 756, windowWidth: 1158, windowHeight: 756 })
  info.safeAreaInsets.bottom = info.screenHeight - info.safeArea.bottom
  home.resize(rect())
  check(12)
  info.safeArea = { right: 1158, bottom: 736 }
  info.safeAreaInsets.bottom = 20
  await nextTick()
  check(10)
})

test('微信旋转时缺失安全区矩形或窗口尺寸滞后，不采用异常值，快速转回仍用最新窗口', async () => {
  const landscape = { windowWidth: 1158, windowHeight: 756 }
  const portrait = { windowWidth: 756, windowHeight: 1158 }
  const info = { ...landscape, safeAreaInsets: { bottom: 20 } }
  const home = navigation(info).page()
  info.safeAreaInsets.bottom = 0
  home.resize({ size: portrait })
  assert.equal(home.tabSafeBottom.value, 10)
  Object.assign(info, portrait)
  info.safeAreaInsets.bottom = 422
  await nextTick()
  assert.equal(home.tabSafeBottom.value, 10)
  home.hide()
  home.show()
  assert.equal(home.tabSafeBottom.value, 10)
  info.safeAreaInsets.bottom = 24
  home.resize({ size: portrait })
  assert.equal(home.tabSafeBottom.value, 12)
  home.resize({ size: landscape })
  Object.assign(info, landscape)
  info.safeAreaInsets.bottom = 20
  await nextTick()
  assert.equal(home.tabSafeBottom.value, 10)
})

test('微信平板横竖屏和分屏切换时，拖动边界跟随底栏收放和安全区', () => {
  const info = { windowWidth: 768, windowHeight: 1024, safeAreaInsets: { bottom: 20 } }
  const home = navigation(info).page()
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

function verticalTabs(uni) {
  const tabs = require('../src/services/tab-bar.generated.json')
  const source = readFileSync('src/services/ios-vertical-tabs.ts', 'utf8')
  const script = transformSync(source.replace(/^import .*$/gm, '').replace(/export /g, ''), { loader: 'ts' }).code
  return new Function('uni', 'tabs', script + '\nreturn { updateIOSTabs, iosTabSafeArea }')(uni, tabs)
}

test('Duo 原生侧栏跟随当前路由和弹窗状态，收到新一页后忽略旧页离开', () => {
  const handlers = {}, states = [], switches = [], bars = []
  const { updateIOSTabs: update, iosTabSafeArea } = verticalTabs({
    $on(name, fn) { assert.ok(!handlers[name]); handlers[name] = fn },
    $emit(name, value) {
      if (name === 'aio-safe-area-change') return
      assert.equal(name, 'aio-tabs-state')
      states.push(JSON.parse(value))
    },
    hideTabBar() { bars.push('hide') }, showTabBar() { bars.push('show') },
    switchTab({ url }) { switches.push(url) },
  })
  const home = { path: 'pages/home/index', modal: false, dark: false, measure() {} }
  const time = { ...home, path: 'pages/time/index', dark: true }
  update(home, true)
  handlers['aio-tabs-ready']()
  assert.deepEqual(states.at(-1), { index: 0, dark: false })
  assert.deepEqual(bars, [])
  const select = handlers['aio-tabs-select'], vertical = handlers['aio-tabs-vertical']
  select(1)
  const safe = { left: 0, right: 0, top: 0, bottom: 34 }
  vertical(-84)
  assert.deepEqual(iosTabSafeArea(home.path, safe), { ...safe, left: 84 })
  assert.equal(iosTabSafeArea(time.path, safe).left, 84)
  assert.equal(iosTabSafeArea('pages/profile-settings/preferences', safe), safe)
  vertical(84)
  assert.deepEqual(iosTabSafeArea(home.path, { ...safe, right: 84 }), { ...safe, right: 84 })
  assert.equal(iosTabSafeArea(home.path, { ...safe, right: 92 }).right, 92)
  select(0)
  select(9)
  select(1)
  assert.deepEqual(switches, ['/pages/time/index'])
  // 只有真实页面进入后才更新选中项。
  assert.equal(states.at(-1).index, 0)
  update(time, true)
  update(home, false)
  assert.deepEqual(states.at(-1), { index: 1, dark: true })
  update({ ...time, modal: true }, true)
  assert.equal(states.at(-1).index, -1)
  select(0)
  vertical(0)
  assert.deepEqual(bars, ['hide'])
  update(time, true)
  assert.deepEqual(bars, ['hide', 'show'])
  vertical(84)
  update(time, false)
  assert.equal(states.at(-1).index, -1)
  select(2)
  assert.deepEqual(switches, ['/pages/time/index'])
})

test('iOS 从当前页取得系统玻璃底栏高度，嵌套弹窗只收放一次，后台页不覆盖新窗口', async () => {
  const hooks = {}, events = [], values = {}
  const tab = { initial: true, pagePath: 'pages/time/index' }
  for (const name of ['Show', 'Ready', 'Hide', 'Resize']) tab['on' + name] = fn => { hooks[name] = fn }
  const page = { route: tab.pagePath, safeAreaInsets: { bottom: 83 } }
  const uni = {
    getDeviceInfo: () => ({ deviceType: 'phone', osVersion: '27.2.1' }),
    $on() {}, $emit() {},
    hideTabBar() { events.push('hide'); page.safeAreaInsets.bottom = 34 },
    showTabBar(options) { events.push('show'); page.safeAreaInsets.bottom = 83; options.success() },
  }
  const { updateIOSTabs, iosTabSafeArea } = verticalTabs(uni)
  const bar = new Function('uni', 'ref', 'nextTick', 'provide', 'getCurrentPages', 'spacing', 'tab',
    'watch', 'isDark', 'updateIOSTabs', 'iosTabSafeArea', 'useIOSSafeAreaChange', compile('ios') + '\nreturn useTabBarScroll(tab)')(
    uni, ref, nextTick, (key, value) => { values[key] = value }, () => [page], spacing, tab,
    watch, ref(false), updateIOSTabs, iosTabSafeArea, fn => { hooks.safeArea = fn })
  hooks.Ready()
  assert.equal(bar.appTabInset(), 83)
  assert.equal(bar.tabBarInset(), 83)
  assert.equal(bar.tabContentStyle().paddingBottom, 83 + spacing.page + 'px')
  page.safeAreaInsets.right = 84
  hooks.safeArea()
  assert.equal(bar.tabContentStyle().paddingRight, spacing.page + 84 + 'px')
  page.safeAreaInsets.right = 0
  hooks.Resize()
  assert.equal(bar.tabContentStyle().paddingRight, spacing.page + 'px')
  const closeOuter = values.iosTabModal()
  const closeInner = values.iosTabModal()
  hooks.Resize()
  closeInner()
  await nextTick()
  assert.deepEqual(events, ['hide'])
  assert.equal(bar.appTabInset(), 83)
  closeOuter()
  await nextTick()
  assert.deepEqual(events, ['hide', 'show'])
  page.safeAreaInsets.bottom = 69
  hooks.Resize()
  assert.equal(bar.appTabInset(), 69)
  hooks.Hide()
  page.route = 'pages/profile/index'
  page.safeAreaInsets.bottom = 20
  await nextTick()
  assert.equal(bar.appTabInset(), 69)
})

test('iPad 玻璃底栏按当前窗口复用平板尺寸，缩小、恢复、弹窗关闭后重新测量', async () => {
  const page = { route: 'pages/time/index', width: 834, height: 1210, safeAreaInsets: { bottom: 77 } }
  const device = { deviceType: 'pad', osVersion: '27.2.1' }
  const hooks = {}, values = {}, scales = []
  const tab = { initial: true, pagePath: page.route }
  for (const name of ['Show', 'Ready', 'Hide', 'Resize']) tab['on' + name] = fn => { hooks[name] = fn }
  const uni = {
    getDeviceInfo: () => device,
    hideTabBar() { page.safeAreaInsets.bottom = 20 },
    showTabBar(options) { page.safeAreaInsets.bottom = 77; options.success() },
  }
  const create = new Function('uni', 'ref', 'nextTick', 'provide', 'getCurrentPages', 'spacing', 'tab',
    'tabBarHeight', 'setTabBarScale', 'iosTabSafeArea', 'useIOSSafeAreaChange', compile('ios') + '\nreturn useTabBarScroll(tab)')
  const mount = () => create(uni, ref, nextTick, (key, value) => { values[key] = value },
    () => [page], spacing, tab, tabBarHeight, scale => scales.push(scale), verticalTabs(uni).iosTabSafeArea, fn => { hooks.safeArea = fn })
  const bar = mount()
  hooks.Ready()
  const tablet = spacing.tabBarTabletHeight / spacing.tabBarHeight
  assert.ok(tablet > 1)
  for (const [width, height, scale] of [[834, 1210, tablet], [1210, 834, tablet], [375, 735, 1],
    [599, 800, 1], [600, 800, tablet], [800, 540, 1], [1376, 1032, tablet]]) {
    Object.assign(page, { width, height })
    hooks.Resize()
    await nextTick()
    const inset = Math.ceil(77 * (1 + scale) / 2)
    assert.equal(scales.at(-1), scale)
    assert.equal(bar.appTabInset(), inset)
    assert.equal(bar.tabBarInset(), inset)
    assert.equal(bar.tabContentStyle().paddingBottom, inset + spacing.page + 'px')
  }
  const close = values.iosTabModal()
  const count = scales.length
  page.width = 390
  hooks.Resize()
  await nextTick()
  assert.equal(scales.length, count)
  close()
  await nextTick()
  await nextTick()
  assert.equal(scales.at(-1), 1)
  assert.equal(bar.appTabInset(), 77)
  page.width = 1024
  for (const info of [{ deviceType: 'phone', osVersion: '27.0' }, { deviceType: 'pad', osVersion: '18.6' }]) {
    Object.assign(device, info)
    scales.length = 0
    const other = mount()
    hooks.Ready()
    await nextTick()
    assert.equal(other.appTabInset(), 77)
    assert.equal(scales.length, 0)
  }
})
