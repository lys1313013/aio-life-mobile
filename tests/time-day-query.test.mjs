import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

const source = await readFile(new URL('../src/services/dashboard.ts', import.meta.url), 'utf8')
const responseSource = await readFile(new URL('../src/services/time-response.ts', import.meta.url), 'utf8')
const code = (await transform(responseSource + '\n' + source.replace(/^import .*$/gm, '')
  + '\nconst request = (...args) => globalThis.__timeDayRequest(...args);', { loader: 'ts', format: 'esm' })).code
const { getDateRecords, getTime, getTimeHistoryCategories } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

test('首页预加载和时迹筛选都保留已停用分类，仅首页静默处理二级锁', async () => {
  const calls = []
  const categories = [{ id: '9223372036854775807', name: '历史分类', isEnabled: 0 }]
  globalThis.__timeDayRequest = async (...args) => {
    calls.push(args)
    return args[0] === '/timeTrackerCategory/all' ? categories : []
  }
  try {
    assert.deepEqual(await getTime('2026-11-12'), { categories, records: [] })
    assert.deepEqual(await getTimeHistoryCategories(), categories)
    assert.deepEqual(calls.map(args => [args[0], args[5]]), [
      ['/timeTrackerCategory/all', true],
      ['/timeRecord/query?date=2026-11-12', true],
      ['/timeTrackerCategory/all', false],
    ])
  } finally { delete globalThis.__timeDayRequest }
})

test('单日超过原分页上限仍一次完整返回，保留长ID，不发送分页参数', async () => {
  const rows = Array.from({ length: 151 }, (_, i) => ({ id: String(9223372036854775807n - BigInt(i)), startMinute: i }))
  const calls = []
  globalThis.__timeDayRequest = async (...args) => { calls.push(args); return rows }
  try {
    assert.deepEqual(await getDateRecords('2026-10-04'), rows)
    assert.deepEqual(calls, [['/timeRecord/query?date=2026-10-04', 'GET', null, true, null, false]])
    assert.equal((await getDateRecords('2026-10-04'))[0].id, '9223372036854775807')
  } finally { delete globalThis.__timeDayRequest }
})

test('空数组正常返回，失败保留错误供页面重试', async () => {
  globalThis.__timeDayRequest = async () => []
  try {
    assert.deepEqual(await getDateRecords('2026-10-04'), [])
    globalThis.__timeDayRequest = async () => { throw new Error('服务暂不可用') }
    await assert.rejects(getDateRecords('2026-10-04'), /服务暂不可用/)
  } finally { delete globalThis.__timeDayRequest }
})

test('首页单日查询静默处理菜单锁，其他入口仍可主动解锁', async () => {
  const calls = []
  globalThis.__timeDayRequest = async (...args) => { calls.push(args); return [] }
  try {
    await getDateRecords('2026-10-04', true)
    await getDateRecords('2026-10-04')
    assert.deepEqual(calls.map(args => args[5]), [true, false])
  } finally { delete globalThis.__timeDayRequest }
})

test('桌面只接收今天最新的成功读取，写入后丢弃旧请求', async () => {
  const { observeTodayRecords, invalidateTodayRead, todayDate, getDateRecords } =
    await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64') + '#desktop')
  const requests = []
  const published = []
  globalThis.__timeDayRequest = () => new Promise(resolve => requests.push(resolve))
  observeTodayRecords(rows => published.push(rows))
  try {
    const previous = getDateRecords(todayDate())
    const latest = getDateRecords(todayDate())
    const history = getDateRecords('2000-01-01')
    requests[1]([{ id: 'latest' }])
    requests[0]([{ id: 'previous' }])
    requests[2]([{ id: 'history' }])
    await Promise.all([previous, latest, history])
    const pending = getDateRecords(todayDate())
    invalidateTodayRead()
    requests[3]([{ id: 'before-write' }])
    await pending
    assert.deepEqual(published, [[{ id: 'latest' }]])
  } finally { delete globalThis.__timeDayRequest }
})
