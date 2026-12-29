import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { reactive, ref, watch } from 'vue'
import { pageStack } from './support/page-push.mjs'

const read = file => readFileSync('src/' + file, 'utf8')
const flush = () => new Promise(resolve => setImmediate(resolve))

function load(source, deps, names) {
  const body = source.replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const { code } = transformSync(body, { loader: 'ts' })
  return new Function(...Object.keys(deps), code + '\nreturn { ' + names + ' }')(...Object.values(deps))
}

function fixture() {
  const pushes = [], notices = []
  const session = reactive({ token: 'fixture' })
  const interceptors = {}
  const uni = {
    addInterceptor(name, hook) { interceptors[name] = hook.invoke },
    navigateTo(options) {
      if (interceptors.navigateTo?.(options) !== false) pushes.push(options)
    },
    showToast({ title }) { notices.push(title) },
  }
  const stack = pageStack(uni)
  const deps = { ...stack, uni, session, watch, reactive, ref, configurePageMotion() {} }
  const editor = load(read('services/record-editor-navigation.ts'), deps, 'openRecordEditor, takeRecordEditorSource')
  return { ...deps, ...editor, pushes, notices, interceptors }
}

test('业务入口统一经过防重复跳转，只有路由放行时可恢复原生调用', () => {
  const bypasses = []
  for (const file of readdirSync('src', { recursive: true })) {
    if (!/\.(?:uvue|ts|vue|uts|js)$/.test(file) || file === 'services/page-push.ts') continue
    let code = read(file)
    if (file === 'services/secondary-lock.ts') code = code.replace("case 'navigateTo': return uni.navigateTo(options)", '')
    if (/\b(?:uni|wx)\s*\.\s*navigateTo\s*\(|<navigator\b/.test(code)) bypasses.push(file)
  }
  assert.deepEqual(bypasses, [])
})

for (const [file, name, arg, target] of [
  ['profile/ProfileTab', 'openPage', 'bindings', '/pages/profile-settings/bindings'],
  ['finance/index', 'navigate', 'income', '/pages/finance/income'],
  ['messages/index', 'openWeekly', '9223372036854775807', '/pages/messages/weekly-analysis?id=9223372036854775807'],
]) {
  test(file + ' 连点、回执早于入栈、挂载后迟到的点击和手势返回', () => {
    const h = fixture()
    const script = read('pages/' + file + '.uvue')
    const start = script.indexOf('function ' + name + '(')
    const handler = load(script.slice(start, script.indexOf('\n}', start) + 2), { ...h, visible: ref(true) }, name)[name]
    handler(arg)
    handler(arg)
    h.pushes[0].success()
    handler(arg)
    h.enter()
    handler(arg)
    assert.deepEqual(h.pushes.map(row => row.url), [target])
    h.back()
    handler(arg)
    assert.deepEqual(h.pushes.map(row => row.url), [target, target])
  })
}

test('连点不同记录只交接首条快照及回调，进入编辑页后可以继续管理标签', () => {
  const h = fixture(), saved = []
  const route = '/pages/finance/expense-edit'
  for (const id of ['1', '2']) {
    h.openRecordEditor(route, { id, record: { id }, saved: () => saved.push(id) })
  }
  assert.equal(h.pushes.length, 1)
  h.enter()
  const source = h.takeRecordEditorSource(route, '1')
  assert.deepEqual(source.record, { id: '1' })
  source.saved({})
  assert.deepEqual(saved, ['1'])
  h.openRecordEditor('/pages/finance/expense-tags', { record: { ids: ['3'] } })
  h.pushes[0].success()
  h.openRecordEditor('/pages/finance/expense-tags')
  assert.equal(h.pushes.length, 2)
  assert.deepEqual(h.takeRecordEditorSource('/pages/finance/expense-tags', '').record, { ids: ['3'] })
})

test('人物详情可以立即进入同路由不同参数，跳转失败和同步异常均可重试', () => {
  const h = fixture()
  const push = id => h.pushPage({ url: '/pages/relationship/person?id=' + id })
  push('1')
  h.enter()
  push('2')
  h.pushes[1].fail({ errMsg: 'navigateTo:fail' })
  const native = h.uni.navigateTo
  h.uni.navigateTo = () => { throw new Error('模拟同步失败') }
  push('2')
  h.uni.navigateTo = native
  push('2')
  assert.deepEqual(h.pushes.map(p => p.url), ['1', '2', '2'].map(id => '/pages/relationship/person?id=' + id))
})

test('微信进入关系图谱超时可重试，已入栈、已取消或自行处理的跳转不重复提示', () => {
  const h = fixture()
  const url = '/pages/relationship/index'
  const timeout = { errMsg: 'navigateTo:fail timeout' }
  h.pushPage({ url })
  h.pushes[0].fail(timeout)
  assert.deepEqual(h.notices, ['页面打开超时，请重试'])
  assert.equal(h.pushPage({ url }), true)
  h.enter()
  h.pushes[1].fail(timeout)
  h.back()
  h.pushPage({ url })
  h.pushes[2].fail({ errMsg: 'navigateTo:fail 已取消解锁' })
  let handled
  h.pushPage({ url, fail: error => { handled = error } })
  h.pushes[3].fail(timeout)
  assert.equal(handled, timeout)
  assert.equal(h.notices.length, 1)
})

test('权限检查被其他导航取代后忽略旧响应，绑定引导也只跳一次', async () => {
  const h = fixture()
  const binding = '/pages/profile-settings/bindings'
  const lock = load(read('services/secondary-lock.ts'), { ...h, ACCOUNT_BINDINGS_PAGE: binding }, 'installUnlockLifecycle')
  const checks = []
  const { isBusinessDestination } = load(read('services/life-catalog.ts'), {}, 'isBusinessDestination')
  lock.installUnlockLifecycle(isBusinessDestination, () => new Promise((resolve, reject) => checks.push({ resolve, reject })))
  const open = () => h.pushPage({ url: '/pages/coding/github' })
  open()
  open()
  assert.equal(checks.length, 1)
  h.interceptors.switchTab({ url: '/pages/home/index' })
  open()
  checks[0].resolve()
  await flush()
  assert.equal(h.pushes.length, 0)
  checks[1].reject(Object.assign(new Error('模拟未绑定'), { name: 'BindingRequiredError' }))
  await flush()
  open()
  assert.equal(checks.length, 2)
  assert.deepEqual(h.pushes.map(p => p.url), [binding])
})

test('切换账号取消旧权限检查，旧账号的回执不能放行或占用新账号的页面', async () => {
  const h = fixture()
  const lock = load(read('services/secondary-lock.ts'), h, 'installUnlockLifecycle')
  const checks = []
  lock.installUnlockLifecycle(() => true, () => new Promise(resolve => checks.push(resolve)))
  const url = '/pages/goods/devices'
  h.pushPage({ url })
  h.session.token = 'fixture-two'
  h.pushPage({ url })
  assert.equal(checks.length, 2)
  checks[0]()
  await flush()
  assert.equal(h.pushes.length, 0)
  checks[1]()
  await flush()
  assert.deepEqual(h.pushes.map(p => p.url), [url])
})
