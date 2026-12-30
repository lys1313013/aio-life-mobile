import { createScrollLower } from '../src/services/scroll-lower.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { buildSync, transformSync } from 'esbuild'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import { wardrobePage } from './e2e/support/wardrobe-page.js'
import { setup } from './support/uvue-setup.mjs'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext
function component(path) {
  const { descriptor } = parse(readFileSync(path, 'utf8'))
  const script = preprocess(descriptor.scriptSetup.content, context, { type: 'js' }).replace(/^import .*$/gm, '')
  const template = preprocess(descriptor.template.content, context, { type: 'html' })
  function setup(deps, expose) {
    const { code } = transformSync(script, { loader: 'ts' })
    return new Function(...Object.keys(deps), code + '\nreturn ' + expose)(...Object.values(deps))
  }
  return { template, setup }
}
const wardrobe = component('src/pages/goods/wardrobe.uvue')
const pager = component('src/components/CategoryPager.uvue')
const services = buildSync({
  stdin: { contents: `export { wardrobeQuery, readWardrobePage } from './src/pages/goods/services/wardrobe/contract.ts'
    export { useWardrobeWindow, useOutfitWindow } from './src/pages/goods/services/wardrobe/grid-window.ts'
    export { mergePageResult } from './src/services/pagination.ts'`, resolveDir: process.cwd() },
  bundle: true, external: ['vue'], write: false, format: 'cjs',
})
const api = new Function('module', 'require', 'uni', services.outputFiles[0].text + '\nreturn module.exports')({ exports: {} }, require, { getWindowInfo: () => ({ windowHeight: 844 }) })
const noop = () => {}
const noopObject = () => ({})

function setupPager(props, onChange) {
  return pager.setup({
    createScrollLower,
    ref, watch, nextTick, defineProps: () => props, withDefaults: value => value, defineExpose: noop,
    defineEmits: () => (name, index) => { if (name === 'change') onChange(index) },
    getCurrentInstance: noop, onMounted: noop, onUnmounted: noop, onResize: noop, useAppLayout: noopObject,
  }, 'change')
}

test('微信普通分类页仍按序号翻页，禁用期间忽略切换', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = { items: [{ id: '1' }, { id: '2' }], current: 0 }
  const changes = []
  const change = scope.run(() => setupPager(props, index => changes.push(index)))
  change({ detail: { source: 'touch', current: 1 } })
  props.disabled = true
  change({ detail: { source: 'touch', current: 0 } })
  assert.deepEqual(changes, [1])
})

test('微信衣橱按分类 ID 对齐滑块、卡片和统计，分类插入及迟到的响应不串页', async t => {
  // 分类插入后，具名插槽仍归原分类，内部卡片需重新绑定到微信编译后新的列表下标。
  assert.match(wardrobe.template, /:key="pane\.slotName \+ '-' \+ index" :slot="pane\.slotName"/)
  assert.match(pager.template, /:current-item-id="items\[current\]\?\.slotName"/)
  assert.match(pager.template, /:item-id="item.slotName"/)
  assert.match(pager.template, /<slot [^>]*:name="item.slotName"/)
  const categories = ['西装', '冲锋衣', '连衣裙', '睡衣', '瑜伽服'].map((name, i) => ({ name, id: '922337203685477580' + i }))
  const rows = [2, 2, 2, 3, 4, 4].map((i, n) => ({
    id: String(n + 1), name: categories[i].name + n, categoryId: categories[i].id, purchasePrice: 10 + i,
  }))
  const queries = []
  let release
  const pending = new Promise(resolve => { release = resolve })
  const scope = effectScope()
  t.after(() => { release(); scope.stop() })
  const page = scope.run(() => wardrobe.setup({
    ...api, ref, computed, reactive, watch, session: { token: 'fixture' }, onHide: noop, onShow: noop, onBackPress: noop,
    onUnmounted: noop, usePhotoPreview: noopObject, useGoodsGrid: () => ({ columns: ref(2), width: ref(390) }), usePageRefresh: noop,
    useCollection: noopObject, outfitApi: {},
    createWardrobeCategoryLoader: () => async () => categories,
    fetchWardrobeItems: async (number, { categoryId }) => {
      queries.push(categoryId)
      const url = new URL('https://example.test/wardrobe/items?page=' + number + '&pageSize=30')
      if (categoryId) url.searchParams.set('categoryId', categoryId)
      const result = wardrobePage(rows, { url: () => url.href })
      if (categoryId === categories[1].id) await pending
      return api.readWardrobePage(result, number)
    },
  }, '{ load, pageChanged, wardrobePages, activePage }'))
  const props = { get items() { return page.wardrobePages.value }, get current() { return page.activePage.value } }
  const change = scope.run(() => setupPager(props, page.pageChanged))
  const settle = () => new Promise(resolve => setImmediate(resolve))
  function check(i, count) {
    const pane = props.items[props.current]
    assert.equal(pane.id, categories[i].id)
    assert.deepEqual(props.items.filter(p => p.active), [pane])
    assert.deepEqual(pane.items.map(row => row.categoryId), Array(count).fill(pane.id))
    assert.equal(pane.metricsLoading, false)
    assert.deepEqual(pane.summary.map(metric => metric.value), ['¥ ' + count * (10 + i), count])
  }
  await page.load()
  assert.deepEqual(props.items[0].summary.map(metric => metric.value), ['¥ 77', 6])
  assert.equal(props.items[1].metricsLoading, false)
  assert.deepEqual(props.items[1].summary.map(metric => metric.value), ['¥ 36', 3])
  const dress = props.items[1].slotName, nightwear = props.items[2].slotName
  // 连衣裙查询返回时，前面增加了冲锋衣。旧位置仍可能出现在滑动回调中。
  rows.unshift({ id: '7', name: '模拟冲锋衣', categoryId: categories[1].id, purchasePrice: 11 })
  page.pageChanged(1)
  await settle()
  check(2, 3)
  assert.equal(props.items[2].slotName, dress)
  page.pageChanged(1)
  await nextTick()
  assert.equal(queries.at(-1), categories[1].id)
  assert.equal(props.items[props.current].metricsLoading, true)
  assert.deepEqual(props.items[props.current].summary.map(metric => metric.value), ['—', '—'])
  assert.deepEqual(props.items[2].summary.map(metric => metric.value), ['¥ 36', 3])
  for (const [slot, i, count] of [[nightwear, 3, 1], [props.items[4].slotName, 4, 2], [nightwear, 3, 1], [dress, 2, 3]]) {
    change({ detail: { source: 'touch', current: i - 1, currentItemId: slot } })
    await settle()
    check(i, count)
  }
  release()
  change({ detail: { source: '', current: 3, currentItemId: nightwear } })
  await settle()
  check(2, 3)
  assert.deepEqual(queries, [undefined, ...[2, 1, 3, 4].map(i => categories[i].id)])
})

test('微信衣物瀑布流扣除统计区后更新可见窗口，返回分类和切回衣物时恢复精确滚动位置', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const current = ref(0)
  const window = scope.run(() => api.useWardrobeWindow(current))
  const pane = (hidden = false) => window.pane('0', 0, hidden)
  window.scroll('0', 3100, 640)
  window.measureHeader('0', 96)
  assert.equal(pane().scrollOffset, 3004)
  window.scroll('0', 3110, 640)
  assert.equal(pane().scrollOffset, 3004)
  assert.equal(pane(true).mounted, false)
  assert.equal(pane().scrollTop, 3110)
  current.value = 6
  await nextTick()
  window.settled()
  assert.equal(pane().mounted, false)
  current.value = 0
  await nextTick()
  assert.equal(pane().scrollTop, 3110)
  window.resize(390)
  assert.equal(pane().viewportHeight, 390)
  window.clear()
  assert.equal(pane().scrollTop, 0)
  assert.equal(pane().scrollOffset, 0)
})

test('微信衣物复用同一列表的实测瀑布流，重建时首帧包含末列避让，换宽或换列表重新测量', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const spacing = require('../src/styles/spacing.json')
  const items = Array.from({ length: 30 }, (_, i) => ({ id: String(i + 1), height: i === 0 ? 248 : 226 }))
  let mount, measurements = 0
  const deps = {
    spacing, getCurrentInstance: () => ({ proxy: {} }), onMounted: fn => { mount = fn },
    usePhotoOrigin: noopObject,
    uni: { createSelectorQuery: () => ({
      in() { return this }, selectAll() { return this }, exec: noop,
      boundingClientRect(callback) {
        measurements++
        callback(items.map(row => ({ width: 177, height: row.height })))
        return this
      },
    }) },
  }
  const goodsCardWidth = setup('pages/goods/services/goods-grid.ts', deps, 'goodsCardWidth')
  const useGoodsWaterfall = setup('pages/goods/services/goods-waterfall.ts', { ...deps, goodsCardWidth }, 'useGoodsWaterfall')
  const render = (changes = {}) => scope.run(() => setup('pages/goods/WardrobeWaterfall', {
    ...deps, useGoodsWaterfall,
    defineProps: () => ({ items, columns: 2, active: true, viewportWidth: 390, viewportHeight: 700, scrollOffset: 0, ...changes }),
  }, '{ layout, rendered, loadingStyle }'))
  const first = render()
  assert.ok(first.rendered.value.every(row => !row.ready))
  await mount()
  const placed = first.layout.value
  assert.equal(placed.cells[2].left, placed.cells[1].left)
  assert.equal(placed.cells[2].y, placed.cells[1].bottom + spacing.section)
  assert.equal(placed.height, placed.bottoms[1] + spacing.floatingActionCompactSize + spacing.detail)
  for (const [column, bottom] of placed.bottoms.entries()) {
    const style = first.loadingStyle(column)
    assert.equal(placed.height + parseFloat(style.top) + parseFloat(style.marginTop), bottom + spacing.section)
  }
  const restored = render({ scrollOffset: placed.height - 700 })
  assert.equal(restored.layout.value, placed)
  assert.equal(restored.rendered.value.at(-1).item.id, '30')
  assert.ok(restored.rendered.value.length < items.length)
  await mount()
  assert.equal(measurements, 1)
  assert.equal(render({ viewportWidth: 440 }).layout.value, null)
  assert.equal(render({ items: items.slice().reverse() }).layout.value, null)
})

test('微信搭配只渲染相邻场景和可见行，远端跳转、回滑、筛选与横竖屏保持正确窗口', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const current = ref(0), width = ref(390), columns = ref(2)
  const rows = Array.from({ length: 360 }, (_, i) => ({ id: String(i + 1) }))
  const window = scope.run(() => api.useOutfitWindow(current, columns, width))
  const pages = () => Array.from({ length: 13 }, (_, i) => window.grid(String(i), i, rows))
  const mounted = () => pages().filter(pane => pane.mounted)
  window.resize(640)
  assert.equal(mounted().length, 2)
  assert.ok(mounted()[0].blocks.flatMap(block => block.rows).length <= 12)
  window.measure('0', 0, 520, 4)
  window.scroll('0', 3100, 640)
  const beforeHeader = pages()[0]
  // 同一物理位置下，扣除统计区后上一块仍在缓冲区内，恢复时仍要使用原滚动位置。
  window.measureHeader('0', 96)
  const deep = pages()[0]
  assert.ok(deep.before > 0 && deep.after > 0)
  assert.ok(deep.before < beforeHeader.before)
  current.value = 6
  await nextTick()
  assert.ok(pages().slice(0, 7).every(pane => pane.blocks.length))
  window.settled()
  assert.equal(mounted().length, 3)
  assert.equal(pages()[0].blocks.length, 0)
  current.value = 1
  await nextTick()
  window.settled()
  assert.equal(pages()[0].scrollTop, 3100)
  assert.deepEqual(pages()[0].blocks, deep.blocks)
  width.value = 820
  columns.value = 3
  await nextTick()
  assert.ok(pages()[0].blocks.every(block => block.rows.length === 6 && block.start % 3 === 0))
  window.clear()
  assert.equal(pages()[0].before, 0)
  assert.equal(pages()[0].scrollTop, 0)
  window.scroll('0', 100000, 640)
  assert.equal(pages()[0].blocks.at(-1).rows.at(-1).id, '360')
})
