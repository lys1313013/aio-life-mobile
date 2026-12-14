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

function compile(platform) {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const code = preprocess(source, context, { type: 'js' }).replace(/^import .*\n/gm, '').replace(/export /g, '')
  return transformSync(code, { loader: 'ts', define: { 'import.meta.hot': 'hot' } }).code
}

function navigation() {
  const hooks = {}
  let route
  const service = new Function('ref', 'spacing', 'tabs', 'onShow', 'onHide', 'provide', 'getCurrentPages', 'uni',
    compile('mp-weixin') + '\nreturn { useTabBarScroll, createTabScrollState }')(
    ref, spacing, tabs, fn => { hooks.show = fn }, fn => { hooks.hide = fn },
    (key, value) => { hooks[key] = value }, () => [{ route }],
    { getWindowInfo: () => ({ safeAreaInsets: { bottom: 34 } }) })
  return {
    create: service.createTabScrollState,
    page(index) {
      const state = service.useTabBarScroll()
      const { show, hide, tabSlideFrom, tabCompact } = hooks
      return { ...state, hide, tabSlideFrom, tabCompact, show() { route = tabs[index].pagePath; show() } }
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

test('微信切页只移动选中项，四页共用尺寸，隐藏页和新页面初始滚动不改变底栏', () => {
  const nav = navigation()
  const home = nav.page(0), time = nav.page(1), all = nav.page(2), profile = nav.page(3)
  home.show()
  assert.equal(home.tabSlideFrom.value, 0)
  assert.equal(home.tabBarInset(), spacing.tabBarHeight + 34)
  home.onTabScroll({ detail: { scrollTop: 90 } })
  assert.equal(home.tabBarInset(), spacing.tabBarCompactHeight + spacing.tabBarBottom + 34)
  home.hide()
  all.show()
  assert.equal(all.tabSlideFrom.value, -2)
  home.onTabScroll({ detail: { scrollTop: 0 } })
  all.onTabScroll({ detail: { scrollTop: 0 } })
  assert.equal(all.tabCompact.value, true)
  all.hide()
  assert.equal(all.tabSlideFrom.value, 0)
  profile.show()
  assert.equal(profile.tabSlideFrom.value, -1)
  profile.onTabScroll({ detail: { scrollTop: 1 } })
  profile.onTabScroll({ detail: { scrollTop: 0 } })
  profile.onTabPull({ detail: { dy: spacing.detail } })
  assert.equal(profile.tabCompact.value, true)
  profile.hide()
  home.show()
  assert.equal(home.tabSlideFrom.value, 3)
  assert.equal(home.tabCompact.value, true)
  home.hide()
  home.show()
  assert.equal(home.tabSlideFrom.value, 0)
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

test('底栏两种尺寸都给图标和文字留出至少 44px 的触控区', () => {
  const label = require('../src/styles/typography.json').roles['navigation-tab']
  for (const [height, icon] of [[spacing.tabBarHeight - spacing.tabBarBottom, spacing.tabBarIcon],
    [spacing.tabBarCompactHeight, spacing.tabBarCompactIcon]]) {
    const target = height - spacing.micro * 2
    assert.ok(target >= spacing.controlMin)
    assert.ok(target - 2 * spacing.tight >= icon + spacing.micro + label.lineHeight)
  }
})
