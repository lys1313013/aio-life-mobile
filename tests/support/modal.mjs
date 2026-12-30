import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse } from '@vue/compiler-sfc'
import { transformSync } from 'esbuild'
import { computed, nextTick, reactive, ref, watch } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const read = file => readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8')
const spacing = JSON.parse(read('styles/spacing.json'))
const ui = read('services/mobile-ui.ts')
const navigation = await import('data:text/javascript;base64,' + Buffer.from(read('services/navigation-layout.ts')).toString('base64'))

export const platforms = ['mp-weixin', 'h5', 'app-android', 'app-ios']

function compile(source, platform, type) {
  const app = platform.startsWith('app-')
  const context = initScopedPreContext(app ? 'app' : platform, {}, app ? platform : undefined, true).preUVueContext
  return preprocess(source, context, { type })
}

// 使用构建工具的条件编译规则，避免把 App 的键盘监听误算进微信。
export function modalSource(file, platform) {
  const { descriptor } = parse(read(file + '.uvue'))
  return {
    script: compile(descriptor.scriptSetup.content, platform, 'js'),
    template: compile(descriptor.template.content, platform, 'html'),
  }
}

function scriptCode(script) {
  return transformSync(script.replace(/^import[\s\S]*?from ['"][^'"]+['"];?[ \t]*\r?\n/gm, ''), { loader: 'ts', format: 'cjs' }).code
}

export function mobileUi(platform) {
  const module = { exports: {} }
  new Function('module', 'spacing', scriptCode(compile(ui, platform, 'js')))(module, spacing)
  return module.exports
}

// 同一窗口中的多个弹窗、输入框共用实际编译出的微信键盘模块，仅替换原生事件源。
export function keyboardRuntime(platform = 'mp-weixin') {
  const module = { exports: {} }, listeners = new Set()
  let hideCount = 0
  let lifecycle = {}
  const root = {}
  const fixtures = {
    module, ref, getCurrentInstance: () => ({ root: lifecycle.root || root, proxy: lifecycle.fieldScope }),
    provide: (key, value) => lifecycle.provide(key, value),
    inject: (key, fallback) => lifecycle.inject?.(key, fallback) ?? fallback,
    onShow: fn => lifecycle.onShow?.(fn), onHide: fn => lifecycle.onHide?.(fn),
    onUnmounted: fn => lifecycle.onUnmounted?.(fn),
    uni: {
      hideKeyboard() { hideCount++ },
      onKeyboardHeightChange(fn) {
        assert.equal(platform, 'mp-weixin')
        assert.equal(listeners.size, 0, '同一窗口只应登记一次')
        listeners.add(fn)
      },
      offKeyboardHeightChange(fn) { assert.ok(listeners.delete(fn), '按原回调释放') },
    },
  }
  const source = compile(read('services/modal-keyboard.ts'), platform, 'js')
  new Function(...Object.keys(fixtures), scriptCode(source))(...Object.values(fixtures))
  return {
    listeners, source,
    get hideCount() { return hideCount },
    bind(hooks) { lifecycle = hooks; return module.exports },
    emit(height) { for (const fn of listeners) fn({ height }) },
  }
}

const drag = { exports: {} }
new Function('module', 'ref', 'spacing', scriptCode(read('services/filter-sheet-drag.ts')))(drag, ref, spacing)

export function setupModalComponent(name, platform, dependencies, exposed, runtime = keyboardRuntime(platform)) {
  const { script } = modalSource('components/' + name, platform)
  const fixtures = { computed, nextTick, ref, watch, spacing, ...drag.exports, ...navigation, ...mobileUi(platform), ...runtime.bind(dependencies), ...dependencies }
  return new Function(...Object.keys(fixtures), scriptCode(script) + '\nreturn { ' + exposed + ' }')(...Object.values(fixtures))
}

export async function modalHarness({ platform = 'mp-weixin', headerSize = 0, footer = true, footerSize = 60, fill = false, lightbox = false, content = 240,
  runtime = keyboardRuntime(platform), globalTick = nextTick, viewTick = nextTick, onScrollAnchor, root } = {}) {
  const mounted = [], cleanups = [], events = [], queries = [], listeners = new Map()
  const shown = [], hidden = []
  const props = reactive({ focusTarget: '', fill, lightbox, label: '模拟弹窗', busy: false })
  const measurements = { '.modal-content': content, '.modal-sheet-header': headerSize, '.modal-footer': footerSize,
    '.modal-scroll': { top: 64, bottom: 364, height: 300 },
    '.modal-viewport': callback => {
      const height = component.visibleBody.value
      callback({ top: 64, bottom: 64 + height, height })
    },
    '.focused-input': { top: 400, bottom: 444, height: 44 } }
  const instance = { slots: footer ? { footer: () => {} } : {}, proxy: { $nextTick: viewTick, $el: { querySelector: () => null } } }
  if (headerSize) instance.slots.header = () => {}
  const windowInfo = { windowHeight: 700, windowWidth: 390, safeAreaInsets: { top: 24, bottom: 0 } }
  const viewport = {
    height: 700, offsetTop: 0,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  const provided = {}
  const fixtures = {
    root, nextTick: globalTick, useWindowResize: () => {}, getCurrentInstance: () => instance,
    onMounted: callback => mounted.push(callback), onUnmounted: callback => cleanups.push(callback),
    onShow: callback => shown.push(callback), onHide: callback => hidden.push(callback),
    onUpdated: () => {}, provide: (key, value) => { provided[key] = value },
    inject: (key, fallback) => provided[key] ?? fallback,
    defineEmits: () => event => events.push(event), defineExpose: () => {},
    defineProps: () => props, withDefaults: (value, defaults) => reactive({ ...defaults, ...value }),
    registerModal: () => () => {},
    window: { visualViewport: viewport },
    ResizeObserver: class { observe() {} disconnect() {} },
    uni: {
      getWindowInfo: () => windowInfo,
      hideTabBar: () => assert.fail('弹窗不能隐藏原生底栏'),
      showTabBar: () => assert.fail('弹窗不能改变原生底栏状态'),
      onKeyboardHeightChange(fn) {
        assert.ok(platform.startsWith('app-'), '只有 App 弹窗应监听键盘高度')
        listeners.set('keyboard', fn)
        return 1
      },
      offKeyboardHeightChange(id) { assert.equal(id, 1); listeners.delete('keyboard') },
      createSelectorQuery: () => ({
        rects: [], in(scope) { this.scope = scope; return this }, select(selector) { queries.push(selector); this.selector = selector; return this },
        boundingClientRect(callback) {
          const value = (this.scope?.bounds ?? measurements)[this.selector]
          if (typeof value === 'function') { this.rects.push(new Promise(value)); return this }
          const rect = typeof value === 'number' ? { top: 64, bottom: 64 + value, height: value } : value
          callback?.(rect)
          this.rects.push(rect)
          return this
        },
        scrollOffset() { this.rects.push(measurements.scrollOffset); return this },
        exec(callback) {
          if (callback && this.rects.some(rect => rect instanceof Promise)) Promise.all(this.rects).then(callback)
          else callback?.(this.rects)
        },
      }),
    },
  }
  const exposed = 'props, motionReady, height, availableHeight, footerHeight, measure, resize, viewportTop, windowHeight, useViewportFrame, maskBottom, safeBottom, sideStyle, anchorStyle, onScrollToLower, requestClose: close, closing, drag, sheetStyle, backdropStyle, panelMotionClass'
  const component = setupModalComponent('AdaptiveModal', platform, fixtures,
    exposed + (platform === 'mp-weixin' ? ', keyboardHeight, keyboardEdge, scrollAnchor, scrollStyle, docked, nativeBody, visibleBody, fieldOffset, onBodyMove' : ', scrollTop, onScroll, revealFocusedInput'), runtime)
  if (onScrollAnchor) cleanups.push(watch(component.scrollAnchor, target => {
    if (target) onScrollAnchor(target)
  }, { flush: 'sync' }))
  for (const callback of mounted) callback()
  // 排空当前轮次内的 Vue 更新、跨组件坐标查询及定位标记的视图回执。
  const flush = () => new Promise(resolve => setImmediate(resolve))
  await flush()
  return { ...component, proxy: instance.proxy, measurements, windowInfo, viewport, listeners, events, queries, flush, provided, runtime,
    input: ({ edge, ...options } = {}) => {
      const fieldScope = { bounds: { '.test-input': callback => {
        const size = measurements['.modal-content']
        const bottom = 64 + (typeof size === 'number' ? size : size.height) - spacing.modal
        callback({ top: bottom - spacing.controlMin, bottom, height: spacing.controlMin })
      } } }
      return runtime.bind({ ...fixtures, fieldScope }).useModalInput({
        edge, selector: edge === 'footer' ? '' : '.test-input', ...options,
      })
    },
    hide: () => hidden.forEach(fn => fn()), show: () => shown.forEach(fn => fn()),
    pageHooks: { shown, hidden },
    close: () => cleanups.forEach(callback => callback()),
  }
}
