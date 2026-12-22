import { calendarDayLabel } from '../../../services/calendar.ts';
import type { ExerciseRecord, ExerciseStatisticsPoint } from './exercise.ts';

// 运动量的单位由类型决定。记录条数可以合并，运动量只在同一类型内相加。
export function exerciseTotals(rows: (ExerciseRecord | ExerciseStatisticsPoint)[]) {
  const byType = new Map<string, { typeId: string; count: number; quantity: number }>();
  let count = 0;
  for (const row of rows) {
    const typeId = row.exerciseTypeId;
    const entries = 'recordCount' in row ? row.recordCount : 1;
    const total = byType.get(typeId) ?? { typeId, count: 0, quantity: 0 };
    total.count += entries;
    total.quantity += row.exerciseCount ?? 0;
    byType.set(typeId, total);
    count += entries;
  }
  const types = [...byType.values()];
  const detail = types.length === 1 ? '合计 ' + types[0].quantity : types.length + ' 项运动';
  return {
    count,
    label: count + ' 条' + (count ? ' · ' + detail : ''),
    // 只有同日多项运动且同一项记了多次，才需要另列分项合计。
    subtotals: types.length > 1 ? types.filter(type => type.count > 1) : [],
  };
}

export function exerciseRecordGroups(rows: ExerciseRecord[], hasMore: boolean, summary: ExerciseStatisticsPoint[] | null) {
  const days = new Map<string, ExerciseRecord[]>();
  for (const row of rows) {
    const items = days.get(row.exerciseDate) ?? [];
    items.push(row);
    days.set(row.exerciseDate, items);
  }
  // 明细按日期倒序且已去重，只有分页边界的最后一天可能不完整。
  const boundary = hasMore ? rows[rows.length - 1]?.exerciseDate : undefined;
  const boundaryTotals = boundary && summary
    ? exerciseTotals(summary.filter(point => point.exerciseDate === boundary)) : null;
  return Array.from(days, ([date, items]) => {
    const totals = date === boundary ? boundaryTotals : exerciseTotals(items);
    const partial = !totals || totals.count < items.length;
    return {
      date, items, label: calendarDayLabel(date),
      total: partial ? '已加载 ' + items.length + ' 条' : totals.count > 1 ? totals.label : '',
      subtotals: partial ? [] : totals.subtotals,
    };
  });
}
