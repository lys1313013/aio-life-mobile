import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../src/services/time-format.ts', import.meta.url), 'utf8');
const { periodRange, shiftDate, categoryPath, categoryMatches, validateRecord, recordMinutes, adjustRecordTime, durationEnd, matchesCategories, distributionStats, trendPeriods, periodStatistics, trackedComparisons, trendStatistics } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
test('日周月区间遵循周一开始、闰年、跨年及月底夹紧', () => {
  assert.deepEqual(periodRange('2026-01-01', 'week'), { start: '2025-12-29', end: '2026-01-04', days: 7 });
  assert.deepEqual(periodRange('2024-02-18', 'month'), { start: '2024-02-01', end: '2024-02-29', days: 29 });
  assert.equal(shiftDate('2026-03-31', -1, 'month'), '2026-02-28');
  assert.equal(shiftDate('2026-01-01', -1), '2025-12-31');
});
test('分类筛选包含任意深度子分类，环不会死循环，保留大整数 ID', () => {
  const cats = [{ id: '9223372036854775807', name: '学习' }, { id: 'b', name: '阅读', parentId: '9223372036854775807' }, { id: 'c', name: '技术', parentId: 'b' }];
  assert.equal(categoryPath('c', cats), '学习 / 阅读 / 技术');
  assert.equal(categoryMatches('c', '9223372036854775807', cats), true);
  assert.equal(categoryMatches('b', 'c', cats), false);
  assert.equal(categoryMatches('c', 'x', [{ id: 'c', parentId: 'c' }]), false);
});
test('时迹表单校验分类、日期、分钟闭区间及运动明细', () => {
  const record = { id: '1', date: '2026-09-30', categoryId: 'a', startMinute: 60, endMinute: 119 };
  assert.equal(recordMinutes(record), 60);
  assert.equal(validateRecord(record), '');
  assert.match(validateRecord({ ...record, categoryId: '' }), /请选择分类/);
  assert.match(validateRecord({ ...record, endMinute: 59 }), /结束时间/);
  assert.match(validateRecord({ ...record, endMinute: 1440 }), /不能跨天/);
  assert.match(validateRecord({ ...record, date: '2026-02-30' }), /有效日期/);
  assert.equal(recordMinutes({ startMinute: 0, endMinute: 1439 }), 1440);
  assert.equal(validateRecord({ ...record, startMinute: 1439, endMinute: 1439 }), '');
  assert.match(validateRecord({ ...record, exercises: [{ exerciseTypeId: '', exerciseCount: -1 }] }), /运动/);
  for (const item of [null, { id: '7' }, { id: '7', exerciseTypeId: '0' }]) {
    assert.match(validateRecord({ ...record, exercises: [item] }), /运动/);
  }
  assert.equal(validateRecord({ ...record, exercises: [{ id: '7', exerciseTypeId: '9223372036854775001' }] }), '');
});

test('Web 同口径快捷调时和小时分钟联动不跨相邻记录，23:10-23:33为24分钟', () => {
  const record = { id: '1', date: '2026-09-30', categoryId: 'a', startMinute: 600, endMinute: 659 };
  const existing = [{ id: '2', startMinute: 540, endMinute: 599 }, { id: '3', startMinute: 680, endMinute: 700 }];
  assert.equal(adjustRecordTime(record, existing, 'startMinute', -30), 600);
  assert.equal(adjustRecordTime(record, existing, 'endMinute', 30), 679);
  assert.equal(adjustRecordTime(record, existing, 'endMinute', -100), 600);
  assert.equal(durationEnd(record, existing, 120), 679);
  assert.equal(recordMinutes({ startMinute: 1390, endMinute: 1413 }), 24);
});


test('多分类父子交叉选择去重，默认按根分类汇总，选中后保留明细', () => {
  const categories = [{ id: 'a', name: '学习' }, { id: 'b', parentId: 'a', name: '阅读' }, { id: 'c', name: '运动' }];
  const records = [{ categoryId: 'a', startMinute: 0, endMinute: 29 }, { categoryId: 'b', startMinute: 30, endMinute: 59 }, { categoryId: 'c', startMinute: 60, endMinute: 69 }];
  assert.equal(matchesCategories('b', ['a', 'b'], categories), true);
  assert.equal(matchesCategories('c', ['a', 'b'], categories), false);
  assert.deepEqual(distributionStats(records, categories).map(r => [r.id, r.minutes]), [['a', 60], ['c', 10]]);
  assert.equal(distributionStats(records, categories, ['a', 'b']).reduce((n, r) => n + r.minutes, 0), 60);
});
test('十期趋势跨年、闰月完整，按全部记录日数计算筛选日均，空周期补零', () => {
  const periods = trendPeriods('2024-03-31', 'month');
  assert.equal(periods.length, 10);
  assert.deepEqual(periods.at(-2), { start: '2024-02-01', end: '2024-02-29', days: 29 });
  assert.equal(trendPeriods('2026-01-01', 'week').at(-1).start, '2025-12-29');
  const categories = [{ id: 'a', name: '学习' }, { id: 'b', name: '运动' }];
  const records = [{ date: '2024-02-01', categoryId: 'a', startMinute: 0, endMinute: 59 }, { date: '2024-02-02', categoryId: 'b', startMinute: 0, endMinute: 59 }];
  const result = periodStatistics(records, categories, ['a'], periods, true);
  assert.equal(result.at(-2).minutes, 30);
  assert.equal(result.at(-1).minutes, 0);
});

test('分类索引保留父子各自的跟踪时长、停用分类历史、缺失父级和循环保护', () => {
  const categories = [
    { id: '9223372036854775807', name: '学习', isTrackTime: 1 },
    { id: '2', name: '阅读', parentId: '9223372036854775807', isTrackTime: 1 },
    { id: '3', name: '小说', parentId: '2', isTrackTime: 1, isEnabled: 0 },
    { id: '4', name: '其他', parentId: '5' },
    { id: '6', name: '循环', parentId: '6' },
  ];
  const row = (categoryId, endMinute) => ({ categoryId, startMinute: 0, endMinute });
  const records = [row('3', 49), row('9223372036854775807', 9), row('4', 4), row('6', 0)];
  assert.deepEqual(trackedComparisons(records, [row('2', 59)], categories), [
    { id: '9223372036854775807', name: '学习', minutes: 60, diff: 0 },
    { id: '2', name: '学习 / 阅读', minutes: 50, diff: -10 },
  ]);
  assert.deepEqual(distributionStats(records, categories).map(item => item.name), ['学习', '其他', '循环']);
});

test('趋势总榜按原始分钟数和首次出现排序，按周期内全部记录日计算日均', () => {
  const data = [
    { date: '2026-12-01', categoryId: '2', startMinute: 0, endMinute: 59 },
    { date: '2026-12-02', categoryId: '3', startMinute: 0, endMinute: 0 },
    { date: '2027-01-01', categoryId: '1', startMinute: 0, endMinute: 59 },
  ];
  const cats = ['1', '2', '3'].map(id => ({ id, name: id }));
  const summary = trendStatistics(data, cats, ['1', '2'], trendPeriods('2027-01-31', 'month'), true);
  assert.deepEqual(summary.totals.map(row => [row.id, row.minutes]), [['2', 60], ['1', 60]]);
  assert.deepEqual(summary.data.slice(-2).map(row => row.minutes), [30, 60]);
});
