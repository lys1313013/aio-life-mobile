import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { modalSource, platforms, setupModalComponent } from './support/modal.mjs'

// 执行真实组件脚本，手动交错用户滚动与微信 scroll-top 的异步回执。
const source = await readFile(new URL('../src/components/TimeEndPicker.uvue', import.meta.url), 'utf8')
const selectionSource = await readFile(new URL('../src/services/time-selection.ts', import.meta.url), 'utf8')
const selection = await import(`data:text/javascript;base64,${Buffer.from(selectionSource).toString('base64')}`)
const formatSource = await readFile(new URL('../src/services/dashboard-format.ts', import.meta.url), 'utf8')
const { clockLabel } = await import(`data:text/javascript;base64,${Buffer.from(formatSource).toString('base64')}`)
const wxsSource = await readFile(new URL('../src/components/time-wheel.wxs', import.meta.url), 'utf8')
const weixinWheel = new Function('module', wxsSource + '\nreturn module.exports')({ exports: {} })
const spacing = JSON.parse(await readFile(new URL('../src/styles/spacing.json', import.meta.url), 'utf8'))
const row = spacing.controlMin + spacing.detail

test('时间选择器保留两列和选中、禁用状态，Android 不绘制遮住数字的渐变', () => {
  assert.match(source, /\/\* #ifdef APP-IOS \*\/(?:(?!#endif)[\s\S])*linear-gradient\(/)
  for (const platform of platforms) {
    const { template } = modalSource('components/TimeEndPicker', platform)
    for (const field of ['hour', 'minute']) {
      assert.match(template, new RegExp('time-end-' + field + '-scroll'))
      assert.match(template, new RegExp('v-for="' + field + ' in ' + field + 's"'))
    }
    assert.equal(template.match(/:aria-selected=/g)?.length, 2)
    assert.equal(template.match(/:aria-disabled=/g)?.length, 2)
    assert.equal((template.match(/class="time-end-wheel-mask"/g) || []).length, platform === 'app-ios' ? 2 : 0)
    assert.equal(template.match(/@scrollend=/g)?.length, 2)
  }
})

function harness(t, options = {}, platform = 'mp-weixin', readOffset = callback => callback(null)) {
  const props = reactive({ value: 12 * 60 + 37, min: 0, max: 1439, anchor: { top: 330, height: 64 }, ...options })
  const timers = new Map(), delays = [], cleanups = [], events = [], scope = effectScope()
  let timerId = 0, now = 1000
  const fixture = {
    ...selection, clockLabel,
    Date: class extends Date { static now() { return now } },
    defineProps: () => props, withDefaults: value => value,
    defineEmits: () => (...event) => events.push(event),
    getCurrentInstance: () => ({ proxy: { $nextTick: nextTick } }),
    uni: {
      getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844 }),
      createSelectorQuery: () => ({
        in() { return this },
        select(selector) { this.selector = selector; return this },
        scrollOffset(callback) { this.callback = callback; return this },
        exec() { readOffset(this.callback, this.selector) },
      }),
    },
    isDark: ref(false), useWindowResize: () => {}, registerModal: () => () => {},
    onUnmounted: callback => cleanups.push(callback),
    setTimeout: (callback, delay) => { timers.set(++timerId, callback); delays.push(delay); return timerId },
    clearTimeout: id => timers.delete(id), setInterval: () => 0, clearInterval: () => {},
  }
  const component = scope.run(() => setupModalComponent('TimeEndPicker', platform, fixture, `
    selected, hourScrollTop, minuteScrollTop, changeWheel, startWheelTouch, endWheelTouch, selectWheel,
    confirmSelection, minutes, minuteWindowStyle, minuteTrackStyle, wheelStyle, onWheelEnd, animatedWheel,
    settling, viewport, placement, startWheelScroll, positionFor, hourTrackStyle, firstMinute
    ${platform === 'mp-weixin' ? ', minuteWindowTop, minuteDisabledSlots' : ''}
  `))
  t.after(() => { cleanups.forEach(callback => callback()); scope.stop() })
  const nativeTop = (field, index) => {
    const style = field === 'hour' ? component.hourTrackStyle : component.minuteTrackStyle
    const limit = parseFloat(style.value.height) - parseFloat(component.wheelStyle.value.height)
    return Math.max(0, Math.min(component.positionFor(field, index), limit))
  }
  const scroll = (field, index) => component.changeWheel({ detail: { scrollTop: nativeTop(field, index) } }, field)
  scroll('hour', Math.floor(props.value / 60))
  scroll('minute', props.value)
  const flush = async () => { await nextTick(); await nextTick() }
  const settle = async () => {
    const pending = [...timers.values()]
    timers.clear()
    pending.forEach(callback => callback())
    await flush()
  }
  const scrollEnd = (field, index) => component.onWheelEnd({ detail: { scrollTop: nativeTop(field, index) } }, field)
  return { ...component, props, events, scroll, scrollEnd, flush, settle, delays, advance: ms => { now += ms } }
}

for (const platform of platforms) test(platform + ' 分钟窗口跨小时、反向快速滑动及日首日末都保持原生滚动距离', t => {
  const h = harness(t, { value: 0 }, platform)
  const trackHeight = parseFloat(h.minuteTrackStyle.value.height)
  const viewportHeight = parseFloat(h.wheelStyle.value.height)
  assert.equal(trackHeight - viewportHeight, 1439 * row)
  h.startWheelTouch('minute')
  for (const index of [1, 37, 58, 59, 60, 123, 1257, 1438, 1439, 1292, 719, 0]) {
    h.scroll('minute', index)
    const items = h.minutes.value
    assert.equal(items.length, platform === 'mp-weixin' ? 60 : 49)
    assert.equal(new Set(items.map(item => item.text)).size, items.length)
    assert.equal(h.selected.value, index)
    assert.equal(h.minuteScrollTop.value, 0, '不能回写正在拖动的列')
    assert.equal(parseFloat(h.minuteTrackStyle.value.height), trackHeight)
    const top = parseFloat(h.minuteWindowStyle.value.top)
    for (let offset = -3; offset <= 3; offset++) {
      const value = index + offset
      if (value < 0 || value > 1439) continue
      const slot = items.findIndex(item => item.value === value)
      assert.ok(slot >= 0)
      let y = slot * row
      if (platform === 'mp-weixin') {
        assert.equal(weixinWheel.label(slot, h.firstMinute.value), clockLabel(value))
        const style = weixinWheel.position(slot, h.firstMinute.value, h.minuteWindowTop.value, row)
        y = parseFloat(style.slice(4))
      } else assert.equal(items[slot].label, clockLabel(value))
      assert.equal(top + y + row / 2 - index * row, viewportHeight / 2 + offset * row)
    }
  }
})

test('微信在整点和禁用区域切换时，视图层的数字、读屏时间及可选状态与逻辑层一致', t => {
  const ranges = [{ min: 59, max: 71 }, { min: 600, max: 605 }, { min: 620, max: 1439 }]
  const h = harness(t, { value: 59, ranges })
  for (const value of [60, 71, 602, 621, 780, 1439, 59]) {
    h.selectWheel(value, 'minute')
    const mask = h.minuteDisabledSlots.value
    for (const item of h.minutes.value) {
      const chosen = item.value === value
      const disabled = !ranges.some(r => item.value >= r.min && item.value <= r.max)
      assert.equal(weixinWheel.disabled(item.slot, mask), disabled)
      assert.equal(weixinWheel.selected(item.slot, value % 60), chosen)
      assert.equal(weixinWheel.label(item.slot, h.firstMinute.value), clockLabel(item.value))
      const classes = weixinWheel.classes(item.slot, value % 60, mask, true).split(' ')
      assert.ok(classes.includes('time-end-number-dark'))
      assert.equal(classes.includes('time-option-disabled'), disabled)
      assert.equal(classes.includes('time-end-number-selected'), chosen)
    }
  }
})

test('微信跨小时往返时固定复用 00 到 59，按住的节点和屏幕内各行的位置不变', t => {
  const h = harness(t, { value: 1198, min: 1132 })
  const keys = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))
  let last = h.minutes.value
  const position = slot => weixinWheel.position(slot, h.firstMinute.value, h.minuteWindowTop.value, row)
  let positions = last.map(({ slot }) => position(slot))
  h.startWheelTouch('minute')
  for (const direction of [1, -1]) for (let step = 0; step < 120; step++) {
    const index = h.selected.value + direction
    h.scroll('minute', index)
    const current = h.minutes.value
    assert.deepEqual(current.map(item => item.text), keys)
    const moved = current.filter(({ slot }) => position(slot) !== positions[slot])
    assert.ok(moved.length <= 6)
    for (const item of moved) {
      assert.ok(Math.abs(index - item.value) > 3)
      assert.ok(Math.abs(index - last[item.value % 60].value) > 3)
    }
    assert.equal(weixinWheel.label(index % 60, h.firstMinute.value), clockLabel(index))
    last = current
    positions = current.map(({ slot }) => position(slot))
  }
})

test('微信停滚后用实际位置补齐末行，读数晚于新手势时丢弃', async t => {
  const queries = []
  const h = harness(t, { value: 1198, min: 1132 }, 'mp-weixin', (callback, selector) => queries.push({ callback, selector }))
  h.startWheelTouch('minute')
  h.scroll('minute', 1199)
  await h.settle()
  assert.equal(queries.length, 0)
  h.endWheelTouch('minute')
  await h.settle()
  assert.equal(queries[0].selector, '.time-end-minute-scroll')
  queries[0].callback({ scrollTop: h.positionFor('minute', 1200) })
  assert.equal(h.selected.value, 1200)
  assert.equal(h.hourScrollTop.value, h.positionFor('hour', 20))
  assert.deepEqual(h.events.at(-1), ['preview', 1200])
  h.startWheelTouch('minute')
  h.scroll('minute', 1201)
  h.endWheelTouch('minute')
  await h.settle()
  h.startWheelTouch('minute')
  h.scroll('minute', 1198)
  queries[1].callback({ scrollTop: h.positionFor('minute', 1202) })
  assert.equal(h.selected.value, 1198)
  h.confirmSelection()
  assert.deepEqual(h.events.slice(-2), [['change', 1198], ['close']])
})

test('微信快速连拨只合并表单预览，选中行逐次跟随，松手立即补齐', async t => {
  const h = harness(t, { value: 598 })
  h.startWheelTouch('minute')
  for (let value = 599; value <= 610; value++) {
    h.advance(10)
    h.scroll('minute', value)
    await h.flush()
    assert.equal(h.selected.value, value)
  }
  assert.deepEqual(h.events, [['preview', 598], ['preview', 606]])
  h.endWheelTouch('minute')
  assert.deepEqual(h.events.at(-1), ['preview', 610])
  await h.settle()
  assert.equal(h.events.length, 3, '停滚后不应重放旧的表单预览')
})

test('微信等待实际位置的耗时计入停滚时间，慢回执不会叠加延迟', async t => {
  for (const latency of [0, 42, 125]) {
    let reply
    const h = harness(t, { value: 598 }, 'mp-weixin', callback => { reply = callback })
    h.startWheelTouch('minute')
    h.scroll('minute', 599.25)
    h.endWheelTouch('minute')
    h.advance(latency)
    reply({ scrollTop: 599.25 * row })
    assert.equal(h.delays.at(-1), Math.max(0, 90 - latency))
    await h.settle()
    assert.equal(h.minuteScrollTop.value, 599 * row)
  }
})

test('微信快拨后立即确定只提交一次实际落点，晚到的松手回执无效', async t => {
  for (const field of ['minute', 'hour']) {
    const pending = []
    const h = harness(t, { value: 1198, min: 1132 }, 'mp-weixin', callback => pending.push(callback))
    h.startWheelTouch(field)
    h.scroll(field, field === 'minute' ? 1201 : 20)
    h.endWheelTouch(field)
    h.confirmSelection()
    h.confirmSelection()
    assert.equal(pending.length, 2)
    pending[1]({ scrollTop: h.positionFor(field, field === 'minute' ? 1201.625 : 20.625) })
    pending[0]({ scrollTop: h.positionFor(field, field === 'minute' ? 1201 : 20) })
    await h.settle()
    assert.deepEqual(h.events.filter(([name]) => name !== 'preview'), [['change', field === 'minute' ? 1202 : 1318], ['close']])
  }
})

test('微信松手后仍有惯性时二次核对，跨列操作让查询失效并将上一列居中', async t => {
  const pending = []
  const h = harness(t, { value: 719 }, 'mp-weixin', callback => pending.push(callback))
  h.startWheelTouch('minute')
  h.scroll('minute', 720.6)
  h.endWheelTouch('minute')
  h.scroll('minute', 722.3)
  pending[0]({ scrollTop: 721 * row })
  assert.equal(h.selected.value, 722)
  await h.settle()
  pending[1]({ scrollTop: 723 * row })
  assert.equal(h.selected.value, 723)
  h.startWheelTouch('hour')
  h.scroll('hour', 13.4)
  h.endWheelTouch('hour')
  h.startWheelTouch('minute')
  h.scroll('minute', 785)
  pending[2]({ scrollTop: 14 * row })
  assert.equal(h.selected.value, 785)
  assert.equal(h.hourScrollTop.value, 13 * row)
})

test('微信从短空档往前切入长空档，等新高度生效再定位，途中改选不被旧定位覆盖', async t => {
  const ranges = [{ min: 1180, max: 1188 }, { min: 1197, max: 1201 }]
  const h = harness(t, { value: 1197, ranges })
  h.selectWheel(1188, 'minute')
  assert.equal(h.selected.value, 1188)
  assert.equal(h.minuteScrollTop.value, spacing.inline)
  await h.flush()
  assert.equal(h.minuteScrollTop.value, 8 * row + spacing.inline)
  h.selectWheel(1197, 'minute')
  h.selectWheel(1188, 'minute')
  h.selectWheel(1199, 'minute')
  await h.flush()
  assert.equal(h.minuteScrollTop.value, 2 * row + spacing.inline)
  assert.equal(h.selected.value, 1199)
})

test('两端只留小幅缓冲，按住不争抢手势，松手或惯性撞边立即回正', async t => {
  for (const platform of platforms) for (const direction of [-1, 1]) {
    const h = harness(t, { value: 610, min: 600, max: 620 }, platform)
    const edge = direction < 0 ? 600 : 620
    const target = (edge - 600) * row + spacing.inline
    const height = parseFloat(h.wheelStyle.value.height)
    assert.equal(parseFloat(h.minuteTrackStyle.value.height) - height, 20 * row + 2 * spacing.inline)
    assert.equal(parseFloat(h.hourTrackStyle.value.height) - height, 2 * spacing.inline)
    h.startWheelTouch('minute')
    h.scroll('minute', edge + direction * 100)
    h.scrollEnd('minute', edge + direction * 100)
    await h.settle()
    assert.equal(h.minutes.value.find(item => item.value === edge + direction)?.disabled, true)
    assert.equal(h.minutes.value.find(item => item.value === edge)?.disabled, false)
    assert.equal(h.selected.value, edge)
    assert.equal(h.minuteScrollTop.value, 10 * row + spacing.inline)
    h.endWheelTouch('minute')
    await h.flush()
    assert.equal(h.minuteScrollTop.value, target, '松手后无须等待 scrollend 或兜底计时')
    assert.equal(h.settling.value, 'minute')
    h.scroll('minute', edge)
    h.startWheelTouch('minute')
    h.scroll('minute', 610)
    h.endWheelTouch('minute')
    h.scrollEnd('minute', 610 + direction)
    assert.equal(h.minuteScrollTop.value, target, '过时的 scrollend 不能提前打断惯性')
    h.scroll('minute', edge + direction * 100)
    await h.flush()
    assert.equal(h.selected.value, edge)
    assert.equal(h.minuteScrollTop.value, target)
    assert.equal(h.settling.value, 'minute', '惯性撞边立即回正')
  }
})

test('短距离停滚不等兜底计时，下一次手势可打断吸附，H5 不锁定原生滚动', async t => {
  for (const platform of platforms) {
    const h = harness(t, { value: 599 }, platform)
    h.startWheelTouch('minute')
    h.scroll('minute', 600.2)
    h.endWheelTouch('minute')
    h.scrollEnd('minute', 600.2)
    assert.equal(h.minuteScrollTop.value, 600 * row)
    assert.equal(h.hourScrollTop.value, 10 * row)
    assert.equal(h.settling.value, 'minute')
    assert.equal(h.animatedWheel.value, platform === 'h5' ? '' : 'minute')
    h.startWheelTouch('minute')
    assert.equal(h.settling.value, '')
    h.scroll('minute', 599.4)
    h.scrollEnd('minute', 600)
    h.endWheelTouch('minute')
    await h.settle()
    assert.equal(h.selected.value, 599)
    assert.equal(h.minuteScrollTop.value, 599 * row)
  }
})

test('触控板连续的小位移累积到下一分钟，不在每个滚动结束通知上回拨', async t => {
  const h = harness(t, { value: 599 }, 'h5')
  for (const index of [599.2, 599.4, 599.6, 599.8]) {
    h.startWheelScroll('minute')
    h.scroll('minute', index)
    h.scrollEnd('minute', index)
    await h.flush()
    assert.equal(h.minuteScrollTop.value, 599 * row)
  }
  assert.equal(h.selected.value, 600)
  await h.settle()
  assert.equal(h.minuteScrollTop.value, 600 * row)
})

test('Duo 外屏、展开、分屏与反向横屏时，时间选择器始终居中于安全区', t => {
  const h = harness(t, {}, 'app-ios')
  for (const [windowWidth, left, right] of [[466, 0, 84], [951, 0, 84], [469, 0, 0], [951, 84, 0]]) {
    h.viewport.value = { windowWidth, windowHeight: 669, safeAreaInsets: { left, right } }
    const panel = h.placement.value
    assert.equal(panel.left + panel.width / 2, (windowWidth + left - right) / 2)
    assert.equal(panel.width, Math.min(spacing.controlMin * 9, windowWidth - left - right - 2 * spacing.overlayInline))
  }
})

test('横屏两侧放不下时仍能看到相邻行，安全区内保留底部操作', t => {
  const h = harness(t, { anchor: { top: 130, height: 64 } })
  h.viewport.value = { windowWidth: 720, windowHeight: 320, safeAreaInsets: { top: 22, bottom: 24 } }
  const { top, rows, left, width } = h.placement.value
  assert.equal(rows, 3)
  assert.equal(left + width / 2, 360)
  assert.ok(top >= 22 + spacing.inline)
  const panelHeight = row * rows + spacing.section + spacing.controlMin + spacing.inline + spacing.detail
  assert.ok(top + panelHeight <= 320 - 24 - spacing.inline)
})

test('连续向前选小时：延迟的分钟定位回执不能回退小时或改变分钟', async t => {
  const h = harness(t)
  h.startWheelTouch('hour')
  h.scroll('hour', 11)
  await h.flush()
  h.scroll('hour', 10)
  await h.flush()
  assert.equal(h.selected.value, 637)
  // 前一次联动定位在后一次手势之后才通知逻辑层。
  for (const stale of [697, 757, 697, 637]) {
    h.scroll('minute', stale)
    await h.flush()
    assert.equal(h.selected.value, 637, `延迟分钟回执 ${stale}`)
  }
  h.endWheelTouch('hour')
  await h.settle()
  h.scroll('minute', 696)
  h.scroll('minute', 697)
  await h.settle()
  assert.equal(h.selected.value, 637)
  assert.equal(h.minuteScrollTop.value, 637 * row)
  h.confirmSelection()
  assert.deepEqual(h.events.filter(([name]) => name === 'change'), [['change', 637]])
})

test('联动回执到达前立刻反向拨回原小时，分钟窗口和下发的滚动位置保持一致', async t => {
  const h = harness(t, { value: 757 })
  h.startWheelTouch('hour')
  h.scroll('hour', 11)
  await h.flush()
  assert.equal(h.minuteScrollTop.value, 697 * row)
  // 视图层仍只回报过初始位置 757，此时不能把 697 的定位留在队列末尾。
  h.scroll('hour', 12)
  await h.flush()
  assert.equal(h.minuteScrollTop.value, 757 * row)
  h.scroll('minute', 697)
  assert.ok(h.minutes.value.some(item => item.value === 757))
  h.scroll('minute', 757)
  h.endWheelTouch('hour')
  await h.settle()
  assert.equal(h.selected.value, 757)
  assert.equal(h.minuteScrollTop.value, 757 * row)
})

test('分钟反向跨小时：延迟的小时定位回执不能把分钟拉到另一小时', async t => {
  const h = harness(t, { value: 721 })
  h.startWheelTouch('minute')
  h.scroll('minute', 719)
  await h.flush()
  h.scroll('minute', 659)
  await h.flush()
  h.scroll('hour', 11)
  h.scroll('hour', 12)
  assert.equal(h.selected.value, 659)
  h.endWheelTouch('minute')
  await h.settle()
  assert.equal(h.hourScrollTop.value, 10 * row)
})

test('禁选边界吸附的中间回执不能取消最终定位', async t => {
  const h = harness(t, { value: 637, min: 600 })
  h.startWheelTouch('hour')
  h.scroll('hour', 9.6)
  h.endWheelTouch('hour')
  // 模拟先回写真实位置、再 nextTick 写目标之间到达的 scroll 回执。
  const settling = h.settle()
  h.scroll('hour', 9.6)
  await settling
  assert.equal(h.hourScrollTop.value, spacing.inline)
  assert.equal(h.selected.value, 637)
})

test('往前滑到非整点下界，旧回执不能同时改掉边界小时和分钟', async t => {
  const h = harness(t, { value: 697, min: 655 })
  h.startWheelTouch('hour')
  h.scroll('hour', 10)
  await h.flush()
  assert.equal(h.selected.value, 655)
  h.scroll('hour', 9)
  h.scroll('minute', 697)
  assert.equal(h.selected.value, 655)
  h.endWheelTouch('hour')
  await h.settle()
  assert.equal(h.hourScrollTop.value, spacing.inline)
  assert.equal(h.minuteScrollTop.value, spacing.inline)
})

test('切换操作列后，上一列的惯性事件不能抢回选择权', async t => {
  const h = harness(t)
  h.startWheelTouch('hour')
  h.scroll('hour', 11)
  h.endWheelTouch('hour')
  await h.flush()
  h.startWheelTouch('minute')
  h.scroll('minute', 696)
  h.scroll('hour', 10)
  assert.equal(h.selected.value, 696)
  h.endWheelTouch('minute')
  await h.settle()
  assert.equal(h.hourScrollTop.value, 11 * row)
})

test('点击选中和外部值变化后，旧滚动回执不能覆盖新时间', async t => {
  const h = harness(t)
  h.startWheelTouch('hour')
  h.scroll('hour', 11)
  h.endWheelTouch('hour')
  h.selectWheel(10, 'hour')
  h.scroll('hour', 12)
  h.scroll('minute', 697)
  assert.equal(h.selected.value, 637)
  h.props.value = 600
  await h.flush()
  h.scroll('minute', 637)
  h.scroll('minute', 697)
  assert.equal(h.selected.value, 600)
})

test('整小时禁用时第一次长拨只撞边，再次拨动可跨空档，禁选点击无效', async t => {
  const h = harness(t, { value: 540, ranges: [{ min: 0, max: 659 }, { min: 721, max: 1439 }] })
  const down = { touches: [{ clientY: 300 }] }, up = { changedTouches: [{ clientY: 150 }] }
  h.startWheelTouch('hour', down)
  h.scroll('hour', 11)
  assert.equal(h.selected.value, 600)
  h.scroll('hour', 12)
  h.endWheelTouch('hour', up)
  await h.flush()
  assert.equal(h.selected.value, 600)
  assert.equal(h.hourScrollTop.value, 10 * row)
  h.scroll('hour', 10)
  h.startWheelTouch('hour', down)
  h.scroll('hour', 12)
  h.endWheelTouch('hour', up)
  await h.flush()
  assert.equal(h.selected.value, 721)
  assert.equal(h.hourScrollTop.value, spacing.inline)
  assert.equal(h.minuteScrollTop.value, spacing.inline)
  h.selectWheel(720, 'minute')
  h.selectWheel(11, 'hour')
  assert.equal(h.selected.value, 721)
  h.selectWheel(10, 'hour')
  assert.equal(h.selected.value, 601)
  h.confirmSelection()
  assert.deepEqual(h.events.filter(([name]) => name === 'change'), [['change', 601]])
})

test('同小时内多个空档可双向切换，触控板的一串位移最多跨一个空档', async t => {
  const ranges = [{ min: 600, max: 602 }, { min: 605, max: 605 }, { min: 640, max: 649 }]
  const h = harness(t, { value: 601, ranges }, 'h5')
  for (const [direction, expected] of [[1, 602], [1, 605], [1, 640], [-1, 605], [-1, 602]]) {
    for (let count = 0; count < 5; count++) {
      h.startWheelScroll('minute', { deltaY: direction * row / 2 })
      h.scroll('minute', h.selected.value + direction * 10)
      h.scrollEnd('minute', h.selected.value + direction * 10)
    }
    await h.settle()
    assert.equal(h.selected.value, expected)
    assert.equal(h.hourScrollTop.value, spacing.inline)
    h.scroll('minute', expected)
  }
  h.selectWheel(605, 'minute')
  assert.equal(h.selected.value, 605)
})

test('边界行尚未居中时再次接手、系统取消触摸都不会跨空档', async t => {
  const h = harness(t, { value: 601, ranges: [{ min: 600, max: 602 }, { min: 620, max: 645 }] }, 'h5')
  h.startWheelTouch('minute')
  h.scroll('minute', 601.8)
  h.endWheelTouch('minute')
  assert.equal(h.selected.value, 602)
  h.startWheelTouch('minute', { touches: [{ clientY: 300 }] })
  h.scroll('minute', 603)
  h.endWheelTouch('minute', { changedTouches: [{ clientY: 100 }] })
  await h.flush()
  assert.equal(h.selected.value, 602)
  h.scroll('minute', 602)
  h.startWheelTouch('minute', { touches: [{ clientY: 300 }] })
  h.scroll('minute', 603)
  h.endWheelTouch('minute')
  await h.flush()
  assert.equal(h.selected.value, 602)
  h.scroll('minute', 602)
  h.startWheelScroll('minute', { deltaMode: 1, deltaY: 2 })
  h.scroll('minute', 603)
  await h.settle()
  assert.equal(h.selected.value, 620)
})

test('修改可选范围但不修改时间时同步移动两列原点，全天不可用时禁止确认', async t => {
  const h = harness(t, { value: 620 })
  h.props.min = 605
  await h.flush()
  assert.equal(h.hourScrollTop.value, spacing.inline)
  assert.equal(h.minuteScrollTop.value, 15 * row + spacing.inline)
  h.props.ranges = []
  await h.flush()
  h.startWheelTouch('minute')
  h.scroll('minute', 680)
  h.endWheelTouch('minute')
  h.confirmSelection()
  assert.equal(h.selected.value, 620)
  assert.deepEqual(h.events.filter(([name]) => name === 'change'), [])
})
