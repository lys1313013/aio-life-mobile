import { build } from 'esbuild'
import assert from 'node:assert/strict'
import test from 'node:test'

const bundle = await build({ entryPoints: ['src/pages/home/services/business-cards.ts'], bundle: true, format: 'esm', write: false })
const { businessCards, cardState, loadBusinessCard, failBusinessAccess, cardRows, sortMemberships, cardCaption } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const read = businessCards.find(card => card.key === 'read')
const goal = businessCards.find(card => card.key === 'goal')
const row = id => ({ id: String(id), status: 'in_progress' })
const page = (items, total = 60) => ({ items, total })
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }

test('首页分页数字总数保留长ID，拒绝字符串与无效计数', () => {
  const item = row('9223372036854775807')
  assert.deepEqual(cardRows(read, page([item], 1)), [item])
  assert.deepEqual(cardRows(read, page([], 0)), [])
  assert.throws(() => cardRows(read, page([item], '1')), /卡片读取失败，请重试/)
  assert.deepEqual(cardRows(read, page([item], null)), [item])
  for (const total of [undefined, '', ' ', true, -1, 1.5, NaN, Infinity, 9007199254740992, '9007199254740992']) {
    assert.throws(() => cardRows(read, { items: [], total }), /卡片读取失败，请重试/)
  }
})

test('真实 PageResp items 契约和旧后端固定/状态筛选失败时拒绝展示', () => {
  assert.deepEqual(cardRows(read, page([row(1)])), [row(1)])
  assert.throws(() => cardRows(read, { records: [row(1)], total: 1 }), /卡片读取失败，请重试/)
  assert.throws(() => cardRows(goal, [{ id: '1' }]), /卡片读取失败，请重试/)
  assert.throws(() => cardRows(goal, [{ id: '1', isPinned: 0 }]), /卡片读取失败，请重试/)
  assert.throws(() => cardRows(read, page([{ id: '1', status: 'on_hold' }])), /卡片读取失败，请重试/)
  assert.deepEqual(cardRows(goal, [{ id: '1', isPinned: 1 }]), [{ id: '1', isPinned: 1 }])
})

test('分页去重、请求去重、失败保留旧列表和页码并重试同页', async () => {
  const state = cardState(), pending = deferred(), paths = []
  await loadBusinessCard(read, state, async () => page([row(1), row(1), row(2)]))
  assert.deepEqual(state.rows.map(item => item.id), ['1', '2'])
  const running = loadBusinessCard(read, state, path => { paths.push(path); return pending.promise }, true)
  await loadBusinessCard(read, state, async () => { throw Error('重复调用') }, true)
  pending.resolve(page([row(2), row(3), row(3)])); await running
  assert.deepEqual(state.rows.map(item => item.id), ['1', '2', '3'])
  assert.equal(paths.length, 1)
  await loadBusinessCard(read, state, async path => { paths.push(path); throw Error('连接失败') }, true)
  assert.equal(state.page, 2); assert.equal(state.moreError, '连接失败')
  assert.deepEqual(state.rows.map(item => item.id), ['1', '2', '3'])
  await loadBusinessCard(read, state, async path => { paths.push(path); return page([row(4)], 61) }, true)
  assert.equal(paths.at(-1), paths.at(-2)); assert.match(paths.at(-1), /page=3/)
  assert.equal(state.page, 3); assert.equal(state.moreError, '')
})

test('刷新使旧分页响应失效，旧 finally 不清除新请求 loading', async () => {
  const state = cardState(), stale = deferred(), fresh = deferred()
  await loadBusinessCard(read, state, async () => page([row(1)]))
  const older = loadBusinessCard(read, state, () => stale.promise, true)
  const newer = loadBusinessCard(read, state, () => fresh.promise)
  stale.resolve(page([row(2)])); await older
  assert.equal(state.loading, true); assert.deepEqual(state.rows.map(item => item.id), ['1'])
  fresh.resolve(page([row(8)], 1)); await newer
  assert.deepEqual(state.rows.map(item => item.id), ['8']); assert.equal(state.page, 1)
})

test('末页、空页、整页重复均停止继续分页', async () => {
  for (const data of [page([row(2)], 2), page([], 100), page([row(1)], 100)]) {
    const state = cardState()
    await loadBusinessCard(read, state, async () => page([row(1)], 100))
    await loadBusinessCard(read, state, async () => data, true)
    assert.equal(state.more, false)
    await loadBusinessCard(read, state, async () => { assert.fail('终止后不得再请求') }, true)
  }
})

test('二级锁响应清除已有数据，过期响应无法回填', async () => {
  const state = cardState(), stale = deferred()
  await loadBusinessCard(read, state, async () => page([row(1)]))
  const pending = loadBusinessCard(read, state, () => stale.promise, true)
  await loadBusinessCard(read, state, async () => { const error = Error('已锁定'); error.name = 'SecondaryLockRequiredError'; throw error })
  stale.resolve(page([row(2)])); await pending
  assert.deepEqual(state.rows, []); assert.equal(state.locked, true); assert.equal(state.more, false)
})

test('离页/会话失效版本变化后旧请求不再写回', async () => {
  const state = cardState(), pending = deferred()
  const running = loadBusinessCard(read, state, () => pending.promise)
  Object.assign(state, cardState(), { version: state.version + 1 })
  pending.resolve(page([row(1)])); await running
  assert.deepEqual(state.rows, []); assert.equal(state.loaded, false)
})

test('首页保留固定的终生订阅，排在有到期日的订阅之后', () => {
  const lifetime = { id: '9', billingCycle: 'lifetime', isPinned: 1, expiryDate: null }
  const timed = { id: '7', isPinned: 1, expiryDate: '2030-10-01' }
  assert.deepEqual(sortMemberships([lifetime, timed]), [timed, lifetime])
  assert.equal(cardCaption({ key: 'member' }, lifetime), '终生有效')
})

test('首页保留已固定的过期订阅，过滤未固定和缺失到期日，按到期日与完整 ID 排序', () => {
  const rows = [
    { id: '9', expiryDate: '2026-09-01', status: 'expired' }, { id: '8', expiryDate: '2026-10-03', status: 'active' },
    { id: '7', expiryDate: null }, { id: '4', expiryDate: '2026-10-04', status: 'expiring' },
    { id: '6', expiryDate: '2026-10-05' }, { id: '5', expiryDate: '2026-10-05' },
    { id: '9007199254740992', expiryDate: '2026-10-05' }, { id: '9007199254740993', expiryDate: '2026-10-05' },
    { id: '3', expiryDate: '2026-10-06', status: 'expired' },
    { id: '2', expiryDate: '2026-10-04', status: 'active' },
  ].map(row => ({ ...row, isPinned: row.id === '2' ? 0 : 1 }))
  const original = structuredClone(rows)
  const result = sortMemberships(rows)
  assert.deepEqual(result.map(item => item.id), ['9', '8', '4', '9007199254740993', '9007199254740992', '6', '5', '3'])
  assert.deepEqual(sortMemberships([{ ...rows[0], isPinned: 0 }, rows[9]]), [])
  assert.deepEqual(rows, original)
})

test('菜单依赖请求失败保留列表和页码，明确二级锁才清除内容', () => {
  const state = { ...cardState(), rows: [row(1)], page: 3, more: true, loaded: true, loading: true }
  failBusinessAccess(state, Error('网络失败'))
  assert.deepEqual(state.rows, [row(1)]); assert.equal(state.page, 3); assert.equal(state.more, true)
  assert.equal(state.loaded, true); assert.equal(state.loading, false); assert.equal(state.error, '网络失败')
  const lock = Error('需要解锁'); lock.name = 'SecondaryLockRequiredError'
  failBusinessAccess(state, lock)
  assert.deepEqual(state.rows, []); assert.equal(state.locked, true); assert.equal(state.more, false)
})

test('观影保留服务端的在看、想看和已看顺序，搁置不进入首页', async () => {
  const movie = businessCards.find(card => card.key === 'movie')
  const items = ['in_progress', 'not_started', 'completed'].map((status, i) => ({ ...row(i + 1), status }))
  const state = cardState()
  let query
  await loadBusinessCard(movie, state, async path => {
    query = new URLSearchParams(path.split('?')[1])
    return page(items, items.length)
  })
  assert.deepEqual(query.getAll('statuses'), items.map(item => item.status))
  assert.equal(query.get('inProgressFirst'), 'true')
  assert.deepEqual(state.rows, items)
  assert.equal(state.more, false)
  assert.throws(() => cardRows(movie, page([{ ...row(4), status: 'on_hold' }])), /卡片读取失败/)
})

test('观影短页仍能继续加载看过的影片，总数未知时遇到空页停止', async () => {
  const movie = businessCards.find(card => card.key === 'movie')
  for (const total of [2, null]) {
    const state = cardState()
    await loadBusinessCard(movie, state, async () => page([row(1)], total))
    assert.equal(state.more, true)
    const watched = { ...row(2), status: 'completed' }
    await loadBusinessCard(movie, state, async () => page([watched], total), true)
    assert.deepEqual(state.rows, [row(1), watched])
    assert.equal(state.more, total === null)
    if (total === null) await loadBusinessCard(movie, state, async () => page([], null), true)
    assert.equal(state.more, false)
  }
})

test('首页自动续费使用服务端返回的剩余天数', () => {
  const record = { expiryDate: '2027-01-04', autoRenew: 1, status: 'renewing' }
  assert.equal(cardCaption({ key: 'member' }, { ...record, remainingDays: '4' }), '2027-01-04 · 4 天后续费')
  assert.equal(cardCaption({ key: 'member' }, { ...record, remainingDays: '0' }), '2027-01-04 · 今日续费')
})

test('首页阅读按服务端时迹顺序读取三种状态，独立于时迹选书排序', async () => {
  const state = cardState()
  await loadBusinessCard(read, state, async path => {
    const query = new URL(path, 'https://example.test').searchParams
    assert.deepEqual(query.getAll('statuses'), ['in_progress', 'not_started', 'completed'])
    assert.equal(query.get('homeOrder'), 'true')
    assert.equal(query.has('inProgressFirst'), false)
    return page([row(9), row(1), { ...row(7), status: 'completed' }], 3)
  })
  assert.deepEqual(state.rows.map(item => item.id), ['9', '1', '7'])
})

test('时迹改绑同时更新原书架和新片单，同类改绑只更新一次', async () => {
  const service = await build({ entryPoints: ['src/services/home-refresh.ts'], bundle: true, format: 'esm', write: false })
  const { homeDataRevision, invalidateHomeMediaOrder } = await import('data:text/javascript;base64,' + Buffer.from(service.outputFiles[0].contents).toString('base64'))
  const revisions = () => ['read', 'movie'].map(homeDataRevision)
  invalidateHomeMediaOrder(undefined, 1)
  assert.deepEqual(revisions(), [1, 0])
  invalidateHomeMediaOrder(1, 1)
  assert.deepEqual(revisions(), [2, 0])
  invalidateHomeMediaOrder(1, 2)
  assert.deepEqual(revisions(), [3, 1])
  invalidateHomeMediaOrder(1)
  assert.deepEqual(revisions(), [4, 1])
})
