import { withFormRequired } from './helpers/form-required-source.mjs';
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(withFormRequired(source)).toString('base64')}`)
const contractSource = await readFile(new URL('../src/services/records/contracts.ts', import.meta.url), 'utf8')
const { recordId, goalPayload, taskPayload, reordered, goalDateRange } = await importSource(contractSource)
const id = '9223372036854775807'
const billing = await build({ entryPoints: ['src/pages/member/services/member-billing.ts'], bundle: true, format: 'esm', write: false })
const { monthlyAmountFor, expiryDateFor } = await importSource(billing.outputFiles[0].text)
test('订阅到期日按开通日和计费周期推算，覆盖跨年、月末和闰日', () => {
  for (const [cycle, expected] of Object.entries({
    week: '2024-02-07', two_weeks: '2024-02-14', month: '2024-02-29', two_months: '2024-03-31',
    quarter: '2024-04-30',
    half_year: '2024-07-31', year: '2025-01-31',
    two_years: '2026-01-31', three_years: '2027-01-31', five_years: '2029-01-31',
  })) {
    assert.equal(expiryDateFor('2024-01-31', cycle), expected, cycle)
  }
  assert.equal(expiryDateFor('2023-12-31', 'two_months'), '2024-02-29')
  assert.equal(expiryDateFor('2024-02-29', 'five_years'), '2029-02-28')
  assert.equal(expiryDateFor('2024-02-29', 'year'), '2025-02-28')
  assert.equal(expiryDateFor('2026-12-28', 'two_weeks'), '2027-01-11')
  assert.equal(expiryDateFor('2026-01-31', 'month'), '2026-02-28')
})
test('订阅按计费周期折算月均，区分零元和空价格并在折算后四舍五入', async () => {
  for (const [cycle, expected] of Object.entries({
    week: '428.57', two_weeks: '214.29', month: '100.00', two_months: '50.00',
    quarter: '33.33', half_year: '16.67', year: '8.33', two_years: '4.17', three_years: '2.78', five_years: '1.67',
  })) {
    assert.equal(monthlyAmountFor('100', cycle), expected, cycle)
  }
  assert.equal(monthlyAmountFor('2.01', 'two_months'), '1.01')
  assert.equal(monthlyAmountFor(0, 'quarter'), '0.00')
  assert.equal(monthlyAmountFor('99.99', 'half_year'), '16.67')
  assert.equal(monthlyAmountFor('0.06', 'year'), '0.01')
  for (const value of ['', null, undefined, 'NaN', '-1']) assert.equal(monthlyAmountFor(value, 'month'), '')
})
test('目标保留长 ID、父子关联、行动计划和标签，校验数值与日期', () => {
  const payload = goalPayload({ id, parentId: '9223372036854775806', title: ' 模拟读书 ', type: 3, status: 'in_progress', currentValue: '2', targetValue: '10', tags: '阅读，学习', content: '每日记录', startDate: '2026-10-01 00:00:00', endDate: '2026-10-31 23:59:59' })
  assert.equal(payload.id, id); assert.equal(payload.parentId, '9223372036854775806'); assert.equal(payload.content, '每日记录'); assert.deepEqual(payload.tags, ['阅读', '学习']); assert.equal(payload.currentValue, 2)
  assert.throws(() => recordId(9223372036854775807), /ID/)
  assert.throws(() => goalPayload({ ...payload, targetValue: '-1' }), /非负数/)
  assert.throws(() => goalPayload({ ...payload, endDate: '2026-09-01 00:00:00' }), /结束时间/)
})
test('待办新增要求字符串关联 ID，日期时间保持统一空格格式且不丢失秒', () => {
  for (const value of [undefined, null, '', ' ', 12]) {
    assert.throws(() => taskPayload({ content: '任务', columnId: value }, 'task'), /ID/)
    assert.throws(() => taskPayload({ content: '明细', taskId: value, priority: 1 }, 'detail'), /ID/)
  }
  const task = taskPayload({ content: '任务', columnId: id, dueDate: '2026-10-22 10:30:45' }, 'task')
  assert.equal(task.columnId, id)
  assert.equal(task.dueDate, '2026-10-22 10:30:45')
  const detail = taskPayload({ content: '明细', taskId: id, priority: 1, startTime: '2026-10-22 10:30:45', endTime: '2026-10-22 11:30:45' }, 'detail')
  assert.equal(detail.taskId, id)
  assert.equal(detail.startTime, '2026-10-22 10:30:45')
  assert.equal(detail.endTime, '2026-10-22 11:30:45')
})
test('目标周期计算覆盖年末周、季度、半年、终生', () => {
  const now = new Date(2026, 11, 31)
  assert.deepEqual(goalDateRange(2, now), { startDate: '2026-12-27 00:00:00', endDate: '2027-01-02 23:59:59' })
  assert.deepEqual(goalDateRange(4, now), { startDate: '2026-10-01 00:00:00', endDate: '2026-12-31 23:59:59' })
  assert.equal(goalDateRange(5, now).startDate, '2026-07-01 00:00:00')
  assert.deepEqual(goalDateRange(10, now), { startDate: null, endDate: null })
})
test('待办排序只提交字符串 ID 和排序字段，越界不请求；明细关联保留', () => {
  const rows = [{ id, columnId: '8', content: '模拟甲' }, { id: '9', columnId: '8', content: '模拟乙' }]
  assert.deepEqual(reordered(rows, id, 1, 'task').payload, [{ id: '9', columnId: '8', sortOrder: 1 }, { id, columnId: '8', sortOrder: 2 }])
  assert.equal(reordered(rows, id, -1, 'task'), null)
  const detail = taskPayload({ id, taskId: '8', content: ' 模拟明细 ', priority: 1, isStarred: 1, isCompleted: 0, sortOrder: 2 }, 'detail')
  assert.equal(detail.isStarred, 1); assert.equal(detail.sortOrder, 2); assert.equal(detail.content, '模拟明细')
})
test('待办 API 使用统一 page/pageSize 分页、PUT路径、数组排序、星标和批删契约', async () => {
  const calls = []; globalThis.__recordsRequest = async (...args) => { calls.push(args); return {} }
  let source = await readFile(new URL('../src/pages/tasks/services/tasks.ts', import.meta.url), 'utf8')
  source = source.replace("import { request } from '../../../services/api.ts'", 'const request = globalThis.__recordsRequest').replace("import { recordId } from '../../../services/records/contracts.ts'", `const recordId = ${recordId.toString()}`).replace(/request<any(?:\[\])?>/g, 'request')
  const goalSource = await readFile(new URL('../src/services/goal-progress.ts', import.meta.url), 'utf8')
  source = source.replace("import { session } from '../../../services/session.ts'", 'const session = { token: \'fixture\' }').replace("import { goalDisplayStatus, refreshGoalRows } from '../../../services/goal-progress.ts'", '') + '\n' + goalSource
  const api = await importSource(source)
  await api.fetchTasks(2); await api.fetchDetailsBatch([id, '8']); await api.saveTaskRecord('task', { id, columnId: '8', content: '模拟' }); await api.saveTaskRecord('detail', { id }); await api.sortTaskRecords('detail', [{ id, sortOrder: 1 }]); await api.starDetail(id, false); await api.deleteGoal(id)
  assert.deepEqual(calls, [['/tasks', 'GET', { page: 2, pageSize: 100 }], ['/taskDetails/batch?taskIds='+id+'&taskIds=8'], ['/tasks/' + id, 'PUT', { id, columnId: '8', content: '模拟' }], ['/taskDetails', 'PUT', { id }], ['/taskDetails/reSort', 'POST', [{ id, sortOrder: 1 }]], ['/taskDetails/unstar/' + id, 'POST'], ['/goals/batchDelete', 'POST', { idList: [id] }]])
  delete globalThis.__recordsRequest
})

test('跨月日期处理月末和闰年，订阅校验金额与日期顺序', async () => {
  const { memberPayload, addMonthsClamped } = await importSource(contractSource)
  assert.equal(addMonthsClamped('2026-01-31', 1), '2026-02-28')
  assert.equal(addMonthsClamped('2024-01-31', 1), '2024-02-29')
  assert.throws(() => memberPayload({ name: '模拟', startDate: '2026-10-02', expiryDate: '2026-10-01' }), /到期日期/)
  assert.throws(() => memberPayload({ name: '模拟', expiryDate: '2026-10-01', price: 'NaN' }), /金额/)
  assert.equal(memberPayload({ id, name: ' 模拟会员 ', expiryDate: '2026-10-01', price: '9.99' }).price, 9.99)
})
test('页面请求在离页或跨账号后失效，回页仍可再次操作', async () => {
  const { transformSync } = await import('esbuild')
  let scopeSource = await readFile(new URL('../src/services/records/page-scope.ts', import.meta.url), 'utf8')
  const hooks = {}, session = { token: 'mock-account-a' }
  globalThis.__scopeFixture = { hooks, session }
  scopeSource = scopeSource.replace(/^import .*$/gm, '')
  scopeSource = 'const currentPageAccess = () => ({ expired: false }); const session = globalThis.__scopeFixture.session; const onHide = fn => globalThis.__scopeFixture.hooks.hide = fn; const onShow = fn => globalThis.__scopeFixture.hooks.show = fn; const onUnmounted = fn => globalThis.__scopeFixture.hooks.unmount = fn;\n' + scopeSource
  const { createRecordScope } = await importSource(transformSync(scopeSource, { loader: 'ts', format: 'esm' }).code)
  const cleared = [], scope = createRecordScope(data => cleared.push(data))
  let resolve
  const stale = scope.wait(new Promise(r => { resolve = r }))
  hooks.hide(); resolve('old'); await assert.rejects(stale, error => error.name === 'PageInactiveError')
  hooks.show(); assert.equal(await scope.wait(Promise.resolve('new')), 'new')
  const switched = scope.wait(new Promise(r => { resolve = r })); session.token = 'mock-account-b'; resolve('old-account'); await assert.rejects(switched, error => error.name === 'PageInactiveError')
  hooks.show(); assert.deepEqual(cleared, [false, true]); hooks.unmount()
  await assert.rejects(scope.wait(Promise.resolve('disposed')), error => error.name === 'PageInactiveError')
  delete globalThis.__scopeFixture
})

test('目标金额精确支持两位小数，细小的第三位以后小数也不能被容差吞掉', () => {
  const form = { title: '金额目标', type: 6, status: 'in_progress', currentValue: '15000.25', targetValue: '20000.50' }
  assert.equal(goalPayload(form).currentValue, 15000.25)
  for (const value of ['1.001', '1.00001', '0.000001', 'Infinity']) assert.throws(() => goalPayload({ ...form, targetValue: value }), /两位小数/)
})
