import { withFormRequired } from './helpers/form-required-source.mjs';
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(withFormRequired(source)).toString('base64')}`)
const contractSource = await readFile(new URL('../src/services/records/contracts.ts', import.meta.url), 'utf8')
const { recordId, goalPayload, goalDateRange } = await importSource(contractSource)
const id = '9223372036854775807'
const billing = await build({ entryPoints: ['src/pages/member/services/member-billing.ts'], bundle: true, format: 'esm', write: false })
const { monthlyAmountFor, expiryDateFor, memberCategoryStats } = await importSource(billing.outputFiles[0].text)
test('分类订阅按服务端日期计算本月到期和月均，保留零值并排除已过期和未开始的费用', () => {
  const rows = [
    { status: 'expiring', expiryDate: '2026-12-31', remainingDays: '0', monthlyAmount: '0.10' },
    { status: 'renewing', autoRenew: 1, expiryDate: '2027-01-01', remainingDays: '1', startDate: '2026-12-31', monthlyAmount: 0.20 },
    { status: 'active', expiryDate: '2027-02-01', remainingDays: '32', startDate: '2027-01-01', monthlyAmount: 100 },
    { status: 'expired', expiryDate: '2026-12-30', remainingDays: '-1', monthlyAmount: 50 },
  ]
  assert.deepEqual(memberCategoryStats(rows), { activeCount: 1, expiringCount: 1, renewingCount: 1, renewingThisMonthCount: 0, expiringThisMonthCount: 1, monthlyAmount: 0.3 })
  assert.deepEqual(memberCategoryStats(rows.slice(-1)), { activeCount: 0, expiringCount: 0, renewingCount: 0, renewingThisMonthCount: 0, expiringThisMonthCount: 0, monthlyAmount: 0 })
})
test('终生订阅只需名称，保留支付金额并清空到期日、月均和续费', async () => {
  const { memberPayload } = await importSource(contractSource)
  const form = { name: '买断', billingCycle: 'lifetime', startDate: '2026-12-01', price: '99' }
  const expected = { ...form, price: 99, expiryDate: null, monthlyAmount: 0, autoRenew: 0, isPinned: 0 }
  assert.equal(expiryDateFor(form.startDate, form.billingCycle), null)
  assert.equal(monthlyAmountFor(form.price, form.billingCycle), '0.00')
  assert.deepEqual(memberPayload(form), expected)
  assert.deepEqual(memberPayload({ ...form, autoRenew: 1, monthlyAmount: 99, expiryDate: '2025-01-01' }), expected)
  assert.throws(() => memberPayload({ ...form, name: '' }), /请输入会员名称/)
  assert.throws(() => memberPayload({ ...form, billingCycle: 'month' }), /到期日期/)
  assert.deepEqual(memberCategoryStats([{ ...expected, status: 'active', remainingDays: null }]),
    { activeCount: 1, expiringCount: 0, renewingCount: 0, renewingThisMonthCount: 0, expiringThisMonthCount: 0, monthlyAmount: 0 })
})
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
test('目标省略数量和标签时不写入默认值，显式清空与零值分别提交', () => {
  const base = { id, title: '目标', type: 3, status: 'in_progress' }
  const payload = goalPayload(base)
  for (const key of ['currentValue', 'targetValue', 'tags']) assert.equal(Object.hasOwn(payload, key), false)
  const cleared = goalPayload({ ...base, currentValue: 0, targetValue: '', tags: '', startDate: null, endDate: null })
  assert.equal(cleared.currentValue, 0)
  assert.equal(cleared.targetValue, null)
  assert.deepEqual(cleared.tags, [])
  assert.equal(cleared.startDate, null)
  assert.equal(cleared.endDate, null)
})
const goals = await build({ entryPoints: ['src/pages/tasks/services/goal-changes.ts'], bundle: true, format: 'esm', write: false })
const { goalDraft, goalUpdate } = await importSource(goals.outputFiles[0].text)
const existingGoal = {
  id, title: '模拟目标', type: 3, status: 'in_progress', parentId: '9223372036854775806', isPinned: 1,
  startDate: '2026-10-01 00:00:00', endDate: '2026-10-31 23:59:59', currentValue: 2, targetValue: 10,
  tags: '阅读，学习', progressMode: 'manual', targetOperator: 'gte',
}
test('目标编辑比较规范化快照，忽略未修改的进度、关联和日期，保留明确的清空及零值', () => {
  const original = goalDraft(existingGoal)
  const patch = changes => goalUpdate(original, goalPayload({ ...existingGoal, ...changes }))
  assert.equal(patch({ currentValue: '2.00', tags: '阅读, 学习', description: '' }), null)
  assert.deepEqual(patch({ title: ' 新标题 ' }), { id, title: '新标题' })
  assert.deepEqual(patch({ startDate: null }), { id, startDate: null })
  assert.deepEqual(patch({ endDate: null, currentValue: '0', targetValue: '', tags: '', isPinned: 0 }),
    { id, endDate: null, currentValue: 0, targetValue: null, tags: [], isPinned: 0 })
})
test('自动目标仅上传已变化的查询字段，切换模式不回填旧进度', () => {
  const query = {
    progressMode: 'graphql', progressQuery: 'query P { progress { count } }', progressValuePath: 'progress.count',
    progressVariables: '{}', progressVariableBindings: '{}',
  }
  const automatic = { ...existingGoal, ...query }
  assert.deepEqual(goalUpdate(goalDraft(existingGoal), goalPayload(automatic)), { id, ...query })
  const patch = changes => goalUpdate(goalDraft(automatic), goalPayload({ ...automatic, ...changes }))
  assert.deepEqual(patch({ description: '修改说明' }), { id, description: '修改说明' })
  assert.deepEqual(patch({ progressValuePath: 'progress.total' }), { id, progressValuePath: 'progress.total' })
  assert.deepEqual(patch({ progressMode: 'manual' }), { id, progressMode: 'manual' })
  assert.deepEqual(patch({ progressMode: 'manual', currentValue: '' }), { id, progressMode: 'manual', currentValue: null })
})
const model = await build({ entryPoints: ['src/services/task-model.ts'], bundle: true, format: 'esm', write: false })
const { taskPayload, setPlan, setClock, newestFirst } = await importSource(model.outputFiles[0].text)
const draft = { id, title: ' 模拟任务 ', version: 4, status: 0, isStarred: 0, priority: 0, projectId: null, steps: [] }
test('独立任务允许无项目，排期调整保留秒数，清空排期时保留截止日', () => {
  for (const value of ['', ' ', 12]) {
    assert.throws(() => taskPayload({ ...draft, projectId: value }), /ID/)
    assert.throws(() => taskPayload({ ...draft, steps: [{ id: value, title: '步骤' }] }), /ID/)
  }
  const task = { ...draft, plannedDate: '2026-10-22', dueDate: '2026-10-21', startTime: '2026-10-22 10:30:45', endTime: '2026-10-22 11:30:45' }
  setPlan(task, '2026-10-23')
  assert.equal(taskPayload(task).projectId, null)
  assert.equal(taskPayload(task).startTime, '2026-10-23 10:30:45')
  assert.equal(taskPayload(task).endTime, '2026-10-23 11:30:45')
  setClock(task, 'endTime', '10:30')
  assert.throws(() => taskPayload(task), /结束时间/)
  setPlan(task, '')
  assert.equal(task.startTime, null)
  assert.equal(task.endTime, null)
  assert.equal(task.dueDate, '2026-10-21')
})
test('目标周期计算覆盖年末周、季度、半年、终生', () => {
  const now = new Date(2026, 11, 31)
  assert.deepEqual(goalDateRange(2, now), { startDate: '2026-12-27 00:00:00', endDate: '2027-01-02 23:59:59' })
  assert.deepEqual(goalDateRange(4, now), { startDate: '2026-10-01 00:00:00', endDate: '2026-12-31 23:59:59' })
  assert.equal(goalDateRange(5, now).startDate, '2026-07-01 00:00:00')
  assert.deepEqual(goalDateRange(10, now), { startDate: null, endDate: null })
})
test('步骤按提交顺序保存稳定字符串 ID，移除界面临时字段，合法零值保留', () => {
  const payload = taskPayload({ ...draft, steps: [{ id, title: ' 甲 ', isCompleted: 1, sortOrder: 2 }, { draftKey: 'new', title: '乙', isCompleted: 0 }] })
  assert.deepEqual(payload.steps, [{ id, title: '甲', isCompleted: 1 }, { title: '乙', isCompleted: 0 }])
  assert.equal(payload.priority, 0)
  assert.equal(payload.status, 0)
  assert.equal(payload.isStarred, 0)
  assert.equal(payload.version, 4)
  assert.equal(payload.title, '模拟任务')
  assert.ok(newestFirst({ id, createTime: '2026' }, { id: '9223372036854775806', createTime: '2026' }) < 0)
})
test('目标批删契约', async () => {
  const calls = []; globalThis.__recordsRequest = async (...args) => { calls.push(args); return {} }
  let source = await readFile(new URL('../src/pages/tasks/services/tasks.ts', import.meta.url), 'utf8')
  source = source.replace("import { request } from '../../../services/api.ts'", 'const request = globalThis.__recordsRequest').replace("import { recordId } from '../../../services/records/contracts.ts'", `const recordId = ${recordId.toString()}`).replace(/request<any(?:\[\])?>/g, 'request')
  const goalSource = await readFile(new URL('../src/services/goal-progress.ts', import.meta.url), 'utf8')
  source = source.replace("import { session } from '../../../services/session.ts'", 'const session = { token: \'fixture\' }').replace("import { goalDisplayStatus, refreshGoalRows } from '../../../services/goal-progress.ts'", '') + '\n' + goalSource
  const api = await importSource(source)
  await api.deleteGoal(id)
  assert.deepEqual(calls, [['/goals/batchDelete', 'POST', { idList: [id] }]])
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
