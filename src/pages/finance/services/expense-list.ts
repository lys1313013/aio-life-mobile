import type { Tag } from './expense-tags.ts';
import { calendarDayLabel } from '../../../services/calendar.ts';
import { billDescription, billMoney, billTypeOptions } from './import-preview.ts';
import type { BillOption } from './import-preview.ts';

type Expense = {
  id: string;
  tags?: Tag[];
  expenseDate: string;
  expenseTime?: string;
  expenseTypeId: string;
  payTypeId: string;
  bookkeepingAmount: number;
  transactionAmount?: number;
  refundAmount?: number;
  counterparty?: string;
  expenseDesc?: string;
  remark?: string;
  deviceName?: string;
};

function expenseItem(row: Expense, type: BillOption | undefined, payment: BillOption | undefined, byDay: boolean) {
  const category = type?.dictLabel || '未分类';
  const remark = row.remark?.trim();
  // 只清理列表文案，编辑和提交仍用原始记录。
  const description = (row.expenseDesc || '').replace(/[（(]\d{16,}[）)]/g, '').trim();
  const { title, detail } = billDescription({
    counterparty: row.counterparty || '',
    expenseDesc: /^订单[：:]?\s*\d+$/.test(description) ? '' : description,
    type: remark && remark !== '/' ? remark : category,
  });
  const cents = Math.round(row.bookkeepingAmount * 100);
  const different = row.transactionAmount != null && Math.round(row.transactionAmount * 100) !== cents;
  const tail = [payment?.dictLabel, detail].filter(Boolean).join(' · ');
  return {
    id: row.id, row, title, cents, category, payment, tail,
    subtitle: [category, tail].filter(Boolean).join(' · '),
    time: [byDay ? '' : row.expenseDate, row.expenseTime?.slice(0, 5)].filter(Boolean).join(' '),
    icon: type?.icon, color: type?.color || '#cf773e',
    amount: billMoney(row.bookkeepingAmount),
    transaction: different ? '交易金额 ' + billMoney(row.transactionAmount!) : '',
  };
}
export type ExpenseItem = ReturnType<typeof expenseItem>;

// 保留服务端顺序。传入已按 ID 去重的全部已加载页，同一天跨页仍归入同一张卡片。
export function expenseGroups(rows: Expense[], types: BillOption[], payments: BillOption[], byDay: boolean) {
  const categories = new Map(billTypeOptions(types).map(type => [type.id, type]));
  const methods = new Map(payments.map(payment => [payment.id, payment]));
  const groups: { key: string; label: string; cents: number; items: ExpenseItem[] }[] = [];
  for (const row of rows) {
    const key = byDay ? row.expenseDate : 'amount';
    let group = groups[groups.length - 1];
    if (!group || key !== group.key) {
      group = { key, label: byDay ? calendarDayLabel(key) : '', cents: 0, items: [] };
      groups.push(group);
    }
    const item = expenseItem(row, categories.get(row.expenseTypeId), methods.get(row.payTypeId), byDay);
    group.items.push(item);
    group.cents += item.cents;
  }
  return groups;
}
