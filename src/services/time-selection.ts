// 每段都包含首尾分钟。推荐接口的占用记录可能只带起止分钟。
export function freeTimeRanges(record, existing) {
  const occupied = existing.filter(item =>
    (!record.id || item.id !== record.id) && (!item.date || item.date === record.date)
  ).sort((a, b) => a.startMinute - b.startMinute)
  const ranges = []
  let min = 0
  for (const item of occupied) {
    if (min < item.startMinute) ranges.push({ min, max: item.startMinute - 1 })
    min = Math.max(min, item.endMinute + 1)
  }
  if (min <= 1439) ranges.push({ min, max: 1439 })
  return ranges
}

// 空档包含首尾分钟，只统计当前分钟之前已经过去的部分。
export function freeMinutesBefore(ranges, nowMinutes) {
  let minutes = 0
  for (const { min, max } of ranges) {
    if (min >= nowMinutes) break
    minutes += Math.min(max + 1, nowMinutes) - min
  }
  return minutes
}

export function endBounds(ranges, start) {
  const gap = ranges.find(range => start >= range.min && start <= range.max)
  return { min: start, max: gap?.max ?? -1 }
}

// 同一空档内微调时保留结束时间，跨段或越过原终点时平移并截断。
export function linkedEndMinute(ranges, start, previous, end) {
  const gap = ranges.find(range => start >= range.min && start <= range.max)
  if (!gap) return end
  if (previous >= gap.min && previous <= gap.max && start <= end && end <= gap.max) return end
  return Math.min(gap.max, start + Math.max(0, end - previous))
}

// 小时列优先在目标小时内吸附，避免部分占用的小时跳到相邻小时。
export function nearestTime(value, ranges, withinHour = false) {
  const floor = withinHour ? Math.floor(value / 60) * 60 : 0
  const ceiling = withinHour ? floor + 59 : 1439
  let best = -1
  for (const range of ranges) {
    const min = Math.max(floor, range.min)
    const max = Math.min(ceiling, range.max)
    if (min > max) continue
    const candidate = Math.max(min, Math.min(max, value))
    if (best < 0 || Math.abs(candidate - value) < Math.abs(best - value)) best = candidate
    if (candidate >= value) break
  }
  return best
}

export function clampTimeSelection(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

// 每列独立通知来源；分钟索引是当天绝对分钟，跨小时后不读取另一列的旧索引。
export function resolveTimeWheelSelection(previous, index, field, min, max, ranges = null) {
  if (min > max) return previous
  const candidate = field === 'hour' ? index * 60 + previous % 60 : index
  if (ranges) {
    const next = nearestTime(candidate, ranges, field === 'hour')
    return next < 0 ? previous : next
  }
  return clampTimeSelection(candidate, min, max)
}
