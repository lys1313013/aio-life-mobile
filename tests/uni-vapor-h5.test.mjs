import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

// 5.39 的 Vapor 入口不再共用 VDOM picker、scroll-view，直接运行安装包中的对应代码。
const source = readFileSync(new URL('../node_modules/@dcloudio/uni-h5/dist-x-vapor/uni-h5.es.js', import.meta.url), 'utf8')
function section(start, end) {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from)
  assert.ok(from >= 0 && to > from, '请复核 Vapor 实现 ' + start)
  return source.slice(from, to)
}

test('Vapor picker-view 整格提交，非整格吸附，相同位置不重复通知', () => {
  const code = section('function onScrollEnd(e2) {\n      var _a;\n      isScrolling.value', 'function handleClick(')
  for (const [top, index, adjusted] of [[34, 1, false], [68, 2, false], [38, 1, true], [56, 2, true], [0, 0, false]]) {
    const events = [], scrolls = [], selectedIndex = { value: -1 }
    const end = vm.runInNewContext('(' + code + ')', {
      isScrolling: { value: true }, isAdjusting: false, keyboardTargetIndex: null,
      itemHeight: { value: 34 }, columnIndex: 2, EPSILON: 1, selectedIndex,
      ctx: { onColumnIndexChange: (...args) => events.push(args) },
      setScrollTop: idx => { scrolls.push(idx); selectedIndex.value = idx },
      setTimeout: fn => fn(),
    })
    end({ detail: { scrollTop: top } })
    end({ detail: { scrollTop: index * 34 } })
    assert.deepEqual(events, [[2, index]])
    assert.deepEqual(scrolls, adjusted ? [index] : [])
  }
})

test('Vapor picker 取消只关闭原对话框，卸载时撤销延迟关闭', () => {
  const close = section('const close = () => {\n      if (closing)', 'const handleChange =')
  const unload = section('onUnload(() => {\n      window.removeEventListener("resize", scheduleLayout)', 'initUniPageHooks()')
  for (const unmount of [true, false]) {
    const original = {}, closed = [], events = []
    let pending
    const ctx = {
      uni: { $off() {}, $emit: name => events.push(name), closeDialogPage: arg => closed.push(arg.dialogPage) },
      instance2: { proxy: { $page: original } }, cancelEventName: { value: 'cancel' },
      show: { value: true }, closing: false, timer: {}, optionsEventName: {}, layoutFrame: null,
      window: { removeEventListener() {} }, document: { removeEventListener() {} },
      scheduleLayout() {}, handleScroll() {}, onUnload: fn => { ctx.unload = fn },
      setTimeout: fn => { pending = fn; return 1 }, clearTimeout: () => { pending = null },
    }
    vm.runInNewContext(close + unload + 'close(); close()', ctx)
    if (unmount) ctx.unload()
    pending?.()
    assert.deepEqual(events, ['cancel'])
    assert.deepEqual(closed, unmount ? [] : [original])
  }
})

test('Vapor scroll-view 初始化遵守方向和动画，卸载后不再滚动', () => {
  const scroll = section('function scrollTo2(options) {\n    var _a;', 'function scrollIntoView(')
  const init = section('nextTick(() => {\n      if (!rootRef.value)\n        return;\n      const options = {};', '\n  });')
  for (const animated of [true, false]) {
    const calls = [], rootRef = { value: { scrollTo: options => calls.push({ ...options }) } }
    const ctx = {
      rootRef, scrollX: { value: true }, scrollY: { value: true }, scrollIntoView() {},
      props2: { scrollTop: 42, scrollLeft: 80, scrollWithAnimation: animated },
      nextTick: fn => { ctx.update = fn },
    }
    vm.runInNewContext(scroll + init, ctx)
    ctx.update()
    ctx.scrollX.value = false
    ctx.update()
    rootRef.value = null
    ctx.update()
    const behavior = animated ? 'smooth' : 'instant'
    assert.deepEqual(calls, [{ top: 42, left: 80, behavior }, { top: 42, behavior }])
  }
})
