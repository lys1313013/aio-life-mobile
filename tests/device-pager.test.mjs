import { createScrollLower } from '../src/services/scroll-lower.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { usePagerPanes } from '../src/services/list-blocks.ts'
import { deviceStatistics } from './e2e/support/device-statistics.js'
import { setup } from './support/uvue-setup.mjs'

const require = createRequire(import.meta.url)
const noop = () => {}
const empty = () => ({})
const flush = () => new Promise(resolve => setImmediate(resolve))
const read = path => readFileSync('src/' + path, 'utf8')
function setupWaterfall(deps, result) {
  const goodsCardWidth = setup('pages/goods/services/goods-grid.ts', deps, 'goodsCardWidth')
  const useGoodsWaterfall = setup('pages/goods/services/goods-waterfall.ts', { ...deps, goodsCardWidth }, 'useGoodsWaterfall')
  return setup('pages/goods/DeviceWaterfall', { ...deps, useGoodsWaterfall }, result)
}
const pagination = {}
new Function('module', transformSync(read('services/pagination.ts'), { loader: 'ts', format: 'cjs' }).code)(pagination)

function fixture(t, paged = false) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const types = ['手机', '电脑', '平板'].map((dictLabel, i) => ({ id: String(i + 1), dictLabel }))
  const rows = Array.from({ length: 6 }, (_, i) => ({ id: String(i + 1), type: types[i % 3].id, status: '1' }))
  const calls = []
  const page = scope.run(() => setup('pages/goods/devices', {
    ...pagination.exports, usePagerPanes, useGoodsGrid: empty, useAppLayout: empty, usePhotoPreview: empty,
    onBackPress: noop, onLoad: noop, onShow: noop, usePageRefresh: noop, itemSortParam: noop,
    createRecordScope: () => ({ wait: promise => promise }), deviceQuery: keyword => ({ keyword }),
    fetchDictionary: async key => ({ dictDetailList: key === 'device_type' ? types : [] }),
    fetchDeviceStatistics: async () => deviceStatistics(rows),
    fetchDevicePage: async (number, type) => {
      calls.push([type, number])
      if (type) return { items: rows.filter(row => row.type === type), total: 2 }
      return { items: paged ? rows.slice(0, 3) : rows, total: rows.length }
    },
  }, '{ load, pager, devicePages, activePage, pageChanged }'))
  const props = {
    trackProgress: true, trackSwipeEnd: true,
    get items() { return page.devicePages.value },
    get current() { return page.activePage.value },
  }
  const timers = new Set()
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower,
    getCurrentInstance: noop, useAppLayout: empty, onResize: noop,
    defineProps: () => props, withDefaults: value => value, defineExpose: api => { page.pager.value = api },
    defineEmits: () => (event, index) => { if (event === 'change') page.pageChanged(index) },
    setTimeout: callback => { timers.add(callback); return callback }, clearTimeout: timer => timers.delete(timer),
  }, '{ change, finishGesture }'))
  const swipe = index => pager.change({ detail: { current: index, source: 'touch' } })
  const finish = index => pager.finishGesture({ detail: { current: index } })
  return { page, props, scope, calls, swipe, finish, timers }
}

test('微信设备分类复用预览与瀑布流，只有屏外测量失败的页在选中时补测', async t => {
  const { page, props, calls, scope, swipe, finish } = fixture(t)
  await page.load()
  const width = ref(390)
  const measures = props.items.map(() => 0)
  for (const [index, pane] of props.items.entries()) {
    let mount
    scope.run(() => setupWaterfall({
      defineEmits: noop,
      defineProps: () => ({
        get items() { return props.items[index].items }, get active() { return props.current === index },
        get viewportWidth() { return width.value }, columns: 2, statuses: [],
      }),
      spacing: require('../src/styles/spacing.json'), getCurrentInstance: () => ({ proxy: {} }),
      onMounted: fn => { mount = fn },
      uni: { createSelectorQuery: () => ({
        in() { return this }, selectAll() { return this }, exec: noop,
        boundingClientRect(callback) {
          measures[index]++
          const height = index === 3 && measures[index] === 1 ? 0 : 320
          callback(pane.items.map(() => ({ width: 160, height })))
          return this
        },
      }) },
    }, 'null'))
    await mount()
  }
  for (const i of [1, 2, 1, 0, 3, 2, 3]) {
    swipe(i)
    await flush()
    finish(i)
    assert.equal(props.current, i)
  }
  assert.deepEqual(calls, [['', 1]])
  assert.deepEqual(measures, [1, 1, 1, 2])
  width.value = 440
  await flush()
  assert.deepEqual(measures, [2, 2, 2, 3])
})

test('微信设备瀑布流只量追加的卡片，旧行更新、旋转或字典变化会重新排版', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const rows = Array.from({ length: 90 }, (_, i) => ({ id: String(i + 1), height: 200 + i % 7 * 20 }))
  const props = reactive({ items: rows.slice(0, 30), columns: 2, viewportWidth: 390, viewportHeight: 700, scrollOffset: 0, statuses: [], active: true })
  const measured = []
  let mount, selector
  const { layout, rendered } = scope.run(() => setupWaterfall({
    defineEmits: noop,
    defineProps: () => props, spacing: require('../src/styles/spacing.json'),
    getCurrentInstance: () => ({ proxy: {} }), onMounted: fn => { mount = fn },
    uni: { getWindowInfo: () => ({ windowHeight: 844 }), createSelectorQuery: () => ({
      in() { return this }, selectAll(value) { selector = value; return this }, exec: noop,
      boundingClientRect(callback) {
        const start = selector === '.goods-pending' ? layout.value.cells.length : 0
        const batch = props.items.slice(start)
        measured.push(batch.length)
        callback(batch.map(row => ({ width: 160, height: row.height })))
        return this
      },
    }) },
  }, '{ layout, rendered }'))
  assert.ok(rendered.value.every(row => !row.ready))
  await mount()
  props.viewportHeight = 0
  assert.ok(rendered.value[0].ready)
  assert.ok(rendered.value.length < 30)
  props.viewportHeight = 700
  const first = layout.value.cells[0]
  props.items = rows.slice(0, 60)
  await flush()
  props.items = rows
  await flush()
  assert.deepEqual(measured, [30, 30, 30])
  assert.equal(layout.value.cells[0], first)
  const appended = layout.value
  assert.ok(rendered.value.length < 30)
  assert.ok(rendered.value.every(row => row.ready))
  assert.equal(rendered.value[0].item.id, '1')
  props.scrollOffset = appended.height - props.viewportHeight
  await flush()
  assert.ok(rendered.value.length < 30)
  assert.equal(rendered.value.at(-1).item.id, '90')
  assert.ok(!rendered.value.some(row => row.item.id === '1'))
  assert.equal(layout.value, appended)
  props.scrollOffset = 0
  await flush()
  assert.equal(rendered.value[0].item.id, '1')
  assert.deepEqual(measured, [30, 30, 30])
  props.statuses = [{ value: '1', label: '使用中' }]
  await flush()
  assert.deepEqual(layout.value.cells, appended.cells)
  assert.equal(layout.value.height, appended.height)
  props.items = [{ ...rows[0], height: 600 }, ...rows.slice(1), { id: '91', height: 210 }]
  await flush()
  assert.notEqual(layout.value.cells[2].left, appended.cells[2].left)
  props.viewportWidth = 820
  props.columns = 3
  await flush()
  assert.deepEqual(measured, [30, 30, 30, 90, 91, 91])
  assert.equal(layout.value.cells[2].top, '0px')
})

test('微信设备请求立即发出，连续滑动中保留预览和统计，最后一页落定才更新卡片', async t => {
  const { page, props, swipe, finish, calls, timers } = fixture(t, true)
  await page.load()
  swipe(1)
  await flush()
  swipe(2)
  finish(1)
  await flush()
  assert.deepEqual(calls, [['', 1], ['1', 1], ['2', 1]])
  assert.equal(timers.size, 1)
  assert.equal(props.items[2].metricsLoading, false)
  assert.deepEqual(props.items.map(pane => pane.items.length), [3, 1, 1, 1])
  finish(2)
  await flush()
  assert.equal(timers.size, 0)
  assert.equal(props.current, 2)
  assert.deepEqual(props.items.map(pane => pane.items.map(row => row.id)), [['1', '2', '3'], ['1', '4'], ['2', '5'], ['3']])
  swipe(3)
  await flush()
  for (const expire of timers) expire()
  await flush()
  assert.equal(props.items[3].state.loaded, true, '动画被打断时也能完成加载')
})

test('微信横滑期间重新筛选，已返回但尚未展示的旧列表失效', async t => {
  const { page, props, swipe, finish } = fixture(t, true)
  await page.load()
  swipe(1)
  await flush()
  const previous = props.items[1].state
  assert.equal(previous.loading, true)
  const filtered = page.load(false, true)
  await flush()
  finish(1)
  await filtered
  assert.equal(previous.loaded, false)
  assert.equal(props.items[1].state.loaded, true)
  assert.equal(props.items[1].items.length, 2)
})

test('隐藏列表回写时不以零宽切换分类栏布局，重新可见后按实测宽度判断', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const fits = []
  let width = 320
  const props = { variant: 'glass', trackText: true, current: 0, items: [{ label: '未开始' }], scrollable: false }
  let exposed
  const tabs = scope.run(() => setup('components/CategoryTabs', {
    defineExpose: api => { exposed = api },
    spacing: require('../src/styles/spacing.json'), defineProps: () => props, withDefaults: value => value,
    defineEmits: () => (event, fitsWidth) => { if (event === 'fit') fits.push(fitsWidth) },
    onResize: noop, getCurrentInstance: () => ({ proxy: {} }),
    useTabScrollMotion: () => ({ offset: ref(0) }),
    uni: { createSelectorQuery: () => ({
      in() { return this }, select() { return this }, selectAll() { return this }, boundingClientRect() { return this },
      exec(callback) { callback([{ width }, [{ left: 0, width: width ? 100 : 0, right: width ? 100 : 0 }]]) },
    }) },
  }, '{ tabRects }', 'h5'))
  await exposed.measure()
  width = 0
  await exposed.measure()
  props.scrollable = true
  await exposed.measure()
  assert.deepEqual(fits, [true])
  assert.equal(tabs.tabRects.value[0].width, 100)
  width = 80
  await exposed.measure()
  assert.deepEqual(fits, [true, false])
})

test('微信设备标签给相邻项留位置，手动浏览后再次翻页会恢复定位', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const widths = [44, 44, 63, 80, 44, 44, 60]
  const spacing = require('../src/styles/spacing.json')
  const props = reactive({
    centerActive: true, current: 0, variant: 'glass', frameless: true, trackText: true, scrollable: true, idPrefix: 'device-type',
    items: widths.map((_, i) => ({ label: '分类' + i })),
  })
  let x = -100
  const rects = widths.map(width => {
    const left = x
    x += width
    return { left, width, right: left + width }
  })
  let mount
  const tabs = scope.run(() => setup('components/CategoryTabs', {
    defineExpose: api => assert.equal(typeof api.measure, 'function'),
    spacing, defineProps: () => props, withDefaults: value => value, defineEmits: () => noop,
    onMounted: fn => { mount = fn }, onResize: noop, getCurrentInstance: () => ({ proxy: {} }),
    useTabScrollMotion: () => ({ offset: ref(0) }),
    uni: { createSelectorQuery: () => ({
      in() { return this }, select() { return this }, selectAll() { return this }, boundingClientRect() { return this },
      exec(callback) { callback([{ width: 320 }, rects]) },
    }) },
  }, '{ scrollAnchor, manualScroll }'))
  await mount()
  for (const current of [1, 2, 1]) {
    props.current = current
    await nextTick()
    assert.equal(tabs.scrollAnchor.value, 'device-type-0')
  }
  tabs.manualScroll.value = true
  assert.equal(tabs.scrollAnchor.value, '')
  props.current = 2
  await nextTick()
  assert.equal(tabs.scrollAnchor.value, 'device-type-0')
  props.current = 5
  assert.equal(tabs.scrollAnchor.value, 'device-type-3')
  props.centerActive = false
  assert.equal(tabs.scrollAnchor.value, 'device-type-5')
})
