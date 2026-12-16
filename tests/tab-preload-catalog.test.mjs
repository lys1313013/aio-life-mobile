import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { computed, reactive, ref, watch } from 'vue'

// 执行全部页真实的挂载、显示和目录加载逻辑。测试仅替换接口与持久化边界。
const source = readFileSync('src/pages/life/LifeTab.uvue', 'utf8')
const code = transformSync(source.slice(source.indexOf('const catalog ='), source.indexOf('function openEntry(')), { loader: 'ts' }).code
const flush = () => new Promise(resolve => setImmediate(resolve))
const row = { menuId: '9223372036854775807', title: '模拟待办', path: '/task/todo' }

function catalogPage({ cached = null, expired = false, allowed = true, initial = false } = {}) {
  const requests = [], saves = [], hooks = {}
  const session = reactive({ token: 'fixture' })
  const state = { cached, expired, revision: 0, allowed, edits: 0 }
  const deps = {
    computed, reactive, ref, watch, session,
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
    code + '\nreturn { catalog, catalogLoaded, catalogLoading, catalogError }')(...Object.values(deps))
  hooks.mount()
  return { ...page, ...hooks, requests, saves, state, session }
}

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
