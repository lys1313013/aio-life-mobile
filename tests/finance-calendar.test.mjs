import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
async function source(name) {
  const entry = fileURLToPath(new URL('../src/pages/home/services/' + name + '.ts', import.meta.url))
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm' })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
}
const { modesFor, readCalendarMode, saveCalendarMode, calendarScope, calendarPeriods, calendarTitle, calendarPlaceholder, calendarMoney, calendarWeekLabel, moveCalendarDate, readCalendar, detailQuery, detailState, createDetailsController, calendarDetailsUrl, readCalendarDetailsRoute } = await source('finance-calendar')
const { summaryState, createSummaryController } = await source('summary-cards')
const { calendarDrag } = await source('calendar-swipe')
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { resolve, promise } }
const tick = () => new Promise(resolve => setImmediate(resolve))
const point = (clientX, clientY = 0) => ({ clientX, clientY })
test('日历内容等距跟手，短拖停住回位，快甩只切一档，反向收手可取消', () => {
  let time = 0
  const start = () => calendarDrag(point(180), 1, 3, 360, -1, () => time)
  let drag = start()
  time += 40
  assert.equal(drag.move(point(144)), 1.1)
  assert.equal(drag.release(point(144)), 2)
  time += 120
  assert.equal(drag.release(point(144)), 1)
  drag = start()
  time += 140
  assert.equal(drag.move(point(0)), 1.5)
  time += 40
  drag.move(point(60))
  assert.equal(drag.release(point(60)), 1)
  drag = start()
  time += 30
  drag.move(point(10))
  time += 30
  drag.move(point(57))
  assert.equal(drag.release(point(57)), 1)
  drag = start()
  time += 200
  drag.move(point(-400))
  assert.equal(drag.release(point(-400)), 2)
  drag = start()
  time += 40
  assert.equal(drag.move(point(170, 40)), null)
  assert.equal(drag.move(point(0, 45)), null)
  assert.equal(drag.release(point(0, 45)), 1)
})
test('滑块可跨档拖选，内容首尾弹性限位，反向拖回可继续切换', () => {
  const tabs = calendarDrag(point(10), 0, 3, 46, 0)
  assert.equal(tabs.move(point(102)), 2)
  assert.equal(tabs.release(point(102)), 2)
  const first = calendarDrag(point(0), 0, 2, 360)
  const near = first.move(point(80)), far = first.move(point(160))
  assert.ok(near < 0 && far < near && far > near * 2 && far > -0.125)
  assert.equal(first.release(point(160)), 0)
  first.move(point(-155))
  assert.equal(first.release(point(-155)), 1)
  const last = calendarDrag(point(300), 2, 2, 360)
  assert.ok(last.move(point(100)) > 2)
  assert.equal(last.release(point(100)), 2)
})
test('收支粒度按账号和业务隔离，收入默认周且拒绝旧存储的日', () => {
  const values = new Map(), storage = { getStorageSync: key => values.get(key), setStorageSync: (key, value) => values.set(key, value) }
  assert.deepEqual(modesFor('income').map(row => row.key), ['week', 'month', 'year'])
  assert.equal(readCalendarMode('income', 'a', storage), 'week')
  saveCalendarMode('expense', 'a', 'year', storage); saveCalendarMode('income', 'a', 'month', storage)
  assert.equal(readCalendarMode('expense', 'a', storage), 'year'); assert.equal(readCalendarMode('income', 'a', storage), 'month')
  assert.equal(readCalendarMode('expense', 'b', storage), 'day')
  saveCalendarMode('income', 'a', 'day', storage); assert.equal(readCalendarMode('income', 'a', storage), 'month')
  assert.equal(readCalendarMode('expense', 'a', { getStorageSync() { throw Error('denied') } }), 'day')
})
test('日历覆盖闰月、六行月和跨年切换，千位金额完整显示', () => {
  assert.equal(calendarPlaceholder(calendarScope('expense', 'day', '2024-02')).buckets.length, 29)
  const weeks = calendarPlaceholder(calendarScope('income', 'week', '2026-08')).buckets
  assert.equal(weeks.length, 6); assert.equal(weeks[0].startDate, '2026-08-01'); assert.equal(weeks[0].endDate, '2026-08-03')
  assert.equal(weeks[5].endDate, '2026-09-01')
  assert.equal(calendarWeekLabel(weeks[0]), '07.27 ～ 08.02')
  assert.equal(calendarWeekLabel(weeks[5]), '08.31 ～ 09.06')
  const january = calendarPlaceholder(calendarScope('expense', 'week', '2026-01')).buckets
  assert.equal(calendarWeekLabel(january[0]), '12.29 ～ 01.04')
  assert.equal(moveCalendarDate('2026-01', 'week', -1), '2025-12-01')
  assert.equal(moveCalendarDate('2026', 'month', -1), '2025-01-01')
  assert.equal(calendarScope('expense', 'day', '2025').date, '2025-01')
  assert.equal(calendarScope('income', 'week', '2025').date, '2025-01')
  assert.equal(calendarScope('income', 'year', '2026-01').date, null)
  assert.equal(calendarMoney(1234.56, true), '1234.56')
  assert.equal(calendarMoney(2563, true), '2563')
})
test('数据区按当前粒度翻月或翻年，年视图和首尾边界不生成越界页', () => {
  const today = '2026-12-22'
  const periods = (kind, mode, date) => calendarPeriods(calendarScope(kind, mode, date, today), today)
  for (const kind of ['expense', 'income', 'finance']) {
    for (const mode of modesFor(kind).map(item => item.key)) {
      if (mode === 'year') {
        assert.deepEqual(periods(kind, mode).map(item => item.date), [null])
        continue
      }
      const byYear = mode === 'month'
      const pages = periods(kind, mode, '2025-01')
      assert.deepEqual(pages.map(item => item.date), byYear ? ['2024', '2025', '2026'] : ['2024-12', '2025-01', '2025-02'])
      assert.deepEqual(pages.map(item => calendarTitle(item.date)), byYear
        ? ['2024年', '2025年', '2026年'] : ['2024年12月', '2025年1月', '2025年2月'])
      for (const page of pages) assert.equal(page.path, '/home/sections/' + kind + '/calendar?granularity=' + mode + '&date=' + page.date)
      assert.deepEqual(periods(kind, mode, '1000-01').map(item => item.date), byYear ? ['1000', '1001'] : ['1000-01', '1000-02'])
      assert.deepEqual(periods(kind, mode).map(item => item.date), byYear ? ['2025', '2026'] : ['2026-11', '2026-12'])
    }
  }
})
test('明细请求使用半开区间，默认日期降序省略排序参数', () => {
  const bucket = { startDate: '2026-08-31', endDate: '2026-09-01' }
  assert.deepEqual(detailQuery('income', bucket, 2), { page: 2, pageSize: 20, startTime: '2026-08-31', endTimeBefore: '2026-09-01' })
  assert.deepEqual(detailQuery('income', bucket, 2, 'DATE_ASC'), { page: 2, pageSize: 20, startTime: '2026-08-31', endTimeBefore: '2026-09-01', sort: 'DATE_ASC' })
  assert.deepEqual(detailQuery('expense', bucket, 2, 'DATE_DESC'), { page: 2, pageSize: 20, startTime: '2026-08-31 00:00:00', endTimeBefore: '2026-09-01 00:00:00' })
  assert.deepEqual(detailQuery('expense', bucket, 2, 'AMOUNT_ASC'), { page: 2, pageSize: 20, startTime: '2026-08-31 00:00:00', endTimeBefore: '2026-09-01 00:00:00', sort: 'AMOUNT_ASC' })
  assert.throws(() => detailQuery('income', { startDate: null, endDate: null }), /财务日历范围缺少日期/)
})
test('共用摘要控制器隔离日历范围慢响应并在失败时保留旧范围', async () => {
  const state = summaryState(); let scope = calendarScope('income', 'week', '2026-08'), delayed = gate(), fail = false
  const controller = createSummaryController('income', state, { active: () => true, revision: () => 0, access: async () => ({ available: true }), query: () => scope, read: readCalendar, fetch: async () => {
    if (fail) throw Error('offline')
    if (scope.date === '2026-08') return delayed.promise
    return calendarPlaceholder(scope)
  } })
  const old = controller.refresh(); await tick()
  scope = calendarScope('income', 'month', '2026'); controller.invalidate(); await controller.refresh()
  delayed.resolve(calendarPlaceholder(calendarScope('income', 'week', '2026-08'))); await old
  assert.equal(state.data.granularity, 'month'); assert.equal(state.data.date, '2026')
  fail = true; scope = calendarScope('income', 'year'); controller.invalidate(); await controller.refresh()
  assert.equal(state.data.granularity, 'month'); assert.equal(state.error, 'offline')
})
test('滑动预览只读匹配的有效缓存，写入、锁定和切换账号后均不展示旧金额', async () => {
  const state = summaryState(), week = calendarScope('expense', 'week', '2026-09')
  let revision = 1, active = true, calls = 0, scope = week
  const controller = createSummaryController('expense', state, {
    active: () => active, revision: () => revision, access: async () => ({ available: true }),
    query: () => scope, read: readCalendar, fetch: async () => { calls++; return { ...calendarPlaceholder(scope), amount: calls } },
  })
  await controller.refresh()
  scope = calendarScope('expense', 'month', '2026')
  await controller.refresh()
  assert.equal(controller.preview(week).amount, 1)
  assert.equal(controller.preview(calendarScope('expense', 'week', '2026-08')), null)
  active = false
  assert.equal(controller.preview(week), null)
  active = true; state.locked = true
  assert.equal(controller.preview(week), null)
  state.locked = false; revision++
  assert.equal(controller.preview(week), null)
  assert.equal(calls, 2)
  await controller.refresh()
  assert.equal(controller.preview(scope).amount, 3)
  controller.invalidate(true)
  await controller.refresh()
  assert.equal(controller.preview(scope).amount, 4)
  assert.equal(controller.preview(week), null)
})
test('明细触底去重、原页失败重试、末页停止与关闭后的响应隔离', async () => {
  const state = detailState(); let active = true, fail = true, calls = [], delayed = null
  const controller = createDetailsController(state, async page => {
    calls.push(page)
    if (delayed) return delayed.promise
    if (page === 2 && fail) throw Error('offline')
    return { items: page === 1 ? [{ id: '9223372036854775807' }] : [{ id: '9223372036854775807' }, { id: '2' }], total: 2 }
  }, () => active)
  await controller.load(); assert.equal(state.page, 1)
  await controller.load(); assert.equal(state.page, 1); assert.equal(state.items.length, 1); assert.equal(state.error, 'offline')
  fail = false; await controller.load(); assert.equal(state.page, 2); assert.equal(state.items.length, 2); assert.equal(state.hasMore, false)
  await controller.load(); assert.deepEqual(calls, [1, 2, 2])
  state.hasMore = true; delayed = gate(); const pending = controller.load(); const duplicate = controller.load(); await tick(); assert.equal(calls.length, 4)
  active = false; controller.invalidate(); delayed.resolve({ items: [{ id: 'late' }], total: 3 }); await Promise.all([pending, duplicate]); assert.equal(state.items.length, 2)
})
test('明细总数未知时短页继续、重复项更新原位、空页才停止', async () => {
  const state = detailState(), calls = []
  const pages = [
    [{ id: '1', amount: 3, remark: '保留' }, { id: '2', amount: 4 }],
    [{ id: '1', amount: 5 }],
    [{ id: '3', amount: 7 }],
    [],
  ]
  const controller = createDetailsController(state, async page => {
    calls.push(page)
    return { items: pages[page - 1], total: null }
  }, () => true)
  for (let i = 0; i < 5; i++) await controller.load()
  assert.deepEqual(calls, [1, 2, 3, 4])
  assert.equal(state.hasMore, false)
  assert.deepEqual(state.items, [{ id: '1', amount: 5, remark: '保留' }, { id: '2', amount: 4 }, { id: '3', amount: 7 }])
})
test('明细拒绝字符串总数和无效 ID，不提交错误页，重试成功后按总数停止', async () => {
  const state = detailState(), calls = [], committed = []
  let result = { items: [{ id: '1' }], total: '2' }
  const controller = createDetailsController(state, async page => {
    calls.push(page)
    return result
  }, () => true, response => committed.push(response))
  await controller.load()
  assert.ok(state.error); assert.equal(state.loaded, false); assert.equal(state.page, 0)
  result = { items: [{ id: '1' }], total: 2 }
  await controller.load()
  for (const id of ['', 2]) {
    result = { items: [{ id }], total: 2 }
    await controller.load()
    assert.ok(state.error); assert.equal(state.page, 1); assert.deepEqual(state.items, [{ id: '1' }])
  }
  result = { items: [{ id: '2' }], total: 2 }
  await controller.load(); await controller.load()
  assert.deepEqual(calls, [1, 1, 2, 2, 2])
  assert.equal(committed.length, 2); assert.equal(state.hasMore, false); assert.equal(state.error, '')
})
test('明细权限失效立即清空已展示记录，普通网络失败保留内容', async () => {
  const state = detailState(); let failure = null
  const controller = createDetailsController(state, async () => { if (failure) throw failure; return { items: [{ id: '1' }], total: 2 } }, () => true)
  await controller.load(); failure = Error('offline'); await controller.load(); assert.equal(state.items.length, 1)
  failure = Error('locked'); failure.name = 'SecondaryLockRequiredError'; await controller.load(); assert.equal(state.items.length, 0); assert.equal(state.page, 0)
})
test('概览共用周月年范围并校验三项汇总，零结余不丢失收支数据', () => {
  assert.equal(readCalendarMode('finance', 'owner', { getStorageSync: () => null }), 'week')
  assert.deepEqual(modesFor('finance').map(row => row.key), ['week', 'month', 'year'])
  const scope = calendarScope('finance', 'week', '2026-10'), data = calendarPlaceholder(scope)
  Object.assign(data.buckets[0], { income: 100, expense: 100, balance: 0, amount: 0 })
  assert.equal(readCalendar(data, scope).buckets[0].income, 100)
  delete data.buckets[0].balance
  assert.throws(() => readCalendar(data, scope))
})
test('切换明细类型保留旧列表，失败重试首屏并原子替换显示类型', async () => {
  const state = detailState(); let kind = 'expense', failed = false, displayed = 'expense'
  const controller = createDetailsController(state, async page => { if (failed) throw Error('offline'); return { items: [{ id: kind + '-1' }], total: 1, kind, page } }, () => true, result => { displayed = result.kind })
  await controller.load(); kind = 'income'; controller.reset(true); failed = true
  assert.equal(state.items[0].id, 'expense-1'); assert.equal(state.loaded, true)
  await controller.load(); assert.equal(displayed, 'expense'); assert.equal(state.items[0].id, 'expense-1'); assert.equal(state.page, 0)
  failed = false; await controller.load(); assert.equal(displayed, 'income'); assert.deepEqual(state.items.map(row => row.id), ['income-1']); assert.equal(state.page, 1)
})

test('日历明细路由只传范围标识，刷新恢复同一时段和收支类型', () => {
  const calendar = calendarPlaceholder(calendarScope('finance', 'month', '2026'))
  const bucket = { ...calendar.buckets[8], amount: 12345.67 }
  const url = calendarDetailsUrl('finance', calendar, bucket, 'income')
  assert.ok(url.startsWith('/pages/finance/calendar-details?'))
  assert.equal(url.includes('12345'), false)
  const selected = readCalendarDetailsRoute(Object.fromEntries(new URLSearchParams(url.split('?')[1])))
  assert.equal(selected.kind, 'finance')
  assert.equal(selected.scope.granularity, 'month')
  assert.equal(selected.scope.date, '2026')
  assert.equal(selected.key, bucket.key)
  assert.equal(selected.initialKind, 'income')
  assert.throws(() => readCalendarDetailsRoute({ kind: 'income', granularity: 'day', date: '2026-10', bucket: '2026-10-01' }))
  assert.throws(() => readCalendarDetailsRoute({ kind: 'expense', granularity: 'week', date: '2026-13', bucket: '2026-10-01' }))
  assert.throws(() => readCalendarDetailsRoute({}))
})

test('日历返回需要重新排序时一次替换已浏览的多页并保留第一页的最新合计', async () => {
  const state = detailState(), held = gate(), commits = []
  const controller = createDetailsController(state, async page => {
    if (page === 2) await held.promise
    return { items: [{ id: String(page) }], total: 3, amount: page === 1 ? 60 : 30 }
  }, () => true, result => commits.push(result.amount))
  state.items = [{ id: 'old1' }, { id: 'old2' }]
  controller.reset(true, 2)
  const pending = controller.load()
  await tick()
  assert.deepEqual(state.items.map(item => item.id), ['old1', 'old2'])
  held.resolve()
  await pending
  assert.deepEqual(state.items.map(item => item.id), ['1', '2'])
  assert.deepEqual(commits, [60])
  await controller.load()
  assert.deepEqual(state.items.map(item => item.id), ['1', '2', '3'])
})
