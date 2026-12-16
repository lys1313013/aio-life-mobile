import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
import { weixinKeyboard } from './support/modal-keyboard.mjs'
import { computed, nextTick, reactive, ref, watch } from 'vue'

async function componentScript(name, platform) {
  const source = await readFile(`src/components/${name}.uvue`, 'utf8')
  const stack = [true]
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
    .split('\n').filter(line => {
      const directive = line.match(/\/\/ #(ifdef|ifndef) (\S+)/)
      if (directive) {
        const matches = directive[2] === platform
        stack.push(stack.at(-1) && (directive[1] === 'ifdef' ? matches : !matches))
        return false
      }
      if (line.includes('// #endif')) { stack.pop(); return false }
      return stack.at(-1)
    }).join('\n').replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*;?\n/gm, '')
  return (await transform(script, { loader: 'ts' })).code
}

async function harness({ platform = 'MP-WEIXIN', fill = false, footer = true, native = weixinKeyboard(), owner = null, sources = {}, focusSource } = {}) {
  const js = await componentScript('AdaptiveModal', platform)
  const spacing = JSON.parse(await readFile('src/styles/spacing.json', 'utf8'))
  const ui = (await readFile('src/services/mobile-ui.ts', 'utf8'))
    .replace("import spacing from '../styles/spacing.json'", `const spacing = ${JSON.stringify(spacing)}`)
  const { modalAvailableHeight, pickerValue } = await import(`data:text/javascript;base64,${Buffer.from(ui).toString('base64')}`)
  const mounted = [], cleanups = [], listeners = new Map()
  const props = reactive({ focusTarget: '', focusSource, fill, label: '模拟弹窗', showClose: false, bare: false })
  const measurements = { '.modal-content': 240, '.modal-footer': 60,
    '.modal-scroll': { top: 64, bottom: 364, height: 300 },
    '.focused-input': { top: 400, bottom: 444, height: 44 } }
  const instance = { slots: footer ? { footer: () => {} } : {}, proxy: { $nextTick: nextTick, $el: { querySelector: () => null } } }
  const windowInfo = { windowHeight: 700, safeAreaInsets: { top: 24, bottom: 0 } }
  const viewport = {
    height: 700, offsetTop: 0,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  const injections = { 'modal-focus-owner': owner, 'modal-focus-fields': sources }
  const provided = {}
  const fixtures = {
    ...(platform === 'MP-WEIXIN' ? { keyboardHeight: native.modalKeyboardHeight, registerModalKeyboard: native.registerModalKeyboard, updateModalKeyboard: native.updateModalKeyboard } : {}),
    computed, nextTick, reactive, ref, watch, spacing, modalAvailableHeight,
    useWindowResize: () => {}, getCurrentInstance: () => instance,
    onMounted: callback => mounted.push(callback), onUnmounted: callback => cleanups.push(callback),
    onUpdated: () => {}, inject: key => injections[key], provide: (key, value) => { provided[key] = value }, defineEmits: () => () => {}, defineExpose: () => {},
    defineProps: () => props, withDefaults: value => value,
    registerModal: () => () => {},
    window: { visualViewport: viewport },
    ResizeObserver: class { observe() {} disconnect() {} },
    uni: {
      getWindowInfo: () => windowInfo,
      onKeyboardHeightChange(fn) { listeners.set('keyboard', fn); return 1 },
      offKeyboardHeightChange(id) { assert.equal(id, 1); listeners.delete('keyboard') },
      createSelectorQuery: () => ({
        selector: '', rects: [], in(scope) { this.scope = scope; return this }, select(selector) { this.selector = selector; return this },
        boundingClientRect(callback) {
          const value = this.scope === instance.proxy ? measurements[this.selector] : this.scope?.[this.selector];
          const rect = typeof value === 'number' ? { height: value } : value;
          if (callback) callback(rect);
          this.rects.push(rect);
          return this;
        },
        scrollOffset() { this.rects.push(measurements.scrollOffset); return this },
        exec(callback) { callback?.(this.rects) },
      }),
    },
  }
  const component = new Function(...Object.keys(fixtures), js + '\nreturn { height, availableHeight, footerHeight, measure, resize, viewportTop, useViewportFrame, scrollTop, onScroll, revealFocusedInput }')(...Object.values(fixtures))
  for (const callback of mounted) callback()
  const flush = async () => { for (let i = 0; i < 5; i++) await nextTick() }
  await flush()
  async function formField(rect, kind = 'textarea') {
    const proxy = { '.form-field-input': rect }
    const values = []
    const fieldFixtures = {
      ...fixtures, pickerValue, getCurrentInstance: () => ({ proxy }),
      inject: (key, fallback) => provided[key] ?? fallback, defineProps: () => ({ kind }),
      defineEmits: () => (_, value) => values.push(value),
    }
    const fieldScript = await componentScript('FormField', platform)
    const field = new Function(...Object.keys(fieldFixtures), fieldScript + '\nreturn { focusInput, blurInput }')(...Object.values(fieldFixtures))
    return { ...field, values }
  }
  return { ...component, props, instance, measurements, viewport, listeners, flush, provided, formField,
    keyboard: native.keyboard, keyboardListeners: native.keyboardListeners,
    close: () => cleanups.forEach(callback => callback()),
  }
}

test('短正文按内容收缩，长正文给固定footer预留空间', async () => {
  const h = await harness()
  assert.equal(h.height.value, 240)
  assert.equal(h.footerHeight.value, 60)
  h.measurements['.modal-content'] = 1200
  await h.measure()
  assert.equal(h.height.value + h.footerHeight.value, h.availableHeight.value)
  assert.equal(h.height.value, 568)
  h.close()
})

test('footer新增错误信息或按钮换行后，正文自动缩小且键盘安全区继续生效', async () => {
  const h = await harness()
  h.measurements['.modal-content'] = 1200
  h.measurements['.modal-footer'] = 124
  await h.measure()
  assert.equal(h.height.value, 504)
  h.keyboard(280)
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
  const h = await harness({ platform: 'WEB' })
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
  const h = await harness()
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
  h.keyboard(280)
  await h.flush()
  assert.equal(h.scrollTop.value, 188)
  h.close()
})

test('聚焦顶部字段可向上回滚，失焦和卸载后不再执行旧滚动', async () => {
  const h = await harness()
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
  const h = await harness()
  h.onScroll({ detail: { scrollTop: 0 } })
  h.measurements.scrollOffset = { scrollTop: 200 }
  h.props.focusTarget = '.focused-input'
  await h.flush()
  assert.equal(h.scrollTop.value, 288)
  h.close()
})

test('微信先选分类再输入，等正文提交到视图后定位，切换、收键盘或离页使旧定位失效', async () => {
  const native = weixinKeyboard()
  const owner = {
    '.compact-notes': { top: 400, bottom: 528, height: 128 },
    '.compact-description': { top: 456, bottom: 528, height: 72 },
  }
  const editor = await harness({ native, owner })
  const category = await harness({ native })
  category.close()
  editor.measurements['.modal-content'] = 600
  await editor.measure()
  const commits = []
  editor.instance.proxy.$nextTick = () => new Promise(resolve => commits.push(resolve))
  editor.props.focusTarget = '.compact-notes'
  native.keyboard(300)
  await editor.flush()
  assert.equal(editor.height.value, 268)
  assert.equal(editor.scrollTop.value, 0)
  editor.props.focusTarget = '.compact-description'
  await editor.flush()
  assert.equal(commits.length, 2)
  editor.measurements['.modal-scroll'] = { top: 64, bottom: 332, height: 268 }
  commits.shift()()
  await editor.flush()
  assert.equal(editor.scrollTop.value, 0)
  commits.shift()()
  await editor.flush()
  assert.equal(editor.scrollTop.value, 204)

  native.keyboard(320)
  await editor.flush()
  native.keyboard(0)
  editor.props.focusTarget = ''
  commits.shift()()
  await editor.flush()
  assert.equal(editor.height.value, 568)
  assert.equal(editor.scrollTop.value, 204)

  native.keyboard(300)
  editor.props.focusTarget = '.compact-notes'
  await editor.flush()
  editor.close()
  commits.shift()()
  await editor.flush()
  assert.equal(editor.scrollTop.value, 204)
  assert.equal(native.keyboardListeners.size, 0)
})

test('App 继续使用独立原生键盘监听，立即避让并在离页时释放', async () => {
  const h = await harness({ platform: 'APP' })
  assert.equal(h.provided['modal-input-focus'], undefined)
  assert.equal(h.keyboardListeners.size, 0)
  h.listeners.get('keyboard')({ height: 400 })
  assert.equal(h.height.value, 168)
  h.listeners.get('keyboard')({ height: 0 })
  assert.equal(h.height.value, 240)
  h.close()
  assert.equal(h.listeners.size, 0)
})

test('微信 iOS 时迹预读标题和描述的位置，首轮避让不等第二次视图回执', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const sources = { record: ref(''), exercise: ref('') }
  const owner = { '.compact-notes': { top: 400, height: 128 } }
  const h = await harness({ native, owner, sources, focusSource: 'record' })
  h.measurements['.modal-content'] = 600
  await h.measure()
  await h.flush()
  let commits = 0
  h.instance.proxy.$nextTick = async () => { commits++ }
  sources.exercise.value = '.exercise-edit-count'
  sources.record.value = '.compact-notes'
  native.keyboard(300)
  t.mock.timers.tick(249)
  await h.flush()
  assert.deepEqual([h.height.value, h.scrollTop.value], [568, 0])
  t.mock.timers.tick(1)
  h.props.focusTarget = '.compact-notes'
  await nextTick()
  assert.deepEqual([h.height.value, h.scrollTop.value], [268, 204])
  assert.equal(commits, 0)
  native.keyboard(0)
  h.props.focusTarget = ''
  await h.flush()
  assert.equal(h.height.value, 568)
  h.close()
})

test('微信 iOS 预读不到字段时，等视图更新后重新测量', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await harness({ native: weixinKeyboard('ios') })
  const owner = {}
  const field = '.form-field-input'
  h.provided['modal-input-focus'](owner, field, { height: 400 })
  owner[field] = { top: 250, height: 44 }
  t.mock.timers.tick(250)
  await h.flush()
  assert.equal(h.scrollTop.value, 70)
  h.close()
})

test('微信 iOS 闪念等普通弹窗按字段实例定位，迟到的失焦不清除新输入框', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await harness({ native: weixinKeyboard('ios'), footer: false })
  const content = await h.formField({ top: 80, height: 120 })
  const remark = await h.formField({ top: 360, height: 64 })
  h.measurements['.modal-content'] = 520
  await h.measure()
  content.focusInput({ detail: { height: 320 } })
  t.mock.timers.tick(100)
  remark.focusInput({ detail: { height: 0 } })
  content.blurInput({ detail: { value: '模拟内容' } })
  assert.deepEqual(content.values, ['模拟内容'])
  h.keyboard(340)
  t.mock.timers.tick(149)
  await h.flush()
  assert.deepEqual([h.height.value, h.scrollTop.value], [520, 0])
  t.mock.timers.tick(1)
  await nextTick()
  assert.deepEqual([h.height.value, h.scrollTop.value], [288, 80])
  h.onScroll({ detail: { scrollTop: 80 } })
  h.keyboard(360)
  await nextTick()
  assert.equal(h.scrollTop.value, 100)
  remark.blurInput({ detail: { value: '模拟备注' } })
  h.keyboard(380)
  await h.flush()
  assert.equal(h.scrollTop.value, 100)
  h.close()
})

test('微信 iOS 输入前立即收起或卸载弹窗，取消未完成的上移', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const h = await harness({ native })
  const field = { '.form-field-input': { top: 420, height: 64 } }
  h.provided['modal-input-focus'](field, '.form-field-input', { height: 350 })
  native.keyboard(0)
  t.mock.timers.tick(300)
  await h.flush()
  assert.equal(h.scrollTop.value, 0)
  native.keyboard(350)
  h.close()
  t.mock.timers.tick(300)
  await h.flush()
  assert.equal(native.modalKeyboardHeight.value, 0)
  assert.equal(h.scrollTop.value, 0)
})

test('微信安卓普通弹窗不接管焦点，也不等待键盘动画', async () => {
  const h = await harness({ native: weixinKeyboard('android') })
  assert.equal(h.provided['modal-input-focus'], undefined)
  h.keyboard(400, 300)
  assert.equal(h.height.value, 168)
  h.keyboard(0)
  assert.equal(h.height.value, 240)
  h.close()
})

for (const platform of ['WEB', 'APP', 'MP-WEIXIN']) {
  test(`${platform} 非微信 iOS 环境下 FormField 聚焦不主动移动弹窗，失焦照常提交字段值`, async () => {
    const h = await harness({ platform, native: weixinKeyboard('android') })
    const field = await h.formField({ top: 480, height: 44 }, 'text')
    field.focusInput({ detail: { height: 400 } })
    await h.flush()
    assert.deepEqual([h.height.value, h.scrollTop.value], [240, 0])
    field.blurInput({ detail: { value: '模拟标题' } })
    assert.deepEqual(field.values, ['模拟标题'])
    h.close()
  })
}

test('微信 iOS 时迹收键盘只收到失焦时，恢复运动明细及底栏空间，清除避让滚动', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const sources = { record: ref('') }
  const owner = { '.compact-description': { top: 460, height: 80 } }
  const h = await harness({ native, owner, sources, focusSource: 'record' })
  h.measurements['.modal-content'] = 520
  await h.measure()
  sources.record.value = '.compact-description'
  native.keyboard(300)
  t.mock.timers.tick(250)
  await h.flush()
  assert.equal(h.height.value, 268)
  assert.ok(h.scrollTop.value > 0)
  h.onScroll({ detail: { scrollTop: h.scrollTop.value } })
  sources.record.value = ''
  native.keyboard(300) // 迟到的组件高度不能把已失焦的窗口再次推上去。
  t.mock.timers.tick(500)
  await h.flush()
  assert.equal(native.modalKeyboardHeight.value, 0)
  assert.deepEqual([h.height.value, h.footerHeight.value, h.scrollTop.value], [520, 60, 0])
  h.close()
})

test('微信 iOS 运动次数弹窗带焦点卸载，外层时迹恢复，重新聚焦不受旧失焦影响', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const sources = { record: ref(''), exercise: ref('') }
  const owner = { '.exercise-edit-count': { top: 96, height: 44 }, '.compact-notes': { top: 360, height: 128 } }
  const outer = await harness({ native, owner, sources, focusSource: 'record' })
  outer.measurements['.modal-content'] = 540
  await outer.measure()
  const inner = await harness({ native, owner, sources, focusSource: 'exercise' })
  sources.exercise.value = '.exercise-edit-count'
  native.keyboard(320)
  t.mock.timers.tick(250)
  await outer.flush()
  assert.equal(outer.height.value, 248)
  inner.close()
  t.mock.timers.tick(500)
  await outer.flush()
  assert.equal(outer.height.value, 540)
  assert.equal(native.keyboardListeners.size, 1)
  sources.record.value = '.compact-notes'
  native.keyboard(300)
  t.mock.timers.tick(250)
  await outer.flush()
  sources.record.value = ''
  t.mock.timers.tick(40)
  sources.record.value = '.compact-description'
  t.mock.timers.tick(500)
  await outer.flush()
  assert.equal(outer.height.value, 268)
  outer.close()
})

test('微信 iOS 运动搜索框失焦或切换弹窗时只恢复最后失焦的键盘', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const editor = await harness({ native })
  const picker = await harness({ native, fill: true })
  const title = await editor.formField({ top: 100, height: 44 }, 'text')
  const search = await picker.formField({ top: 100, height: 44 }, 'text')
  title.focusInput({ detail: { height: 320 } })
  t.mock.timers.tick(250)
  search.focusInput({ detail: { height: 320 } })
  title.blurInput({ detail: { value: '模拟标题' } })
  t.mock.timers.tick(500)
  assert.equal(native.modalKeyboardHeight.value, 320)
  search.blurInput({ detail: { value: '模拟搜索' } })
  t.mock.timers.tick(500)
  assert.equal(native.modalKeyboardHeight.value, 0)
  picker.close()
  editor.close()
})

test('微信 iOS 归零早于失焦时立即恢复，迟到的正高度不重新撑起键盘区', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const h = await harness({ native })
  const field = await h.formField({ top: 220, height: 80 })
  field.focusInput({ detail: { height: 400 } })
  t.mock.timers.tick(250)
  await h.flush()
  assert.equal(h.height.value, 168)
  native.keyboard(0)
  await h.flush()
  assert.deepEqual([h.height.value, h.scrollTop.value], [240, 0])
  field.blurInput({ detail: { value: '模拟描述' } })
  native.keyboard(400)
  t.mock.timers.tick(500)
  await h.flush()
  assert.equal(h.height.value, 240)
  h.close()
})

test('微信 iOS 弹起动画在两次聚焦之间结束，切换字段无需第二次窗口通知', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const native = weixinKeyboard('ios')
  const h = await harness({ native })
  const title = await h.formField({ top: 90, height: 44 }, 'text')
  const notes = await h.formField({ top: 150, height: 80 })
  title.focusInput({ detail: { height: 400 } })
  t.mock.timers.tick(220)
  title.blurInput({ detail: { value: '模拟标题' } })
  t.mock.timers.tick(50)
  assert.equal(native.modalKeyboardHeight.value, 0)
  notes.focusInput({ detail: { height: 0 } })
  t.mock.timers.tick(300)
  await h.flush()
  assert.equal(h.height.value, 168)
  h.close()
})
