import { missingRequired } from '../form-required.ts';
// 纯业务契约，可直接用于模拟测试；所有 ID 保留服务端字符串。
export const goalTypes = ['日', '周', '月', '季度', '半年', '年度', '三年', '五年', '十年', '终生']
export const statuses = ['not_started', 'in_progress', 'completed', 'on_hold']
export const statusLabels = ['待开始', '进行中', '已完成', '搁置']
export function recordId(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('记录 ID 异常，请重新加载')
  return value
}
export function tagsText(tags) {
  return Array.isArray(tags) ? tags.join('，') : ''
}
export function tagsList(text) {
  return String(text || '').split(/[,，]/).map(t => t.trim()).filter(Boolean)
}
export function dateTime(date, time = '00:00') { return date ? date.slice(0, 10) + ' ' + time.slice(0, 5) + ':00' : null }
export function goalPayload(form, preview = false) {
  if (!preview && missingRequired('goal', form, 'title')) throw new Error('请输入目标标题')
  if (!Number.isInteger(Number(form.type)) || form.type < 1 || form.type > 10) throw new Error('请选择目标类型')
  if (!statuses.includes(form.status)) throw new Error('请选择目标状态')
  const payload = { ...form, title: form.title.trim(), type: Number(form.type) }
  if (form.tags != null) payload.tags = tagsList(form.tags)
  if (form.id) payload.id = recordId(form.id)
  for (const key of ['targetValue', 'currentValue']) {
    if (form[key] === undefined) continue
    if (form[key] === '' || form[key] == null) payload[key] = null
    else { const value = Number(form[key]); if (!Number.isFinite(value) || value < 0 || value > 999999999999.99 || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) throw new Error('目标值和当前值必须为非负数，最多两位小数'); payload[key] = value }
  }
  if (payload.startDate && payload.endDate && payload.endDate < payload.startDate) throw new Error('结束时间不能早于开始时间')
  if (form.progressMode === 'graphql') {
    for (const key of ['progressVariables', 'progressVariableBindings']) {
      let value
      try { value = JSON.parse(form[key] || '{}') } catch (_) { throw new Error('变量 JSON 格式错误') }
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('变量必须为 JSON 对象')
      payload[key] = JSON.stringify(value)
    }
    if (!form.progressQuery?.trim() || !form.progressValuePath?.trim()) throw new Error('请填写查询和结果路径')
    if (!(payload.targetValue > 0)) throw new Error('自动查询需要大于零的目标值')
    delete payload.currentValue
  }
  return payload
}
export function goalDateRange(type, now = new Date()) {
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate()), end = new Date(start)
  if (type === 2) { start.setDate(start.getDate() - start.getDay()); end = new Date(start); end.setDate(end.getDate() + 6) }
  else if (type === 3) { start.setDate(1); end = new Date(start.getFullYear(), start.getMonth() + 1, 0) }
  else if (type === 4) { start = new Date(start.getFullYear(), Math.floor(start.getMonth() / 3) * 3, 1); end = new Date(start.getFullYear(), start.getMonth() + 3, 0) }
  else if (type === 5) { start = new Date(start.getFullYear(), start.getMonth() < 6 ? 0 : 6, 1); end = new Date(start.getFullYear(), start.getMonth() + 6, 0) }
  else if (type === 6) { start = new Date(start.getFullYear(), 0, 1); end = new Date(start.getFullYear(), 11, 31) }
  else if ([7, 8, 9].includes(type)) end.setFullYear(end.getFullYear() + ({ 7: 3, 8: 5, 9: 10 })[type])
  else if (type === 10) return { startDate: null, endDate: null }
  const format = date => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
  return { startDate: format(start) + ' 00:00:00', endDate: format(end) + ' 23:59:59' }
}
export function memberPayload(form) {
  const lifetime = form.billingCycle === 'lifetime'
  if (missingRequired('member', form)) throw new Error(lifetime ? '请输入会员名称' : '请输入会员名称和到期日期')
  if (!lifetime && form.startDate && form.expiryDate < form.startDate) throw new Error('到期日期不能早于开通日期')
  const payload = { ...form, name: form.name.trim() }
  if (!form.id || form.autoRenew !== undefined) payload.autoRenew = Number(form.autoRenew ?? 0)
  if (!form.id || form.isPinned !== undefined) payload.isPinned = form.isPinned === 1 ? 1 : 0
  if (form.providerId !== undefined) payload.providerId = form.providerId ? recordId(form.providerId) : null
  if (form.id) payload.id = recordId(form.id)
  for (const key of ['provider', 'remark', 'startDate']) {
    if (form[key] === '') payload[key] = null
  }
  if (lifetime) Object.assign(payload, { expiryDate: null, autoRenew: 0, monthlyAmount: 0 })
  for (const key of lifetime ? ['price'] : ['price', 'monthlyAmount']) {
    if (form[key] === undefined) continue
    if (form[key] === '' || form[key] === null) {
      if (form.id && key === 'monthlyAmount') delete payload[key]
      else payload[key] = null
      continue
    }
    const number = Number(form[key])
    if (!Number.isFinite(number) || number < 0) throw new Error('金额必须为非负数字')
    payload[key] = number
  }
  return payload
}
export function addMonthsClamped(date, months) {
  const parts = date.slice(0, 10).split('-').map(Number); const target = new Date(parts[0], parts[1] - 1 + months, 1); target.setDate(Math.min(parts[2], new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate())); return target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0') + '-' + String(target.getDate()).padStart(2, '0')
}
