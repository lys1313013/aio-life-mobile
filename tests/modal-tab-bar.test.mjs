import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { modalHarness } from './support/modal.mjs'

const harness = () => modalHarness({ footer: false, content: 1200 })

test('微信时迹打开分类时遮罩从透明开始，测高完成后再与面板一起显示', async () => {
  let measured
  const pending = new Promise(resolve => { measured = resolve })
  const outer = await harness()
  const inner = await modalHarness({ runtime: outer.runtime, footer: false, viewTick: () => pending })
  try {
    assert.equal(inner.panelMotionClass.value, 'modal-panel-wait')
    assert.equal(inner.backdropStyle.value.opacity ?? 1, 0)
    assert.equal(outer.backdropStyle.value.opacity, 1)
    measured()
    await inner.flush()
    assert.equal(inner.panelMotionClass.value, 'modal-panel-enter')
    assert.equal(inner.backdropStyle.value.opacity, 1)
    await inner.measure()
    assert.equal(inner.backdropStyle.value.opacity, 1)
    inner.requestClose()
    assert.equal(inner.backdropStyle.value.opacity, 0)
    assert.equal(outer.backdropStyle.value.opacity, 1)
  } finally {
    measured()
    inner.close()
    outer.close()
  }
})

test('微信关闭入口在退场后只通知一次，离页卸载取消尚未结束的关闭', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await harness()
  h.requestClose()
  h.requestClose()
  assert.equal(h.closing.value, true)
  assert.deepEqual(h.events, [])
  t.mock.timers.tick(240)
  assert.deepEqual(h.events, ['close'])
  h.close()
  const leaving = await harness()
  leaving.requestClose()
  leaving.close()
  t.mock.timers.tick(240)
  assert.deepEqual(leaving.events, [])
})

test('写入期间及退场中开始写入均不能关闭微信弹窗', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await harness()
  h.props.busy = true
  h.requestClose()
  assert.equal(h.closing.value, false)
  h.props.busy = false
  h.requestClose()
  h.props.busy = true
  t.mock.timers.tick(240)
  assert.deepEqual(h.events, [])
  assert.equal(h.closing.value, false)
  h.close()
})

test('微信长弹窗使用完整视口，开关不改变窗口和底栏占位', async () => {
  const h = await harness()
  assert.equal(h.height.value, 700 - 24 - 24 * 2)
  assert.equal(h.windowHeight.value, 700)
  h.close()
  assert.equal(h.runtime.listeners.size, 0)
})

test('微信运动次数子弹窗独占键盘，带焦点关闭后不改变外层高度和底栏占位', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const outer = await harness()
  const editor = outer.input()
  editor.focus({ detail: { height: 350 } })
  assert.equal(outer.height.value, 302)
  const { runtime } = outer
  const inner = await modalHarness({ footer: false, content: 1200, runtime })
  assert.equal(runtime.listeners.size, 1)
  assert.equal(outer.height.value, 628)
  const count = inner.input()
  count.focus({ detail: {} })
  runtime.emit(290)
  editor.blur()
  await inner.flush()
  assert.equal(inner.scrollAnchor.value, 'modal-field')
  assert.equal(inner.height.value, 362)
  assert.equal(outer.height.value, 628)
  inner.close()
  assert.equal(runtime.listeners.size, 1)
  runtime.emit(290)
  assert.equal(outer.height.value, 628)
  editor.focus({ detail: { height: 300 } })
  count.blur()
  assert.equal(outer.height.value, 352)
  runtime.emit(0)
  t.mock.timers.tick(150)
  outer.windowInfo.windowHeight = 540
  outer.resize()
  assert.equal(outer.height.value, 468)
  outer.close()
  assert.equal(runtime.listeners.size, 0)
})

test('Mobile 弹层不隐藏底栏，微信使用页面内底栏并保留四个 tab 路由', async () => {
  for (const file of ['AdaptiveModal.uvue', 'TimeEndPicker.uvue', 'ConfirmAction.uvue']) {
    const source = await readFile(`src/components/${file}`, 'utf8')
    assert.doesNotMatch(source, /registerModalTabBar|hideTabBar|showTabBar/)
  }
  const config = JSON.parse((await readFile('src/pages.json', 'utf8')).replace(/^\s*\/\/.*$/gm, ''))
  assert.equal(config.tabBar.custom, true)
  assert.deepEqual(config.tabBar.list.map(item => item.pagePath),
    ['pages/home/index', 'pages/time/index', 'pages/life/index', 'pages/profile/index'])
})
