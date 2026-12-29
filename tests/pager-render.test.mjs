import { createScrollLower } from '../src/services/scroll-lower.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { buildSync, transformSync } from 'esbuild'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import { fixedPagerItems, usePagerPanes } from '../src/services/list-blocks.ts'
import { setup } from './support/uvue-setup.mjs'

const items = (count, prefix = '') => Array.from({ length: count }, (_, i) => ({ id: prefix + i }))
const { outputFiles } = buildSync({
  stdin: { contents: `export { swipeDate } from './src/pages/time/services/period-date.ts'
    export { periodRange, createCategoryIndex } from './src/services/time-format.ts'
    export { calendarMonth, calendarBounds } from './src/services/calendar.ts'
    export { addMonthsClamped } from './src/services/records/contracts.ts'`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'cjs',
})
const api = new Function('module', outputFiles[0].text + '\nreturn module.exports')({ exports: {} })

test('微信从第二页起滑和动画中途折返时，状态标签与滑块位置一致', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({ items: items(4), current: 1, trackProgress: true })
  let progress
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower,
    defineProps: () => props, withDefaults: value => value, defineExpose() {},
    defineEmits: () => (name, value) => {
      if (name === 'change') props.current = value
      if (name === 'progress') progress = value
    },
    onResize() {}, useAppLayout: () => ({}), getCurrentInstance: () => ({ proxy: {} }),
    uni: { getWindowInfo: () => ({ windowHeight: 800 }), createSelectorQuery: () => ({
      in() { return this }, select() { return this }, exec() {},
      boundingClientRect(callback) { callback({ width: 400, top: 100 }); return this },
    }) },
  }, '{ measure, touchStart, touchMove, transition, change, finishGesture }'))
  await pager.measure()
  const touch = clientX => ({ touches: [{ clientX, clientY: 300 }] })
  const frame = dx => pager.transition({ detail: { dx } })
  // 首次启动返回绝对距离 400 + 20，继续拖动时不应重新判断基准。
  pager.touchStart(touch(320))
  pager.touchMove(touch(300))
  frame(420)
  assert.equal(progress, 1.05)
  frame(700)
  assert.equal(progress, 1.75)
  pager.change({ detail: { source: 'touch', current: 2 } })
  pager.touchStart(touch(40))
  frame(620)
  assert.equal(progress, 1.55)
  pager.finishGesture({ detail: { current: 2 } })
  assert.equal(progress, null)
  // 后续首帧即使已滑过半屏，实际手指位移不能被当成整页偏移。
  props.current = 1
  pager.touchStart(touch(320))
  pager.touchMove(touch(80))
  frame(240)
  assert.equal(progress, 1.6)
})

test('微信无跟手指示器的分类无需逐帧事件，抬手时仍可区分轻点与滑动', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  let now = 100
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower, defineProps: () => ({ items: [], current: 0 }), withDefaults: value => value,
    defineEmits: () => () => {}, defineExpose() {}, getCurrentInstance() {}, onResize() {},
    Date: { now: () => now }, useAppLayout: () => ({}),
  }, '{ touchStart, touchEnd, ignoreClick }'))
  const gesture = (x, y) => {
    pager.touchStart({ touches: [{ clientX: 160, clientY: 330 }] })
    pager.touchEnd({ changedTouches: [{ clientX: x, clientY: y }] })
    return pager.ignoreClick()
  }
  assert.equal(gesture(162, 331), false)
  assert.equal(gesture(45, 330), true)
  now += 401
  assert.equal(pager.ignoreClick(), false)
  assert.equal(gesture(160, 550), true)
})

test('微信列表先按实测高度占位再回收，快速折返与卸载不会遗留隐藏的区块', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const hidden = new Set()
  const props = reactive({ recycle: true, blockId: 'page:2' })
  let mount, unmount, notify, disconnected = false
  const block = scope.run(() => setup('components/ListBlock', {
    defineProps: () => props, getCurrentInstance: () => ({ proxy: {} }), inject: () => hidden,
    onMounted: fn => { mount = fn }, onUnmounted: fn => { unmount = fn },
    uni: { getWindowInfo: () => ({ windowHeight: 844 }), createIntersectionObserver: () => ({
      relativeToViewport() { return this }, observe(_, fn) { notify = fn }, disconnect() { disconnected = true },
    }) },
  }, '{ height }'))
  mount()
  const out = () => notify({ intersectionRatio: 0, boundingClientRect: { top: 2200, bottom: 3700, height: 1500 } })
  const back = () => notify({ intersectionRatio: 1 })
  const first = out()
  assert.equal(block.height.value, 1500)
  assert.equal(hidden.size, 0)
  await first
  assert.ok(hidden.has(props.blockId))
  await back()
  assert.equal(block.height.value, 0)
  assert.equal(hidden.size, 0)
  await Promise.all([out(), back()])
  assert.equal(hidden.size, 0)
  assert.equal(block.height.value, 0)
  await out()
  props.recycle = false
  await nextTick()
  assert.equal(hidden.size, 0)
  assert.equal(block.height.value, 0)
  assert.equal(disconnected, true)
  disconnected = false
  props.keepTop = true
  props.recycle = true
  await nextTick()
  assert.equal(block.height.value, 0)
  assert.equal(hidden.size, 0)
  props.keepTop = false
  await nextTick()
  assert.equal(disconnected, false, '首段不注册回收观察器，移出首位后才开始观察')
  const pending = out()
  unmount()
  await pending
  assert.equal(hidden.size, 0)
})

test('微信分页只保留相邻页，跨页动画保留经过的分类，重新挂载时按 ID 恢复偏移', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const pages = ref(items(6)), current = ref(0)
  const panes = scope.run(() => usePagerPanes(pages, current, item => item.id))
  const props = { windowed: true, get items() { return panes.pagerItems.value }, get current() { return current.value } }
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower,
    defineProps: () => props, withDefaults: value => value, defineExpose() {},
    defineEmits: () => (name, key, top) => {
      if (name === 'settled') panes.settled()
      if (name === 'gridscroll') panes.scroll(key, top)
    },
    getCurrentInstance() {}, onResize() {}, useAppLayout: () => ({}),
  }, '{ onScroll, finishGesture }'))
  const mounted = () => props.items.filter(row => row.mounted).map(row => row.id)
  const top = i => props.items[i].scrollTop
  const finish = current => pager.finishGesture({ detail: { current } })
  assert.deepEqual(mounted(), ['0', '1'])
  pager.onScroll(0, { detail: { scrollTop: 1840 } })
  assert.equal(top(0), 0, '不能把滚动事件逐帧回写给当前滚动容器')
  current.value = 1
  await nextTick()
  assert.deepEqual(mounted(), ['0', '1', '2'])
  current.value = 5
  await nextTick()
  assert.deepEqual(mounted(), ['1', '2', '3', '4', '5'])
  finish(1)
  assert.equal(mounted().length, 5, '过期落位不能提前回收经过的分类')
  finish(5)
  await nextTick()
  assert.deepEqual(mounted(), ['4', '5'])
  pages.value = [{ id: 'new' }, ...pages.value]
  current.value = 1
  await nextTick()
  assert.equal(top(1), 1840)
  assert.equal(top(0), 0)
  finish(1)
  await nextTick()
  assert.deepEqual(mounted(), ['new', '0', '1'])
  pages.value = items(6, 'search-')
  await nextTick()
  assert.equal(top(1), 0, '切换搜索条件后不能沿用同位置的旧分类偏移')
})

for (const windowed of [true, false]) test('微信' + (windowed ? '分区' : '固定标签') + '快速滑过新增一页时补发触底，忽略重复通知、相邻页和回弹', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const panes = windowed ? items(2).map(row => ({ ...row, mounted: true }))
    : fixedPagerItems([{ label: '全部', rows: items(60) }, { label: '未读', rows: [] }])
  const props = reactive({ items: panes, current: 0, windowed })
  const calls = []
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower, defineProps: () => props, withDefaults: value => value, defineExpose() {},
    defineEmits: () => (event, index) => { if (event === 'reachbottom') calls.push(index) },
    getCurrentInstance() {}, onResize() {}, useAppLayout: () => ({}),
  }, '{ onScroll, onLower }'))
  const scroll = (scrollTop, scrollHeight, index = 0) => pager.onScroll(index, { detail: { scrollTop, scrollHeight } })
  scroll(3379, 3920)
  pager.onLower(0)
  scroll(3380, 3921)
  scroll(3400, 3950)
  scroll(7214, 7755, 1)
  pager.onLower(1)
  assert.deepEqual(calls, [0])
  scroll(7214, 7755)
  assert.deepEqual(calls, [0, 0], '平台漏掉第二次 scrolltolower 时仍继续分页')
  pager.onLower(0)
  scroll(7214, 7755)
  assert.deepEqual(calls, [0, 0], '同一次触底不能再取下一页')
  props.current = 1
  await nextTick()
  scroll(11049, 11590, 1)
  assert.deepEqual(calls, [0, 0], '恢复其他分类位置时不补发')
  pager.onLower(1)
  scroll(200, 11590, 1)
  scroll(11049, 11590, 1)
  pager.onLower(1)
  assert.deepEqual(calls, [0, 0, 1, 1], '离开底部再回来仍可正常触底')
})

test('微信衣橱目录插入分类时，滑动和落位均以分类 ID 为准，忽略已经移除的分类', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({
    current: 0, trackSwipeEnd: true,
    items: [{ slotName: 'wardrobe-all' }, { slotName: 'wardrobe-dress' }],
  })
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower,
    defineProps: () => props, withDefaults: value => value, defineExpose() {},
    defineEmits: () => (_, index) => { props.current = index },
    getCurrentInstance() {}, onResize() {}, useAppLayout: () => ({}),
  }, '{ change, finishGesture, waiting: () => swipeEnd }'))
  const touch = currentItemId => ({ detail: { current: 1, source: 'touch', currentItemId } })
  pager.change(touch('removed'))
  assert.equal(pager.waiting(), undefined)
  pager.change(touch('wardrobe-dress'))
  const pending = pager.waiting()
  assert.ok(pending)
  props.items.splice(1, 0, { slotName: 'wardrobe-coat' })
  props.current = 2
  pager.finishGesture(touch('wardrobe-coat'))
  assert.equal(pager.waiting(), pending)
  pager.finishGesture(touch('wardrobe-dress'))
  assert.equal(pager.waiting(), undefined)
  await pending
})

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
function categoryModule(source, vue) {
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('module', 'require', code)(module, () => vue)
  return module.exports
}

function categoryRows(platform, source, tick = nextTick) {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const script = readFileSync('src/pages/records/services/category-rows.ts', 'utf8')
  const api = categoryModule(preprocess(script, context, { type: 'js' }), { computed, ref, watch, nextTick: tick })
  return api.useCategoryRows(source, 8)
}

function categoryRenderer(filename, props) {
  const { compile } = require('@dcloudio/uni-mp-compiler')
  const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext
  const { descriptor } = parse(readFileSync(filename, 'utf8'))
  const { code } = compile(preprocess(descriptor.template.content, context, { type: 'html' }), {
    filename, mode: 'module', isX: true, isNativeTag: tag => ['view', 'text', 'button', 'template', 'slot'].includes(tag),
  })
  // 微信每次重绘都会清理上次的组件属性表。只收集本轮同步生成的属性，暂不执行作用域插槽。
  return categoryModule(code, {
    e: Object.assign, f: (rows, fn) => rows.map(fn), o: fn => fn, p: data => props.push(data), w: () => undefined,
    t: String, n: value => value,
  }).render
}

test('微信分类管理在页面重绘时直接传递分组和每行操作，无需等待作用域插槽回填', () => {
  const props = []
  const render = categoryRenderer('src/pages/records/categories.uvue', props)
  const root = { id: '9007199254741000', dictLabel: '走跑与户外', isEnabled: 1 }
  const child = { id: '9007199254741001', parentId: root.id, dictLabel: '跑步', isEnabled: 0 }
  const groups = [{ root: { row: root }, children: [{ row: child }] }]
  const page = {
    title: '生活用品分类', loadedType: 'household_type', hierarchical: true, groupedLayout: true,
    filtered: [root], categoryGroups: groups, expandedIds: [root.id], groupRows: [root, child],
    pendingStatus: {}, deleting: {}, statuses: ['全部'], spacing: require('../src/styles/spacing.json'), themePalette: () => ({}),
  }
  const renderItems = categoryRenderer('src/pages/records/components/ExerciseCategoryRows.uvue', props)
  const items = [{ row: child, busy: false }]
  const directory = { sections: [{ root, items }], shortcuts: [] }
  const managedGroup = { root: { row: root }, items }
  for (const loading of [true, false]) {
    props.length = 0
    render({ ...page, loading }, [])
    assert.equal(props.find(p => p.groups)?.groups, groups)
    assert.deepEqual(props.filter(p => 'checked' in p).map(p => [p['aria-label'], p.checked]),
      [['启用分类：走跑与户外', true], ['启用分类：跑步', false]])
    assert.equal(props.filter(p => p.label === '编辑分类').length, 2)
    props.length = 0
    const themeClass = () => ''
    render({ ...page, loading, themeClass, loadedType: 'exercise_type', title: '运动分类',
      exerciseLayout: true, isExerciseType: true, directory, managedGroup }, [])
    assert.equal(props.find(p => p.sections)?.sections, directory.sections)
    assert.equal(props.find(p => p.shortcuts)?.shortcuts, directory.shortcuts)
    assert.equal(props.find(p => p.label === '管理走跑与户外')?.placement, 'bottom')
    assert.equal(props.find(p => p.items === items)?.items, items)
    renderItems({ items, themeClass }, [])
    assert.deepEqual(props.filter(p => 'checked' in p).map(p => [p['aria-label'], p.checked]),
      [['启用分类：走跑与户外', true], ['启用分类：跑步', false]])
  }
})

test('微信分类页先显示首屏，追加、换页和卸载不会截断旧行或补入过期行', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const source = ref([])
  const pending = []
  const rows = scope.run(() => categoryRows('mp-weixin', source, () => new Promise(resolve => pending.push(resolve))))
  const advance = async () => { pending.shift()(); await nextTick() }
  assert.deepEqual(rows.value, [])
  source.value = items(30)
  await nextTick()
  assert.equal(rows.value.length, 8)
  await advance()
  assert.equal(rows.value.length, 16)
  source.value = items(2, 'new')
  await nextTick()
  await advance()
  assert.equal(pending.length, 0)
  assert.equal(rows.value, source.value)
  source.value.push(...items(28, 'more'))
  await nextTick()
  for (const length of [8, 16, 24]) {
    assert.equal(rows.value.length, length)
    await advance()
  }
  assert.equal(rows.value, source.value)
  source.value = items(30, 'replace')
  assert.equal(rows.value, source.value)
  source.value.push(...items(30, 'next'))
  await nextTick()
  assert.ok(rows.value.length >= 30)
  scope.stop()
  await advance()
  assert.equal(pending.length, 0)
})

test('H5 分类页直接保留完整列表', () => {
  const source = ref(items(30))
  const rows = categoryRows('h5', source)
  assert.equal(rows.value, source.value)
})

test('微信运动日历在统计到齐后准备相邻月，跨年翻页时保留相邻月份且不越界', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({ active: true, start: '2026-10-01', end: '2027-01-22', types: [], summary: null })
  const phase = ref('idle')
  const { panes, moveMonth } = scope.run(() => setup('pages/records/components/ExerciseCalendar', {
    ...api, calendarToday: () => '2027-01-22', getCurrentInstance() {},
    defineProps: () => props, defineEmits: () => () => {}, usePeriodPager: () => ({ phase, reset() {} }),
  }, '{ panes, moveMonth }'))
  const keys = () => panes.value.map(p => p.key)
  assert.deepEqual(keys(), ['2027-01'])
  props.summary = []
  const start = panes.value
  assert.deepEqual(keys().sort(), ['2026-12', '2027-01'])
  phase.value = 'dragging'
  assert.equal(panes.value, start)
  phase.value = 'idle'
  moveMonth(-1)
  assert.equal(panes.value.find(p => !p.step).key, '2026-12')
  const december = keys()
  moveMonth(-1)
  for (const key of ['2026-11', '2026-12']) assert.equal(keys().indexOf(key), december.indexOf(key))
  moveMonth(-1)
  moveMonth(-1)
  assert.deepEqual(keys().sort(), ['2026-10', '2026-11'])
  props.active = false
  assert.deepEqual(keys(), ['2026-10'])
})

test('微信时迹连续翻周、跨年和回滑时，目标时间轴位置稳定，月内滚动仍只显示当月', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({
    date: '2027-01-05', mode: 'week', view: 'timeline', records: [], selected: [], categories: [],
    active: true, neighbours: [{ date: '2026-12-29', records: items(2), ready: true }],
  })
  const previews = ref(false)
  const panes = scope.run(() => setup('pages/time/components/TimePeriodPager', {
    ...api, defineProps: () => props, defineEmits: () => () => {}, onBeforeUnmount() {}, onTabHide() {},
    usePeriodPager: () => ({ phase: ref('idle'), previews, offset: ref(0), measure() {}, reset() {} }),
  }, 'panes'))
  assert.deepEqual(panes.value.find(p => p.step === -1).records, items(2))
  for (const step of [-1, -1, 1, 1]) {
    const target = panes.value.findIndex(pane => pane.step === step)
    assert.equal(panes.value.length, 3)
    props.date = api.swipeDate(props.date, step, props.mode, props.view)
    await nextTick()
    assert.equal(panes.value[target].step, 0)
    assert.equal(panes.value[target].date, props.date)
  }
  props.mode = 'month'
  await nextTick()
  assert.deepEqual(panes.value.map(p => p.step), [0])
  previews.value = true
  assert.deepEqual(panes.value.map(p => p.date), ['2027-01-05', '2026-12-31', '2027-02-01'])
})

test('微信固定标签只传定位字段，切换后搜索重置对应页，滑动抬手防误触', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const panes = fixedPagerItems([{ label: '看板' }, { label: '书架', rows: items(120) }, { label: '笔记' }])
  assert.deepEqual(panes[1], { id: '书架', slotName: 'pane-1' })
  const props = reactive({ items: panes, current: 1, localPaging: true })
  const changes = []
  const pager = scope.run(() => setup('components/CategoryPager', {
    createScrollLower, defineProps: () => props, withDefaults: value => value, defineExpose() {},
    defineEmits: () => (event, index) => { if (event === 'change') changes.push(index) },
    getCurrentInstance() {}, onResize() {}, useAppLayout: () => ({}),
  }, '{ onScroll, resetScroll, scrollTargets, touchStart, touchEnd, ignoreClick, change }'))
  pager.onScroll(1, { detail: { scrollTop: 1640, scrollHeight: 4830 } })
  pager.resetScroll(1)
  assert.equal(pager.scrollTargets.value[1], 1640)
  await nextTick()
  assert.equal(pager.scrollTargets.value[1], 0)
  const point = clientX => [{ clientX, clientY: 80 }]
  pager.touchStart({ touches: point(320) })
  pager.touchEnd({ changedTouches: point(318) })
  assert.equal(pager.ignoreClick(), false)
  pager.touchStart({ touches: point(320) })
  pager.touchEnd({ changedTouches: point(40) })
  assert.equal(pager.ignoreClick(), true)
  pager.change({ detail: { current: 2, currentItemId: 'pane-2', source: 'touch' } })
  pager.change({ detail: { current: 0, currentItemId: 'pane-0', source: '' } })
  assert.deepEqual(changes, [2])
})
