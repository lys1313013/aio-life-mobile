import { dateLabel, shiftDate } from '../../../services/time-format.ts';
import type { MembershipVO } from '../../../services/api-payload.ts';

export const billingCycles = [
  { value: 'week', label: '周', days: 7 },
  { value: 'two_weeks', label: '两周', days: 14 },
  { value: 'month', label: '月', months: 1 },
  { value: 'two_months', label: '两月', months: 2 },
  { value: 'quarter', label: '季', months: 3 },
  { value: 'half_year', label: '半年', months: 6 },
  { value: 'year', label: '年', months: 12 },
  { value: 'two_years', label: '两年', months: 24 },
  { value: 'three_years', label: '三年', months: 36 },
  { value: 'five_years', label: '五年', months: 60 },
  { value: 'lifetime', label: '终生' },
];
export const cycleLabels = billingCycles.map(item => item.label);

export function billingCycleFor(value) {
  return billingCycles.find(item => item.value === value);
}

// 分类使用完整列表，日期与服务端计算剩余天数时一致，不受客户端时区和分批渲染影响。
export function memberCategoryStats(rows: MembershipVO[]) {
  const dated = rows.find(row => row.expiryDate && row.remainingDays != null);
  const today = dated?.expiryDate ? shiftDate(dated.expiryDate, -Number(dated.remainingDays)) : dateLabel(new Date());
  const month = today.slice(0, 7);
  let activeCount = 0, expiringCount = 0, renewingCount = 0;
  let expiringThisMonthCount = 0, renewingThisMonthCount = 0, monthlyCents = 0;
  for (const row of rows) {
    if (row.status === 'expired') continue;
    if (row.status === 'active') activeCount++;
    if (row.status === 'expiring') expiringCount++;
    if (row.status === 'renewing') renewingCount++;
    if (row.expiryDate?.startsWith(month)) {
      if (row.autoRenew === 1) renewingThisMonthCount++;
      else expiringThisMonthCount++;
    }
    // 与订阅统计接口一致，尚未开通的记录参与到期统计，但不计入当前月均。
    if (!row.startDate || row.startDate <= today) monthlyCents += Math.round(Number(row.monthlyAmount ?? 0) * 100);
  }
  return { activeCount, expiringCount, renewingCount, expiringThisMonthCount, renewingThisMonthCount, monthlyAmount: monthlyCents / 100 };
}

// 到期日按自然周、自然月推算，月末取目标月最后一个有效日。
export function expiryDateFor(startDate, cycle) {
  if (cycle === 'lifetime') return null;
  const period = billingCycleFor(cycle);
  if (!period) return '';
  const base = startDate || dateLabel(new Date());
  return period.days ? shiftDate(base, period.days) : shiftDate(base, period.months, 'month');
}

// 与服务端一致，周和两周按每月 30 天折算，最终月均四舍五入到分。
export function monthlyAmountFor(price, cycle) {
  if (cycle === 'lifetime') return '0.00';
  const text = String(price ?? '').trim();
  if (!text || !Number.isFinite(Number(text)) || Number(text) < 0) return '';

  // 先用整数计算，避免直接除法使半分钱向下舍入。
  const decimals = text.split('.')[1]?.length || 0;
  const scale = 10 ** Math.max(2, decimals);
  const period = billingCycleFor(cycle);
  if (!period) return '';
  const units = Math.round(Number(text) * scale);
  const divisor = (scale / 100) * (period.days || period.months);
  const monthlyCents = (period.days ? units * 30 : units) / divisor;
  return (Math.round(monthlyCents) / 100).toFixed(2);
}
