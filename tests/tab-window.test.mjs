import { pageStack } from './support/page-push.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { reactive, ref, shallowRef, watch } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const read = file => readFileSync(file, 'utf8')
const tabs = JSON.parse(read('src/services/tab-bar.generated.json'))
const [home, time, life, profile] = tabs.map(item => item.pagePath)
const flush = () => new Promise(resolve => setImmediate(resolve))

function load(name, platform, deps, exports) {
  const context = platform === 'app-android' ? initScopedPreContext('app', {}, platform, true).preUVueContext
    : initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const source = preprocess(read('src/services/' + name + '.ts'), context, { type: 'js' })
    .replace(/^import .*$/gm, '').replace(/export /g, '')
  const js = transformSync(source, { loader: 'ts' }).code
  return new Function(...Object.keys(deps), js + '\nreturn { ' + exports + ' }')(...Object.values(deps))
}

// 用真实的菜单拦截器、底栏导航及面板生命周期，模拟微信首次异步注入组件。
function harness(device = 'android', platform = 'mp-weixin') {
  const native = [], notices = [], events = [], timeouts = new Set(), interceptors = []
  const session = reactive({ token: 'fixture' })
  const jobs = new Set()
  const menuVisualState = reactive({ ready: true, loading: false, error: '', bindingRequiredPaths: [] })
  const state = { access: { ids: [], menus: [] }, now: 10, date: '2026-12-16', home: 0, writes: 0 }
  const uni = {
    getDeviceInfo: () => ({ platform: device }),
    showToast: options => notices.push(options.title),
    addInterceptor(name, hook) { if (name === 'switchTab') interceptors.push(hook.invoke) },
    switchTab(options) {
      for (const invoke of interceptors) if (invoke(options) === false) return
      native.push(options.url)
      options.success?.()
      options.complete?.()
    },
  }
  const deps = {
    ...pageStack(uni), uni, tabs, ref, shallowRef, reactive, watch, session, configurePageMotion() {},
    setTimeout(fn, ms) { if (ms === 8000) timeouts.add(fn); if (ms === 100) jobs.add(fn); return fn },
    clearTimeout(fn) { timeouts.delete(fn); jobs.delete(fn) },
  }
  const mp = platform === 'mp-weixin'
  const android = platform === 'app-android'
  const bar = mp || android ? load('weixin-tab-bar', platform, deps,
    'useTabNavigation, markTabReady, beginTabTransition, leaveTabEntry, cancelTabTransition') : {}
  const lock = mp || android ? load('secondary-lock', platform, deps,
    'installUnlockLifecycle, requestUnlock, secondaryLock, finishUnlock, cancelUnlock, invalidateUnlocks') : {}
  const preload = mp ? load('tab-preload', platform, {
    ...deps, ...lock, ...load('life-catalog', platform, {}, 'matchesNativeMenu, lockedMenuPaths'),
    ...load('time-format', platform, {}, 'shiftDate'), menuVisualState, cachedMenuAccess: () => state.access,
    todayDate: () => state.date, Date: { now: () => state.now }, homeDataRevision: () => state.home,
    pageDataSignature: () => state.writes,
  }, 'createTabPreload') : {}
  let hooks = {}, provides = new Map()
  const bind = name => fn => { (hooks[name] ??= []).push(fn) }
  const runtime = load('tab-window', platform, {
    ...deps, ...bar, ...preload, useRefreshTheme: () => ref('black'),
    inject: key => provides.get(key), provide: (key, value) => provides.set(key, value),
    onShow: bind('show'), onHide: bind('hide'), onUnload: bind('unload'), onReady: bind('ready'),
    onResize: bind('resize'), onMounted: bind('mount'), onBeforeUnmount: bind('unmount'),
  }, 'useTabEntry, useTabWindow, useTabPanel, onTabHide' + (mp ? ', installWeixinTabSwitch' : android ? ', installAndroidTabSwitch' : ''))
  let protectedUrl = ''
  if (mp || android) {
    lock.installUnlockLifecycle(url => url === protectedUrl, () => lock.requestUnlock('/time/time-tracker', session.token))
    if (mp) {
      runtime.installWeixinTabSwitch()
      runtime.installWeixinTabSwitch()
    } else runtime.installAndroidTabSwitch()
    assert.equal(interceptors.length, 2)
  } else assert.equal(interceptors.length, 0)

  function entry(path) {
    const page = hooks = {}
    const context = provides = new Map()
    const slides = new Map()
    runtime.useTabEntry(path)
    const { host } = runtime.useTabWindow()
    function run(name, event) { page[name].forEach(fn => fn(event)) }
    function mount(target) {
      provides = new Map(context)
      const panel = hooks = {}
      const tab = runtime.useTabPanel(target)
      if (mp || android) slides.set(target, provides.get('tabSlideOffset'))
      for (const name of ['Show', 'Hide', 'Ready', 'Unload', 'Resize']) {
        tab['on' + name](() => events.push(target + ':' + name))
      }
      bar.markTabReady?.(target)
      panel.mount.forEach(fn => fn())
      return () => panel.unmount.forEach(fn => fn())
    }
    return { host, mount, run, current: () => host.current.value, slide: target => slides.get(target).value }
  }
  return { ...bar, ...lock, ...runtime, entry, native, events, notices, timeouts, session, menuVisualState, state, jobs,
    tick() {
      assert.equal(jobs.size, 1)
      const [fn] = jobs
      jobs.delete(fn)
      fn()
    },
    protect(path) {
      protectedUrl = '/' + path
      state.access = { ids: ['7001'], menus: [{ path: '/time/time-tracker', meta: { menuId: '7001' } }] }
    },
    open(path, options = {}) { uni.switchTab({ url: '/' + path, ...options }) } }
}

test('安卓四个入口都能直达。首访等面板挂载，反复切换只显示目标并保留全部实例', () => {
  for (const { pagePath } of tabs) {
    const h = harness(), page = h.entry(pagePath)
    page.run('show')
    page.mount(pagePath)
    page.run('ready')
    assert.deepEqual(Object.keys(page.host.visited), [pagePath])
    assert.deepEqual(h.events, [pagePath + ':Show', pagePath + ':Ready'])
    const unmount = []
    for (const { pagePath: target } of tabs.filter(t => t.pagePath !== pagePath)) {
      const before = page.current(), start = h.events.length
      const callbacks = []
      h.open(target, { success: r => callbacks.push(r.errMsg), complete: () => callbacks.push('done') })
      assert.equal(page.current(), before)
      assert.equal(page.host.visited[target], true)
      assert.equal(h.events.length, start)
      assert.deepEqual(callbacks, [])
      unmount.push(page.mount(target))
      assert.equal(page.current(), target)
      assert.deepEqual(h.events.slice(start), [before + ':Hide', target + ':Show', target + ':Ready'])
      assert.deepEqual(callbacks, ['switchTab:ok', 'done'])
    }
    for (const { pagePath: target } of [...tabs, ...tabs, ...tabs]) {
      const before = page.current()
      if (before === target) continue
      const start = h.events.length
      const nav = h.useTabNavigation(before)
      nav.switchTab(tabs.findIndex(t => t.pagePath === target))
      assert.equal(nav.switching.value, false)
      assert.equal(page.current(), target)
      assert.deepEqual(h.events.slice(start), [before + ':Hide', target + ':Show'])
    }
    page.run('resize', { size: { windowWidth: 768 } })
    page.run('hide')
    page.run('unload')
    for (const unmountPanel of unmount) unmountPanel()
    for (const name of ['Resize', 'Ready', 'Unload']) assert.equal(h.events.filter(e => e.endsWith(':' + name)).length, 4)
    assert.equal(h.timeouts.size, 0)
    assert.deepEqual(h.native, [])
    assert.deepEqual(h.notices, [])
  }
})

test('同窗首访、预加载和快速往返只让目标胶囊从上个可见标签滑入，返回前台不重播', () => {
  const h = harness(), page = h.entry(home)
  page.run('show')
  page.mount(home)
  page.mount(time)
  page.mount(life)
  const offsets = () => tabs.map(tab => page.slide(tab.pagePath))
  h.useTabNavigation(home).switchTab(3)
  assert.equal(page.slide(home), 0)
  page.mount(profile)
  assert.deepEqual(offsets(), [0, 0, 0, -3])
  h.useTabNavigation(profile).switchTab(1)
  assert.deepEqual(offsets(), [0, 2, 0, 0])
  h.useTabNavigation(time).switchTab(3)
  assert.deepEqual(offsets(), [0, 0, 0, -2])
  page.run('hide')
  page.run('show')
  assert.deepEqual(offsets(), [0, 0, 0, 0])
  assert.deepEqual(h.native, [])
  assert.equal(h.timeouts.size, 0)
})

test('微信原生切换在首访绘制前确定起点，缓存页再次显示时按实际方向重播，重建后清零', () => {
  const h = harness('ios'), first = h.entry(life)
  first.mount(life)
  first.run('show')
  assert.equal(first.slide(life), 0)
  h.useTabNavigation(life).switchTab(1)
  first.run('hide')
  const second = h.entry(time)
  second.mount(time)
  assert.equal(second.slide(time), 1)
  second.run('show')
  h.useTabNavigation(time).switchTab(2)
  second.run('hide')
  first.run('show')
  assert.equal(first.slide(life), -1)
  assert.equal(second.slide(time), 0)
  first.run('unload')
  second.run('unload')
  const next = h.entry(home)
  next.mount(home)
  assert.equal(next.slide(home), 0)
})

test('Android App 玻璃底栏先校验菜单，取消留在原页，放行后只切换一次原生路由', async () => {
  assert.match(read('src/App.uvue'), /installUnlockLifecycle\(needsMenuCheck, checkMenuAccess\)[\s\S]+installAndroidTabSwitch\(\)/)
  const h = harness('android', 'app-android'), first = h.entry(home)
  first.mount(home)
  first.run('show')
  h.protect(time)
  const nav = h.useTabNavigation(home)
  nav.switchTab(1)
  nav.switchTab(2)
  assert.equal(h.secondaryLock.visible, true)
  assert.deepEqual(h.native, [])
  assert.equal(h.timeouts.size, 0)
  h.cancelUnlock()
  await flush()
  assert.equal(nav.switching.value, false)
  assert.equal(first.slide(home), 0)
  assert.deepEqual(h.native, [])
  nav.switchTab(1)
  h.finishUnlock()
  await flush()
  assert.deepEqual(h.native, ['/' + time])
  assert.equal(h.timeouts.size, 1)
  first.run('hide')
  const second = h.entry(time)
  second.mount(time)
  second.run('show')
  assert.equal(second.slide(time), -1)
  assert.equal(nav.switching.value, false)
  assert.equal(h.timeouts.size, 0)
  h.useTabNavigation(time).switchTab(0)
  second.run('hide')
  first.run('show')
  assert.equal(first.slide(home), 1)
  assert.deepEqual(h.native, ['/' + time, '/' + home])
  assert.deepEqual(h.notices, [])
})

test('菜单校验先于同窗切换。取消解锁仍在原页，授权成功后只进入目标一次', async () => {
  const app = read('src/App.uvue')
  assert.match(app, /installUnlockLifecycle\(needsMenuCheck, checkMenuAccess\)[\s\S]+installWeixinTabSwitch\(\)/)
  const h = harness(), page = h.entry(home)
  page.mount(home)
  page.run('show')
  h.protect(time)
  const nav = h.useTabNavigation(home)
  nav.switchTab(1)
  nav.switchTab(2)
  assert.equal(h.secondaryLock.visible, true)
  assert.equal(h.timeouts.size, 0)
  assert.equal(nav.switching.value, true)
  assert.deepEqual(Object.keys(page.host.visited), [home])
  h.cancelUnlock()
  await flush()
  assert.equal(page.current(), home)
  assert.equal(page.slide(home), 0)
  assert.equal(nav.switching.value, false)
  assert.deepEqual(h.notices, [])
  nav.switchTab(1)
  h.finishUnlock()
  await flush()
  assert.equal(h.timeouts.size, 1)
  h.markTabReady(time)
  assert.equal(nav.switching.value, true)
  page.mount(time)
  assert.equal(page.slide(time), -1)
  assert.equal(nav.switching.value, false)
  assert.equal(h.timeouts.size, 0)
  assert.deepEqual(h.events, [home + ':Show', home + ':Hide', time + ':Show'])
  assert.deepEqual(h.native, [])
})

test('离开、切后台或超时会撤销等待中的首访，迟到的挂载不能抢回焦点', () => {
  for (const reason of ['leave', 'background', 'timeout']) {
    const h = harness(), page = h.entry(home)
    page.run('show')
    page.mount(home)
    const nav = h.useTabNavigation(home)
    nav.switchTab(1)
    nav.switchTab(3)
    assert.deepEqual(Object.keys(page.host.visited), [home, time])
    if (reason === 'leave') page.run('hide')
    if (reason === 'background') h.cancelTabTransition()
    if (reason === 'timeout') [...h.timeouts][0]()
    assert.equal(nav.switching.value, false)
    assert.equal(h.timeouts.size, 0)
    page.mount(time)
    page.run('show')
    assert.equal(page.slide(time), 0)
    assert.equal(page.current(), home)
    assert.equal(h.events.includes(time + ':Show'), false)
    assert.deepEqual(h.notices, reason === 'timeout' ? ['切换失败，请重试'] : [])
    nav.switchTab(1)
    assert.equal(page.current(), time)
    assert.equal(nav.switching.value, false)
  }
})

test('从子页普通返回恢复原面板，显式 switchTab 关闭子页并回到指定入口', () => {
  const h = harness(), page = h.entry(home)
  page.run('show')
  page.mount(home)
  h.open(profile)
  page.mount(profile)
  page.run('hide')
  page.run('show')
  assert.equal(page.current(), profile)
  assert.deepEqual(h.events.slice(-2), [profile + ':Hide', profile + ':Show'])
  page.run('hide')
  h.open(home)
  assert.deepEqual(h.native, ['/' + home])
  page.run('show')
  assert.equal(page.current(), home)
  h.open('pages/other/index')
  assert.deepEqual(h.native, ['/' + home, '/pages/other/index'])
})

test('子组件只收到本面板离开通知，销毁后回调不残留', () => {
  const h = harness(), page = h.entry(home)
  page.run('show')
  page.mount(home)
  let count = 0
  h.onTabHide(() => count++)
  h.open(time)
  const unmount = page.mount(time)
  h.onTabHide(() => count++)
  assert.equal(count, 1)
  h.open(home)
  assert.equal(count, 2)
  unmount()
  h.open(time)
  page.mount(time)
  h.open(home)
  assert.equal(count, 3)
})

test('非安卓微信、H5 和 App 保留原生切换，生命周期只通知各自的内容', () => {
  for (const [device, platform] of [['ios', 'mp-weixin'], ['devtools', 'mp-weixin'], ['android', 'h5'], ['android', 'app']]) {
    const h = harness(device, platform), page = h.entry(life)
    assert.equal(page.host.preload, null)
    page.mount(life)
    page.run('show')
    h.open(time)
    page.run('hide')
    assert.deepEqual(h.native, ['/' + time])
    assert.equal(page.current(), life)
    assert.deepEqual(h.events, [life + ':Show', life + ':Hide'])
    assert.deepEqual(Object.keys(page.host.visited), [life])
  }
})

function readyHome() {
  const h = harness(), page = h.entry(home)
  page.mount(home)
  page.run('show')
  page.run('ready')
  assert.equal(h.jobs.size, 0)
  page.host.preload.start()
  return { h, page, preload: page.host.preload }
}

test('首页请求早于原生 ready 时先复用结果，不提前挂载其他面板', async () => {
  const h = harness(), page = h.entry(home)
  page.mount(home)
  page.run('show')
  const preload = page.host.preload
  preload.start()
  preload.shareDay(h.state.date, Promise.resolve({ categories: [], records: [{ id: '1' }] }))
  await flush()
  assert.equal(h.jobs.size, 0)
  assert.deepEqual(Object.keys(page.host.visited), [home])
  page.run('ready')
  h.tick()
  assert.equal(page.host.visited[time], true)
  assert.equal(preload.takeDay().records[0].id, '1')
})

test('首页首张卡片就绪前，安卓首点时迹复用在途读取且不提前挂载其他面板', async () => {
  const h = harness(), page = h.entry(home), preload = page.host.preload
  page.mount(home)
  page.run('show')
  page.run('ready')
  let finish
  preload.shareDay(h.state.date, new Promise(resolve => { finish = resolve }))
  assert.equal(h.jobs.size, 0)
  h.open(time)
  page.mount(time)
  const pending = preload.takeDay()
  finish({ categories: [], records: [{ id: '42' }] })
  assert.equal((await pending).records[0].id, '42')
  assert.equal(h.jobs.size, 1)
  preload.hold()
  preload.schedule()
  assert.equal(h.jobs.size, 0)
  assert.deepEqual(Object.keys(page.host.visited), [home, time])
  preload.start()
  assert.equal(h.jobs.size, 1)
})

test('首页首屏后分批注入，隐藏面板不触发显示；首点直接激活且无原生换页', () => {
  const { h, page } = readyHome()
  for (const path of [time, life, profile]) {
    h.tick()
    assert.equal(page.host.visited[path], true)
    assert.equal(h.jobs.size, 0)
    page.mount(path)
    assert.equal(page.current(), home)
  }
  assert.equal(h.jobs.size, 0)
  assert.deepEqual(h.events.filter(e => e.endsWith(':Show')), [home + ':Show'])
  for (const target of [time, life, profile, home]) {
    h.useTabNavigation(page.current()).switchTab(tabs.findIndex(t => t.pagePath === target))
    assert.equal(page.current(), target)
    assert.equal(h.timeouts.size, 0)
  }
  assert.deepEqual(h.native, [])
})

test('用户操作优先于预加载，早点击复用正在挂载的面板，暂停和退出不再启动任务', () => {
  const { h, page } = readyHome()
  h.tick()
  h.open(time)
  assert.equal(page.current(), home)
  page.mount(time)
  assert.equal(page.current(), time)
  assert.equal(h.events.filter(v => v === time + ':Show').length, 1)
  h.open(profile)
  h.tick()
  assert.equal(page.host.visited[life], undefined)
  page.mount(profile)
  assert.equal(page.current(), profile)
  page.run('hide')
  assert.equal(h.jobs.size, 0)
  page.run('show')
  assert.equal(h.jobs.size, 1)
  h.session.token = ''
  assert.equal(h.jobs.size, 0)
  page.run('unload')
  assert.equal(h.jobs.size, 0)
})

test('账号未绑定、菜单锁和未知授权不预加载，检查期间不弹窗、不发起导航', async () => {
  for (const reason of ['protected', 'unbound', 'unknown', 'error', 'checking']) {
    const { h, page, preload } = readyHome()
    if (reason === 'protected') h.protect(time)
    if (reason === 'unbound') h.menuVisualState.bindingRequiredPaths = ['/time/dashboard']
    if (reason === 'unknown') h.state.access = null
    if (reason === 'error') h.menuVisualState.error = '模拟失败'
    if (reason === 'checking') h.secondaryLock.checking = true
    preload.shareDay(h.state.date, Promise.resolve({ categories: [], records: [] }))
    h.tick()
    assert.equal(preload.day.value, null)
    assert.equal(page.host.visited[time], undefined)
    assert.equal(h.secondaryLock.visible, false)
    assert.deepEqual(h.native, [])
    if (reason === 'checking') {
      h.secondaryLock.checking = false
      await flush()
      h.tick()
      assert.equal(page.host.visited[time], true)
    }
  }
})

test('首页当日数据只交接一次，昨日在途请求可跨面板复用，保留日期、字符串 ID 及空态', async () => {
  const { h, preload } = readyHome()
  const records = [{ id: '9223372036854775807' }]
  const data = Promise.resolve({ categories: [{ id: '2' }], records })
  preload.shareDay(h.state.date, data)
  await data
  let finish
  preload.sharePrevious('2026-12-15', new Promise(resolve => { finish = resolve }))
  h.open(time)
  const first = preload.takeDay()
  assert.deepEqual(first.records, [{ ...records[0], date: h.state.date }])
  assert.deepEqual(first.categories, [{ id: '2' }])
  assert.equal(records[0].date, undefined)
  assert.equal(preload.day.value, null)
  finish([])
  assert.deepEqual(await first.previous, [])
  preload.shareDay(h.state.date, Promise.resolve({ categories: [], records: [] }))
  assert.equal(preload.takeDay(), null)
})

test('过期、跨天、切后台、写入、换账号、权限变化丢弃预览，失败的昨日预取留给前台补查', async () => {
  for (const invalidate of [
    h => { h.state.now += 60000 }, h => { h.state.date = '2026-12-17' }, (_, page) => page.run('hide'),
    h => { h.state.home++ }, h => { h.state.writes++ }, h => { h.session.token = 'fixture-two' },
    h => { h.state.access = { ids: [], menus: [] } }, h => h.protect(time),
    h => { h.menuVisualState.bindingRequiredPaths = ['/time/time-tracker'] },
  ]) {
    const { h, page, preload } = readyHome()
    preload.shareDay(h.state.date, Promise.resolve({ categories: [], records: [] }))
    await flush()
    assert.ok(preload.day.value)
    invalidate(h, page)
    assert.equal(preload.takeDay(), null)
  }
  const { h, preload } = readyHome()
  preload.shareDay(h.state.date, Promise.resolve({ categories: [], records: [] }))
  await flush()
  preload.sharePrevious('2026-12-15', Promise.reject(new Error('模拟失败')))
  const day = preload.takeDay()
  assert.deepEqual(day.records, [])
  assert.equal(await day.previous, null)
})

test('首页数据返回前点开时迹复用同一请求，写入、失败及迟到响应不能覆盖新查询', async () => {
  for (const reason of ['fresh', 'write', 'failure', 'newer']) {
    const { h, preload } = readyHome()
    let resolve, reject
    preload.shareDay(h.state.date, new Promise((ok, fail) => { resolve = ok; reject = fail }))
    if (reason === 'newer') {
      preload.shareDay(h.state.date, Promise.resolve({ categories: [], records: [{ id: '2' }] }))
      await flush()
    }
    const result = preload.takeDay()
    if (reason === 'write') h.state.home++
    if (reason === 'failure') reject(new Error('模拟失败'))
    else resolve({ categories: [], records: [{ id: '1' }] })
    const value = await result
    if (reason === 'fresh' || reason === 'newer') assert.equal(value.records[0].id, reason === 'fresh' ? '1' : '2')
    else assert.equal(value, null)
    assert.equal(preload.day.value, null)
  }
})
