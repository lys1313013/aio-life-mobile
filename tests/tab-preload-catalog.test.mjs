import { pageStack } from './support/page-push.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { computed, reactive, ref, watch } from 'vue'

// 执行全部页真实的挂载、显示、目录加载和菜单跳转逻辑。
const source = readFileSync('src/pages/life/LifeTab.uvue', 'utf8')
const code = transformSync(source.slice(source.indexOf('const catalog ='), source.indexOf('</script>')), { loader: 'ts' }).code
const navigation = ['life-catalog', 'navigation'].map(name =>
  readFileSync('src/services/' + name + '.ts', 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')
).join('\n')
const loadNavigation = new Function('uni', 'canPushPage', 'pushPage',
  transformSync(navigation, { loader: 'ts' }).code + '\nreturn openBusinessLink')
const flush = () => new Promise(resolve => setImmediate(resolve))
const row = { menuId: '9223372036854775807', title: '模拟待办', path: '/task/todo' }

function catalogPage({ cached = null, expired = false, allowed = true, initial = false, openBusinessLink } = {}) {
  const requests = [], saves = [], hooks = {}, pushes = []
  const session = reactive({ token: 'fixture' })
  const state = { cached, expired, revision: 0, allowed, edits: 0 }
  const uni = { navigateTo(options) { pushes.push(options) } }
  const stack = pageStack(uni)
  const deps = {
    computed, reactive, ref, watch, session,
    uni, ...stack, QUICK_NAV_MAX: 15, openBusinessLink: openBusinessLink ?? loadNavigation(uni, stack.canPushPage, stack.pushPage),
    tab: { initial, pagePath: 'pages/life/index', preload: { allowed: () => state.allowed } },
    onShow: fn => { hooks.show = fn }, onHide: fn => { hooks.hide = fn }, onMounted: fn => { hooks.mount = fn },
    restoreSession() {}, takeQuickNavEditorRequest() { state.edits++; return false },
    menuVisuals: { load() {} }, request() {}, bindingNavigationRevision: ref(0),
    readCachedLifeCatalog: () => state.cached, lifeCatalogRevision: () => state.revision,
    lifeCatalogNeedsRefresh: () => state.expired || state.cached === null,
    loadLifeCatalog: (silent = false) => new Promise((resolve, reject) => requests.push({ silent, resolve, reject })),
    cacheLifeCatalog(data, token, revision) {
      saves.push({ data, token, revision })
      state.cached = data
      state.expired = false
    },
  }
  const page = new Function(...Object.keys(deps),
    code + '\nreturn { catalog, catalogLoaded, catalogLoading, catalogError, openEntry, pendingWebLink, folders, add, remove, draft }')(...Object.values(deps))
  hooks.mount()
  return { ...page, ...hooks, requests, saves, state, session, pushes, stack }
}

test('全部页连点只打开一个页面，成功回调后至目录隐藏仍防重，返回立即可再进', () => {
  const expense = { menuId: '1', path: '/finance/expense' }
  const device = { menuId: '2', path: '/my-hub/device' }
  const page = catalogPage({ cached: [expense, device] })
  page.show()
  page.openEntry(expense)
  page.openEntry(expense)
  page.pushes[0].success?.()
  page.pushes[0].complete?.()
  page.openEntry(device)
  page.hide()
  page.stack.enter()
  page.openEntry(expense)
  assert.deepEqual(page.pushes.map(p => p.url), ['/pages/finance/expense'])
  page.stack.back()
  page.show()
  page.openEntry(device)
  assert.deepEqual(page.pushes.map(p => p.url), ['/pages/finance/expense', '/pages/goods/devices'])
})

test('功能组不重复入栈，取消解锁、导航被取代后能重试，旧回调不影响新跳转', () => {
  const page = catalogPage({ cached: [row] })
  const group = { menuId: 'group', children: [row] }
  page.show()
  page.openEntry(group)
  page.openEntry(group)
  assert.equal(page.folders.value.length, 1)
  page.openEntry(row)
  page.pushes[0].fail({ errMsg: 'navigateTo:fail 已取消解锁' })
  page.openEntry(row)
  assert.equal(page.pushes.length, 2)
  page.stack.resetPagePush()
  page.openEntry(row)
  page.pushes[1].fail({ errMsg: 'navigateTo:fail' })
  page.openEntry(row)
  assert.equal(page.pushes.length, 3)
})

test('功能组内确认复制网页链接时保留原菜单，离页或切换账号清除待复制地址', () => {
  const item = { menuId: 'web', path: '/fixture' }
  for (const leave of [page => page.hide(), page => { page.session.token = 'another-fixture' }]) {
    const page = catalogPage({ cached: [item], openBusinessLink: path => 'https://example.com' + path })
    page.show()
    page.openEntry({ menuId: 'group', children: [item] })
    page.openEntry(item)
    assert.equal(page.pendingWebLink.value, 'https://example.com/fixture')
    assert.equal(page.folders.value.length, 1)
    leave(page)
    assert.equal(page.pendingWebLink.value, '')
  }
})

test('预加载展示有效目录和已加载的空目录，不消费快捷导航编辑请求', () => {
  for (const cached of [[], [row]]) {
    const page = catalogPage({ cached })
    assert.equal(page.catalogLoaded.value, true)
    assert.deepEqual(page.catalog.value, cached)
    assert.equal(page.state.edits, 0)
    page.show()
    assert.equal(page.state.edits, 1)
    assert.equal(page.requests.length, 0)
  }
  for (const options of [{ allowed: false }, { initial: true }]) {
    const page = catalogPage(options)
    assert.equal(page.requests.length, 0)
    page.show()
    assert.equal(page.requests[0].silent, false)
  }
})

test('全部页提前点击复用在途请求，后台先完成也只写入一次缓存', async () => {
  for (const early of [true, false]) {
    const page = catalogPage({ cached: [], expired: true })
    assert.equal(page.catalogLoaded.value, true)
    assert.equal(page.requests[0].silent, true)
    if (early) page.show()
    page.requests[0].resolve([row])
    await flush()
    if (!early) page.show()
    assert.equal(page.requests.length, 1)
    assert.equal(page.saves.length, 1)
    assert.deepEqual(page.catalog.value, [row])
    assert.equal(page.catalogLoading.value, false)
    page.session.token = 'fixture-two'
    assert.deepEqual(page.catalog.value, [])
    assert.equal(page.catalogLoaded.value, false)
  }
})

test('后台目录失败保持静默，进入后正常加载，前台失败可见并允许重试', async () => {
  for (const early of [true, false]) {
    const page = catalogPage()
    if (early) page.show()
    page.requests[0].reject(new Error('模拟预取失败'))
    await flush()
    assert.equal(page.catalogError.value, '')
    if (!early) page.show()
    assert.deepEqual(page.requests.map(r => r.silent), [true, false])
    page.requests[1].reject(new Error('模拟目录错误'))
    await flush()
    assert.equal(page.catalogError.value, '模拟目录错误')
    assert.equal(page.catalogLoading.value, false)
    page.hide()
    page.show()
    page.requests[2].resolve([row])
    await flush()
    assert.equal(page.catalogError.value, '')
    assert.deepEqual(page.catalog.value, [row])
  }
})

test('换账号、目录失效、窗口离开或切走后，旧预加载不能回写', async () => {
  for (const invalidate of [
    p => { p.session.token = 'fixture-two' }, p => { p.state.revision++ },
    p => { p.state.allowed = false }, p => { p.show(); p.hide() },
    p => { p.show(); p.state.revision++ },
  ]) {
    const page = catalogPage()
    invalidate(page)
    page.requests[0].resolve([row])
    await flush()
    assert.equal(page.saves.length, 0)
    assert.deepEqual(page.catalog.value, [])
  }
})

test('全部页常用功能按菜单 ID 添加和移除，重复操作不影响相邻功能', () => {
  const page = catalogPage({ cached: [row] })
  page.show()
  const other = { menuId: '2', path: '/finance/income', title: '模拟收入' }
  page.add(row)
  page.add(other)
  page.add(row)
  assert.deepEqual(page.draft.value.map(item => item.menuId), [row.menuId, '2'])
  page.remove(row.menuId)
  page.remove(row.menuId)
  assert.deepEqual(page.draft.value.map(item => item.menuId), ['2'])
})
