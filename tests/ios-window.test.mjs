import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { bindIOSWindow } from '../scripts/prepare-ios-window.mjs'

const spacing = JSON.parse(readFileSync('src/styles/spacing.json', 'utf8'))
const source = readFileSync('src/services/ios-window.ts', 'utf8')
const module = { exports: {} }
const info = { windowWidth: 1210, windowHeight: 834, statusBarHeight: 32, safeAreaInsets: { bottom: 20, top: 32 } }
let pages = []
new Function('module', 'spacing', 'uni', 'getCurrentPages',
  transformSync(source.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'cjs' }).code)(
  module, spacing, { getWindowInfo: () => info }, () => pages)
const { iosPageWindow } = module.exports

test('iPad 实际窗口优先，返回全屏后撤销系统按钮避让，页面未布局不返回零尺寸', () => {
  assert.equal(iosPageWindow(), info)
  const full = { width: 1210, height: 834, safeAreaInsets: { bottom: 77 } }
  pages = [full, { width: 0, height: 0 }]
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
