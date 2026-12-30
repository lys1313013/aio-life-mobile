import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { modalHarness as harness, modalSource, platforms } from './support/modal.mjs'

test('Duo 从分屏合回外屏后，居中弹窗、底部筛选和锚定菜单避开右侧状态区', async () => {
  const h = await harness({ platform: 'app-ios' })
  const { overlayInline } = JSON.parse(readFileSync('src/styles/spacing.json', 'utf8'))
  try {
    Object.assign(h.windowInfo, { windowWidth: 466, safeAreaInsets: { right: 84 } })
    h.resize()
    assert.equal(h.sideStyle.value.paddingRight, 84 + overlayInline + 'px')
    h.props.anchor = { left: 340, top: 100, width: 44, height: 44 }
    assert.equal(parseFloat(h.anchorStyle.value.left) + parseFloat(h.anchorStyle.value.width), 466 - 84 - overlayInline)
    h.props.anchor = null
    h.props.placement = 'bottom'
    assert.equal(h.sideStyle.value.paddingRight, '84px')
    h.windowInfo.safeAreaInsets.right = 0
    h.resize()
    assert.equal(h.sideStyle.value.paddingRight, '0px')
  } finally { h.close() }
})

test('iOS Vapor 无组件 $nextTick 时也能显示成就灯箱浮层', async () => {
  const h = await harness({ platform: 'app-ios', lightbox: true, footer: false, viewTick: null })
  try {
    await h.flush()
    assert.deepEqual(h.events, ['overlayready'])
  } finally { h.close() }
})

test('微信灯箱等正文实测高度提交后才通知浮层定位，重复测高不重播', async () => {
  let commit
  const rendered = new Promise(resolve => { commit = resolve })
  // 第一次允许测量正文，暂停随后更新滚动区高度的视图回执。
  let initial = true
  const h = await harness({ lightbox: true, footer: false, content: 370, viewTick() {
    if (!initial) return rendered
    initial = false
    return Promise.resolve()
  } })
  try {
    assert.equal(h.scrollStyle.value.height, '370px')
    assert.deepEqual(h.events, [])
    commit()
    await h.flush()
    assert.deepEqual(h.events, ['overlayready'])
    h.measurements['.modal-content'] = 398
    await h.measure()
    await h.flush()
    assert.equal(h.scrollStyle.value.height, '398px')
    assert.deepEqual(h.events, ['overlayready'])
  } finally {
    commit()
    h.close()
  }
})

test('微信连续新增衣物，上一页的 setData 未完成不阻塞新日历显示和切换月份面板', async () => {
  const first = await harness({ footer: false })
  assert.equal(first.motionReady.value, true)
  first.close()

  // 微信全局 nextTick 会等待所有未回执的组件，当前弹窗自身的 $nextTick 仍能完成。
  const previousPage = new Promise(() => {})
  const second = await harness({ footer: false, content: 460, globalTick: () => previousPage })
  try {
    assert.equal(second.motionReady.value, true)
    assert.equal(second.height.value, 460)
    second.measurements['.modal-content'] = 360
    second.props.contentKey = 'month'
    await second.flush()
    assert.equal(second.height.value, 360)
  } finally { second.close() }
})

test('短正文按内容收缩，长正文给固定footer预留空间', async () => {
  const h = await harness()
  assert.equal(h.height.value, 240)
  assert.equal(h.footerHeight.value, 60)
  h.measurements['.modal-content'] = 1200
  await h.measure()
  assert.equal(h.height.value + h.footerHeight.value, h.availableHeight.value)
  assert.equal(h.height.value, 568)
  assert.deepEqual(h.scrollStyle.value, { height: '568px', marginBottom: '0px' })
  h.close()
})

for (const platform of platforms) test(`${platform} 短菜单按实测高度避开锚点，放不下时完整居中`, async () => {
  const h = await harness({ platform, content: 120, footerSize: 60 })
  try {
    h.props.anchor = { left: 20, top: 188, width: 350, height: 340 }
    // 普通浮层仍允许在锚点旁滚动。
    assert.equal(h.anchorStyle.value.position, 'absolute')
    assert.ok(h.height.value < 120)
    h.props.anchorIfFits = true
    assert.deepEqual(h.anchorStyle.value, {})
    assert.equal(h.height.value, 120)
    h.props.anchor = { ...h.props.anchor, top: 300, height: 300 }
    assert.ok(parseFloat(h.anchorStyle.value.top) + h.height.value + h.footerHeight.value < h.props.anchor.top)
    h.measurements['.modal-content'] = 220
    await h.measure()
    assert.deepEqual(h.anchorStyle.value, {})
    assert.equal(h.height.value, 220)
  } finally { h.close() }
})

for (const platform of platforms) test(`${platform} 所有窗口宽度的筛选整层均限高 80% 且不超过 768px，短内容自然收缩`, async () => {
  const h = await harness({ platform, content: 900, headerSize: 64, footerSize: 68 })
  try {
    Object.assign(h.props, { placement: 'bottom', filterPanel: true })
    h.windowInfo.safeAreaInsets.bottom = 20
    h.resize()
    await h.flush()
    assert.equal(h.height.value + 64 + 68 + h.safeBottom.value, 560)
    h.measurements['.modal-footer'] = 98
    await h.measure()
    assert.equal(h.height.value + 64 + 98 + h.safeBottom.value, 560)
    for (const width of [440, 768, 1440]) {
      h.windowInfo.windowWidth = width
      for (const [windowHeight, expected] of [[844, 675], [960, 768], [1100, 768]]) {
        h.viewport.height = h.windowInfo.windowHeight = windowHeight
        h.resize()
        await h.flush()
        assert.equal(h.height.value + 64 + 98 + h.safeBottom.value, expected)
      }
    }
    h.measurements['.modal-content'] = 210
    await h.measure()
    assert.equal(h.height.value, 210)
  } finally { h.close() }
})

for (const platform of platforms) test(`${platform} 自带滚动区的分类筛选也计入安全区，普通弹窗不受限`, async () => {
  const h = await harness({ platform, fill: true, footer: false })
  try {
    Object.assign(h.props, { placement: 'bottom', filterPanel: true, fillMaxHeight: 900 })
    h.windowInfo.safeAreaInsets.bottom = 20
    h.resize()
    await h.flush()
    assert.equal(h.height.value + h.safeBottom.value, 560)
    h.props.fillMaxHeight = 280
    assert.equal(h.height.value, 280)
    h.props.fillMaxHeight = 900
    h.viewport.height = h.windowInfo.windowHeight = 960
    h.windowInfo.windowWidth = 440
    h.resize()
    await h.flush()
    assert.equal(h.height.value + h.safeBottom.value, 768)
    h.viewport.height = h.windowInfo.windowHeight = 1100
    h.windowInfo.windowWidth = 768
    h.resize()
    await h.flush()
    assert.equal(h.height.value + h.safeBottom.value, 768)
    h.props.placement = 'center'
    assert.equal(h.height.value, 768)
    h.props.filterPanel = false
    assert.equal(h.height.value, 900)
    h.props.placement = 'bottom'
    assert.equal(h.height.value, 900)
  } finally { h.close() }
})

test('H5 筛选用完整窗口计算上限，键盘弹出后滚动区仍利用剩余空间', async () => {
  const h = await harness({ platform: 'h5', content: 900, headerSize: 64, footerSize: 68 })
  try {
    Object.assign(h.props, { placement: 'bottom', filterPanel: true })
    h.viewport.height = 360
    h.resize()
    await h.flush()
    assert.equal(h.height.value, 360 - 24 - 24 - 64 - 68)
    h.viewport.height = 200
    h.resize()
    await h.flush()
    assert.equal(h.height.value, 200 - 24 - 24 - 68)
  } finally { h.close() }
})

test('App 底部错误信息或按钮换行后，正文仍预留操作栏和键盘空间', async () => {
  const h = await harness({ platform: 'app-android' })
  h.measurements['.modal-content'] = 1200
  h.measurements['.modal-footer'] = 124
  await h.measure()
  assert.equal(h.height.value, 504)
  h.listeners.get('keyboard')({ height: 280 })
  await h.flush()
  assert.equal(h.availableHeight.value, 348)
  assert.equal(h.height.value, 224)
  h.measurements['.modal-content'] = 80
  await h.measure()
  assert.equal(h.height.value, 80)
  h.close()
})

test('无footer保持旧高度，fill切换回自适应后重新测量正文', async () => {
  const plain = await harness({ footer: false })
  plain.measurements['.modal-content'] = 1200
  await plain.measure()
  assert.equal(plain.height.value, plain.availableHeight.value)
  assert.equal(plain.footerHeight.value, 0)
  plain.close()

  const h = await harness({ fill: true })
  assert.equal(h.height.value, h.availableHeight.value)
  h.props.fill = false
  await h.flush()
  assert.equal(h.height.value, 240)
  assert.equal(h.footerHeight.value, 60)
  h.close()
})

test('H5非fill模式随visualViewport避让键盘并移除监听', async () => {
  const h = await harness({ platform: 'h5' })
  h.measurements['.modal-content'] = 1200
  h.viewport.height = 420
  h.viewport.offsetTop = 18
  h.listeners.get('resize')()
  await h.flush()
  assert.equal(h.availableHeight.value, 348)
  assert.equal(h.height.value, 288)
  assert.equal(h.viewportTop.value, 18)
  assert.equal(h.useViewportFrame.value, true)
  h.close()
  assert.equal(h.listeners.size, 0)
})

test('聚焦项在键盘缩小正文后只滚动弹窗，重新聚焦支持同值回拨', async () => {
  const h = await harness({ platform: 'app-ios' })
  h.props.focusTarget = '.focused-input'
  await h.flush()
  assert.equal(h.scrollTop.value, 88)
  h.onScroll({ detail: { scrollTop: 20 } })
  // 用户向上滚过后，再次聚焦同一项仍需要滚回原目标。
  h.measurements['.focused-input'] = { top: 380, bottom: 424, height: 44 }
  await h.revealFocusedInput()
  await h.flush()
  assert.equal(h.scrollTop.value, 88)
  // 键盘进一步展开后，原本可见的输入项需要继续向上滚。
  h.measurements['.modal-scroll'] = { top: 64, bottom: 264, height: 200 }
  h.onScroll({ detail: { scrollTop: 88 } })
  h.measurements['.focused-input'] = { top: 312, bottom: 356, height: 44 }
  h.listeners.get('keyboard')({ height: 280 })
  await h.flush()
  assert.equal(h.scrollTop.value, 188)
  h.close()
})

test('聚焦顶部字段可向上回滚，失焦和卸载后不再执行旧滚动', async () => {
  const h = await harness({ platform: 'app-ios' })
  h.onScroll({ detail: { scrollTop: 160 } })
  h.measurements['.focused-input'] = { top: 20, bottom: 64, height: 44 }
  h.props.focusTarget = '.focused-input'
  await h.flush()
  assert.equal(h.scrollTop.value, 108)
  h.onScroll({ detail: { scrollTop: 108 } })
  const pending = h.revealFocusedInput()
  h.props.focusTarget = ''
  await pending
  await h.flush()
  assert.equal(h.scrollTop.value, 108)
  h.props.focusTarget = '.focused-input'
  h.close()
  await h.flush()
  assert.equal(h.scrollTop.value, 108)
})

test('键盘期间平台滚动早于scroll回执时，使用同批测量的实际偏移', async () => {
  const h = await harness({ platform: 'app-ios' })
  h.onScroll({ detail: { scrollTop: 0 } })
  h.measurements.scrollOffset = { scrollTop: 200 }
  h.props.focusTarget = '.focused-input'
  await h.flush()
  assert.equal(h.scrollTop.value, 288)
  h.close()
})

for (const platform of ['app-android', 'app-ios']) test(`${platform} 键盘弹起后预留空间，收起还原，离页按编号释放监听`, async () => {
  const h = await harness({ platform })
  assert.equal(h.maskBottom.value, 24)
  h.listeners.get('keyboard')({ height: 400 })
  assert.equal(h.height.value, 168)
  assert.equal(h.maskBottom.value, 424)
  h.listeners.get('keyboard')({ height: 0 })
  assert.equal(h.height.value, 240)
  assert.equal(h.maskBottom.value, 24)
  h.close()
  assert.equal(h.listeners.size, 0)
})

test('Android 原生底栏与键盘的重叠只扣一次，受遮挡的居中表单可用到状态栏下沿', async () => {
  const h = await harness({ platform: 'app-android', content: 420, footerSize: 60 })
  Object.assign(h.props, { moveOnlyIfCovered: true, verticalInset: 40 })
  Object.assign(h.windowInfo, { screenHeight: 890, windowHeight: 840, screenTop: 0, safeAreaInsets: { top: 44, bottom: 0 } })
  h.resize()
  await h.flush()
  assert.equal(h.maskBottom.value, 40)
  h.listeners.get('keyboard')({ height: 120 })
  await h.flush()
  assert.equal(h.maskBottom.value, 40, '低矮输入面板未遮挡时不改变居中位置')
  h.listeners.get('keyboard')({ height: 340 })
  await h.flush()
  assert.equal(h.maskBottom.value, 290)
  assert.equal(h.availableHeight.value, 506)
  assert.equal(h.height.value, 420)
  h.measurements['.modal-content'] = 800
  await h.measure()
  assert.equal(h.height.value, 446)
  h.listeners.get('keyboard')({ height: 0 })
  assert.equal(h.maskBottom.value, 40)
  h.close()
})

test('微信首次聚焦早于操作栏测量时，确认遮挡前不移动弹窗', async () => {
  for (const keyboard of [336, 390]) {
    const h = await harness({ content: 242, footerSize: 0 })
    h.props.moveOnlyIfCovered = true
    h.props.verticalInset = 40
    h.windowInfo.windowHeight = 1133
    h.windowInfo.safeAreaInsets = { top: 24, bottom: 20 }
    h.resize()
    await h.flush()
    const original = h.maskBottom.value
    h.input({ edge: 'footer' }).focus({ detail: { height: keyboard } })
    assert.equal(h.maskBottom.value, original)
    h.measurements['.modal-footer'] = 204
    await h.measure()
    assert.equal(h.maskBottom.value, keyboard === 336 ? original : keyboard)
    h.close()
  }
})

test('微信进场动画测量的浮点尾差不会让刚好贴到按钮的键盘触发避让', async () => {
  const h = await harness({ content: 242, footerSize: 204 })
  h.props.moveOnlyIfCovered = true
  h.props.verticalInset = 40
  h.windowInfo.windowHeight = 1134
  h.windowInfo.safeAreaInsets = { top: 24, bottom: 20 }
  h.resize()
  await h.flush()
  h.input({ edge: 'footer' }).focus({ detail: { height: 358 } })
  assert.equal(h.maskBottom.value, 60)
  // 开发者工具返回的实测尺寸，正常值分别为 242 和 204。
  h.measurements['.modal-content'] = 242.00001525878906
  h.measurements['.modal-footer'] = 204.00003051757812
  await h.measure()
  assert.equal(h.maskBottom.value, 60)
  assert.equal(h.height.value, 242)
  assert.equal(h.footerHeight.value, 204)
  h.measurements['.modal-content'] = 242.125
  await h.measure()
  assert.equal(h.height.value, 243)
  assert.equal(h.maskBottom.value, 358)
  h.close()
})

test('微信时迹按保存按钮下沿避让，分屏、旋转和表单变化更新遮挡判断', async () => {
  const h = await harness({ content: 382 })
  h.props.moveOnlyIfCovered = true
  h.props.verticalInset = 40
  h.windowInfo.windowHeight = 1132
  h.windowInfo.safeAreaInsets = { top: 24, bottom: 20 }
  h.resize()
  const notes = h.input()
  // 面板下沿 789，保存按钮下沿 773。键盘正好贴到按钮，不能动。
  notes.focus({ detail: { height: 359 } })
  assert.equal(h.maskBottom.value, 60)
  assert.equal(h.height.value, 382)
  assert.equal(h.safeBottom.value, 20)
  assert.equal(h.docked.value, false)
  h.runtime.emit(360)
  assert.equal(h.docked.value, true)
  assert.equal(h.maskBottom.value, 360)
  assert.equal(h.height.value, 382)
  h.windowInfo.windowHeight = 760
  h.resize()
  await h.flush()
  assert.equal(h.maskBottom.value, 360)
  assert.equal(h.height.value, 276)
  assert.equal(h.scrollAnchor.value, 'modal-field')
  h.windowInfo.windowHeight = 1200
  h.resize()
  await h.flush()
  assert.equal(h.maskBottom.value, 60)
  assert.equal(h.docked.value, false)
  assert.equal(h.scrollAnchor.value, '')
  h.measurements['.modal-content'] = 482
  await h.measure()
  assert.equal(h.maskBottom.value, 360)
  h.measurements['.modal-content'] = 382
  await h.measure()
  assert.equal(h.maskBottom.value, 60)
  h.close()
})

test('iPad 分屏缩窄时避让胶囊，键盘不变仍显示紧邻标题的时间，旋转时忽略上一方向的底部安全区', async () => {
  let moves = 0
  const h = await harness({ content: 242, footerSize: 204, onScrollAnchor: () => { moves++ } })
  Object.assign(h.props, { maxWidth: 440, verticalInset: 40, moveOnlyIfCovered: true })
  Object.assign(h.windowInfo, { windowWidth: 1152, windowHeight: 752, safeAreaInsets: { top: 32, bottom: 20 } })
  h.resize()
  h.input({ edge: 'footer' }).focus({ detail: { height: 426 } })
  await h.flush()
  assert.equal(h.scrollStyle.value.height, '90px')
  assert.equal(moves, 1)
  h.windowInfo.windowWidth = 640
  h.resize()
  await h.flush()
  assert.deepEqual(h.scrollStyle.value, { height: '50px', marginBottom: '0px' })
  assert.equal(h.scrollAnchor.value, 'modal-end')
  assert.equal(moves, 2)
  h.resize()
  await h.flush()
  assert.equal(moves, 2)
  h.runtime.emit(336)
  Object.assign(h.windowInfo, { windowWidth: 752, windowHeight: 1152, safeAreaInsets: { top: 32, bottom: 420 } })
  h.resize()
  await h.flush()
  assert.equal(h.docked.value, false)
  assert.equal(h.maskBottom.value, 60)
  assert.equal(h.scrollStyle.value.height, '242px')
  h.close()
})

test('微信时迹长表单只缩小正文，切换标题和描述不动背景，收起键盘恢复运动明细与保存栏', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await harness({ content: 1200, footerSize: 204 })
  h.props.moveOnlyIfCovered = true
  h.props.verticalInset = 40
  h.windowInfo.windowHeight = 874
  h.windowInfo.safeAreaInsets = { top: 62, bottom: 34 }
  h.resize()
  await h.flush()
  assert.equal(h.height.value, 494)
  assert.equal(h.maskBottom.value, 74)
  assert.equal(h.provided['mobile-modal'], true)
  const title = h.input({ edge: 'footer' }), notes = h.input({ edge: 'footer' })
  title.focus({ detail: { height: 380 } })
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.safeBottom.value, 0)
  assert.equal(h.height.value, 188)
  assert.equal(h.maskBottom.value, 380)
  assert.equal(h.docked.value, true)
  notes.focus({ detail: {} })
  title.blur()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.height.value, 188)
  assert.equal(h.maskBottom.value, 380)
  h.measurements['.modal-footer'] = 268
  await h.measure()
  assert.equal(h.height.value, 124)
  h.runtime.emit(0)
  notes.blur()
  t.mock.timers.tick(300)
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.height.value, 430)
  assert.equal(h.height.value + h.footerHeight.value, 698)
  assert.equal(h.maskBottom.value, 74)
  assert.equal(h.docked.value, false)
  assert.equal(h.windowHeight.value, 874)
  assert.equal(h.viewportTop.value, 0)
  assert.equal(h.useViewportFrame.value, false)
  assert.deepEqual(new Set(h.queries), new Set(['.modal-content', '.modal-footer']))
  h.onScrollToLower()
  assert.deepEqual(h.events, ['reachbottom'])
  h.close()
  assert.equal(h.runtime.listeners.size, 0)
})

test('原生深色玻璃弹窗的主题渐变最后生效，避免白色文字落在浅底上', () => {
  const { template } = modalSource('components/AdaptiveModal', 'app-android')
  const panel = template.match(/class="modal-panel"[^>]*:class="([^"]+)"/)?.[1]
  assert.ok(panel)
  const base = panel.indexOf("'modal-panel-frost': glass")
  const dark = panel.indexOf("themeClass({ 'modal-panel-frost': glass })")
  assert.ok(base >= 0 && dark > base && dark > panel.indexOf("themeClass('modal-panel')"))
})

for (const platform of platforms) test(`${platform} 弹窗按平台保留滚动和触底加载`, () => {
  const { script, template } = modalSource('components/AdaptiveModal', platform)
  assert.equal(template.match(/<scroll-view\b/g)?.length, 1)
  assert.match(template, /:scroll-y="true"/)
  assert.match(template, /@scrolltolower="onScrollToLower"/)
  if (platform === 'mp-weixin') {
    assert.match(template, /<view class="modal-viewport"[^>]*:style="scrollStyle"[^>]*>\s*<scroll-view[^>]*height: nativeBody/)
    assert.match(template, /<\/scroll-view>\s*<\/view>\s*<view [^>]*class="modal-footer"/)
    assert.doesNotMatch(template, /:scroll-top|@scroll=/i)
    assert.match(template, /:scroll-into-view="scrollAnchor"/)
    // 微信只认 scroll-view 自己作用域内的目标，不能直接引用插槽里输入框的 ID。
    assert.match(template, /<scroll-view[^>]*>[\s\S]*?<view id="modal-field"[\s\S]*?<slot v-else \/>[\s\S]*?nativeBody - visibleBody[\s\S]*?<view id="modal-end"[^>]*\/>\s*<\/scroll-view>/)
    assert.doesNotMatch(template, /modal-start/)
    assert.doesNotMatch(script, /scrollOffset|scrollTop|revealFocusedInput|pageScrollTo|modal-input-focus/i)
    assert.match(template, /<root-portal/)
  } else {
    assert.match(template, /<\/scroll-view>\s*<view [^>]*class="modal-footer"/)
    assert.match(template, /:scroll-top="scrollTop"/)
    assert.match(template, /@scroll="onScroll"/)
    assert.match(script, /revealFocusedInput/)
  }
})

test('iPad 浮窗按窗口内键盘高度避让，低矮键盘未遮挡时保持居中', async () => {
  const h = await harness({ platform: 'app-ios', content: 320, footerSize: 60 })
  Object.assign(h.props, { moveOnlyIfCovered: true, verticalInset: 40 })
  Object.assign(h.windowInfo, { screenHeight: 1210, windowHeight: 800, screenTop: 60, safeAreaInsets: { top: 24, bottom: 20 } })
  h.resize()
  await h.flush()
  h.listeners.get('keyboard')({ height: 120 })
  assert.equal(h.maskBottom.value, 60)
  h.listeners.get('keyboard')({ height: 360 })
  assert.equal(h.maskBottom.value, 360)
  assert.equal(h.availableHeight.value, 416)
  h.listeners.get('keyboard')({ height: 0 })
  assert.equal(h.maskBottom.value, 60)
  h.close()
})
