import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { setup } from './support/uvue-setup.mjs'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const read = file => readFileSync('src/' + file, 'utf8')

function fixture(platform = 'mp-weixin') {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const pages = ['pages/life/index', 'pages/finance/expense', 'pages/finance/expense-edit'].map(route => ({ route }))
  const calls = [], hooks = {}
  let now = 0
  const uni = {
    getWindowInfo: () => ({}),
    addInterceptor(name, hook) { (hooks[name] ??= []).push(hook.invoke) },
  }
  for (const name of ['navigateBack', 'navigateTo', 'redirectTo', 'switchTab', 'reLaunch']) {
    uni[name] = (options = {}) => {
      // uni 无参调用为 Promise 注入两个回调，H5 依此区分页面指定的 fail。
      options = { ...options }
      if (!options.fail && !options.success && !options.complete) {
        options.fail = () => {}
        options.success = () => {}
      }
      for (const invoke of hooks[name] || []) if (invoke(options) === false) return
      calls.push({ name, ...options })
    }
  }
  function load(file, names, params = {}) {
    const raw = read('services/' + file + '.ts').replace(/^import .*$/gm, '').replace(/^export /gm, '')
    const { code } = transformSync(preprocess(raw, context, { type: 'js' }), { loader: 'ts' })
    const deps = { uni, getCurrentPages: () => pages, Date: { now: () => now }, ...params }
    return new Function(...Object.keys(deps), code + '\nreturn { ' + names + ' }')(...Object.values(deps))
  }
  const guard = load('page-back', 'installBackGuard, allowBackTap, backOrRedirect, resetBackTap')
  guard.installBackGuard()
  const { leaveRecordEditor } = load('record-editor-navigation', 'leaveRecordEditor', { ...guard, watch() {} })
  function header(back = () => uni.navigateBack()) {
    return setup('components/PageHeader', {
      uni, ...guard, spacing: JSON.parse(read('styles/spacing.json')), useWindowResize() {}, useMenuPageTitle() {}, defineProps: () => ({}),
      defineEmits: () => name => { assert.equal(name, 'back'); back() },
      refreshNativeTheme() {}, readNavigationCapsule() {}, inject: (_, fallback) => fallback,
    }, 'requestBack', platform)
  }
  return { uni, header, leaveRecordEditor, pages, calls, load, resetBackTap: guard.resetBackTap, advance(ms) { now += ms } }
}

test('返回防重先于权限和 H5 历史处理，公共导航栏与独立返回按钮均拦截连点', () => {
  assert.match(read('App.uvue'), /installBackGuard\(\)[\s\S]+installUnlockLifecycle\([\s\S]+installWebBackNavigation\(/)
  assert.match(read('components/PageHeader.uvue'), /aria-label="返回"\s+@click="requestBack"/)
  for (const path of ['pages/life-footprints/index', 'pages/relationship/components/GraphPreview']) {
    assert.match(read(path + '.uvue'), /@click="allowBackTap\(\) && back\(\)"/)
  }
})

test('微信返回仅一次，成功回执先到、转场卡顿时仍不重复退栈', () => {
  const h = fixture()
  const back = h.header()
  back()
  back()
  h.calls[0].success()
  h.advance(1500)
  back()
  h.uni.navigateBack({ fail: () => assert.fail('被拦截的点击不能触发备用跳转') })
  assert.equal(h.calls.length, 1)
  h.pages.pop()
  h.header()()
  assert.equal(h.calls.length, 2)
})

test('微信首击已退栈，第二击落到上一页时不会再退一层，重新进入后可以立即返回', () => {
  const h = fixture()
  h.header()()
  h.pages.pop()
  h.calls[0].success()
  h.advance(150)
  h.header()()
  assert.equal(h.calls.length, 1)
  h.uni.navigateTo({ url: '/pages/finance/expense-edit' })
  h.pages.push({ route: 'pages/finance/expense-edit' })
  h.header()()
  assert.deepEqual(h.calls.map(c => c.name), ['navigateBack', 'navigateTo', 'navigateBack'])
})

test('页内返回只收起详情，连点不穿透到退出页面', () => {
  const h = fixture()
  let detail = true
  const back = h.header(() => { if (detail) detail = false; else h.uni.navigateBack() })
  back()
  h.advance(120)
  back()
  assert.equal(detail, false)
  assert.equal(h.calls.length, 0)
  h.advance(400)
  back()
  assert.equal(h.calls.length, 1)
})

test('编辑页保存返回、取消与导航栏共用一次返回，失败只走一次备用路由', () => {
  const h = fixture()
  const leave = () => h.leaveRecordEditor('/pages/finance/expense')
  leave()
  h.header(leave)()
  leave()
  assert.equal(h.calls.length, 1)
  h.calls[0].fail({ errMsg: 'navigateBack:fail' })
  leave()
  assert.deepEqual(h.calls.map(c => c.name), ['navigateBack', 'redirectTo'])
  assert.equal(h.calls[1].url, '/pages/finance/expense')
  h.calls[1].fail({ errMsg: 'redirectTo:fail' })
  leave()
  assert.equal(h.calls[2].name, 'navigateBack')
})

test('直达编辑页没有上级时只重定向一次，失败可以重试', () => {
  const h = fixture()
  h.pages.splice(0, 2)
  const leave = () => h.leaveRecordEditor('/pages/finance/expense')
  leave()
  leave()
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].name, 'redirectTo')
  h.calls[0].fail({})
  leave()
  assert.equal(h.calls.length, 2)
})

test('保留删除人物时指定的 delta，失败重试不被之前的回调干扰', () => {
  const h = fixture()
  const back = () => h.uni.navigateBack({ delta: 2 })
  back()
  back()
  assert.deepEqual(h.calls.map(c => c.delta), [2])
  h.calls[0].fail({})
  back()
  h.calls[0].fail({})
  back()
  assert.deepEqual(h.calls.map(c => c.delta), [2, 2])
})

test('H5 单页历史仅回退一次，无来源时保留业务指定及默认的备用路由', () => {
  for (const mode of ['history', 'explicit', 'default']) {
    const h = fixture('h5')
    h.pages.splice(0, 2)
    const current = '/' + h.pages[0].route
    const state = mode === 'history' ? { __type__: 'navigateTo', current, back: '/pages/finance/expense' } : null
    const { installWebBackNavigation } = h.load('web-back-navigation', 'installWebBackNavigation', {
      tabs: [], window: { history: { state } },
    })
    installWebBackNavigation({
      currentRoute: { value: { fullPath: current } }, resolve: () => ({ matched: [{}] }),
      back: () => h.calls.push({ name: 'history' }),
    })
    const back = h.header(() => h.uni.navigateBack(mode === 'default' ? undefined : {
      fail: () => h.uni.redirectTo({ url: '/pages/finance/expense' }),
    }))
    back()
    back()
    assert.deepEqual(h.calls.map(c => c.name), [mode === 'history' ? 'history' : mode === 'explicit' ? 'redirectTo' : 'switchTab'])
  }
})

test('慢回执后拦截落到上级的第二击，旧页失败不能把新页面带到备用路由', () => {
  const h = fixture()
  h.uni.navigateBack()
  h.advance(1200)
  h.pages.pop()
  h.calls[0].success()
  h.header()()
  assert.equal(h.calls.length, 1)
  h.advance(401)
  h.uni.navigateBack({ fail: () => h.uni.switchTab({ url: '/pages/life/index' }) })
  h.uni.navigateTo({ url: '/pages/finance/import' })
  h.pages.push({ route: 'pages/finance/import' })
  h.calls[1].fail({ errMsg: 'navigateBack:fail' })
  h.header()()
  assert.deepEqual(h.calls.map(c => c.name), ['navigateBack', 'navigateBack', 'navigateTo', 'navigateBack'])
})

test('返回被宿主中止且没有收到回调时，可以再次操作', () => {
  const h = fixture()
  const back = h.header()
  back()
  h.advance(8001)
  back()
  assert.equal(h.calls.length, 2)
})

test('主动进入新会话后可立即返回，重复点击与原生退栈仍受保护', () => {
  const h = fixture('h5')
  let closes = 0
  const close = h.header(() => { closes++ })
  close()
  close()
  assert.equal(closes, 1)
  h.resetBackTap()
  close()
  close()
  assert.equal(closes, 2)
  h.advance(401)
  h.header()()
  h.resetBackTap()
  close()
  assert.equal(closes, 2)
  assert.equal(h.calls.length, 1)
})
