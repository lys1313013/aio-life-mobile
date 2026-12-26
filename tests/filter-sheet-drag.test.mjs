import assert from 'node:assert/strict'
import test from 'node:test'
import { modalHarness, platforms } from './support/modal.mjs'

const point = (clientY, clientX = 0, identifier = 2) => ({ identifier, clientX, clientY })
const touch = (...touches) => ({ touches })
const lift = (...changedTouches) => ({ touches: [], changedTouches })

for (const platform of platforms) test(platform + ' 仅底部筛选跟手，回拉和异常手势复位，松手从当前位移退出一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await modalHarness({ platform, content: 250, headerSize: 70 })
  const { drag, props, events } = h
  const start = () => drag.start(touch(point(100)))
  const move = (y, x = 0) => drag.move(touch(point(100 + y, x)))
  const end = (y, x = 0) => drag.end(lift(point(100 + y, x)))
  try {
    for (const [placement, filterPanel, busy] of [['center', true, false], ['bottom', false, false], ['bottom', true, true]]) {
      Object.assign(props, { placement, filterPanel, busy })
      start()
      move(95)
      assert.deepEqual(h.sheetStyle.value, {})
      end(95)
      assert.deepEqual(events, [])
    }
    Object.assign(props, { busy: false, slideFromBottom: true })
    h.resize()
    await h.flush()
    for (const [dy, dx] of [[0, 20], [-20, 0], [12, 12]]) {
      start()
      move(dy, dx)
      move(90)
      end(90)
      assert.deepEqual(h.sheetStyle.value, {})
    }
    for (const cancel of [
      () => drag.cancel(), () => drag.start(touch(point(180), point(200, 10, 3))),
      () => drag.move(touch(point(180), point(200, 10, 3))), () => drag.end(lift(point(180, 0, 3))),
      () => { move(24); end(24) }, () => { move(-6); end(-6) }, () => end(80, 120),
    ]) {
      start()
      move(80)
      assert.equal(h.sheetStyle.value.transform, 'translateY(80px)')
      assert.ok(h.backdropStyle.value.opacity > 0 && h.backdropStyle.value.opacity < 1)
      cancel()
      end(80)
      assert.deepEqual(events, [])
      assert.equal(h.panelMotionClass.value, 'modal-sheet-return')
      assert.deepEqual(h.sheetStyle.value, {})
      assert.equal(h.backdropStyle.value.opacity, 1)
    }
    start()
    move(98)
    move(56)
    assert.equal(h.sheetStyle.value.transform, 'translateY(56px)')
    end(56)
    end(56)
    if (platform === 'h5') {
      assert.equal(h.sheetStyle.value.transform, 'translateY(56px)')
    } else {
      assert.equal(h.panelMotionClass.value, 'modal-sheet-exit')
      assert.equal(h.sheetStyle.value.transform, 'translateY(380px)')
      assert.equal(h.backdropStyle.value.opacity, 0)
      assert.deepEqual(events, [])
      t.mock.timers.tick(240)
    }
    assert.deepEqual(events, ['close'])
  } finally { h.close() }
})
