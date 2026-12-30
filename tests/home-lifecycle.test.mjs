import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { gate, homeServices } from './support/home-services.mjs'

function lifecycle() {
  const hooks = {},
    callbacks = {},
    timers = new Set(),
    events = [],
    loads = []
  const session = { token: 'alpha' }
  const document = {
    visibilityState: 'visible',
    addEventListener(name, fn) {
      callbacks[name] = fn
    },
    removeEventListener(name) {
      delete callbacks[name]
    },
  }
  const tab = {
    initial: true,
    onShow(run) {
      hooks.show = run
    },
    onHide(run) {
      hooks.hide = run
    },
    onUnload(run) {
      hooks.unload = run
    },
  }
  const module = homeServices({
    session,
    document,
    onMounted: run => run(),
    onBeforeUnmount: run => {
      hooks.destroy = run
    },
    setInterval(run, ms) {
      assert.equal(ms, 60000)
      timers.add(run)
      return run
    },
    clearInterval(run) {
      timers.delete(run)
    },
    createHomeRefreshScheduler: () => ({
      resume() {
        events.push('resume')
      },
      pause() {
        events.push('pause')
      },
      clear() {
        events.push('clear')
      },
    }),
  })
  const page = module.useHomeLifecycle(tab, {
    enter() {
      page.startClock()
    },
    tick() {
      events.push('tick')
    },
    suspend(close) {
      events.push(close ? 'close' : 'retain')
    },
    rememberScroll() {},
    restoreScroll: async () => {},
    unload() {},
    loaded() {
      events.push('loaded')
    },
    load() {
      const read = gate()
      loads.push(read)
      return read.promise
    },
  })
  return {
    page,
    hooks,
    session,
    events,
    timers,
    loads,
    callbacks,
    visible(value) {
      document.visibilityState = value ? 'visible' : 'hidden'
      callbacks.visibilitychange()
    },
  }
}

test('重复显示只建立一个分钟时钟，H5 后台保留编辑，切走标签不因浏览器恢复重启', () => {
  const h = lifecycle()
  h.hooks.show()
  h.hooks.show()
  assert.equal(h.timers.size, 1)
  assert.deepEqual(h.events, ['tick'])
  h.visible(false)
  assert.equal(h.timers.size, 0)
  assert.equal(h.events.at(-1), 'retain')
  h.visible(true)
  assert.equal(h.timers.size, 1)
  h.hooks.hide()
  assert.equal(h.events.at(-1), 'close')
  h.visible(false)
  h.visible(true)
  assert.equal(h.timers.size, 0)
  h.hooks.unload()
  h.hooks.destroy()
  h.hooks.show()
  assert.equal(h.timers.size, 0)
  assert.equal(h.callbacks.visibilitychange, undefined)
})

test('整页刷新合并，离页后的旧加载不清除新状态，切换账号废弃旧回调', async () => {
  const h = lifecycle()
  h.hooks.show()
  const old = h.page.refresh()
  assert.equal(h.page.refresh(), old)
  assert.equal(h.loads.length, 1)
  const current = h.page.capture()
  h.hooks.hide()
  h.hooks.show()
  const fresh = h.page.refresh()
  h.loads[0].resolve()
  await old
  assert.equal(h.page.loading.value, true)
  assert.equal(h.page.pending, true)
  assert.equal(current(), false)
  assert.equal(h.events.includes('resume'), false)
  h.loads[1].resolve()
  await fresh
  assert.equal(h.page.loading.value, false)
  assert.deepEqual(h.events.slice(-2), ['loaded', 'resume'])
  const beforeSwitch = h.page.capture()
  h.session.token = 'other'
  h.page.reset()
  assert.equal(beforeSwitch(), false)
  assert.equal(h.timers.size, 0)
})

test('下拉等待期间切走页面，不发额外请求也不结束新下拉', async () => {
  const h = lifecycle()
  h.hooks.show()
  const first = h.page.refresh()
  const old = h.page.pullRefresh()
  await flush()
  h.hooks.hide()
  h.hooks.show()
  const next = h.page.pullRefresh()
  await flush()
  h.loads[0].resolve()
  await Promise.all([old, first])
  assert.equal(h.loads.length, 2)
  assert.equal(h.page.refreshing.value, true)
  h.loads[1].resolve()
  await next
  assert.equal(h.page.refreshing.value, false)
})

test('合并读书卡第二步失败时只还原同一账号的阅读统计，失败可重试', async () => {
  const calls = [],
    session = { token: 'one' }
  const key = 'section.weread',
    stats = 'section.weread-stats'
  let reject = true
  const actions = homeServices({
    session,
    homeCardPreferences: { toggling: {}, items: [{ cardKey: key, title: '最近阅读', isEnabled: 1 }] },
    homeCards: {
      async toggle(card, enabled, options) {
        calls.push([card, enabled])
        assert.equal(options.optimistic, false)
        return card !== key || !reject
      },
    },
  }).useHomeCardRemoval(
    () => true,
    () => true,
  )
  actions.openCardActions(key)
  await actions.hideCard()
  assert.deepEqual(calls, [
    [stats, false],
    [key, false],
    [stats, true],
  ])
  assert.match(actions.hideError.value, /移除失败/)
  reject = false
  await actions.hideCard()
  assert.equal(actions.cardToHide.value, null)
})

test('移除合并读书卡期间切换账号，不向新账号继续提交或补偿', async () => {
  const key = 'section.weread',
    stats = 'section.weread-stats'
  for (const holdAt of [stats, key]) {
    const hold = gate(),
      calls = [],
      session = { token: 'first' }
    const actions = homeServices({
      session,
      homeCardPreferences: { toggling: {}, items: [{ cardKey: key, title: '最近阅读', isEnabled: 1 }] },
      homeCards: {
        async toggle(card, enabled) {
          calls.push([card, enabled])
          return card === holdAt ? hold.promise : true
        },
      },
    }).useHomeCardRemoval(
      () => true,
      () => true,
    )
    actions.openCardActions(key)
    const pending = actions.hideCard()
    await flush()
    actions.cardToHide.value = null
    session.token = 'second'
    actions.openCardActions(key)
    hold.resolve(holdAt === stats)
    await pending
    assert.deepEqual(
      calls,
      holdAt === stats
        ? [[stats, false]]
        : [
            [stats, false],
            [key, false],
          ],
    )
    assert.equal(actions.cardToHide.value.key, key)
    assert.equal(actions.hideError.value, '')
  }
})

test('概览新旧请求乱序完成和锁过期均不回写旧内容', async () => {
  const reads = [],
    events = []
  let locked = false
  const module = homeServices({
    homeDataRevision: () => 0,
    homeCards: { enabled: () => true, order: () => 0 },
    getOverview: async () => [{ type: 'GITHUB', title: 'GitHub' }],
    getCard: async () => {
      const read = gate()
      reads.push(read)
      return read.promise
    },
  })
  const page = module.useHomeOverview({
    scheduler: { set() {}, settled: key => events.push(key), due: () => false },
    startup: () => null,
    authorize: async () => {},
    capture: () => () => true,
    blocked: () => (locked ? 'github' : ''),
    readCommits: async () => {},
    clearProfile() {
      events.push('locked')
    },
    paused: () => false,
    error: reason => reason.message,
  })
  const first = page.loadOverview()
  await flush()
  const card = page.cards.value[0]
  const fresh = page.loadCard(card, true)
  await flush()
  reads[0].resolve({ value: 'old' })
  await first
  assert.equal(card.loading, true)
  assert.equal(card.value, undefined)
  reads[1].resolve({ value: 'new', refreshInterval: 300 })
  await fresh
  assert.equal(card.value, 'new')
  const last = page.loadCard(card)
  await flush()
  locked = true
  reads[2].resolve({ value: 'stale' })
  await last
  assert.equal(card.value, '')
  assert.equal(card.locked, true)
  assert.deepEqual(events, ['overview.GITHUB', 'locked'])
})

test('概览卡隐藏后丢弃迟到的成功结果和失败提示，重新启用后可正常加载', async () => {
  let enabled = true
  const reads = []
  const page = homeServices({
    homeDataRevision: () => 0,
    homeCards: { enabled: () => enabled, order: () => 0 },
    getOverview: async () => [{ type: 'GITHUB', title: 'GitHub' }],
    getCard() {
      const request = gate()
      reads.push(request)
      return request.promise
    },
  }).useHomeOverview({
    scheduler: { set() {}, settled() {} },
    startup: () => null,
    authorize: async () => {},
    capture: () => () => true,
    blocked: () => '',
    readCommits: async () => {},
    error: reason => reason.message,
  })
  const initial = page.loadOverview()
  await flush()
  const card = page.cards.value[0]
  enabled = false
  reads[0].resolve({ value: '过期内容' })
  await initial
  assert.equal(card.value, undefined)
  enabled = true
  const stale = page.loadCard(card)
  await flush()
  enabled = false
  reads[1].reject(Error('过期失败提示'))
  await stale
  assert.equal(card.error, '')
  assert.equal(card.loading, false)
  enabled = true
  const latest = page.loadCard(card)
  await flush()
  reads[2].resolve({ value: '当前结果' })
  await latest
  assert.equal(card.value, '当前结果')
})
