import { withFormRequired } from './helpers/form-required-source.mjs';
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
async function load(path) { const source=await readFile(new URL(path,import.meta.url),'utf8');const {code}=await transform(source.replace("'../../../services/wechat-bill-rule.ts'", JSON.stringify(ruleUrl)).replace(/^import .*session-guard.ts'\n/m,'const request = (...args) => args\n').replaceAll("'../../../services/query-path.ts'", JSON.stringify(queryUrl)).replaceAll("'../query-path.ts'", JSON.stringify(queryUrl)).replace("export { ledgerId, ledgerPayload, fetchDictionary, saveLedger, deleteLedger } from './finance-entry.ts'", "export { ledgerId, ledgerPayload, fetchDictionary, saveLedger, deleteLedger } from " + JSON.stringify(entryUrl)),{loader:'ts',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(withFormRequired(code)).toString('base64')) }
const ruleSource = await readFile(new URL('../src/services/wechat-bill-rule.ts', import.meta.url), 'utf8')
const ruleUrl = 'data:text/javascript;base64,' + Buffer.from((await transform(ruleSource, {loader:'ts',format:'esm'})).code).toString('base64')
const payloadSource = await readFile(new URL('../src/services/api-payload.ts', import.meta.url), 'utf8')
const payloadCode = (await transform(payloadSource, {loader:'ts',format:'esm'})).code
const payloadUrl = 'data:text/javascript;base64,' + Buffer.from(payloadCode).toString('base64')
const querySource = await readFile(new URL('../src/services/query-path.ts', import.meta.url), 'utf8')
const queryCode = (await transform(querySource.replace("'./api-payload.ts'", JSON.stringify(payloadUrl)), {loader:'ts',format:'esm'})).code
const queryUrl = 'data:text/javascript;base64,' + Buffer.from(queryCode).toString('base64')
const entrySource = (await readFile(new URL('../src/pages/finance/services/finance-entry.ts', import.meta.url), 'utf8')).replace(/^import .*api.ts'\n/m, 'const request = (...args) => args\n').replaceAll("'../query-path.ts'", JSON.stringify(queryUrl))
const entryUrl = 'data:text/javascript;base64,' + Buffer.from(withFormRequired((await transform(entrySource, {loader:'ts',format:'esm'})).code)).toString('base64')
const finance=await load('../src/pages/finance/services/finance.ts')
test('财务 GET 条件平铺且保留字符串大 ID',()=>{const id='9223372036854775807';assert.equal(finance.ledgerId({id}),id);assert.equal(finance.ledgerId({incomeId:id}),'');assert.equal(finance.queryPath('/income/query',{page:1,pageSize:50,incomeTypeId:id,year:'',startTime:'2026-10-01'}),'/income/query?page=1&pageSize=50&incomeTypeId='+id+'&startTime=2026-10-01')})
test('收入更新用路径 ID，保留零值，清空备注且不覆盖税额', async () => {
  const id = '9223372036854775807'
  const draft = { id, incomeTypeId: '7', grossAmount: '0', incomeDate: '2026-10-01', taxAmount: 3, remark: '' }
  const result = await finance.saveLedger('income', draft)
  assert.equal(result[0], '/income/' + id)
  assert.equal(result[1], 'PUT')
  assert.deepEqual(result[2], { incomeTypeId: '7', grossAmount: 0, incomeDate: '2026-10-01', remark: null })
})
test('支出更新省略未编辑的导入信息，非法金额拒绝提交', async () => {
  const row = { id: '9', bookkeepingAmount: '26.4', transactionAmount: '99', expenseTypeId: '1', payTypeId: '2',
    expenseDate: '2026-10-01', expenseTime: '01:02:00', transactionId: 'fixture-order', successfulRefund: 72.6, remark: '' }
  const args = await finance.saveLedger('expense', row)
  assert.equal(args[0], '/expense')
  assert.equal(args[2].id, row.id)
  assert.equal(args[2].remark, null)
  assert.equal(Object.hasOwn(args[2], 'transactionId'), false)
  assert.equal(Object.hasOwn(args[2], 'successfulRefund'), false)
  assert.throws(() => finance.ledgerPayload('expense', { ...row, bookkeepingAmount: 'bad' }), /有效金额/)
  assert.equal(finance.ledgerPayload('expense', { ...row, transactionAmount: '' }).transactionAmount, null)
  assert.throws(() => finance.ledgerPayload('expense', { ...row, transactionAmount: 'bad' }), /交易金额/)
  assert.throws(() => finance.ledgerPayload('expense', { ...row, payTypeId: '' }), /请选择/)
  assert.deepEqual(finance.deleteExpenses(['9'])[2], { idList: ['9'] })
})

test('收支录入拒绝超精度，纠正后按分联动，保留手工负支出', async () => {
  const { updateExpenseAmount } = await import(entryUrl)
  const row = { expenseTypeId: '1', payTypeId: '2', expenseDate: '2026-10-01', expenseTime: '12:00:00' }
  const income = { incomeTypeId: '1', incomeDate: '2026-10-01' }
  updateExpenseAmount(row, 'transactionAmount', '1.005')
  assert.equal(row.bookkeepingAmount, '')
  assert.throws(() => finance.ledgerPayload('expense', row), /交易金额.*两位小数/)
  updateExpenseAmount(row, 'transactionAmount', '1.01')
  assert.equal(finance.ledgerPayload('expense', row).bookkeepingAmount, 1.01)
  for (const value of ['1.005', '1.230', '100000000', '1e-3']) {
    assert.throws(() => finance.ledgerPayload('expense', { ...row, bookkeepingAmount: value }), /两位小数/)
    assert.throws(() => finance.ledgerPayload('income', { ...income, grossAmount: value }), /两位小数/)
  }
  assert.equal(finance.ledgerPayload('income', { ...income, grossAmount: '99999999.99' }).grossAmount, 99999999.99)
  assert.equal(finance.ledgerPayload('expense', { ...row, bookkeepingAmount: '-0.01' }).bookkeepingAmount, -0.01)
})

test('支出更多保留单号和账号的前导零，修改只写差异，清空传 null', async () => {
  const { saveExpense } = await import(entryUrl)
  const base = { bookkeepingAmount: 15, expenseTypeId: '1', payTypeId: '2', expenseDate: '2026-10-01', expenseTime: '12:00:00' }
  const details = {
    counterparty: '模拟商家', expenseDesc: '模拟商品', counterpartyAcct: '000123',
    transactionId: '0009007199254741099', merchantOrderNo: '00123-A', transactionStatus: '交易成功',
  }
  const created = await saveExpense({ ...base, ...details }, null)
  for (const [key, value] of Object.entries(details)) assert.equal(created[key], value)
  const original = { ...base, ...details, id: '9' }
  const changed = await saveExpense({ ...original, counterparty: ' 新商家 ', expenseDesc: '', transactionId: '  ' }, original)
  assert.equal(changed.counterparty, '新商家')
  assert.equal(changed.expenseDesc, null)
  assert.equal(changed.transactionId, null)
  for (const key of ['counterpartyAcct', 'merchantOrderNo', 'transactionStatus']) assert.equal(Object.hasOwn(changed, key), false)
  await assert.rejects(saveExpense({ ...base, transactionStatus: '长'.repeat(21) }, null), /交易状态不能超过20个字符/)
})

test('退款按分联动，保留手工金额且清空提交 null', async () => {
  const { updateExpenseAmount } = await import(entryUrl)
  const row = { transactionAmount: 0.3, bookkeepingAmount: 0.3, expenseTypeId: '1', payTypeId: '2', expenseDate: '2026-10-01', expenseTime: '12:00:00' }
  const payload = () => finance.ledgerPayload('expense', row)
  updateExpenseAmount(row, 'refundAmount', '0.10')
  assert.equal(payload().bookkeepingAmount, 0.2)
  assert.equal(payload().refundAmount, 0.1)
  updateExpenseAmount(row, 'transactionAmount', '0.10')
  assert.equal(payload().bookkeepingAmount, 0)
  updateExpenseAmount(row, 'refundAmount', '')
  assert.equal(payload().refundAmount, null)
  assert.equal(payload().bookkeepingAmount, 0.1)
  row.bookkeepingAmount = '0.02'
  updateExpenseAmount(row, 'refundAmount', '0.04')
  assert.equal(payload().bookkeepingAmount, 0.02)
  for (const amount of ['-1', '0.11', '0.001', 'bad']) {
    assert.throws(() => finance.ledgerPayload('expense', { ...row, refundAmount: amount }), /退款金额/)
  }
  const batch = await finance.importExpenses([{ expenseTime: '2026-12-21 09:31:49', transactionAmount: 99, bookkeepingAmount: 26.4, successfulRefund: 72.6 }])
  assert.equal(batch[2][0].refundAmount, 72.6)
  assert.equal(batch[2][0].expenseDate, '2026-12-21')
  assert.equal(batch[2][0].expenseTime, '09:31:49')
})

test('账单导入请求白名单保留折叠和独立退款批次，过滤预览字段', async () => {
  const { minimalRequestPayload } = await import(payloadUrl)
  const recorded = { expenseTime: '2026-01-01 00:00:00' }
  const fields = { expenseDate: '2026-01-01', expenseTime: '00:00:00' }
  const [path, method, data] = await finance.importExpenses([
    { ...recorded, transactionId: '123', successfulRefund: 3, alipayRefundIds: ['123_A', '123_B'] },
    { ...recorded, transactionId: '456_C', successfulRefund: 0, alipayRefundIds: ['456_C'] },
    { ...recorded, transactionId: '789', successfulRefund: 0 },
  ])
  assert.deepEqual(minimalRequestPayload(path, method, data), [
    { ...fields, transactionId: '123', refundAmount: 3, alipayRefundIds: ['123_A', '123_B'] },
    { ...fields, transactionId: '456_C', refundAmount: 0, alipayRefundIds: ['456_C'] },
    { ...fields, transactionId: '789', refundAmount: 0 },
  ])
})

test('支出标签保留大 ID，集合未变省略，清空传空数组，筛选用重复参数', async () => {
  const { saveExpense } = await import(entryUrl)
  const first = { id: '9007199254741093' }, second = { id: '9007199254741094' }
  const row = { id: '9', bookkeepingAmount: 0, expenseTypeId: '1', payTypeId: '2',
    expenseDate: '2026-12-23', expenseTime: '00:00:00', tags: [first, second] }
  assert.equal(Object.hasOwn(await saveExpense({ ...row, tags: [second, first] }, row), 'tagIds'), false)
  const cleared = await saveExpense({ ...row, tags: [] }, row)
  assert.deepEqual(cleared.tagIds, [])
  assert.equal(Object.hasOwn(cleared, 'bookkeepingAmount'), false)
  assert.deepEqual((await saveExpense({ ...row, tags: [first] }, row)).tagIds, [first.id])
  assert.equal(finance.queryPath('/expense/query', {tagIds: [first.id, second.id], tagMatchMode: 'ALL'}),
    '/expense/query?tagIds=' + first.id + '&tagIds=' + second.id + '&tagMatchMode=ALL')
})

test('支出支付方式必填，未改时省略，改选时保留字符串 ID', async () => {
  const { saveExpense } = await import(entryUrl)
  const row = { id: '9', bookkeepingAmount: 26, expenseTypeId: '1',
    expenseDate: '2026-12-23', expenseTime: '00:00:00', payTypeId: '9007199254741001' }
  const saved = await saveExpense({ ...row, remark: '只改备注' }, row)
  assert.equal(Object.hasOwn(saved, 'payTypeId'), false)
  const changed = await saveExpense({ ...row, payTypeId: '9007199254741002' }, row)
  assert.equal(changed.payTypeId, '9007199254741002')
  await assert.rejects(saveExpense({ ...row, payTypeId: '' }, row), /支付方式/)
})

test('手记只要求日期，时间可选，未改动时不回写秒数，清除时传 null', async () => {
  const { saveExpense } = await import(entryUrl)
  const record = { bookkeepingAmount: 12, expenseDate: '2026-12-01', expenseTypeId: '1', payTypeId: '2' }
  const created = await saveExpense({ ...record, expenseTime: null }, null)
  assert.equal(created.expenseDate, record.expenseDate)
  assert.equal(Object.hasOwn(created, 'expenseTime'), false)
  await assert.rejects(saveExpense({ ...record, expenseDate: '', expenseTime: '00:00:00' }, null), /日期/)
  const original = { ...record, id: '9007199254741002', expenseTime: '01:02:03' }
  const changed = await saveExpense({ ...original, expenseDate: '2026-12-02' }, original)
  assert.equal(changed.expenseDate, '2026-12-02')
  assert.equal(Object.hasOwn(changed, 'expenseTime'), false)
  const cleared = await saveExpense({ ...original, expenseTime: null }, original)
  assert.deepEqual(cleared, { id: original.id, expenseTime: null })
  const midnight = await saveExpense({ ...original, expenseTime: '00:00:00' }, original)
  assert.equal(midnight.expenseTime, '00:00:00')
  const empty = { ...record, id: original.id }
  assert.equal(Object.hasOwn(await saveExpense({ ...empty, expenseTime: null }, empty), 'expenseTime'), false)
})
