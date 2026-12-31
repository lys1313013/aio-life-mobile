import type { MembershipVO } from './api-payload.ts'

export function membershipDate(row: Pick<MembershipVO, 'expiryDate' | 'status'>, context: 'card' | 'order') {
  if (!row.expiryDate) return '终生有效'
  if (row.status !== 'renewing') return row.expiryDate + ' 到期'
  return context === 'card' ? row.expiryDate : row.expiryDate + ' 预计续费'
}

export function renewalCountdown(days: string | null) {
  if (days == null) return '即将续费'
  return days === '0' ? '今日续费' : days + ' 天后续费'
}
