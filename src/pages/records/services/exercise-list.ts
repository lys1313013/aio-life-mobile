import { calendarDayLabel } from '../../../services/calendar.ts';
import type { ExerciseRecord, ExerciseStatisticsPoint } from './exercise.ts';

export interface ExerciseCard {
  typeId: string;
  items: ExerciseRecord[];
  quantity: number | null;
  count: number;
}

// 多选时只有同一类型的数量才可以相加。
export function exerciseTotals(rows: ExerciseRecord[]) {
  const types = new Set(rows.map(row => row.exerciseTypeId));
  const detail = types.size === 1
    ? '合计 ' + rows.reduce((sum, row) => sum + (row.exerciseCount ?? 0), 0)
    : types.size + ' 项运动';
  return { label: rows.length + ' 条' + (rows.length ? ' · ' + detail : '') };
}

export function exerciseRecordGroups(rows: ExerciseRecord[], hasMore: boolean, summary: ExerciseStatisticsPoint[] | null) {
  const days = new Map<string, ExerciseRecord[]>();
  for (const row of rows) {
    const items = days.get(row.exerciseDate) ?? [];
    items.push(row);
    days.set(row.exerciseDate, items);
  }
  // 分页边界当天可能只加载了一部分。柱子对应已有记录，同轮统计可补全总量。
  const boundary = hasMore ? rows[rows.length - 1]?.exerciseDate : undefined;
  const points = new Map<string, ExerciseStatisticsPoint>();
  if (boundary && summary) {
    for (const point of summary) if (point.exerciseDate === boundary) points.set(point.exerciseTypeId, point);
  }
  return Array.from(days, ([date, items]) => {
    const byType = new Map<string, ExerciseCard>();
    for (const item of items) {
      const typeId = item.exerciseTypeId;
      const card: ExerciseCard = byType.get(typeId) ?? { typeId, items: [], quantity: null, count: 0 };
      card.items.push(item);
      card.count++;
      if (item.exerciseCount != null) card.quantity = (card.quantity ?? 0) + item.exerciseCount;
      byType.set(typeId, card);
    }
    const cards = [...byType.values()];
    let progress = '';
    if (date === boundary) {
      const valid = cards.every(card => (points.get(card.typeId)?.recordCount ?? 0) >= card.count);
      const count = valid ? [...points.values()].reduce((sum, point) => sum + point.recordCount, 0) : 0;
      if (count !== items.length) progress = '已加载 ' + items.length + (valid ? ' / ' + count : '') + ' 条';
      if (valid) for (const card of cards) {
        const point = points.get(card.typeId);
        if (point && point.recordCount > card.count) {
          card.count = point.recordCount;
          card.quantity = point.exerciseCount;
        }
      }
    }
    const pairs: ExerciseCard[][] = [];
    for (let i = 0; i < cards.length; i += 2) pairs.push(cards.slice(i, i + 2));
    return { date, items, label: calendarDayLabel(date), progress, pairs };
  });
}
