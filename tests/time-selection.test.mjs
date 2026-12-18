import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'

const source = await readFile(new URL('../src/services/time-selection.ts', import.meta.url), 'utf8')
const { freeMinutesBefore, freeTimeRanges, endBounds, linkedEndMinute, nearestTime, resolveTimeWheelSelection } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const record = { id: '9223372036854775807', date: '2026-10-04', startMinute: 600, endMinute: 659 }

const existing = [record, { startMinute: 540, endMinute: 599 }, { startMinute: 680, endMinute: 700 }]

test('排除自身与其他日期，合并乱序重叠记录，允许选择所有空档', () => {
  const ranges = freeTimeRanges(record, [
    ...existing.slice().reverse(),
    { startMinute: 681, endMinute: 690 },
    { date: '2026-10-03', startMinute: 0, endMinute: 1439 },
  ])
  assert.deepEqual(ranges, [{ min: 0, max: 539 }, { min: 600, max: 679 }, { min: 701, max: 1439 }])
  assert.deepEqual(endBounds(ranges, 600), { min: 600, max: 679 })
  assert.equal(endBounds(ranges, 650).max, 679)
  assert.equal(endBounds(ranges, 680).max, -1)
  assert.equal(nearestTime(660, ranges, true), 660)
  assert.equal(nearestTime(700, ranges, true), 701)
  assert.equal(nearestTime(540, ranges, true), -1)
})

test('首页待记录时长累计今天已过去的所有空档，不扣除未来分钟', () => {
  const noon = freeTimeRanges({}, [{ startMinute: 720, endMinute: 750 }])
  assert.equal(freeMinutesBefore(noon, 780), 749)
  assert.equal(freeMinutesBefore(noon, 781), 750)
  const ranges = freeTimeRanges({}, [
    { startMinute: 800, endMinute: 820 },
    { startMinute: 760, endMinute: 790 },
    { startMinute: 60, endMinute: 90 },
    { startMinute: 80, endMinute: 119 },
  ])
  assert.equal(freeMinutesBefore(ranges, 0), 0)
  assert.equal(freeMinutesBefore(ranges, 780), 700)
  assert.equal(freeMinutesBefore([], 780), 0)
})

test('保留清晨空档时仍能补录上午或下午，11:00–12:00 两个端点都禁选', () => {
  const ranges = freeTimeRanges({ id: '', date: record.date }, [
    { startMinute: 420, endMinute: 479 }, { startMinute: 660, endMinute: 720 },
  ])
  assert.deepEqual(ranges, [{ min: 0, max: 419 }, { min: 480, max: 659 }, { min: 721, max: 1439 }])
  assert.equal(linkedEndMinute(ranges, 540, 0, 419), 659)
  assert.equal(linkedEndMinute(ranges, 780, 0, 419), 1199)
})

test('同段微调不动结束，跨段保留时长，向前、向后及日末均截断', () => {
  const ranges = freeTimeRanges(record, existing)
  assert.equal(linkedEndMinute(ranges, 615, 600, 659), 659)
  assert.equal(linkedEndMinute(ranges, 660, 600, 659), 679)
  assert.equal(linkedEndMinute(ranges, 500, 600, 659), 539)
  assert.equal(linkedEndMinute(ranges, 720, 600, 659), 779)
  assert.equal(linkedEndMinute(ranges, 1439, 600, 659), 1439)
})

test('保留单分钟空档，全天占用时没有可选时间', () => {
  assert.deepEqual(freeTimeRanges(record, [{ startMinute: 1, endMinute: 1438 }]), [{ min: 0, max: 0 }, { min: 1439, max: 1439 }])
  assert.deepEqual(freeTimeRanges(record, [{ startMinute: 0, endMinute: 1439 }]), [])
})

test('分钟连续滚动跨小时，支持快速跨多小时和反向返回', () => {
  assert.equal(resolveTimeWheelSelection(600, 599, 'minute', 0, 1439), 599)
  assert.equal(resolveTimeWheelSelection(599, 600, 'minute', 0, 1439), 600)
  assert.equal(resolveTimeWheelSelection(599, 721, 'minute', 0, 1439), 721)
  assert.equal(resolveTimeWheelSelection(721, 598, 'minute', 0, 1439), 598)
  assert.equal(resolveTimeWheelSelection(610, 11, 'hour', 0, 1439), 670)
})

test('调小时后连续跨过 59/00，小时联动同步通知不会回退分钟', () => {
  let selected = 599
  for (const [field, index, expected] of [
    ['hour', 11, 719], ['minute', 720, 720], ['hour', 12, 720],
    ['minute', 721, 721], ['minute', 719, 719], ['hour', 11, 719],
    ['minute', 718, 718], ['hour', 10, 658], ['minute', 660, 660],
    ['hour', 11, 660], ['minute', 661, 661],
  ]) {
    selected = resolveTimeWheelSelection(selected, index, field, 0, 1439)
    assert.equal(selected, expected, `${field} ${index}`)
  }
})

test('原生滚轮落在禁选项时回到边界，无合法范围时保留原值', () => {
  assert.equal(resolveTimeWheelSelection(600, 599, 'minute', 600, 679), 600)
  assert.equal(resolveTimeWheelSelection(679, 680, 'minute', 600, 679), 679)
  assert.equal(resolveTimeWheelSelection(0, -1, 'minute', 0, 1439), 0)
  assert.equal(resolveTimeWheelSelection(1439, 1440, 'minute', 0, 1439), 1439)
  assert.equal(resolveTimeWheelSelection(610, 15, 'hour', 600, 679), 679)
  assert.equal(resolveTimeWheelSelection(610, 15, 'hour', 1, 0), 610)
})
