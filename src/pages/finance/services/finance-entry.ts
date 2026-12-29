import { missingRequired } from '../../../services/form-required.ts';
import { request } from '../../../services/api.ts'
export function ledgerId(row: Record<string, any>): string { return typeof row.id === 'string' ? row.id : '' }
const amountPattern = /^-?(?:\d{1,8}(?:\.\d{0,2})?|\.\d{1,2})$/
function validRefund(value: string) {
  return !value || (!value.startsWith('-') && amountPattern.test(value))
}
function netAmount(draft: Record<string, any>) {
  const gross = String(draft.transactionAmount ?? '').trim()
  const refund = String(draft.refundAmount ?? '').trim()
  if (!amountPattern.test(gross) || !validRefund(refund)) return ''
  const cents = Math.round(Number(gross) * 100)
  const returned = Math.round(Number(refund) * 100)
  return String((cents - returned) / 100)
}

export function updateExpenseAmount(draft: Record<string, any>, key: 'transactionAmount' | 'refundAmount', value: string) {
  const current = String(draft.bookkeepingAmount ?? '').trim()
  const previousNet = netAmount(draft)
  draft[key] = value
  if (!current || (previousNet !== '' && Number(current) === Number(previousNet))) {
    draft.bookkeepingAmount = netAmount(draft)
  }
}

export function ledgerPayload(kind: string, draft: Record<string, any>) {
  const amountKey = kind === 'income' ? 'grossAmount' : 'bookkeepingAmount'
  const transaction = String(draft.transactionAmount ?? '').trim()
  const refund = String(draft.refundAmount ?? '').trim()
  if (kind === 'expense') {
    if (transaction && !amountPattern.test(transaction)) throw new Error('交易金额最多8位整数、两位小数')
    if (!validRefund(refund)) throw new Error('请输入非负退款金额，最多8位整数、两位小数')
  }
  const amount = String(draft[amountKey] ?? '').trim()
  if (!amountPattern.test(amount)) throw new Error('请输入有效金额，最多8位整数、两位小数')
  const data: Record<string, any> = {
    [amountKey]: Number(amount),
    remark: draft.remark === '' ? null : draft.remark,
  }
  if (kind === 'income') {
    if (missingRequired(kind, draft, 'incomeTypeId')) throw new Error('请选择收入类型')
    if (missingRequired(kind, draft, 'incomeDate')) throw new Error('请选择收入日期')
    data.incomeDate = draft.incomeDate
    data.incomeTypeId = draft.incomeTypeId
  } else {
    data.expenseDate = draft.expenseDate
    if (draft.expenseTime) data.expenseTime = draft.expenseTime
    else if (ledgerId(draft) && draft.expenseTime === null) data.expenseTime = null
    data.expenseTypeId = draft.expenseTypeId
    data.payTypeId = draft.payTypeId
    if (ledgerId(draft)) data.id = draft.id
    else {
      data.deviceId = draft.deviceId
      data.newDevice = draft.newDevice
    }
    if (draft.transactionAmount !== undefined) {
      data.transactionAmount = transaction ? Number(transaction) : null
    }
    if (draft.refundAmount !== undefined) {
      if (Number(refund) > 0 && !(data.transactionAmount >= Number(refund))) throw new Error('请填写交易金额，退款金额不能超过交易金额')
      data.refundAmount = refund ? Number(refund) : null
    }
    if (missingRequired(kind, draft, 'expenseTypeId') || missingRequired(kind, draft, 'payTypeId') || missingRequired(kind, draft, 'expenseDate')) throw new Error('请选择支出类型、支付方式和日期')
  }
  return data
}
export const fetchDictionary = (dictType: string) => request<{dictDetailList: any[]}>('/userDictType/getByDictType', 'GET', {dictType})
export const saveLedger = async (kind: string, draft: Record<string, any>) =>
  submitLedger(kind, ledgerId(draft), ledgerPayload(kind, draft))

export const expenseDetailFields = [
  { key: 'counterparty', label: '交易对方', limit: 100 },
  { key: 'expenseDesc', label: '商品说明', limit: 200 },
  { key: 'counterpartyAcct', label: '对方账号', limit: 100 },
  { key: 'transactionId', label: '交易单号', limit: 100 },
  { key: 'merchantOrderNo', label: '商家订单号', limit: 100 },
  { key: 'transactionStatus', label: '交易状态', limit: 20 },
] as const

// 支出写入只返回成功标志。用实际提交的字段回填列表，未改动的交易信息保留原值。
export async function saveExpense(draft: Record<string, any>, original: Record<string, any> | null) {
  const data = ledgerPayload('expense', draft)
  if (original) {
    // 只提交本次变更，补填或清除时刻不覆盖其他字段。
    for (const key of Object.keys(data)) {
      if (key !== 'id' && String(data[key] ?? '') === String(original[key] ?? '')) delete data[key]
    }
  }
  if (Array.isArray(draft.tags)) {
    const ids = draft.tags.map(tag => tag.id)
    const previous = (original?.tags || []).map(tag => tag.id)
    if (ids.length !== previous.length || ids.some(id => !previous.includes(id))) data.tagIds = ids
  }
  for (const { key, label, limit } of expenseDetailFields) {
    const previous = original?.[key] ?? ''
    if (draft[key] === undefined || draft[key] === previous) continue
    const value = (draft[key] ?? '').trim()
    if (value === previous) continue
    if (Array.from(value).length > limit) throw new Error(label + '不能超过' + limit + '个字符')
    data[key] = value || null
  }
  await submitLedger('expense', ledgerId(draft), data)
  return data.tagIds ? { ...data, tags: [...draft.tags] } : data
}
async function submitLedger(kind: string, id: string, data: Record<string, any>) {
  const result=await request('/' + kind + (kind === 'income' && id ? '/' + encodeURIComponent(id) : ''), id ? 'PUT' : 'POST', data)
  if(result===false)throw new Error('记录未保存，请重试')
  return result
}
export const deleteLedger = async (kind: string, id: string) => {const result=await request('/' + kind + '/' + encodeURIComponent(id), 'DELETE');if(result===false)throw new Error('记录未删除，请重试');return result}
