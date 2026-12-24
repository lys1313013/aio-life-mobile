import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from '@vue/compiler-dom'
import { keyboardRuntime, modalHarness, modalSource, platforms, setupModalComponent } from './support/modal.mjs'
const spacing = JSON.parse(readFileSync('src/styles/spacing.json', 'utf8'))

const explicitFields = new Map([
  ['components/FormField', 3], ['components/TimeRecordEditor', 7],
  ['pages/tasks/todo', 0], ['pages/tasks/components/TaskEditor', 0], ['pages/profile-settings/bindings', 2],
  ['components/TimeRelatedSelector', 1], ['pages/home/QuickNavEditor', 1], ['pages/life/LifeTab', 1],
])
// 普通页面输入框保留原行为。所有新加在弹窗内的原生控件都要经过相同检查。
const modalFiles = new Set(explicitFields.keys())
for (const path of readdirSync('src', { recursive: true })) {
  if (!path.endsWith('.uvue') || path.startsWith('uni_modules/')) continue
  const source = readFileSync('src/' + path, 'utf8')
  if (/<AdaptiveModal\b/.test(source) && /<(input|textarea)\b/.test(source)) modalFiles.add(path.slice(0, -5))
}

function inputs(template, modalOnly = false) {
  const fields = []
  function visit(node, inModal = false) {
    if (node.tag === 'AdaptiveModal') inModal = true
    if ((!modalOnly || inModal) && (node.tag === 'input' || node.tag === 'textarea')) fields.push(node)
    for (const child of node.children || []) visit(child, inModal)
  }
  visit(parse(template))
  return fields
}

function binding(node, name) {
  const directive = ['focus', 'blur', 'input', 'touchstart', 'touchend', 'touchcancel'].includes(name) ? 'on' : 'bind'
  return node.props.find(prop => prop.name === directive && prop.arg?.content === name)?.exp?.content
}

for (const platform of platforms) {
  const weixin = platform === 'mp-weixin'
  test(`${platform} 所有弹窗原生控件使用统一策略，普通页面搜索和快捷输入不接管`, () => {
    const runtime = keyboardRuntime(platform)
    const { useModalInput } = runtime.bind({})
    const modalInput = useModalInput({ selector: '.test-input' }), searchInput = useModalInput({ adjustPosition: true, selector: '.search' })
    assert.equal(modalInput.alwaysEmbed, weixin)
    assert.equal(useModalInput({ insideModal: false, selector: '.test-input' }).alwaysEmbed, false)
    assert.doesNotMatch(runtime.source, /createSelectorQuery|pageScrollTo|scrollTop|scrollOffset|boundingClientRect|hideKeyboard/)
    if (!weixin) assert.doesNotMatch(runtime.source, /KeyboardHeightChange|setTimeout/)
    if (platform === 'app-android' || platform === 'app-ios') {
      assert.match(runtime.source, /useAppKeyboardLayer/)
      assert.match(runtime.source, /onHide\(/)
      assert.match(runtime.source, /onShow\(/)
    } else if (!weixin) assert.doesNotMatch(runtime.source, /onHide|onShow/)
    for (const file of modalFiles) {
      const { script, template } = modalSource(file, platform)
      assert.doesNotMatch(script + template, /keyboardheightchange|modal-input-focus|modal-focus-|adjust-keyboard-to/i)
      const fields = inputs(template, file !== 'components/FormField')
      if (explicitFields.has(file)) assert.equal(fields.length, explicitFields.get(file), file)
      if (file === 'components/TimeRecordEditor') {
        const notes = fields.filter(field => binding(field, 'focus')?.startsWith('compact'))
        assert.deepEqual(notes.map(field => [field.tag, field.props.find(p => p.name === 'model')?.exp.content,
          binding(field, 'maxlength'), binding(field, 'focus'), field.props.find(p => p.name === 'aria-label')?.value.content]), [
          ['input', 'form.title', '50', 'compactTitleInput.focus', '记录标题'],
          ['textarea', 'form.description', '200', 'compactDescriptionInput.focus', '记录备注'],
        ])
        for (const field of notes) {
          assert.ok(!field.props.some(p => ['if', 'show', 'key', 'focus', 'cursor', 'auto-focus', 'hold-keyboard'].includes(p.name)
            || (p.name === 'bind' && ['focus', 'cursor', 'auto-focus', 'key'].includes(p.arg?.content))
            || (p.name === 'on' && ['tap', 'click'].includes(p.arg?.content))))
          const touches = field.props.filter(p => p.name === 'on' && p.arg?.content === 'touchstart')
          assert.deepEqual(touches.map(p => [p.exp.content, p.modifiers.length]),
            weixin ? [[binding(field, 'focus').replace('.focus', '.touch'), 0]] : [])
          assert.equal(binding(field, 'always-embed'), weixin && field.tag === 'input' ? 'true' : undefined)
        }
        assert.equal(template.indexOf('class="compact-notes"') > template.indexOf('#footer'), weixin)
        assert.equal(template.match(/class="compact-notes"/g).length, 1)
        assert.doesNotMatch(script + template, /hideKeyboard|requestFocus|note-preview|noteSwitches/)
      }
      for (const field of fields) {
        const value = (name, insideModal = true) => {
          const expression = binding(field, name)
          assert.ok(expression, file + ' ' + name)
          return new Function('insideModal', 'modalInput', 'searchInput', 'return ' + expression)(
            insideModal, insideModal ? modalInput : useModalInput({ insideModal, selector: '.test-input' }), searchInput)
        }
        const search = ['components/TimeRelatedSelector', 'pages/home/QuickNavEditor', 'pages/life/LifeTab'].includes(file)
        assert.equal(value('adjust-position'), !weixin && search, file)
        const control = binding(field, 'focus')?.split('.')[0]
        assert.ok(control, file + ' 需要聚焦事件')
        assert.equal(binding(field, 'focus'), control + '.focus', file)
        if (weixin) {
          assert.equal(binding(field, 'touchstart'), control + '.touch', file)
          if (field.tag === 'input' && control !== 'compactTitleInput')
            assert.equal(binding(field, 'always-embed'), control + '.alwaysEmbed', file)
        }
        assert.equal(binding(field, 'hold-keyboard'), file === 'components/FormField' ? 'holdKeyboard' : undefined, file)
        if (file === 'components/FormField') {
          assert.equal(binding(field, 'touchend'), 'modalInput.end')
          assert.equal(binding(field, 'touchcancel'), 'modalInput.cancel')
          assert.equal(value('adjust-position', false), true)
          assert.equal(binding(field, 'placeholder-style'), 'placeholderStyle')
          assert.equal(binding(field, 'input'), 'change')
          assert.equal(binding(field, 'blur'), 'blurInput')
        } else {
          assert.equal(binding(field, 'blur'), control + '.blur', file)
        }
        if (field.tag === 'textarea') {
          assert.equal(value('fixed'), true)
          assert.equal(value('show-confirm-bar'), false)
          if (file === 'components/TimeRecordEditor') assert.equal(binding(field, 'auto-height'), 'autoGrowNotes')
        }
      }
    }
    const search = inputs(modalSource('components/PageSearch', platform).template)
    assert.equal(binding(search[0], 'adjust-position'), 'false')
    for (const file of ['pages/life/LifeTab']) {
      const [inline] = inputs(modalSource(file, platform).template)
      assert.equal(binding(inline, 'adjust-position'), undefined)
      assert.equal(binding(inline, 'focus'), undefined)
    }
  })

  for (const kind of ['text', 'password', 'textarea']) test(`${platform} 闪念等公共表单 ${kind} 聚焦、输入和失焦都回写最终内容`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const modal = await modalHarness({ platform, content: 1200 })
    const values = []
    const field = setupModalComponent('FormField', platform, {
      defineProps: () => ({ kind }), withDefaults: props => props,
      inject: key => modal.provided[key], getCurrentInstance: () => null,
      onMounted: () => {}, onUpdated: () => {},
      defineEmits: () => (event, value) => values.push([event, value]),
    }, 'change, blurInput, modalInput, holdKeyboard', modal.runtime)
    assert.equal(weixin ? field.holdKeyboard.value : field.holdKeyboard, false)
    assert.equal(field.modalInput.alwaysEmbed, weixin)
    field.modalInput.focus({ detail: { height: 292 } })
    await modal.flush()
    if (weixin) {
      assert.equal(modal.scrollAnchor.value, '', '缺少测量数据时不能猜测滚动位置')
      assert.equal(modal.maskBottom.value, 292)
    } else {
      assert.equal(modal.maskBottom.value, 24)
    }
    field.change({ detail: { value: '模拟输入中' } })
    field.blurInput({ detail: { value: '模拟最终内容' } })
    modal.runtime.emit(0)
    t.mock.timers.tick(150)
    await modal.flush()
    assert.equal(modal.maskBottom.value, 24)
    assert.deepEqual(values, [['update:modelValue', '模拟输入中'], ['update:modelValue', '模拟最终内容']])
    modal.close()
  })
}

function weixinField(runtime, props, hooks = {}) {
  const unmount = [], changes = []
  const field = setupModalComponent('FormField', 'mp-weixin', {
    defineProps: () => props, withDefaults: value => value,
    inject: (key, fallback) => hooks.provided?.[key] ?? fallback,
    getCurrentInstance: () => null, onMounted() {}, onUpdated() {},
    onUnmounted: callback => unmount.push(callback),
    defineEmits: () => (_, value) => changes.push(value),
    ...hooks,
  }, 'blurInput, modalInput, holdKeyboard, transferText', runtime)
  return {
    ...field.modalInput, changes, text: field.transferText, hold: field.holdKeyboard,
    blur: value => field.blurInput({ detail: { value } }),
    remove: () => unmount.forEach(callback => callback()),
  }
}

test('微信纪念日首次聚焦和重复点标题不改变原生滚动区高度，不向已可见的输入框发定位指令', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const moves = []
  const h = await modalHarness({ content: 454, onScrollAnchor: target => moves.push(target) })
  Object.assign(h.windowInfo, { windowWidth: 402, windowHeight: 874, safeAreaInsets: { top: 62, bottom: 34 } })
  h.resize()
  await h.flush()
  const rect = (top, height) => ({ top, height, bottom: top + height })
  h.measurements['.modal-content'] = rect(86, 454)
  h.measurements['.modal-viewport'] = rect(86, 355)
  const field = (kind, box) => weixinField(h.runtime, { kind }, {
    provided: h.provided, fieldScope: { bounds: { '.form-field-input': box } },
  })
  const title = field('text', rect(142, 44))
  field('date', null)
  const remark = field('textarea', rect(365, 66))
  field('text', null) // 自定义开关插槽，不应影响正文输入框定位。
  for (const early of [false, true, false]) {
    title.touch()
    if (early) h.runtime.emit(373)
    title.focus({ detail: { height: 0 } })
    if (!early) h.runtime.emit(373)
    await h.flush()
    assert.equal(h.docked.value, true)
    assert.equal(h.nativeBody.value, 454)
    assert.equal(h.visibleBody.value, 355)
    assert.deepEqual(moves, [])
    title.blur('')
    h.runtime.emit(0)
    t.mock.timers.tick(150)
    await h.flush()
    assert.equal(h.visibleBody.value, 454)
  }
  remark.focus({ detail: { height: 373 } })
  await h.flush()
  assert.deepEqual(moves, [], '备注完整可见也不能强制滚到末尾')
  h.measurements['.modal-viewport'] = rect(86, 303)
  h.runtime.emit(425)
  await h.flush()
  assert.deepEqual(moves, ['modal-field'])
  assert.equal(h.fieldOffset.value, 42 + spacing.inline, '仅滚过遮挡部分并与操作栏留出间距')
  assert.equal(h.nativeBody.value, 454)
  assert.equal(h.visibleBody.value, 303)
  assert.equal(h.runtime.hideCount, 0)
  h.close()
})

test('微信中间栏按所在组件测量，换栏、失焦、手动滚动、关闭后忽略迟到的坐标', async () => {
  const moves = []
  const h = await modalHarness({ content: 1200, onScrollAnchor: target => moves.push(target) })
  h.measurements['.modal-content'] = { top: -160, height: 1200, bottom: 1040 }
  h.measurements['.modal-viewport'] = { top: 48, height: 232, bottom: 280 }
  let resolve
  const field = box => weixinField(h.runtime, {}, {
    provided: h.provided, fieldScope: { bounds: { '.form-field-input': box } },
  })
  const delayed = field(callback => { resolve = callback })
  const visible = field({ top: 80, height: 44, bottom: 124 })
  const above = field({ top: 28, height: 44, bottom: 72 })
  const clipped = { top: 272, height: 44, bottom: 316 }
  const focus = input => input.focus({ detail: { height: 360 } })
  focus(above)
  await h.flush()
  assert.equal(h.fieldOffset.value, 188 - spacing.inline)
  assert.deepEqual(moves, ['modal-field'])
  for (const interrupt of [() => focus(visible), () => delayed.blur(''), () => h.onBodyMove(), () => h.close()]) {
    focus(visible)
    await h.flush()
    resolve = null
    focus(delayed)
    await h.flush()
    assert.equal(typeof resolve, 'function')
    interrupt()
    resolve(clipped)
    await h.flush()
    assert.deepEqual(moves, ['modal-field'])
  }
})

test('微信设备表单名称和配置互切，仅旧栏暂时保留键盘和文字，失焦不重复写入', () => {
  const runtime = keyboardRuntime()
  const name = weixinField(runtime, { modelValue: '模拟设备' })
  const spec = weixinField(runtime, { modelValue: '模拟配置' })
  assert.equal(name.adjustPosition, true)
  assert.equal(name.alwaysEmbed, true)
  name.focus()
  name.touch()
  assert.equal(name.hold.value, false)
  spec.touch()
  assert.equal(spec.hold.value, false)
  assert.equal(name.hold.value, true)
  name.blur('模拟设备')
  assert.equal(name.text.value, '模拟设备')
  assert.deepEqual(name.changes, [])
  spec.focus()
  assert.equal(name.hold.value, false)
  assert.equal(name.text.value, '')
  name.touch()
  assert.equal(spec.text.value, '模拟配置')
  name.focus()
  spec.blur('模拟最终配置')
  assert.deepEqual(spec.changes, ['模拟最终配置'])
  assert.equal(spec.hold.value, false)
  spec.touch()
  assert.equal(name.hold.value, true, '迟到的旧栏失焦不能清除新焦点')
  spec.cancel()
  assert.equal(name.hold.value, false)
  name.blur(undefined)
  assert.deepEqual(name.changes, [])
  spec.focus()
  spec.blur('')
  assert.deepEqual(spec.changes, ['模拟最终配置', ''])
  assert.equal(runtime.hideCount, 0)
  assert.equal(runtime.listeners.size, 0)
})

test('微信换栏不跨页或弹窗，禁用、取消、超时、销毁、隐藏均不滞留键盘', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const runtime = keyboardRuntime()
  let hide
  const first = weixinField(runtime, { modelValue: '示例' }, { onHide: fn => { hide = fn } })
  const next = weixinField(runtime, { kind: 'textarea' })
  first.focus()
  weixinField(runtime, { disabled: true }).touch()
  weixinField(runtime, {}, { root: {} }).touch()
  const modal = await modalHarness({ runtime })
  const inner = weixinField(runtime, {}, { provided: modal.provided })
  inner.touch()
  assert.equal(first.hold.value, false)
  inner.remove()
  modal.close()
  next.touch()
  assert.equal(first.hold.value, true)
  next.end()
  t.mock.timers.tick(150)
  assert.equal(first.hold.value, false, '只滚动不换栏时及时释放')
  next.touch()
  t.mock.timers.tick(1500)
  assert.equal(first.hold.value, false)
  next.touch()
  next.remove()
  assert.equal(first.hold.value, false)
  weixinField(runtime, {}).touch()
  assert.equal(first.hold.value, true)
  hide()
  assert.equal(first.hold.value, false)
  assert.equal(first.text.value, '')
})

test('微信密码、卡号和透明输入框换栏不绘制额外明文，弹窗沿用键盘避让', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const modal = await modalHarness()
  const mount = props => weixinField(modal.runtime, { ...props, modelValue: '模拟输入' }, { provided: modal.provided })
  const notes = mount({ kind: 'textarea' })
  for (const props of [{ kind: 'password' }, { password: true }, { inputType: 'password' }, { appearance: 'glass' }, { appearance: 'search' }]) {
    const field = mount(props)
    field.focus({ detail: { height: 320 } })
    notes.touch()
    assert.equal(field.hold.value, true)
    assert.equal(field.text.value, '')
    notes.end()
    field.blur('模拟输入')
    modal.runtime.emit(0)
    t.mock.timers.tick(250)
    assert.equal(modal.keyboardHeight.value, 320)
    assert.equal(field.hold.value, true, '旧栏已失焦，继续等待新栏')
    notes.focus({ detail: { height: 320 } })
    assert.equal(field.hold.value, false)
    field.remove()
  }
  notes.remove()
  modal.close()
})

test('Android 键盘广播只移动前台顶层弹窗，关闭后父层恢复接收并按编号释放', async () => {
  const platform = 'app-android'
  const runtime = keyboardRuntime(platform)
  const outer = await modalHarness({ runtime, platform })
  const send = (modal, height) => modal.listeners.get('keyboard')({ height })
  send(outer, 260)
  assert.equal(outer.maskBottom.value, 284)
  const inner = await modalHarness({ runtime, platform })
  assert.equal(outer.maskBottom.value, 24)
  send(outer, 310)
  send(inner, 310)
  assert.equal(outer.maskBottom.value, 24)
  assert.equal(inner.maskBottom.value, 334)
  outer.hide()
  send(inner, 250)
  assert.equal(inner.maskBottom.value, 24)
  outer.show()
  send(inner, 250)
  assert.equal(inner.maskBottom.value, 274)
  inner.close()
  assert.equal(inner.listeners.size, 0)
  send(outer, 300)
  assert.equal(outer.maskBottom.value, 324)
  outer.close()
  assert.equal(outer.listeners.size, 0)
  assert.equal(runtime.hideCount, 0)
})

test('微信只观察焦点，子弹窗、系统收起、离页和销毁均不主动操作键盘', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const runtime = keyboardRuntime()
  const outer = await modalHarness({ runtime })
  const title = outer.input({ edge: 'footer' })
  const focus = input => input.focus({ detail: { height: 330 } })
  focus(title)
  const inner = await modalHarness({ runtime })
  assert.equal(outer.keyboardHeight.value, 0)
  focus(inner.input())
  title.blur()
  assert.equal(inner.keyboardHeight.value, 330)
  inner.close()
  focus(title)
  runtime.emit(0)
  t.mock.timers.tick(300)
  assert.equal(outer.keyboardHeight.value, 0)
  focus(title)
  outer.hide()
  assert.equal(outer.keyboardHeight.value, 0)
  outer.show()
  focus(title)
  outer.requestClose()
  outer.close()
  assert.equal(runtime.hideCount, 0)
  assert.equal(runtime.listeners.size, 0)
})

test('时迹保存禁用控件后，迟到的高度和聚焦不再顶起弹窗，失败恢复可再次输入', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const modal = await modalHarness({ content: 260, footerSize: 204 })
  modal.props.moveOnlyIfCovered = true
  const title = modal.input({ edge: 'footer' })
  const notes = modal.input({ edge: 'footer' })
  title.focus({ detail: { height: 330 } })
  assert.equal(modal.docked.value, true)
  modal.props.busy = true
  title.blur()
  modal.runtime.emit(0)
  modal.runtime.emit(330)
  notes.focus({ detail: { height: 330 } })
  t.mock.timers.tick(300)
  assert.equal(modal.docked.value, false)
  assert.equal(modal.keyboardHeight.value, 0)
  modal.props.busy = false
  notes.focus({ detail: { height: 300 } })
  assert.equal(modal.docked.value, true)
  assert.equal(modal.keyboardHeight.value, 300)
  modal.close()
  assert.equal(modal.runtime.hideCount, 0)
})

test('微信收入等正文表单首次点备注可等到迟来的焦点，短暂归零和慢换栏不触发滚动或回中', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let moves = 0
  const h = await modalHarness({ footer: false, content: 412, onScrollAnchor: () => { moves++ } })
  Object.assign(h.windowInfo, { windowWidth: 402, windowHeight: 874, safeAreaInsets: { top: 62, bottom: 34 } })
  h.resize()
  const amount = h.input(), notes = h.input()
  const original = h.maskBottom.value
  notes.touch()
  h.runtime.emit(373)
  t.mock.timers.tick(420)
  assert.equal(h.maskBottom.value, original, '只触摸未聚焦时不移动')
  notes.focus({ detail: { height: 0 } })
  await h.flush()
  assert.equal(h.maskBottom.value, 373)
  assert.equal(h.height.value, 412)
  assert.equal(h.keyboardEdge.value, 'field')
  h.runtime.emit(0)
  t.mock.timers.tick(60)
  assert.equal(h.maskBottom.value, 373)
  h.runtime.emit(373)
  amount.touch()
  notes.blur()
  h.runtime.emit(0)
  t.mock.timers.tick(830)
  assert.equal(h.maskBottom.value, 373)
  amount.focus({ detail: { height: 0 } })
  h.runtime.emit(310)
  await h.flush()
  assert.equal(h.keyboardEdge.value, 'field')
  assert.equal(h.maskBottom.value, 373)
  assert.equal(moves, 0)
  amount.blur()
  h.runtime.emit(0)
  t.mock.timers.tick(150)
  assert.equal(h.maskBottom.value, original)
  assert.equal(h.runtime.hideCount, 0)
  h.close()
})

test('微信键盘高度早于聚焦，只给实际聚焦的弹窗预留空间，普通页面输入无效', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await modalHarness({ content: 1200 })
  const field = h.input(), inline = h.input({ insideModal: false })
  inline.focus({ detail: { height: 330 } })
  h.runtime.emit(330)
  assert.equal(h.keyboardHeight.value, 0)
  assert.equal(h.height.value, 568)
  t.mock.timers.tick(500)
  field.focus({ detail: { height: 0 } })
  assert.equal(h.height.value, 568)
  field.blur()
  h.runtime.emit(300)
  assert.equal(h.height.value, 568)
  field.focus({ detail: {} })
  await h.flush()
  assert.equal(h.scrollAnchor.value, 'modal-field')
  assert.equal(h.height.value, 292)
  h.runtime.emit(0)
  t.mock.timers.tick(150)
  assert.equal(h.height.value, 568)
  h.close()
})

test('微信切换输入法只跟随有效高度，重复通知不重复定位，收起后迟到的正高度不再挤压弹窗', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let moves = 0
  const h = await modalHarness({ content: 1200, onScrollAnchor: () => { moves++ } })
  const field = h.input()
  field.focus({ detail: { height: -1 } })
  h.runtime.emit(0)
  h.runtime.emit(310)
  await h.flush()
  assert.equal(h.height.value, 282)
  for (const value of [310, undefined, -90, NaN, Infinity, '360', null]) {
    h.runtime.emit(value)
    await h.flush()
    assert.equal(h.height.value, 282)
  }
  assert.equal(moves, 1)
  h.runtime.emit(380)
  await h.flush()
  assert.equal(h.height.value, 212)
  assert.equal(moves, 2)
  h.runtime.emit(0)
  h.runtime.emit(380)
  field.blur()
  t.mock.timers.tick(150)
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.height.value, 568)
  t.mock.timers.tick(500)
  assert.equal(h.height.value, 568)
  h.close()
})

test('微信漏发归零时按失焦恢复，先失焦再聚焦不会闪回全高，迟到的上个输入框失焦无效', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await modalHarness({ content: 1200 })
  const title = h.input(), notes = h.input()
  title.focus({ detail: { height: 360 } })
  title.blur()
  t.mock.timers.tick(50)
  assert.equal(h.height.value, 232)
  notes.focus({ detail: { height: 0 } })
  title.blur()
  t.mock.timers.tick(500)
  await h.flush()
  assert.equal(h.height.value, 232)
  assert.equal(h.scrollAnchor.value, 'modal-field')
  notes.blur()
  h.runtime.emit(360)
  t.mock.timers.tick(500)
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.maskBottom.value, 24)
  assert.equal(h.height.value, 568)
  notes.focus({ detail: { height: 340 } })
  await h.flush()
  assert.equal(h.scrollAnchor.value, 'modal-field')
  assert.equal(h.height.value, 252)
  h.close()
})

test('微信等待视图提交时切换、收起或销毁，已失效的输入框 ID 不能再写回', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = []
  const h = await modalHarness({ content: 1200 })
  h.proxy.$nextTick = () => new Promise(resolve => pending.push(resolve))
  const first = h.input(), second = h.input()
  first.focus({ detail: { height: 340 } })
  await h.flush()
  second.focus({ detail: {} })
  await h.flush()
  assert.equal(pending.length, 2)
  pending[0]()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  pending[1]()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '', '定位标记必须先完成布局')
  pending[2]()
  await h.flush()
  assert.equal(h.scrollAnchor.value, 'modal-field')
  h.runtime.emit(380)
  await h.flush()
  h.runtime.emit(0)
  t.mock.timers.tick(150)
  pending[3]()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  first.focus({ detail: { height: 340 } })
  await h.flush()
  h.close()
  pending[4]()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.runtime.listeners.size, 0)
})

test('微信短表单保持原高，添加校验错误导致溢出时才定位，内容继续变化不抢用户滚动', async () => {
  let moves = 0
  const h = await modalHarness({ content: 120, onScrollAnchor: () => { moves++ } })
  const field = h.input()
  field.focus({ detail: { height: 360 } })
  await h.flush()
  assert.equal(h.height.value, 120)
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.maskBottom.value, 360)
  h.measurements['.modal-content'] = 280
  await h.measure()
  await h.flush()
  assert.equal(h.height.value, 232)
  assert.equal(h.scrollAnchor.value, 'modal-field')
  h.measurements['.modal-content'] = 540
  await h.measure()
  await h.flush()
  assert.equal(moves, 1)
  h.measurements['.modal-content'] = 90
  await h.measure()
  await h.flush()
  assert.equal(h.height.value, 90)
  assert.equal(h.scrollAnchor.value, '')
  h.close()
})

test('微信底部弹窗、带锚点弹窗及自管列表的填充弹窗使用同一键盘避让规则', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sheet = await modalHarness({ content: 1200 })
  sheet.props.placement = 'bottom'
  sheet.windowInfo.safeAreaInsets.bottom = 34
  sheet.resize()
  assert.equal(sheet.height.value, 558)
  assert.equal(sheet.maskBottom.value, 0)
  sheet.input().focus({ detail: { height: 320 } })
  assert.equal(sheet.safeBottom.value, 0)
  assert.equal(sheet.maskBottom.value, 320)
  assert.equal(sheet.height.value, 272)
  sheet.runtime.emit(0)
  t.mock.timers.tick(150)
  assert.equal(sheet.height.value, 558)
  assert.equal(sheet.safeBottom.value, 34)
  sheet.close()

  const anchored = await modalHarness({ content: 1200 })
  anchored.props.anchor = { top: 560, left: 10, width: 100, height: 40 }
  const anchor = anchored.anchorStyle.value
  assert.equal(anchor.position, 'absolute')
  anchored.input().focus({ detail: { height: 300 } })
  assert.deepEqual(anchored.anchorStyle.value, {})
  assert.equal(anchored.height.value, 268)
  anchored.runtime.emit(0)
  t.mock.timers.tick(150)
  assert.deepEqual(anchored.anchorStyle.value, anchor)
  anchored.close()

  const filled = await modalHarness({ fill: true, footer: false })
  filled.props.fillMaxHeight = 560
  assert.equal(filled.height.value, 560)
  filled.input({ adjustPosition: true }).focus({ detail: { height: 300 } })
  await filled.flush()
  assert.equal(filled.windowHeight.value, 700)
  assert.equal(filled.height.value, 328)
  assert.equal(filled.maskBottom.value, 324)
  assert.equal(filled.scrollAnchor.value, '')
  filled.runtime.emit(0)
  t.mock.timers.tick(150)
  assert.equal(filled.height.value, 560)
  filled.close()
})

test('微信离页再返回时隔离页面焦点，同一页面反复开关只保留一组生命周期监听', async () => {
  const runtime = keyboardRuntime()
  const home = {}, time = {}
  const first = await modalHarness({ runtime, root: home })
  const note = first.input()
  note.focus({ detail: { height: 360 } })
  first.hide()
  assert.equal(runtime.listeners.size, 0)
  assert.equal(first.keyboardHeight.value, 0)
  const second = await modalHarness({ runtime, root: time })
  const title = second.input()
  title.focus({ detail: { height: 320 } })
  note.focus({ detail: { height: 390 } })
  note.blur()
  assert.equal(second.keyboardEdge.value, 'field')
  assert.equal(second.keyboardHeight.value, 320)
  second.hide()
  first.show()
  first.show()
  assert.equal(first.keyboardHeight.value, 0)
  assert.equal(runtime.listeners.size, 1)
  note.focus({ detail: { height: 360 } })
  second.close()
  assert.equal(first.keyboardHeight.value, 360)
  first.close()
  assert.equal(runtime.listeners.size, 0)
  for (let i = 0; i < 5; i++) {
    const next = await modalHarness({ runtime, root: home })
    assert.equal(next.pageHooks.shown.length + next.pageHooks.hidden.length, 0)
    next.input().focus({ detail: { height: 300 } })
    first.hide()
    assert.equal(next.keyboardHeight.value, 0)
    first.show()
    assert.equal(runtime.listeners.size, 1)
    next.close()
    assert.equal(runtime.listeners.size, 0)
  }
})

test('微信父弹窗迟到的触摸和焦点不能抢走子弹窗的输入或启动换栏', async () => {
  const outer = await modalHarness({ content: 800 })
  const { runtime } = outer
  const outerField = weixinField(runtime, {}, { provided: outer.provided })
  outerField.touch()
  const inner = await modalHarness({ runtime, content: 560 })
  const innerField = weixinField(runtime, {}, { provided: inner.provided })
  innerField.focus({ detail: { height: 302 } })
  outerField.touch()
  outerField.focus({ detail: { height: 385 } })
  await inner.flush()
  assert.equal(innerField.hold.value, false)
  assert.equal(inner.keyboardHeight.value, 302)
  assert.equal(outer.keyboardHeight.value, 0)
  inner.close()
  outerField.focus({ detail: { height: 385 } })
  assert.equal(outer.keyboardHeight.value, 385)
  outer.close()
})

test('微信动态表单只按当前输入框的实际位置滚动，字段增删不影响同组件内其他输入框', async () => {
  const h = await modalHarness({ content: 1200 })
  const mountField = box => weixinField(h.runtime, {}, {
    provided: h.provided, fieldScope: { bounds: { '.form-field-input': box } },
  })
  const title = mountField({ top: 112, bottom: 156, height: 44 })
  const middle = { top: 236, bottom: 280, height: 44 }
  const account = mountField(middle)
  const notes = mountField({ top: 410, bottom: 476, height: 66 })
  title.focus({ detail: { height: 310 } })
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  account.focus()
  title.blur()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  assert.equal(h.keyboardHeight.value, 310)
  notes.focus()
  account.blur()
  await h.flush()
  assert.equal(h.scrollAnchor.value, 'modal-field')
  assert.equal(h.fieldOffset.value, 476 - 64 - h.visibleBody.value + spacing.inline)
  notes.remove()
  title.focus()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  Object.assign(middle, { top: 362, bottom: 406 })
  account.focus()
  await h.flush()
  assert.equal(h.scrollAnchor.value, 'modal-field')
  assert.equal(h.fieldOffset.value, 406 - 64 - h.visibleBody.value + spacing.inline)
  assert.equal(h.keyboardHeight.value, 310)
  title.remove()
  account.remove()
  await h.flush()
  assert.equal(h.scrollAnchor.value, '')
  h.close()
})

test('微信标题先失焦后描述再聚焦，分两次原生回调仍只定位一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let moves = 0
  const h = await modalHarness({ content: 1200, onScrollAnchor: () => { moves++ } })
  const title = h.input()
  const notes = weixinField(h.runtime, { kind: 'textarea' }, {
    provided: h.provided, fieldScope: { bounds: { '.form-field-input': { top: 176, bottom: 242, height: 66 } } },
  })
  title.focus({ detail: { height: 340 } })
  await h.flush()
  title.blur()
  await h.flush()
  t.mock.timers.tick(60)
  notes.focus({ detail: { height: 340 } })
  await h.flush()
  t.mock.timers.tick(500)
  assert.equal(h.scrollAnchor.value, '', '新焦点已可见，不重复滚动')
  assert.equal(h.keyboardHeight.value, 340)
  assert.equal(moves, 1)
  h.close()
})

test('微信已通知收起后，迟到的失焦和零高度聚焦不能让弹窗卡在上方', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await modalHarness({ content: 240, footerSize: 204 })
  h.props.moveOnlyIfCovered = true
  const title = h.input({ edge: 'footer' }), notes = h.input({ edge: 'footer' })
  title.focus({ detail: { height: 330 } })
  h.runtime.emit(0)
  t.mock.timers.tick(2)
  title.blur()
  notes.focus({ detail: { height: 0 } })
  assert.equal(h.docked.value, true)
  t.mock.timers.tick(200)
  assert.equal(h.docked.value, false)
  assert.equal(h.keyboardHeight.value, 0)
  h.runtime.emit(330)
  assert.equal(h.docked.value, true)
  h.runtime.emit(0)
  notes.blur()
  title.focus({ detail: { height: 320 } })
  t.mock.timers.tick(300)
  assert.equal(h.keyboardHeight.value, 320)
  assert.equal(h.runtime.hideCount, 0)
  h.close()
})

test('微信换栏手势取消、失焦先到、零高度先到、返回键和页面隐藏各自正确复位', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await modalHarness({ content: 240, footerSize: 204 })
  h.props.moveOnlyIfCovered = true
  const title = h.input({ edge: 'footer' }), notes = h.input({ edge: 'footer' })
  title.focus({ detail: { height: 345 } })
  notes.touch()
  h.runtime.emit(395)
  assert.equal(h.maskBottom.value, 395, '手势尚未完成时，输入法增高仍需保护保存按钮')
  t.mock.timers.tick(2000)
  assert.equal(h.maskBottom.value, 395, '触摸取消后仍在原字段')
  h.runtime.emit(0)
  t.mock.timers.tick(200)
  assert.equal(h.docked.value, false, '触摸取消后系统收键盘')
  h.runtime.emit(345)
  for (const [from, to] of [[title, notes], [notes, title]]) {
    if (from === title) from.blur()
    h.runtime.emit(0)
    t.mock.timers.tick(20)
    to.touch()
    h.runtime.emit(0)
    t.mock.timers.tick(920)
    assert.equal(h.maskBottom.value, 345)
    h.runtime.emit(345)
    to.focus({ detail: { height: 0 } })
    from.blur()
    t.mock.timers.tick(2000)
    assert.equal(h.maskBottom.value, 345)
  }
  notes.touch()
  title.blur()
  h.runtime.emit(0)
  notes.focus({ detail: { height: 0 } })
  t.mock.timers.tick(2000)
  assert.equal(h.docked.value, false, '没有新的正高度时不能一直占位')
  h.runtime.emit(345)
  title.touch()
  h.hide()
  assert.equal(h.maskBottom.value, 24)
  h.show()
  title.focus({ detail: { height: 330 } })
  t.mock.timers.tick(2000)
  assert.equal(h.maskBottom.value, 330)
  assert.equal(h.runtime.hideCount, 0)
  h.close()
})

test('微信标题和描述之间先发零高度，保留布局直到真实收起，不清除系统保留的原生焦点', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await modalHarness({ content: 900, footerSize: 204 })
  h.props.moveOnlyIfCovered = true
  const title = h.input({ edge: 'footer' }), notes = h.input({ edge: 'footer' })
  title.focus({ detail: { height: 320 } })
  const raised = h.height.value
  h.runtime.emit(0)
  t.mock.timers.tick(33)
  assert.equal(h.height.value, raised)
  h.runtime.emit(320)
  t.mock.timers.tick(300)
  assert.equal(h.height.value, raised)
  title.blur()
  h.runtime.emit(0)
  t.mock.timers.tick(65)
  assert.equal(h.height.value, raised)
  notes.focus({ detail: { height: 0 } })
  h.runtime.emit(320)
  t.mock.timers.tick(300)
  assert.equal(h.height.value, raised)
  assert.equal(h.scrollAnchor.value, '')
  h.runtime.emit(0)
  t.mock.timers.tick(300)
  assert.equal(h.docked.value, false)
  // 安卓返回键可能只收键盘，下一次点击仍在同一个原生控件上，不再发 focus。
  h.runtime.emit(320)
  assert.equal(h.height.value, raised)
  notes.blur()
  h.runtime.emit(0)
  t.mock.timers.tick(300)
  assert.equal(h.keyboardEdge.value, '')
  assert.equal(h.docked.value, false)
  h.runtime.emit(320)
  t.mock.timers.tick(300)
  assert.equal(h.docked.value, false)
  h.close()
  assert.equal(h.runtime.hideCount, 0)
})
