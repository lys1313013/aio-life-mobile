import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { build, transform } from 'esbuild'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'

async function loadModule(path) {
  const { outputFiles } = await build({ entryPoints: [path], bundle: true, write: false, format: 'esm', platform: 'node' })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const { createPeriodSwipe } = await loadModule('src/services/period-swipe.ts')
const { createPeriodCache } = await loadModule('src/pages/time/services/period-cache.ts')
const { initialTimeViewportHeight, timeHeaderLayout } = await loadModule('src/pages/time/services/viewport-layout.ts')

test('微信首次时间轴按导航换行、胶囊和安全区占满正文，不从 44px 起跳', () => {
  for (const [windowInfo, capsule, expected] of [
    [{ windowWidth: 412, windowHeight: 923, statusBarHeight: 20 },
      { top: 26, height: 32, width: 87, left: 318, right: 405 }, 749],
    [{ windowWidth: 390, windowHeight: 844, statusBarHeight: 47, safeAreaInsets: { bottom: 34 } },
      { top: 53, height: 32, width: 87, left: 296, right: 383 }, 625],
    [{ windowWidth: 768, windowHeight: 1024, statusBarHeight: 24, safeAreaInsets: { bottom: 20 } },
      { top: 32, height: 32, width: 87, left: 660, right: 747 }, 864],
    [{ windowWidth: 1440, windowHeight: 900, statusBarHeight: 0 },
      { top: 6, height: 32, width: 87, left: 1346, right: 1433 }, 790],
  ]) assert.equal(initialTimeViewportHeight(windowInfo, capsule), expected)
})

test('胶囊尚未返回时仍预留导航，极矮窗口保留可用时间轴', () => {
  assert.equal(initialTimeViewportHeight({ windowWidth: 390, windowHeight: 844, statusBarHeight: 20 }, {}), 666)
  assert.equal(initialTimeViewportHeight({ windowWidth: 320, windowHeight: 120, statusBarHeight: 20 }, {}), 88)
})
const gesture = (x, y = 0, end = false) => ({ touches: end ? [] : [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })
function swipeFixture() {
  const offsets = [], changes = []
  let enabled = true, next = true
  const swipe = createPeriodSwipe({ enabled: () => enabled, width: () => 360, canChange: step => step < 0 || next,
    drag: offset => offsets.push(offset), settle: step => changes.push(step) })
  return { swipe, offsets, changes, enable: value => { enabled = value }, allowNext: value => { next = value } }
}

test('整页一比一跟手，松手才进入目标周期的落位动画', () => {
  const f = swipeFixture()
  f.swipe.touchStart(gesture(300))
  f.swipe.touchMove(gesture(100))
  assert.equal(f.offsets.at(-1), -200)
  assert.deepEqual(f.changes, [])
  f.swipe.touchEnd(gesture(100, 0, true))
  assert.deepEqual(f.changes, [1])
  assert.equal(f.swipe.ignoreClick(), true)
})

test('短拖与取消回原位，纵滑不会翻周期', () => {
  const f = swipeFixture()
  f.swipe.touchStart(gesture(200))
  f.swipe.touchMove(gesture(170))
  f.swipe.touchEnd(gesture(170, 0, true))
  assert.deepEqual(f.changes, [0])
  f.swipe.touchStart(gesture(200))
  f.swipe.touchMove(gesture(50))
  f.swipe.touchCancel()
  assert.deepEqual(f.changes, [0, 0])
  f.swipe.touchStart(gesture(200))
  f.swipe.touchMove(gesture(195, 100))
  f.swipe.touchEnd(gesture(100, 120, true))
  assert.deepEqual(f.changes, [0, 0])
  assert.equal(f.swipe.ignoreClick(), true)
})

test('微信横向滚动组件宿主宽度为零时，周和月按原生滚动区判断翻页边界', async t => {
  const source = await readFile(new URL('../src/components/TimeTimeline.uvue', import.meta.url), 'utf8')
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
    .replace(/^import[\s\S]*?from ['"][^'"]+['"];?[ \t]*\r?\n/gm, '')
  const { code } = await transform(script, { loader: 'ts' })
  const props = reactive({ days: 7, active: false })
  let mount, canChangePeriod, afterScroll, reportOffset
  const fixture = {
    computed, nextTick, ref, watch, useWindowResize() {}, getCurrentInstance: () => ({ proxy: {} }),
    defineProps: () => props, defineEmits: () => () => {}, defineExpose: api => { canChangePeriod = api.canChangePeriod },
    onMounted: callback => { mount = callback },
    setTimeout: callback => { afterScroll = callback }, clearTimeout() {},
    uni: {
      getWindowInfo: () => ({ windowWidth: 412 }),
      createSelectorQuery: () => ({
        in() { return this },
        select(selector) { this.width = selector === '.horizontal-native' ? 384 : 0; return this },
        boundingClientRect(callback) { callback({ width: this.width }); return this },
        scrollOffset(callback) { reportOffset = callback; return this },
        exec() {},
      }),
    },
  }
  const scope = effectScope()
  t.after(() => scope.stop())
  const scroll = scope.run(() => new Function(...Object.keys(fixture), code + '\nreturn trackScroll')(...Object.values(fixture)))
  await mount()
  const directions = () => [-1, 1].map(canChangePeriod)
  assert.deepEqual(directions(), [true, true])
  props.days = 31
  assert.deepEqual(directions(), [true, false])
  scroll({ detail: { scrollLeft: 420, scrollWidth: 1395 } })
  assert.deepEqual(directions(), [false, false])
  await nextTick()
  afterScroll()
  scroll({ detail: { scrollLeft: 430, scrollWidth: 1395 } })
  reportOffset({ scrollLeft: 0 })
  assert.deepEqual(directions(), [false, false], '旧测量不能覆盖后续滑动')
  await nextTick()
  afterScroll()
  reportOffset({ scrollLeft: 1011 })
  assert.deepEqual(directions(), [false, true])
})

test('月内滚动到边缘后必须重新起手，禁用期间不提交翻页', () => {
  const f = swipeFixture()
  f.allowNext(false)
  f.swipe.touchStart(gesture(300))
  f.allowNext(true)
  f.swipe.touchMove(gesture(100))
  f.swipe.touchEnd(gesture(100, 0, true))
  assert.deepEqual(f.offsets, [])
  assert.deepEqual(f.changes, [])
  f.swipe.touchStart(gesture(300))
  f.swipe.touchMove(gesture(100))
  f.enable(false)
  f.swipe.touchEnd(gesture(100, 0, true))
  assert.deepEqual(f.changes, [0])
})

test('H5 触控板在月内起滑时保留原生滚动，到达月末后同一串惯性事件不翻月', async t => {
  const { bindHorizontalWheel } = await loadModule('src/services/pager-mouse-drag.ts')
  const root = new EventTarget(), turns = []
  let now = 0, atEnd = false
  t.mock.method(performance, 'now', () => now)
  const release = bindHorizontalWheel(root, step => turns.push(step), () => true, () => atEnd)
  function wheel() {
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaX: 80, deltaY: 0 })
    root.dispatchEvent(event)
    return event.defaultPrevented
  }
  assert.equal(wheel(), false)
  atEnd = true
  now += 20
  assert.equal(wheel(), false)
  assert.deepEqual(turns, [])
  now += 300
  assert.equal(wheel(), true)
  now += 20
  assert.equal(wheel(), true)
  assert.deepEqual(turns, [1])
  release()
  assert.equal(wheel(), false)
})

test('相邻周期预取与进入该周期复用同一请求，空列表也是有效缓存', async () => {
  let release, calls = 0
  const cache = createPeriodCache(() => { calls++; return new Promise(resolve => { release = resolve }) })
  const preview = cache.get('2026-02-28', 'month')
  const current = cache.get('2026-02-01', 'month')
  assert.equal(preview, current)
  release([])
  await current
  assert.deepEqual(await cache.get('2026-02-15', 'month'), [])
  assert.equal(calls, 1)
})

test('刷新或账号切换后的旧预取不能写回缓存或清除新请求', async () => {
  const releases = []
  const cache = createPeriodCache(() => new Promise(resolve => releases.push(resolve)))
  const stale = cache.get('2026-12-31', 'day')
  cache.clear()
  const fresh = cache.get('2026-12-31', 'day')
  releases[0]([{ id: 'old' }])
  await stale
  assert.equal(cache.read('2026-12-31', 'day'), undefined)
  assert.equal(cache.get('2026-12-31', 'day'), fresh)
  releases[1]([{ id: '9223372036854775807' }])
  await fresh
  assert.equal(cache.read('2026-12-31', 'day')[0].id, '9223372036854775807')
})

test('预取失败不当作空数据，进入周期后仍可重新请求', async () => {
  let calls = 0
  const cache = createPeriodCache(async () => { if (++calls === 1) throw new Error('fixture failure'); return [] })
  await assert.rejects(cache.get('2027-01-01', 'day'), /fixture failure/)
  assert.equal(cache.read('2027-01-01', 'day'), undefined)
  assert.deepEqual(await cache.get('2027-01-01', 'day'), [])
})

test('电脑微信原生标题栏下，时迹工具栏按内容宽度换行且首屏高度一致', async () => {
  const { navigationContentLayout } = await loadModule('src/services/navigation-layout.ts')
  const { default: spacing } = await loadModule('src/styles/spacing.json')
  const capsule = { desktop: true, top: 6, height: 32, width: 156, left: 348, right: 504 }
  for (const [windowWidth, wrap] of [[512, false], [487, true], [488, false], [820, false]]) {
    const info = { windowWidth, windowHeight: 840, screenTop: 44, statusBarHeight: 0 }
    const header = navigationContentLayout(info, capsule, spacing, timeHeaderLayout)
    assert.equal(header.wrapActions, wrap)
    assert.equal(header.headerHeight, spacing.controlMin * (wrap ? 2 : 1))
    const tabHeight = windowWidth === 820 ? spacing.tabBarTabletHeight : spacing.tabBarHeight
    assert.equal(initialTimeViewportHeight(info, capsule), info.windowHeight - header.headerHeight - tabHeight - spacing.detail)
  }
})
