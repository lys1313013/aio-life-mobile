import { homeServices } from './support/home-services.mjs'
import { pageStack } from './support/page-push.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { computed, nextTick, reactive, ref, watch } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const read = path => readFileSync('src/' + path, 'utf8')
const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext
const flush = () => new Promise(resolve => setImmediate(resolve))
function gate() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { resolve, reject, promise }
}
function load(file, deps, names) {
  const raw = read(file).replace(/^<script setup[^>]*>/, '').split('</script>')[0]
  const source = preprocess(raw, context, { type: 'js' })
    .replace(/^import [\s\S]*? from ['"][^'"]+['"];?\s*$/gm, '').replace(/^export /gm, '')
  const js = transformSync(source, { loader: 'ts', define: { 'import.meta.env.DEV': 'true' } }).code
  return new Function(...Object.keys(deps), js + '\nreturn { ' + names + ' }')(...Object.values(deps))
}
const priority = load('pages/home/services/home-priority.ts', {}, 'createHomeQueue, initialSectionCount')
const { webLink } = load('services/dashboard-format.ts', {}, 'webLink')
const catalog = load('services/life-catalog.ts', {}, 'nativeDestination, readQuickLinks, QUICK_NAV_MAX')

function imageFixture() {
  const session = reactive({ token: 'fixture' })
  const downloads = []
  const deps = { ref, computed, watch, session, onUnmounted() {} }
  const { useImageSource } = load('services/use-image-source.ts', {
    ...deps, ...load('services/image-path.ts', {}, 'isSharedCoverPath, publicImageUrl'),
    apiUrl: path => 'https://api.example.test/api' + path, unlockNavigationRevision: () => 0,
    downloadPublicImage: async url => { downloads.push(url); return url },
    authFileUrl: async id => { downloads.push(id); return 'mock:' + id },
  }, 'useImageSource')
  return { deps, downloads, session, useImageSource }
}

function homeCovers(overrides = {}) {
  const { deps, downloads, session, useImageSource } = imageFixture()
  function mount(input) {
    const props = reactive({ active: true, ...input })
    return { props, ...load('pages/home/SummaryCover.uvue', {
      ...deps, ...overrides, defineProps: () => props, useImageSource,
    }, 'displaySource, busy, imageLoad') }
  }
  return { mount, session, downloads }
}

test('安卓微信预挂载「我」时不请求头像，返回时保留成功的图片，丢弃失败或过期的图片', async () => {
  const { deps, session, useImageSource, downloads } = imageFixture()
  const hooks = {}
  const avatarUrl = 'https://example.test/avatar.png'
  const firstRead = gate()
  let reads = 0
  session.user = { id: '1', avatarUrl }
  const profile = load('pages/profile/ProfileTab.uvue', {
    ...deps, useImageSource, spacing: JSON.parse(read('styles/spacing.json')), themeTransitionDuration: 0,
    secondaryLock: { visible: false },
    useTabPanel: () => ({ onShow(fn) { hooks.show = fn }, onHide(fn) { hooks.hide = fn }, onUnload() {} }),
    useTabBarScroll: () => ({}), useWeixinThemeReveal: () => ({ finishReveal() {} }),
    useProfileBadges: () => ({}), champagneStar: () => '', restoreSession() {},
    menuVisuals: { load() {} }, usePageRefresh: load => load,
    fetchUser: async (accept = () => true) => {
      const user = ++reads === 1 ? await firstRead.promise : { ...session.user }
      if (accept()) session.user = user
      return user
    },
    request: async path => { assert.equal(path, '/message/unread-count'); return { count: 0 } },
  }, 'avatarSource, avatarLoading, avatarFailed, avatarLoaded, avatarError')
  const source = () => profile.avatarSource.value
  await flush()
  assert.equal(source(), '')
  assert.equal(reads, 0)
  hooks.show()
  await flush()
  assert.equal(reads, 1)
  assert.equal(source(), avatarUrl)
  profile.avatarError()
  session.user = { ...session.user }
  await flush()
  assert.equal(profile.avatarFailed.value, true)
  hooks.hide()
  await flush()
  assert.equal(source(), '')
  hooks.show()
  await flush()
  assert.equal(source(), avatarUrl)
  assert.equal(profile.avatarFailed.value, false)
  profile.avatarLoaded()
  hooks.hide()
  await flush()
  assert.equal(source(), avatarUrl)
  assert.equal(profile.avatarLoading.value, false)
  const changed = 'https://example.test/changed.png'
  session.user.avatarUrl = changed
  await flush()
  assert.equal(source(), '')
  hooks.show()
  await flush()
  assert.equal(source(), changed)
  // 首页预取的资料让用户无需等待首个查询即可进入编辑页。换图返回后，旧查询才完成。
  firstRead.resolve({ id: '1', avatarUrl })
  await flush()
  assert.equal(source(), changed)
  assert.equal(session.user.avatarUrl, changed)
  profile.avatarLoaded()
  hooks.hide()
  session.token = 'other-fixture'
  await flush()
  assert.equal(source(), '')
  assert.deepEqual(downloads, [])
})

test('微信首页进设备再返回时，设备和衣橱保留已显示的缩略图，换图和退出账号时清除', async () => {
  const { mount, session, downloads } = homeCovers()
  const previews = []
  const cover = fileId => mount({
    fileId, shelfPreview: async url => { previews.push(url); return 'preview:' + url },
  })
  const device = cover('device'), garment = cover('garment')
  await flush()
  device.imageLoad()
  garment.imageLoad()
  for (const active of [false, true]) {
    device.props.active = garment.props.active = active
    await flush()
    assert.equal(device.displaySource.value, 'preview:mock:device')
    assert.equal(garment.displaySource.value, 'preview:mock:garment')
    assert.equal(device.busy.value || garment.busy.value, false)
  }
  assert.deepEqual(previews, ['mock:device', 'mock:garment'])
  device.props.active = false
  await flush()
  device.props.fileId = 'replacement'
  await flush()
  assert.equal(device.displaySource.value, '')
  assert.deepEqual(downloads, ['device', 'garment'])
  device.props.active = true
  await flush()
  assert.equal(device.displaySource.value, 'preview:mock:replacement')
  assert.equal(garment.displaySource.value, 'preview:mock:garment')
  // 换回已缓存的附件时，挂载即可拿到地址，不会再触发 source 变化。
  const cached = cover('device')
  await flush()
  assert.equal(cached.displaySource.value, 'preview:mock:device')
  assert.deepEqual(downloads, ['device', 'garment', 'replacement'])
  garment.props.active = false
  await flush()
  session.token = ''
  await flush()
  assert.equal(device.displaySource.value, '')
  assert.equal(garment.displaySource.value, '')
  assert.equal(cached.displaySource.value, '')
})

test('微信首页隐藏时保留视频封面并暂停轮询，返回后只继续查询待生成的封面', async () => {
  const timers = new Set()
  const { mount, downloads, session } = homeCovers({
    setTimeout(fn) { timers.add(fn); return fn },
    clearTimeout(fn) { timers.delete(fn) },
    request: async () => [{ id: '2', coverState: 'READY', coverFileId: 'generated' }],
  })
  const ready = mount({ videoId: '1', fileId: 'original', coverState: 'READY' })
  const pending = mount({ videoId: '2', coverState: 'PENDING' })
  await flush()
  ready.imageLoad()
  assert.equal(timers.size, 1)
  for (const active of [false, true]) {
    ready.props.active = pending.props.active = active
    await flush()
    assert.equal(ready.displaySource.value, 'mock:original')
    assert.equal(ready.busy.value, false)
    assert.equal(timers.size, active ? 1 : 0)
  }
  const [poll] = timers
  await poll()
  await flush()
  pending.imageLoad()
  assert.equal(timers.size, 0)
  ready.props.active = pending.props.active = false
  await flush()
  assert.equal(pending.displaySource.value, 'mock:generated')
  ready.props.fileId = 'replacement'
  await flush()
  assert.equal(ready.displaySource.value, '')
  assert.deepEqual(downloads, ['original', 'generated'])
  session.token = ''
  await flush()
  assert.equal(pending.displaySource.value, '')
})

test('微信首页无会话直接转登录，有会话走原入口', () => {
  for (const token of ['', 'fixture']) {
    const session = {}, urls = []
    let start
    const { hasSession } = load('pages/home/index.uvue', {
      session, restoreSession() { session.token = token }, useTabEntry() {},
      onLoad(fn) { start = fn }, uni: { reLaunch: ({ url }) => urls.push(url) },
    }, 'hasSession')
    start()
    assert.equal(hasSession, !!token)
    assert.deepEqual(urls, token ? [] : ['/pages/login/index'])
  }
})

test('首启从 onLaunch 计时，重入单独计数，重复阶段只记一次且不输出请求内容', () => {
  let now = 100, sent = 2
  const log = []
  const timing = load('services/weixin-home-timing.ts', {
    Date: { now: () => now }, console: { info: (...row) => log.push(row) },
  }, 'markHomeLaunch, beginHomeTiming')
  timing.markHomeLaunch(80, 'pages/home/index')
  const launch = timing.beginHomeTiming(() => sent)
  launch('show')
  now += 10
  launch('show')
  const enter = timing.beginHomeTiming(() => sent)
  now += 5
  sent++
  enter('interactive')
  assert.deepEqual(log, [
    ['[home timing]', 'launch', 'show', 20, 2],
    ['[home timing]', 'show', 'interactive', 5, 1],
  ])
})

test('首批按可用高度取整行，包括多列、半露卡片和概览占满屏幕', () => {
  assert.equal(priority.initialSectionCount(0, 1, [180]), 0)
  assert.equal(priority.initialSectionCount(301, 1, [100, 200, 150]), 3)
  assert.equal(priority.initialSectionCount(300, 2, [180, 300, 210, 210]), 2)
  assert.equal(priority.initialSectionCount(301, 2, [180, 300, 210]), 3)
})

test('首屏优先且最多四路，屏外最多两路，滚动会改变等待顺序，停用后不执行旧任务', async () => {
  const calls = [], settled = [], gates = new Map()
  const visible = new Set(['time', 'links', 'read'])
  const queue = priority.createHomeQueue({
    priority: key => visible.has(key) ? 0 : 1,
    settled: (key, ok) => settled.push([key, ok]), idle() {},
  })
  queue.start()
  function add(key, cost = 1) {
    const pending = gate()
    gates.set(key, pending)
    return queue.enqueue(key, () => { calls.push(key); return pending.promise }, cost)
  }
  const jobs = [add('a'), add('time', 2), add('links'), add('read'), add('b'), add('c'), add('d'), add('e')]
  await flush()
  assert.deepEqual(calls, ['time', 'links', 'read'])
  gates.get('time').resolve(true)
  gates.get('links').reject(Error('模拟失败'))
  gates.get('read').resolve(false)
  await flush()
  assert.deepEqual(calls.slice(3), ['a', 'b'])
  assert.ok(settled.some(([key, ok]) => key === 'links' && !ok))
  visible.add('d')
  queue.kick()
  await flush()
  assert.deepEqual(calls.slice(5), ['d'])
  queue.stop()
  await Promise.all(jobs)
  queue.start()
  gates.get('d').resolve(true)
  await flush()
  assert.equal(settled.length, 3)
  assert.equal(queue.busy(), false)
  assert.equal(calls.includes('c'), false)
})

test('两个慢上游不会堵住时迹，点击能提前读取排队卡片且只读一次', async () => {
  const calls = [], hold = gate()
  const queue = priority.createHomeQueue({ priority: () => 0, settled() {}, idle() {} })
  queue.start()
  const keys = ['overview.github', 'overview.read', 'section.github', 'section.weread', 'section.time']
  const tasks = keys.map(key => queue.enqueue(key, () => { calls.push(key); return hold.promise },
    key === 'section.github' || key === 'section.time' ? 2 : 1))
  await flush()
  assert.deepEqual(calls, ['overview.github', 'overview.read', 'section.time'])
  queue.runNow('section.weread')
  queue.runNow('section.weread')
  await flush()
  assert.equal(calls.at(-1), 'section.weread')
  hold.resolve(true)
  await Promise.all(tasks)
  assert.deepEqual(calls, ['overview.github', 'overview.read', 'section.time', 'section.weread', 'section.github'])
})

test('子卡片排队期间重复激活只读一次，卸载后丢弃待执行的读取', async () => {
  const jobs = []
  let dispose, reads = 0
  const { useHomeActivation } = load('pages/home/services/home-activation.ts', {
    inject: () => (key, run) => { jobs.push(run) }, onBeforeUnmount: cb => { dispose = cb },
  }, 'useHomeActivation')
  const activate = useHomeActivation('section.video', async () => { reads++ }, () => true)
  activate()
  activate()
  assert.equal(await jobs.shift()(), false)
  assert.equal(await jobs.shift()(), true)
  activate()
  dispose()
  assert.equal(await jobs.shift()(), false)
  assert.equal(reads, 1)
})

// 执行微信条件编译后的首页脚本和真实调度器，控制接口、原生布局回执和空闲时机。
function home(keys, { height = 500, cached = false, locked = false } = {}) {
  const hooks = {}, calls = [], marks = [], timers = new Set()
  const pushes = [], checks = []
  let beforePush
  const profile = gate(), visuals = gate(), directory = gate(), access = gate()
  const menus = { menus: [], ids: [] }
  const session = reactive({ token: 'fixture', user: null })
  const items = keys.map((cardKey, sortOrder) => ({ cardKey, sortOrder, group: cardKey.split('.')[0], isEnabled: 1 }))
  const prefs = reactive({ items: cached ? items : [], ready: cached, error: '', loading: false, toggling: {} })
  const overrides = new Map()
  let page, offset = 0, enqueue
  const record = (key, result) => { calls.push(key); return overrides.get(key)?.promise || Promise.resolve(result) }
  const view = {
    addInterceptor(name, hook) { if (name === 'navigateTo') beforePush = hook.invoke },
    navigateTo(options) { if (beforePush(options) !== false) pushes.push(options) },
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: height }),
    createSelectorQuery() {
      let restore = false
      return {
        in() { return this }, select() { return this }, selectAll() { return this },
        boundingClientRect() { return this }, scrollOffset() { restore = true; return this },
        exec(reply) {
          if (restore) return reply([{ scrollTop: offset }])
          const rows = page.renderedSections.value.filter(page.sectionVisible)
          const boxes = rows.map((row, i) => ({
            id: 'home-order-' + row.cardKey, top: 200 * i - offset, bottom: 200 * (i + 1) - offset, height: 200,
          }))
          reply([{ top: 0, height }, { top: -offset, height: rows.length * 200 }, boxes])
        },
      }
    },
  }
  const stack = pageStack(view)
  const deps = {
    ...stack, uni: view, watch, ref, computed, reactive, nextTick, session,
    spacing: JSON.parse(read('styles/spacing.json')), typography: JSON.parse(read('styles/typography.json')),
    getCurrentInstance: () => null, provide: (key, value) => { if (key === 'home-activation') enqueue = value },
    setTimeout(fn) { timers.add(fn); return fn }, clearTimeout(fn) { timers.delete(fn) },
    setInterval() { return 1 }, clearInterval() {}, weixinRequestCount: () => calls.length,
    beginHomeTiming: () => key => marks.push(key),
    ...priority,
  }
  const tab = { initial: true, preload: { start: () => calls.push('preload'), hold() {}, shareDay() {}, sharePrevious() {} } }
  for (const name of ['onShow', 'onHide', 'onReady', 'onResize', 'onUnload']) tab[name] = fn => { hooks[name] = fn }
  const lock = load('services/secondary-lock.ts', deps, 'installUnlockLifecycle, unlockNavigationRevision')
  lock.installUnlockLifecycle(() => true, url => {
    const check = gate()
    checks.push({ url, ...check })
    return check.promise
  })
  const pageDeps = {
    ...deps, ...load('pages/home/services/weixin-home-startup.ts', deps, 'useWeixinHomeStartup'),
    ...load('services/navigation.ts', { ...deps, ...catalog, webLink }, 'openBusinessLink'),
    ...load('pages/home/services/home-layout.ts', deps, 'homeLayout, timeCardRows'),
    ...load('pages/home/services/weread-shelf.ts', deps, 'wereadShelfMetrics'),
    useTabPanel: () => tab, useTabBarScroll: () => ({ tabBarInset: () => 0, onTabScroll() {} }),
    useHomeCardOrder: () => ({ cancel() {}, scrolled() {}, dragging: ref(''), scrollTop: ref(0), ordered: (_, rows) => rows }),
    createHomeRefreshScheduler: () => ({ pause() {}, set() {}, resume() {}, settled() {}, clear() {}, due: () => false }),
    homeSectionRefreshSeconds: { time: 300 }, homeDataRevision: () => 0,
    navigationLayout: () => ({ statusBarHeight: 0, navigationHeight: 0 }), readNavigationCapsule: () => null,
    restoreSession() {}, takeRecordChange: () => false, timeSummary: (_, recent) => ({ recent }),
    todayDate: () => '2026-12-21', shiftDate: (_, delta) => delta < 0 ? '2026-12-20' : '2026-12-22',
    getTime: () => record('time', { categories: [], records: [] }), getDateRecords: () => record('previous', []),
    ...catalog, getQuickLinks: () => record('links', []), getThoughts: () => record('thoughts', []),
    getExercises: () => record('exercise', { days: [] }), getWatched: () => record('watched', []),
    getOverview: () => { calls.push('directory'); return directory.promise }, getCard: type => record(type, { value: '1' }),
    getCommits: () => record('commits', []), getGithubProfile: () => record('githubProfile', ''),
    fetchUser: async accept => { const user = await record('user', profile.promise); if (accept()) session.user = user },
    menuVisuals: { load: () => visuals.promise }, menuVisualState: reactive({ ready: true, cards: {}, bindingRequiredPaths: [] }),
    homeCardPreferences: prefs, bindingNavigationRevision: ref(0), request: () => { throw Error('未声明的请求') },
    homeCards: {
      enabled: key => prefs.items.some(row => row.cardKey === key && row.isEnabled === 1),
      order: key => keys.indexOf(key), async load() { prefs.items = items; prefs.ready = true },
    },
    cachedMenuAccess: () => menus, loadMenuAccess: () => access.promise,
    lockedMenuPaths: () => locked ? ['/workspace'] : [], isMenuUnlocked: () => false,
  }
  page = load('pages/home/HomeTab.uvue', {
    ...pageDeps, ...homeServices(pageDeps, source => preprocess(source, context, { type: 'js' })),
  }, 'renderedSections, sectionVisible, preparingHome, businessActive, states, time, profileReady, profileError, loadHomeProfile, dashboardScrolled, workspaceLocked, overview, errorText, cards, startup, refresh, '
    + 'openLink, pendingWebLink, links, openQuickNavEditor, quickNavSaved, savedQuickLinks, quickNavEditing, quickNavBusy, quickNavDragging')
  return {
    ...page, session, calls, timers, hooks, marks, access, visuals, directory, profile, menus, enqueue, checks, pushes, stack,
    start() { hooks.onShow(); access.resolve(menus); visuals.resolve() },
    delay(key) { const pending = gate(); overrides.set(key, pending); return pending },
    scroll(top) { offset = top; page.dashboardScrolled({ detail: { scrollTop: top } }) },
    idle() { for (const fn of [...timers]) { timers.delete(fn); fn() } },
  }
}

function quickEditor(h, saveLifeQuickLinks) {
  const cleanups = [], listeners = new Set(), events = []
  const deps = {
    ...catalog, ref, computed, watch, getCurrentInstance: () => null, useModalInput: () => ({}),
    defineProps: () => ({ items: h.savedQuickLinks.value, saveSignal: 0 }), withDefaults: props => props,
    onMounted() {}, onUnmounted: fn => cleanups.push(fn), saveLifeQuickLinks,
    uni: { onWindowResize: fn => listeners.add(fn), offWindowResize: fn => listeners.delete(fn) },
    defineEmits: () => (name, value) => {
      events.push(name)
      if (name === 'saved') h.quickNavSaved(value)
      if (name === 'busy') h.quickNavBusy.value = value
      if (name === 'dragging') h.quickNavDragging.value = value
    },
  }
  h.openQuickNavEditor()
  assert.equal(h.quickNavEditing.value, true)
  const editor = load('pages/home/QuickNavEditor.uvue', {
    ...deps, ...load('pages/home/services/use-quick-nav-drag.ts', deps, 'useQuickNavDrag'),
  }, 'add, remove, save, saveError')
  return { ...editor, events, unmount() {
    for (const cleanup of cleanups) cleanup()
    assert.equal(listeners.size, 0)
  } }
}

const quickLink = { menuId: '1', title: '模拟时迹', path: '/time/time-tracker', isEnabled: 1, sortOrder: 0 }
test('微信首页网页入口仅待确认，离开首页后清除待复制地址', async () => {
  const h = home(['section.links'])
  h.start()
  await flush()
  h.openLink('/fixture-web-only')
  assert.equal(h.pendingWebLink.value, 'https://aiolife.top/#/fixture-web-only')
  assert.equal(h.pushes.length, 0)
  h.hooks.onHide()
  assert.equal(h.pendingWebLink.value, '')
  h.openLink('/fixture-web-only')
  assert.equal(h.pendingWebLink.value, '')
})

test('微信首页快捷导航连点只校验和打开一次，返回后可立即再进', async () => {
  const h = home(['section.links'])
  h.delay('links').resolve([
    { ...quickLink, title: '模拟支出', path: '/finance/expense' },
    { ...quickLink, menuId: '2', title: '模拟设备', path: '/my-hub/device', sortOrder: 1 },
  ])
  h.start()
  await flush()
  const [expense, device] = h.links.value
  h.openLink(expense.path)
  h.openLink(expense.path)
  assert.equal(h.checks.length, 1)
  assert.equal(h.pushes.length, 0)
  h.checks[0].resolve()
  await flush()
  h.openLink(expense.path)
  h.pushes[0].success?.()
  h.pushes[0].complete?.()
  h.openLink(device.path)
  h.hooks.onHide()
  h.stack.enter()
  h.openLink(expense.path)
  assert.equal(h.checks.length, 1)
  assert.deepEqual(h.pushes.map(p => p.url), ['/pages/finance/expense'])
  h.stack.back()
  h.hooks.onShow()
  h.openLink(expense.path)
  h.checks[1].resolve()
  await flush()
  assert.deepEqual(h.pushes.map(p => p.url), ['/pages/finance/expense', '/pages/finance/expense'])
})

test('微信首页快捷导航取消解锁或原生跳转失败后可立即重试', async () => {
  const h = home(['section.links'])
  h.delay('links').resolve([{ ...quickLink, title: '模拟设备', path: '/my-hub/device' }])
  h.start()
  await flush()
  const { path } = h.links.value[0]
  h.openLink(path)
  h.checks[0].reject(new Error('已取消解锁'))
  await flush()
  assert.equal(h.pushes.length, 0)
  h.openLink(path)
  h.checks[1].resolve()
  await flush()
  h.pushes[0].fail({ errMsg: 'navigateTo:fail' })
  h.openLink(path)
  h.checks[2].resolve()
  await flush()
  assert.deepEqual(h.pushes.map(p => p.url), ['/pages/goods/devices', '/pages/goods/devices'])
})

for (const items of [[], [quickLink]]) {
  test(`微信快捷导航${items.length ? '移除最后一项' : '原本为空'}，退出编辑后保持空态`, async () => {
    const h = home(['section.links'])
    h.delay('links').resolve(items)
    h.start()
    await flush()
    const writes = []
    const editor = quickEditor(h, async draft => { writes.push([...draft]); return [] })
    if (items.length) editor.remove(quickLink.menuId)
    await Promise.all([editor.save(), editor.save()])
    assert.deepEqual(writes, [[]])
    editor.unmount()
    // 微信切回空态后会复用事件编号，saved 之后的拖动事件可能重新打开编辑器。
    assert.deepEqual(editor.events, ['busy', 'saved'])
    assert.deepEqual(h.savedQuickLinks.value, [])
    assert.equal(h.quickNavEditing.value, false)
    assert.equal(h.quickNavBusy.value, false)
    h.openQuickNavEditor()
    assert.equal(h.quickNavEditing.value, true)
    h.quickNavDragging.value = true
    h.hooks.onHide()
    assert.equal(h.quickNavDragging.value, false)
  })
}

test('微信快捷导航清空失败后保留草稿并允许重试', async () => {
  const h = home(['section.links'])
  h.delay('links').resolve([quickLink])
  h.start()
  await flush()
  let attempts = 0
  const editor = quickEditor(h, async draft => {
    assert.deepEqual(draft, [])
    if (++attempts === 1) throw new Error('模拟保存失败')
    return []
  })
  editor.remove(quickLink.menuId)
  await editor.save()
  assert.equal(editor.saveError.value, '模拟保存失败')
  assert.equal(h.quickNavEditing.value, true)
  assert.equal(h.quickNavBusy.value, false)
  assert.deepEqual(h.savedQuickLinks.value, [quickLink])
  await editor.save()
  editor.unmount()
  assert.equal(h.quickNavEditing.value, false)
  assert.deepEqual(h.savedQuickLinks.value, [])
  h.hooks.onHide()
})

test('锁检查后并行获取目录，菜单就绪才取业务，慢资料不阻塞时迹或快捷导航', async () => {
  const h = home(['overview.read', 'section.time', 'section.links', 'section.income', 'section.watched'])
  const today = h.delay('time'), links = h.delay('links'), read = h.delay('READ')
  h.hooks.onShow()
  await flush()
  assert.deepEqual(h.calls, ['user'])
  h.access.resolve(h.menus)
  await flush()
  assert.deepEqual(h.calls, ['user', 'directory'])
  assert.ok(h.renderedSections.value.length > 0 && h.marks.includes('shell'))
  h.directory.resolve([{ type: 'READ' }])
  h.visuals.resolve()
  await flush()
  assert.equal(h.errorText.value, '')
  assert.equal(h.businessActive.value, true)
  assert.equal(h.profileReady.value, false)
  assert.ok(h.calls.includes('time') && h.calls.includes('links') && h.calls.includes('READ'))
  assert.ok(!h.calls.includes('preload') && !h.calls.includes('previous') && !h.calls.includes('watched'))
  today.resolve({ categories: [], records: [] })
  await flush()
  assert.ok(h.marks.includes('interactive'))
  assert.equal(h.calls.filter(key => key === 'preload').length, 1)
  assert.ok(h.calls.includes('previous'))
  h.hooks.onHide()
  links.resolve([])
  read.resolve({ value: 'late' })
  h.profile.resolve({ id: 'fixture' })
  await flush()
  assert.equal(h.states.links.loaded, false)
  assert.equal(h.session.user, null)
  assert.equal(h.timers.size, 0)
})

test('首页被锁时不取目录、不启动业务或预载，账号变化撤销队列', async () => {
  const h = home(['overview.github', 'section.time', 'section.watched'], { cached: true, locked: true })
  h.start()
  await flush()
  assert.equal(h.workspaceLocked.value, true)
  assert.deepEqual(h.calls, ['user'])
  h.session.token = 'fixture-two'
  h.profile.resolve({ id: 'old' })
  await flush()
  assert.equal(h.session.user, null)
  assert.equal(h.renderedSections.value.length, 0)
})

test('按配置顺序分批挂载，空卡让出位置，滚动补下一屏，隐藏期间不再追加', async () => {
  const h = home(['section.watched', 'section.memo', 'section.video', 'section.device', 'section.income',
    'section.expense', 'section.thoughts', 'section.time'], { height: 320 })
  h.start()
  await flush()
  assert.equal(h.calls.includes('directory'), false)
  assert.equal(h.states.watched.loaded, true)
  assert.equal(h.renderedSections.value[0].cardKey, 'section.watched')
  assert.ok(h.renderedSections.value.length >= 3 && h.renderedSections.value.length < 7)
  assert.equal(h.calls.includes('time'), false)
  h.scroll(460)
  await flush()
  assert.ok(h.renderedSections.value.length >= 7)
  assert.equal(h.calls.filter(key => key === 'thoughts').length, 1)
  h.hooks.onHide()
  assert.equal(h.timers.size, 0)
})

test('离开再返回仅补未完成的卡片，旧时迹响应不会覆盖新内容', async () => {
  const h = home(['section.links', 'section.time'])
  const old = h.delay('time')
  h.start()
  h.profile.resolve({ id: 'fixture' })
  await flush()
  assert.deepEqual(h.calls.filter(key => ['time', 'links'].includes(key)), ['links', 'time'])
  h.hooks.onHide()
  const fresh = h.delay('time')
  h.hooks.onShow()
  await flush()
  assert.deepEqual(h.calls.filter(key => ['user', 'time', 'links'].includes(key)), ['user', 'links', 'time', 'time'])
  fresh.resolve({ categories: [], records: [{ id: 'fresh' }] })
  await flush()
  old.resolve({ categories: [], records: [{ id: 'old' }] })
  await flush()
  assert.deepEqual(h.time.value.recent, [{ id: 'fresh' }])
  assert.equal(h.states.time.loading, false)
  h.hooks.onHide()
})

test('概览提前失败、资料失败均可局部处理，资料重试不重发时迹', async () => {
  const h = home(['overview.github', 'section.time', 'section.finance'])
  h.hooks.onShow()
  h.access.resolve(h.menus)
  await flush()
  h.directory.reject(Error('目录失败'))
  h.profile.reject(Error('资料失败'))
  await flush()
  h.visuals.resolve()
  await flush()
  assert.equal(h.errorText.value, '')
  assert.equal(h.overview.error, '目录失败')
  assert.equal(h.profileError.value, '资料失败')
  assert.equal(h.states.time.loaded, true)
  assert.equal(h.profileReady.value, false)
  const retry = h.delay('user')
  const operation = h.loadHomeProfile()
  assert.equal(h.loadHomeProfile(), operation)
  retry.resolve({ id: 'fixture' })
  await operation
  assert.equal(h.profileReady.value, true)
  assert.equal(h.profileError.value, '')
  assert.equal(h.calls.filter(key => key === 'time').length, 1)
  h.hooks.onHide()
})

test('初载中下拉刷新不会漏掉已排队的概览，迟到响应不覆盖刷新结果', async () => {
  const types = ['GITHUB', 'READ', 'SHANBAY', 'DUOLINGO']
  const h = home(types.map(type => 'overview.' + type.toLowerCase()))
  const old = h.delay('GITHUB'), slow = h.delay('READ')
  h.start()
  h.profile.resolve({ id: 'fixture' })
  h.directory.resolve(types.map(type => ({ type })))
  await flush()
  assert.deepEqual(h.calls.filter(key => types.includes(key)), types.slice(0, 2))
  const github = h.delay('GITHUB'), read = h.delay('READ')
  const refreshing = h.refresh()
  await flush()
  github.resolve({ value: 'fresh' })
  read.resolve({ value: 'fresh' })
  await refreshing
  old.resolve({ value: 'old' })
  slow.resolve({ value: 'old' })
  await flush()
  assert.deepEqual(h.calls.filter(key => types.includes(key)), [...types.slice(0, 2), ...types])
  assert.deepEqual(h.cards.value.map(card => card.value), ['fresh', 'fresh', '1', '1'])
  assert.ok(h.cards.value.every(card => !card.loading))
  h.hooks.onHide()
})

test('无概览时权限到达前保留加载提示，重复点击首页不清空待加载卡片', async () => {
  const h = home(['section.time', 'section.links', 'section.thoughts'], { height: 950 })
  const time = h.delay('time'), links = h.delay('links'), thoughts = h.delay('thoughts')
  h.hooks.onShow()
  await flush()
  assert.ok(h.preparingHome.value)
  assert.deepEqual(h.calls, ['user'])
  h.access.resolve(h.menus)
  h.visuals.resolve()
  await flush()
  assert.equal(h.preparingHome.value, false)
  const child = h.enqueue('section.memo', async () => { h.calls.push('memo'); return true })
  await flush()
  assert.equal(h.calls.includes('memo'), false)
  h.hooks.onShow()
  links.resolve([])
  await child
  assert.equal(h.calls.filter(key => key === 'memo').length, 1)
  assert.equal(h.calls.filter(key => key === 'time').length, 1)
  h.hooks.onHide()
  time.resolve({ categories: [], records: [] })
  thoughts.resolve([])
  await flush()
})

test('无可用首卡也能继续逐行挂载，失败不记为首张可用数据', async () => {
  const keys = ['section.time', 'section.memo', 'section.video', 'section.device', 'section.wardrobe', 'section.thoughts']
  const h = home(keys, { height: 180 })
  const time = h.delay('time')
  h.start()
  await flush()
  assert.equal(h.calls.includes('preload'), false)
  time.reject(Error('时迹加载失败'))
  await flush()
  assert.equal(h.states.time.error, '时迹加载失败')
  assert.equal(h.marks.includes('firstData'), false)
  assert.equal(h.calls.includes('preload'), true)
  assert.equal(h.calls.includes('thoughts'), false)
  while (h.renderedSections.value.length < keys.length) {
    const before = h.renderedSections.value.length
    h.idle()
    await flush()
    assert.equal(h.renderedSections.value.length, before + 1)
  }
  assert.equal(h.calls.filter(key => key === 'thoughts').length, 1)
  assert.equal(h.timers.size, 0)
  h.hooks.onHide()
})

test('快捷导航连点添加不产生重复菜单，重复移除不误删下一项', async () => {
  const h = home(['section.links'])
  h.delay('links').resolve([quickLink])
  h.start()
  await flush()
  const writes = []
  const editor = quickEditor(h, async draft => { writes.push(draft.map(item => item.menuId)); return draft })
  const added = { ...quickLink, menuId: '2', path: '/finance/expense', title: '模拟支出' }
  editor.add(added)
  editor.add(added)
  editor.remove(quickLink.menuId)
  editor.remove(quickLink.menuId)
  await Promise.all([editor.save(), editor.save()])
  assert.deepEqual(writes, [['2']])
  editor.unmount()
})
