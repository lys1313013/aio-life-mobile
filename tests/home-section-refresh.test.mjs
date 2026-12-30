import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { gate, homeServices } from './support/home-services.mjs'

function fixture(getTime, getWatched, update = async () => {}, overrides = {}) {
  let revision = 0,
    generation = 0,
    active = true,
    locked = false
  const request = async (...args) => {
    await update(...args)
    revision++
    return { ...watched.value.find(task => args[0].includes('/' + task.id + '/')), ...args[2], version: revision }
  }
  const { useHomeSections } = homeServices({
    request,
    getTime,
    getWatched,
    homeDataRevision: () => revision,
    todayDate: () => '2026-10-05',
    timeSummary: (_categories, records) => ({ records }),
    homeSectionRefreshSeconds: { time: 300 },
    ...overrides,
  })
  const page = useHomeSections({
    capture() {
      const version = generation
      return () => active && version === generation
    },
    enabled: () => active,
    blocked: () => locked,
    authorize: async () => {},
    locked: () => {},
    checkAccess: () => {},
    settled: () => {},
    error: error => error.message,
    canPrefetch: () => !!overrides.getDateRecords && active && !locked && !page.states.time.loading,
    enqueueNeighbour: read => {
      void read()
    },
  })
  const { watched, taskBusy, completeWatched } = page.tasks
  watched.value = [{ id: '9223372036854775807', title: '模拟待办', status: 1, version: 0 }]
  Object.assign(page.states.watched, { loaded: true, revision: 0 })
  return {
    ...page,
    ...page.days,
    ...page.feeds,
    watched,
    taskBusy,
    completeWatched,
    write: () => revision++,
    hide() {
      active = false
      generation++
      page.pause()
    },
    show() {
      active = true
    },
    block() {
      locked = true
    },
  }
}
const result = id => ({ categories: [], records: [{ id }] })

test('保存后的刷新不会被旧 loading 吞掉，旧响应与 finally 不覆盖新请求', async () => {
  const old = gate(),
    fresh = gate()
  let calls = 0
  const page = fixture(() => (++calls === 1 ? old.promise : fresh.promise))
  const first = page.loadSection('time')
  await flush()
  assert.equal(calls, 1)
  page.write()
  const afterWrite = page.loadSection('time', true)
  old.resolve(result('old'))
  await first
  assert.equal(page.states.time.loading, true)
  assert.deepEqual(page.time.value.records, [])
  fresh.resolve(result('new'))
  await afterWrite
  assert.deepEqual(page.time.value.records, [{ id: 'new' }])
  assert.equal(page.states.time.loading, false)
})
test('请求期间数据版本变化会补刷，即使普通刷新被合并也不会漏更新', async () => {
  const old = gate()
  let calls = 0
  const page = fixture(() => (++calls === 1 ? old.promise : Promise.resolve(result('new'))))
  const first = page.loadSection('time')
  await flush()
  assert.equal(calls, 1)
  page.write()
  await page.loadSection('time')
  old.resolve(result('old'))
  await first
  await flush()
  assert.equal(calls, 2)
  assert.deepEqual(page.time.value.records, [{ id: 'new' }])
})
test('刷新失败保留内容，离页后不补刷、不写回', async () => {
  let next = Promise.resolve(result('record'))
  let calls = 0
  const page = fixture(() => {
    calls++
    return next
  })
  await page.loadSection('time')
  next = Promise.reject(Error('offline'))
  await page.loadSection('time')
  assert.deepEqual(page.time.value.records, [{ id: 'record' }])
  assert.equal(page.states.time.error, 'offline')
  const old = gate()
  next = old.promise
  const pending = page.loadSection('time')
  await flush()
  assert.equal(calls, 3)
  page.write()
  page.hide()
  old.resolve(result('late'))
  await pending
  assert.equal(calls, 3)
  assert.deepEqual(page.time.value.records, [{ id: 'record' }])
})

test('待办完成保留原条目，可取消完成，下一次刷新才移除', async () => {
  const writes = []
  let reads = 0
  const page = fixture(
    null,
    async () => {
      reads++
      return []
    },
    async (...args) => writes.push(args),
  )
  await page.completeWatched(page.watched.value[0])
  assert.equal(page.watched.value[0].status, 2)
  assert.equal(reads, 0)
  assert.deepEqual(writes[0], ['/tasks/9223372036854775807/state', 'PUT', { version: 0, status: 2 }])
  await page.completeWatched(page.watched.value[0])
  assert.equal(page.watched.value[0].status, 1)
  assert.equal(writes[1][2].status, 1)
  await page.completeWatched(page.watched.value[0])
  await page.loadSection('watched')
  assert.deepEqual(page.watched.value, [])
  assert.equal(reads, 1)
})

test('完成期间旧查询失效，不覆盖已勾选条目或触发立即补刷', async () => {
  const old = gate()
  let reads = 0
  const page = fixture(null, () => {
    reads++
    return old.promise
  })
  const refresh = page.loadSection('watched')
  await flush()
  await page.completeWatched(page.watched.value[0])
  old.resolve([])
  await refresh
  assert.equal(page.watched.value[0].status, 2)
  assert.equal(page.states.watched.loading, false)
  assert.equal(page.states.watched.revision, 1)
  assert.equal(reads, 1)
})

test('完成失败保留原状态并可重试，请求中不重复提交，离页后不写回', async () => {
  let calls = 0
  const save = gate()
  const page = fixture(
    null,
    async () => [],
    () => {
      calls++
      if (calls === 1) throw Error('offline')
      return save.promise
    },
  )
  await page.completeWatched(page.watched.value[0])
  assert.equal(page.watched.value[0].status, 1)
  assert.equal(page.states.watched.error, 'offline')
  const retry = page.completeWatched(page.watched.value[0])
  assert.deepEqual(page.taskBusy.value, { '9223372036854775807': true })
  await page.completeWatched(page.watched.value[0])
  assert.equal(calls, 2)
  page.hide()
  save.resolve(true)
  await retry
  assert.equal(page.watched.value[0].status, 1)
  assert.deepEqual(page.taskBusy.value, {})
})

const commits = start => Array.from({ length: 10 }, (_, i) => ({ id: String(9007199254740993n + BigInt(start + i)) }))
const exercise = (date, more = true) => ({ days: [{ date, items: [] }], lastDate: date, hasMore: more })

test('提交续页与强制刷新竞争：旧页不追加，也不结束新一轮续页', async () => {
  const old = gate(),
    fresh = gate(),
    calls = []
  const page = fixture(null, null, undefined, {
    getCommits: async number => {
      calls.push(number)
      if (number === 1) return commits(calls.length === 1 ? 0 : 20)
      return calls.length === 2 ? old.promise : fresh.promise
    },
    getGithubProfile: async () => 'fixture',
  })
  await page.loadSection('commits')
  const previous = page.loadMore('commits')
  await flush()
  await page.loadMore('commits')
  await page.loadSection('commits', true)
  const next = page.loadMore('commits')
  await flush()
  old.resolve(commits(10))
  await previous
  assert.deepEqual(page.commits.value, commits(20))
  assert.equal(page.moreCommits.value, true)
  fresh.resolve([...commits(29).slice(0, 2), commits(30)[0]])
  await next
  assert.deepEqual(page.commits.value, [...commits(20), commits(30)[0]])
  await page.loadMore('commits')
  assert.deepEqual(calls, [1, 2, 1, 2])
})

test('运动游标重复时保留原页和重试位置，重叠日期仅展示一次', async () => {
  const calls = []
  const page = fixture(null, null, undefined, {
    getExercises: async cursor => {
      calls.push(cursor)
      if (calls.length === 1) return exercise('2026-10-05')
      if (calls.length === 2) return exercise('2026-10-05')
      return {
        days: [
          { date: '2026-10-05', items: [] },
          { date: '2026-10-04', items: [] },
        ],
        hasMore: false,
      }
    },
  })
  await page.loadSection('exercise')
  await page.loadMore('exercise')
  assert.match(page.moreErrors.exercise, /日期无效/)
  assert.equal(page.exercise.value.days.length, 1)
  await page.loadMore('exercise')
  assert.deepEqual(calls, ['', '2026-10-05', '2026-10-05'])
  assert.deepEqual(
    page.exercise.value.days.map(day => day.date),
    ['2026-10-05', '2026-10-04'],
  )
  assert.equal(page.moreErrors.exercise, '')
  assert.equal(page.exercise.value.hasMore, false)
})

test('续页途中失去权限立即撤下记录，再次点击不读业务', async () => {
  const more = gate(),
    calls = []
  const page = fixture(null, null, undefined, {
    getExercises: async cursor => {
      calls.push(cursor)
      return cursor ? more.promise : exercise('2026-10-05')
    },
  })
  await page.loadSection('exercise')
  const next = page.loadMore('exercise')
  await flush()
  page.block()
  more.resolve(exercise('2026-10-04'))
  await next
  assert.equal(page.states.exercise.locked, true)
  assert.deepEqual(page.exercise.value.days, [])
  assert.equal(page.moreExercise.value, false)
  await page.loadMore('exercise')
  assert.equal(calls.length, 2)
})

test('选择已缓存日期废弃旧查询，预取不会被用作手动刷新结果', async () => {
  const preload = gate(),
    slow = gate(),
    calls = []
  const page = fixture(
    async date => {
      calls.push(date)
      if (date === '2026-10-02') return slow.promise
      return result(date)
    },
    null,
    undefined,
    {
      getDateRecords: () => preload.promise,
      shiftDate: (date, n) => '2026-10-0' + (Number(date.slice(-1)) + n),
    },
  )
  await page.loadSection('time')
  page.changeTimeDate('2026-10-04')
  await flush()
  assert.deepEqual(calls, ['2026-10-05'])
  preload.resolve([{ id: 'preloaded' }])
  await flush()
  assert.deepEqual(page.time.value.records, [{ id: 'preloaded' }])
  await page.loadSection('time', false, 'refresh-neighbours')
  assert.deepEqual(page.time.value.records, [{ id: '2026-10-04' }])
  page.changeTimeDate('2026-10-02')
  await flush()
  page.changeTimeDate('2026-10-04')
  slow.resolve(result('old'))
  await flush()
  assert.equal(page.timeDate.value, '2026-10-04')
  assert.deepEqual(page.time.value.records, [{ id: '2026-10-04' }])
  assert.equal(page.states.time.loading, false)
  assert.deepEqual(calls, ['2026-10-05', '2026-10-04', '2026-10-02'])
})

test('离开后到达的待办失败不会回滚新页面的同 ID 条目', async () => {
  const hold = gate()
  const page = fixture(
    null,
    async () => [{ id: '9223372036854775807', status: 0, version: 5 }],
    async () => {
      await hold.promise
      throw Error('旧请求失败')
    },
  )
  const pending = page.completeWatched(page.watched.value[0])
  page.hide()
  page.show()
  await page.loadSection('watched')
  hold.resolve(true)
  await pending
  assert.equal(page.watched.value[0].version, 5)
  assert.equal(page.watched.value[0].status, 0)
})

test('两条待办独立提交，失败只回滚自己的状态', async () => {
  const hold = gate()
  const page = fixture(null, null, async url => {
    if (url.includes('/2/')) await hold.promise
  })
  page.watched.value.push({ id: '2', version: 1, status: 0 })
  const a = page.completeWatched(page.watched.value[0])
  const b = page.completeWatched(page.watched.value[1])
  assert.deepEqual(
    page.watched.value.map(t => t.status),
    [2, 2],
  )
  await a
  hold.reject(Error('保存失败'))
  await b
  assert.deepEqual(
    page.watched.value.map(t => t.status),
    [2, 0],
  )
  assert.equal(page.states.watched.error, '保存失败')
  assert.deepEqual(page.taskBusy.value, {})
})
