import type { Transaction } from './import-parser.ts';
import { financeChartColor } from './ledger-trend.ts';

export type BillOption = { id: string; dictLabel: string; dictValue?: string; color?: string; icon?: string };

export function billMoney(value: number) {
  const cents = Math.round(value * 100);
  const fixed = (Math.abs(cents) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (cents < 0 ? '-¥' : '¥') + fixed;
}

export function validBillAmount(value: string) {
  return /^-?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value.trim())
    && Number.isSafeInteger(Math.round(Number(value) * 100));
}

export function originalCategory(row: Pick<Transaction, 'transactionType' | 'type'>) {
  return row.transactionType || row.type || '未分类';
}

export function dateLabel(day: string, year: boolean) {
  if (!day) return '日期待补全';
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).getDay();
  return (year ? y + '年' : '') + m + '月' + d + '日 周' + '日一二三四五六'[weekday];
}

// 账单的日期与金额按原值分组，筛选和排序只改变明细的显示范围。
export function billSummary(rows: Transaction[]) {
  let first = '', last = '', cents = 0;
  const ids = new Set<string>();
  const duplicates = new Set<string>();
  const categories = new Set<string>();
  for (const row of rows) {
    const day = row.expenseTime.slice(0, 10);
    if (day && (!first || day < first)) first = day;
    if (day && day > last) last = day;
    cents += Math.round(row.bookkeepingAmount * 100);
    if (row.transactionId && ids.has(row.transactionId)) duplicates.add(row.transactionId);
    ids.add(row.transactionId);
    categories.add(originalCategory(row));
  }
  const crossYear = first.slice(0, 4) !== last.slice(0, 4);
  const range = first === last ? first : first + ' – ' + (crossYear ? last : last.slice(5));
  return { range: range.replace(/-/g, '.'), crossYear, amount: billMoney(cents / 100), duplicates, categories: [...categories] };
}

// 仅清理列表摘要，完整商品说明、交易号和商家订单号仍用于详情与提交。
export function billDescription(row: Pick<Transaction, 'counterparty' | 'expenseDesc' | 'transactionType' | 'type'>) {
  const merchant = row.counterparty.trim() === '/' ? '' : row.counterparty.trim();
  const description = row.expenseDesc.trim() === '/' ? '' : row.expenseDesc.trim();
  const detail = description === merchant ? '' : description
    .replace(/[_\s]+\d{10,}(?:_\d+)*$/, '')
    .replace(/_\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/g, '')
    .replace(/_/g, ' ').trim();
  return { title: merchant || detail || originalCategory(row), detail: merchant && detail !== merchant ? detail : '' };
}

export function billTypeOptions(types: BillOption[]) {
  return types.map((type, index) => ({ ...type, color: categoryColor(type, index) }));
}

function categoryColor(type: BillOption | undefined, index: number) {
  return type?.color && /^#[\da-f]{6}$/i.test(type.color) ? type.color : financeChartColor(index);
}

// 交易号可能重复，按原始行号定位，避免筛选或排序后误删另一笔。
export function billIssues(rows: Transaction[], types: BillOption[], payments: BillOption[], duplicates: Set<string>) {
  const typeIds = new Set(types.map(item => item.id));
  const paymentIds = new Set(payments.map(item => item.id));
  const issues = new Map<number, string>();
  rows.forEach((row, index) => {
    if (duplicates.has(row.transactionId)) issues.set(index, '交易号重复');
    else if (!row.expenseTime) issues.set(index, '请补全日期和时间');
    else if (!typeIds.has(row.expenseTypeId || '') || !paymentIds.has(row.payTypeId)) issues.set(index, '请补全类型和支付方式');
    else if (!validBillAmount(String(row.bookkeepingAmount)) || !validBillAmount(String(row.transactionAmount))) issues.set(index, '请检查金额');
  });
  return issues;
}

export function billGroups(rows: Transaction[], types: BillOption[], payments: BillOption[],
  category: string, sort: string, summary: ReturnType<typeof billSummary>, issues: Map<number, string>, issuesOnly: boolean) {
  const byAmount = sort === '金额降序';
  const expenseTypes = new Map(billTypeOptions(types).map(type => [type.id, type]));
  const payTypes = new Map(payments.map(p => [p.id, p.dictLabel]));
  const items = rows.map((row, index) => ({ row, index }))
    .filter(({ row, index }) => issuesOnly ? issues.has(index) : category === '全部' || originalCategory(row) === category)
    .sort((a, b) => byAmount ? b.row.bookkeepingAmount - a.row.bookkeepingAmount
      : b.row.expenseTime.localeCompare(a.row.expenseTime));
  const records = items.map(({ row, index }) => {
    const type = expenseTypes.get(row.expenseTypeId || '');
    const payment = payTypes.get(row.payTypeId);
    const day = row.expenseTime.slice(0, 10);
    const time = row.expenseTime.slice(11, 16);
    const subtitle = [type?.dictLabel || '类型待补全', payment || '支付方式待补全'];
    const { title, detail } = billDescription(row);
    if (detail) subtitle.push(detail);
    return {
      index, day, title, subtitle: subtitle.join(' · '),
      time: byAmount ? (day ? day.slice(summary.crossYear ? 0 : 5) + ' ' + time : '日期待补全') : time,
      icon: type?.icon, initial: type?.dictLabel.slice(0, 1) || '?', color: type?.color || '#cf773e',
      amount: billMoney(row.bookkeepingAmount), refund: row.successfulRefund > 0 ? billMoney(row.successfulRefund) : '',
      credit: row.bookkeepingAmount < 0, issue: issues.get(index) || '',
    };
  });
  const groups: { label: string; cents: number; items: typeof records }[] = [];
  for (const item of records) {
    const label = byAmount ? '金额降序' : dateLabel(item.day, summary.crossYear);
    let group = groups[groups.length - 1];
    if (!group || group.label !== label) {
      group = { label, cents: 0, items: [] };
      groups.push(group);
    }
    group.cents += Math.round(rows[item.index].bookkeepingAmount * 100);
    group.items.push(item);
  }
  return groups;
}

// 保持与 Web 相同的原交易分类口径。按分汇总，跨月退款按负值计入对应月份。
export function billStatistics(rows: Transaction[], types: BillOption[]) {
  const months = new Set<string>();
  const categories = new Map<string, { name: string; cents: number; count: number; monthly: Map<string, number> }>();
  for (const row of rows) {
    const name = originalCategory(row);
    const month = row.expenseTime.slice(0, 7) || '日期待补全';
    const cents = Math.round(row.bookkeepingAmount * 100);
    months.add(month);
    let item = categories.get(name);
    if (!item) {
      item = { name, cents: 0, count: 0, monthly: new Map() };
      categories.set(name, item);
    }
    item.count++;
    item.cents += cents;
    item.monthly.set(month, (item.monthly.get(month) || 0) + cents);
  }
  const labels = [...months].sort();
  const series = [...categories.values()].sort((a, b) => b.cents - a.cents)
    .map(({ name, cents, count, monthly }, index) => {
      const typeIndex = types.findIndex(type => type.dictLabel === name);
      const color = categoryColor(types[typeIndex], typeIndex === -1 ? types.length + index : typeIndex);
      return { name, count, value: cents / 100, color, values: labels.map(month => (monthly.get(month) || 0) / 100) };
    });
  return { labels, series };
}
