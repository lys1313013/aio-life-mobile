import { missingRequired } from '../../../services/form-required.ts';
import { request } from '../../../services/api.ts'
export function ledgerId(row: Record<string, any>): string { return typeof row.id === 'string' ? row.id : '' }
function netAmount(draft: Record<string, any>) {
  const gross = String(draft.transactionAmount ?? '').trim()
  if (!gross) return ''
  const cents = Math.round(Number(gross) * 100)
  const returned = Math.round(Number(draft.refundAmount ?? 0) * 100)
  if (!Number.isFinite(cents) || !Number.isFinite(returned)) return ''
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
  const data: Record<string, any> = {
    [amountKey]: Number(draft[amountKey]),
    remark: draft.remark === '' ? null : draft.remark,
  }
  if (!Number.isFinite(data[amountKey]) || missingRequired(kind, draft, amountKey)) throw new Error('请输入有效金额')
  if (kind === 'income') {
    if (missingRequired(kind, draft, 'incomeTypeId')) throw new Error('请选择收入类型')
    if (missingRequired(kind, draft, 'incomeDate')) throw new Error('请选择收入日期')
    data.incomeDate = draft.incomeDate
    data.incomeTypeId = draft.incomeTypeId
  } else {
    data.expenseTime = draft.expenseTime
    data.expenseTypeId = draft.expenseTypeId
    data.payTypeId = draft.payTypeId
    if (ledgerId(draft)) data.id = draft.id
    else {
      data.deviceId = draft.deviceId
      data.newDevice = draft.newDevice
    }
    if (draft.transactionAmount !== undefined) {
      const amount = draft.transactionAmount
      data.transactionAmount = amount == null || String(amount).trim() === '' ? null : Number(amount)
      if (data.transactionAmount != null && !Number.isFinite(data.transactionAmount)) throw new Error('请输入交易金额')
    }
    if (draft.refundAmount !== undefined) {
      const refund = String(draft.refundAmount ?? '').trim()
      if (refund && !/^(?:\d{1,8}(?:\.\d{0,2})?|\.\d{1,2})$/.test(refund)) throw new Error('请输入非负退款金额，最多两位小数')
      if (Number(refund) > 0 && !(data.transactionAmount >= Number(refund))) throw new Error('请填写交易金额，退款金额不能超过交易金额')
      data.refundAmount = refund ? Number(refund) : null
    }
    if (missingRequired(kind, draft, 'expenseTypeId') || missingRequired(kind, draft, 'payTypeId') || missingRequired(kind, draft, 'expenseTime')) throw new Error('请选择支出类型、支付方式和日期')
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
  if (original && original.payTypeId === data.payTypeId) delete data.payTypeId
  if (Array.isArray(draft.tags)) {
    const ids = draft.tags.map(tag => tag.id)
    const previous = (original?.tags || []).map(tag => tag.id)
    if (ids.length !== previous.length || ids.some(id => !previous.includes(id))) {
      if (original) {
        for (const key of Object.keys(data)) {
          if (key !== 'id' && String(data[key] ?? '') === String(original[key] ?? '')) delete data[key]
        }
      }
      data.tagIds = ids
    }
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
