import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { bindIOSWindow } from '../scripts/prepare-ios-window.mjs'
import { setupModalComponent } from './support/modal.mjs'

const spacing = JSON.parse(readFileSync('src/styles/spacing.json', 'utf8'))
const source = readFileSync('src/services/ios-window.ts', 'utf8')
function windowReader(info, pages, deviceType) {
  const module = { exports: {} }
  new Function('module', 'spacing', 'uni', 'getCurrentPages', 'iosTabSafeArea',
    transformSync(source.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'cjs' }).code)(
    module, spacing, { getWindowInfo: () => info, getDeviceInfo: () => ({ deviceType }) }, () => pages, (_, safe) => safe)
  return module.exports.iosPageWindow
}

test('iPad 实际窗口优先，返回全屏后撤销系统按钮避让，页面未布局不返回零尺寸', () => {
  const info = { windowWidth: 1210, windowHeight: 834, statusBarHeight: 32, safeAreaInsets: { bottom: 20, top: 32 } }
  const pages = []
  const iosPageWindow = windowReader(info, pages, 'pad')
  assert.equal(iosPageWindow(), info)
  const full = { width: 1210, height: 834, safeAreaInsets: { bottom: 77 } }
  pages.push(full, { width: 0, height: 0 })
  assert.equal(iosPageWindow(), info)
  pages[1] = { width: 375, height: 734.5 }
  const small = iosPageWindow()
  assert.equal(small.windowWidth, 375)
  assert.equal(small.windowHeight, 734.5)
  assert.equal(small.statusBarHeight, 32 + spacing.controlMin)
  pages.pop()
  assert.deepEqual(iosPageWindow(), info)
  assert.equal(iosPageWindow().safeAreaInsets.bottom, 20)
})

test('iPhone Duo 展开和分屏时使用页面尺寸，不为 iPad 窗口按钮留空', () => {
  for (const [width, right] of [[951, 84], [469, 0]]) {
    const info = { windowWidth: 466, windowHeight: 678, statusBarHeight: 2,
      safeAreaInsets: { left: 0, right, top: 0, bottom: 34 } }
    const iosPageWindow = windowReader(info, [{ width, height: 669 }], 'phone')
    assert.deepEqual(iosPageWindow(), { ...info, windowWidth: width, windowHeight: 669 })
  }
})

test('iOS 旋转后按宿主通知更新安全区，隐藏页暂停，卸载只移除自身监听', () => {
  const require = createRequire(import.meta.url)
  const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
  const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
  const context = initScopedPreContext('app', {}, 'app-ios', true).preUVueContext
  const script = preprocess(readFileSync('src/services/window-resize.ts', 'utf8'), context, { type: 'js' })
  const module = { exports: {} }
  const cleanups = [], shown = [], listeners = new Set()
  let resize, hide
  const uni = {
    $on(event, fn) { assert.equal(event, 'aio-safe-area-change'); listeners.add(fn) },
    $off(event, fn) { assert.equal(event, 'aio-safe-area-change'); listeners.delete(fn) },
  }
  new Function('module', 'uni', 'onResize', 'onUnmounted', 'onShow', 'onHide',
    transformSync(script.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'cjs' }).code)(
    module, uni, fn => { resize = fn }, fn => cleanups.push(fn), fn => shown.push(fn), fn => { hide = fn })
  const readings = []
  let right = 0
  module.exports.useWindowResize(() => readings.push(right))
  resize()
  right = 84
  listeners.forEach(fn => fn())
  hide()
  right = 0
  listeners.forEach(fn => fn())
  assert.deepEqual(readings, [0, 84])
  shown.forEach(fn => fn())
  assert.deepEqual(readings, [0, 84, 0])
  cleanups.forEach(fn => fn())
  assert.equal(listeners.size, 0)
})

test('Duo 图标网格按弹窗内宽分列，展开后恢复八列', () => {
  const picker = setupModalComponent('CategoryAppearancePicker', 'app-ios', {
    defineProps: () => ({}), defineEmits: () => () => {}, useWindowResize() {},
    uni: { getWindowInfo: () => ({ windowWidth: 466, safeAreaInsets: { right: 84 } }) },
  }, 'viewport, columns')
  assert.equal(picker.columns.value, 6)
  assert.ok((466 - 84 - 2 * (spacing.overlayInline + spacing.modal)) / picker.columns.value >= spacing.controlMin)
  picker.viewport.value = { windowWidth: 951, safeAreaInsets: { right: 84 } }
  assert.equal(picker.columns.value, 8)
})

test('Duo 确认框避开边缘状态区，合上后不再使用内屏的锚点', () => {
  let resize
  const info = { windowWidth: 951, windowHeight: 669, safeAreaInsets: { right: 84 } }
  const panel = setupModalComponent('ConfirmAction', 'app-ios', {
    defineProps: () => ({}), withDefaults: props => props, defineEmits: () => () => {},
    getCurrentInstance: () => null, onUnmounted() {}, useWindowResize(fn) { resize = fn },
    uni: { getWindowInfo: () => info },
  }, 'show, left, width, centered, opened')
  panel.show({ left: 820, top: 50, width: 44, height: 44 })
  assert.equal(panel.left.value + panel.width.value, 951 - 84 - spacing.overlayInline)
  assert.equal(panel.centered.value, false)
  info.windowWidth = 466
  resize()
  assert.ok(panel.opened.value && panel.centered.value)
})

test('iOS 构建只替换项目脚本中的原生窗口调用，保留注释、文案、模板和适配器本身', () => {
  const script = `// uni.getWindowInfo()
const hint = 'uni.getWindowInfo()'
const info = uni.getWindowInfo()
const width = uni.getWindowInfo().windowWidth`
  const template = '<template><text>uni.getWindowInfo()</text></template>'
  const vue = '<script setup lang="ts">' + script + '</script>' + template
  const result = bindIOSWindow(vue, 'pages/test.uvue', s => s)
  assert.ok(result.endsWith(template))
  assert.match(result, /const info = iosPageWindow\(\)/)
  assert.match(result, /const width = iosPageWindow\(\).windowWidth/)
  assert.ok(result.includes("// uni.getWindowInfo()\nconst hint = 'uni.getWindowInfo()'"))
  assert.equal(bindIOSWindow(source, 'services/ios-window.ts', s => s), source)
  assert.equal(bindIOSWindow(result, 'pages/test.uvue', s => s), result)
})
