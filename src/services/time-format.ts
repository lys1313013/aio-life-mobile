// 无平台依赖的时迹规则；接口与编辑表单的起止分钟均使用闭区间。
export function dateLabel(value) {
  return (
    value.getFullYear() +
    '-' +
    String(value.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(value.getDate()).padStart(2, '0')
  )
}
export function parseDate(value) {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function shiftDate(value, offset, mode = 'day') {
  const date = parseDate(value)
  if (mode === 'month') {
    const day = date.getDate()
    date.setDate(1)
    date.setMonth(date.getMonth() + offset)
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
    date.setDate(Math.min(day, last))
  } else date.setDate(date.getDate() + offset * (mode === 'week' ? 7 : 1))
  return dateLabel(date)
}
export function periodRange(value, mode) {
  const start = parseDate(value),
    end = parseDate(value)
  if (mode === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    end.setTime(start.getTime())
    end.setDate(end.getDate() + 6)
  }
  if (mode === 'month') {
    start.setDate(1)
    end.setMonth(end.getMonth() + 1, 0)
  }
  return {
    start: dateLabel(start),
    end: dateLabel(end),
    days: Math.round((end.getTime() - start.getTime()) / 86400000) + 1,
  }
}
export function categoryPath(id, categories) {
  const names = [],
    seen = []
  while (id && !seen.includes(id)) {
    seen.push(id)
    const category = categories.find((item) => item.id === id)
    if (!category) break
    names.unshift(category.name)
    id = category.parentId
  }
  return names.join(' / ') || '未分类'
}
export function categoryMatches(id, selected, categories) {
  if (!selected) return true
  const seen = []
  while (id && !seen.includes(id)) {
    if (id === selected) return true
    seen.push(id)
    id = categories.find((item) => item.id === id)?.parentId
  }
  return false
}
export function recordMinutes(record) {
  return Math.max(0, record.endMinute - record.startMinute + 1)
}
export function validateRecord(record) {
  if (!record.categoryId) return '请选择分类'
  if ((record.title || '').length > 50) return '标题不能超过50个字符'
  if ((record.description || '').length > 200) return '描述不能超过200个字符'
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(record.date) ||
    dateLabel(parseDate(record.date)) !== record.date
  )
    return '请选择有效日期'
  if (
    !Number.isInteger(record.startMinute) ||
    !Number.isInteger(record.endMinute) ||
    record.startMinute < 0 ||
    record.endMinute > 1439 ||
    record.endMinute < record.startMinute
  )
    return '结束时间须晚于开始时间，且不能跨天'
  if (
    (record.exercises || []).some(
      (item) =>
        !item || !/^[1-9]\d*$/.test(item.exerciseTypeId) ||
        (item.exerciseCount != null &&
          (!Number.isFinite(Number(item.exerciseCount)) ||
            Number(item.exerciseCount) < 0)),
    )
  )
    return '请填写有效的运动类型和数量'
  return ''
}
export function clockMinutes(value) {
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}
// 每份分类快照单独建索引。只缓存实际访问过的路径，保留已删除分类的记录和循环保护。
export function createCategoryIndex(categories, selected = []) {
  const byId = new Map()
  for (const item of categories) byId.set(item.id, item)
  const selection = new Set(selected)
  const paths = new Map()
  function lookup(id) {
    if (paths.has(id)) return paths.get(id)
    const ids = [], names = []
    let current = id, root = id
    while (current && !ids.includes(current)) {
      ids.push(current)
      const item = byId.get(current)
      if (!item) break
      names.unshift(item.name)
      current = item.parentId
      if (byId.has(current)) root = current
    }
    const result = {
      ids, root, category: byId.get(id), name: names.join(' / ') || '未分类',
      matches: !selection.size || ids.some(value => selection.has(value)),
    }
    paths.set(id, result)
    return result
  }
  return lookup
}

export function trackedComparisons(records, previous, categories) {
  const tracked = categories.filter(item => item.isTrackTime === 1 && item.isEnabled !== 0)
  if (!tracked.length) return []
  const lookup = createCategoryIndex(categories)
  function totals(rows) {
    const result = new Map()
    for (const record of rows) {
      const minutes = recordMinutes(record)
      for (const id of lookup(record.categoryId).ids) result.set(id, (result.get(id) || 0) + minutes)
    }
    return result
  }
  const now = totals(records), before = totals(previous)
  return tracked.map(({ id }) => {
    const minutes = now.get(id) || 0
    return { id, name: lookup(id).name, minutes, diff: minutes - (before.get(id) || 0) }
  })
}

function addMinutes(groups, id, minutes, lookup) {
  let group = groups.get(id)
  if (!group) {
    const info = lookup(id)
    group = { id, name: info.name, color: info.category?.color || '#94a3b8', minutes: 0 }
    groups.set(id, group)
  }
  group.minutes += minutes
}
function orderedGroups(groups) {
  return [...groups.values()].sort((a, b) => b.minutes - a.minutes)
}

// 与 Web 时间表单一致：快捷调整停在相邻记录外，允许同一分钟表示 1m。
export function adjustRecordTime(record, existing, field, delta) {
  const others = existing.filter(
    (r) => r.id !== record.id && (!r.date || r.date === record.date),
  )
  if (field === 'startMinute') {
    const before = others.filter((r) => r.endMinute <= record.startMinute)
    const min = before.length
      ? Math.max(...before.map((r) => r.endMinute)) + 1
      : 0
    if (min > record.endMinute) return record.startMinute
    return Math.max(min, Math.min(record.endMinute, record.startMinute + delta))
  }
  const after = others.filter((r) => r.startMinute >= record.endMinute)
  const max = after.length
    ? Math.min(...after.map((r) => r.startMinute)) - 1
    : 1439
  if (max < record.startMinute) return record.endMinute
  return Math.max(record.startMinute, Math.min(max, record.endMinute + delta))
}
export function durationEnd(record, existing, minutes) {
  const after = existing.filter(
    (r) =>
      r.id !== record.id &&
      (!r.date || r.date === record.date) &&
      r.startMinute >= record.startMinute,
  )
  const max = after.length
    ? Math.min(...after.map((r) => r.startMinute)) - 1
    : 1439
  if (max < record.startMinute) return record.endMinute
  return Math.max(
    record.startMinute,
    Math.min(max, record.startMinute + Math.max(1, minutes) - 1),
  )
}

export function matchesCategories(id, selected, categories) {
  return (
    selected.length === 0 ||
    selected.some((value) => categoryMatches(id, value, categories))
  )
}

// 默认归并一级分类；筛选后显示明细，父子同时选中只统计一次。
export function distributionStats(records, categories, selected = []) {
  const lookup = createCategoryIndex(categories, selected)
  const groups = new Map()
  for (const record of records) {
    const info = lookup(record.categoryId)
    if (info.matches) addMinutes(groups, selected.length ? record.categoryId : info.root, recordMinutes(record), lookup)
  }
  return orderedGroups(groups)
}

export function trendPeriods(date, mode) {
  // 从周期首日移动，避免 31 日经短月连续夹紧导致边界漂移。
  const anchor = periodRange(date, mode).start
  return Array.from({ length: 10 }, (_, index) =>
    periodRange(shiftDate(anchor, index - 9, mode), mode),
  )
}

// 总榜按原始分钟排序，日均的分母包含筛选前所有有记录的日期。
export function trendStatistics(records, categories, selected, periods, average = false) {
  const lookup = createCategoryIndex(categories, selected)
  const totals = new Map(), byDate = new Map()
  const buckets = periods.map(() => ({ days: new Set(), groups: new Map() }))
  for (const record of records) {
    const date = record.date
    if (!byDate.has(date)) byDate.set(date, periods.findIndex(p => date >= p.start && date <= p.end))
    const bucket = buckets[byDate.get(date)]
    if (!bucket) continue
    if (average) bucket.days.add(date)
    const info = lookup(record.categoryId)
    if (!info.matches) continue
    const id = selected.length ? record.categoryId : info.root
    const minutes = recordMinutes(record)
    addMinutes(totals, id, minutes, lookup)
    addMinutes(bucket.groups, id, minutes, lookup)
  }
  const data = periods.map((period, index) => {
    const { days, groups } = buckets[index]
    const divisor = Math.max(1, days.size)
    const segments = orderedGroups(groups).map(item => ({ ...item, minutes: item.minutes / divisor }))
    return { ...period, segments, minutes: segments.reduce((sum, item) => sum + item.minutes, 0) }
  })
  return { data, totals: orderedGroups(totals) }
}

export function periodStatistics(records, categories, selected, periods, average = false) {
  return trendStatistics(records, categories, selected, periods, average).data
}
