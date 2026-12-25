import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSync } from 'esbuild'
import { effectScope, nextTick, reactive, ref } from 'vue'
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

test('微信衣橱目录插入分类时，滑动和落位均以分类 ID 为准，忽略已经移除的分类', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({
    current: 0, trackSwipeEnd: true,
    items: [{ slotName: 'wardrobe-all' }, { slotName: 'wardrobe-dress' }],
  })
  const pager = scope.run(() => setup('components/CategoryPager', {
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

test('微信分类页先显示首屏，追加、换页和卸载不会截断旧行或补入过期行', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({ items: items(30), batchSize: 8 })
  const pending = []
  const rows = scope.run(() => setup('components/PagerRows', {
    defineProps: () => props, nextTick: () => new Promise(resolve => pending.push(resolve)),
  }, 'rows'))
  const advance = async () => { pending.shift()(); await nextTick() }
  assert.equal(rows.value.length, 8)
  await advance()
  assert.equal(rows.value.length, 16)
  props.items = items(2, 'new')
  await nextTick()
  await advance()
  assert.equal(pending.length, 0)
  assert.equal(rows.value, props.items)
  props.items.push(...items(28, 'more'))
  await nextTick()
  for (const length of [8, 16, 24]) {
    assert.equal(rows.value.length, length)
    await advance()
  }
  assert.equal(rows.value, props.items)
  props.items = items(30, 'replace')
  assert.equal(rows.value, props.items)
  props.items.push(...items(30, 'next'))
  await nextTick()
  assert.ok(rows.value.length >= 30)
  scope.stop()
  await advance()
  assert.equal(pending.length, 0)
})

test('H5 分类页直接保留完整列表', () => {
  const props = { items: items(30), batchSize: 8 }
  const rows = setup('components/PagerRows', { defineProps: () => props }, 'rows', 'h5')
  assert.equal(rows.value, props.items)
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
