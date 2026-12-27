import type { AnnualReportVO, AnnualReportVO_Items, AnnualReportVO_Moment, AnnualReportVO_Works } from '../../services/api-payload.ts'

export const firstYear = 1900
export type Report = AnnualReportVO & { monthlyDays: number[]; through: string }
export type Scene = 'bridge' | 'coast' | 'clock' | 'bike' | 'window' | 'town' | 'stars' | 'camera' | 'closet' | 'home' | 'lake'
export type Chapter = {
  scene: Scene
  label: string
  title: string
  lines: string[]
}
export type Keyword = { word: string; reason: string }

const actions: Record<string, string> = {
  time: '记下了时间', exercise: '做了运动', book: '读完了书', movie: '看完了影视作品',
  thought: '记下了闪念', memo: '写了笔记', task: '完成了待办', goal: '达成了目标',
  event: '记下了活动', milestone: '留下了里程碑',
  device: '添了设备', clothing: '收进了衣物', outfit: '存下了搭配', household: '添了生活用品',
  membership: '开通了订阅', footprint: '留下了足迹', status: '记录了状态', honor: '收获了荣誉',
}
const openings: Record<string, string> = {
  time: '这一年的第一笔，是一段时迹。', exercise: '这一年的故事，从一次运动开始。',
  book: '一本书翻到末页，你的故事刚刚开场。', movie: '屏幕亮起片尾，你的故事刚刚开场。',
  thought: '这一年的故事，从一条闪念开始。', memo: '那天，你写下了这一年的第一篇笔记。',
  task: '那天，你给第一件待办打上了勾。', goal: '那天，你完成了这一年的第一个目标。',
  event: '这一年的故事，从一场活动开始。', milestone: '那天，你记下了这一年的第一个里程碑。',
  device: '那天，设备墙上多了一位新伙伴。', clothing: '这一年的故事，从衣橱里的一件衣服开始。',
  outfit: '那天，你存下了这一年的第一套搭配。', household: '那天，一件小物走进了你的日常。',
  membership: '那天，你开通了这一年的第一项订阅。', footprint: '那天，你在地图上留下了新一年的第一枚脚印。',
  status: '那天，你给自己的心情留了个位置。', honor: '新一年的第一笔，记下了一份荣誉。',
}

function integer(value: number, min = 0, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= min && value <= max
}

function dateInYear(value: string | null, year: number): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  return y === year && integer(m, 1, 12) && integer(d, 1, new Date(year, m, 0).getDate())
}

function validMoment(day: AnnualReportVO_Moment | null, year: number, through: string, min: number) {
  return day && dateInYear(day.date, year) && day.date <= through && Array.isArray(day.sources)
    && day.sources.length >= min && new Set(day.sources).size === day.sources.length
    && day.sources.every(key => Object.prototype.hasOwnProperty.call(actions, key))
}

function validWork(work: AnnualReportVO_Works | null, year: number, through: string) {
  return work === null || (!!work && integer(work.count, 1) && !!work.firstDate && dateInYear(work.firstDate, year)
    && work.firstDate <= through && typeof work.firstTitle === 'string')
}

function validItems(items: AnnualReportVO_Items | null, year: number, through: string) {
  return items === null || (!!items && integer(items.count, 1) && dateInYear(items.firstDate, year)
    && items.firstDate <= through && typeof items.firstName === 'string')
}

/** 报告只能整份采纳。响应不完整时保留重试，不能把空字段拼成无记录或错误的关键词。 */
export function readReport(data: AnnualReportVO, expectedYear?: number): Report {
  const invalid = () => new Error('年度报告数据异常，请重试')
  if (!data || !integer(data.currentYear, firstYear) || !integer(data.year, firstYear, data.currentYear)
    || data.year !== (expectedYear ?? data.currentYear) || !data.through || !dateInYear(data.through, data.year)) throw invalid()
  const { year, activeDays, first, monthlyDays, time, exercise, moment, through, footprints } = data
  const totals = [data.thoughts, data.memos, data.tasks, data.goals, data.milestones, data.events,
    data.outfits, data.memberships, data.honors, data.statusDays]
  const items = [data.devices, data.clothes, data.household]
  const lastMonth = Number(through.slice(5, 7))
  if (!Array.isArray(monthlyDays) || monthlyDays.length !== 12
    || !monthlyDays.every((days, i) => integer(days, 0, i + 1 < lastMonth ? new Date(year, i + 1, 0).getDate()
      : i + 1 === lastMonth ? Number(through.slice(8)) : 0))
    || !integer(activeDays, 0, 366) || monthlyDays.reduce((a, b) => a + b, 0) !== activeDays
    || !integer(data.streakDays, activeDays > 0 ? 1 : 0, activeDays)
    || (activeDays === 0 ? first !== null || data.streakStart !== null
      : !validMoment(first, year, through, 1) || !first?.date || !dateInYear(data.streakStart, year)
        || first.date > data.streakStart || data.streakStart > through)
    || !totals.every(n => integer(n)) || data.statusDays > activeDays
    || !items.every(row => validItems(row, year, through))
    || (footprints !== null && (!integer(footprints?.count, 1) || !integer(footprints.cities, 0, footprints.count)))
    || !validWork(data.books, year, through) || !validWork(data.movies, year, through)
    || (activeDays === 0 && !!(moment || data.books || data.movies || items.some(Boolean) || footprints || totals.some(n => n > 0)))
    || (moment !== null && !validMoment(moment, year, through, 2))
    || (time !== null && (!integer(time?.days, 1, activeDays) || !integer(time.minutes, 1, time.days * 1440)
      || !Array.isArray(time.categories) || time.categories.length === 0 || time.categories.length > 5
      || !time.categories.every(c => typeof c?.name === 'string' && integer(c.minutes, 1, time.minutes))
      || time.categories.reduce((total, c) => total + c.minutes, 0) > time.minutes))
    || (exercise !== null && (!integer(exercise?.days, 1, activeDays) || !integer(exercise.favoriteDays, 0, exercise.days)
      || (exercise.favoriteDays > 0 && typeof exercise.favorite !== 'string')))
    || (data.expiresInMillis !== null && !integer(data.expiresInMillis, 1, 1800000))
    || (data.lockedMenuPath !== null && (typeof data.lockedMenuPath !== 'string' || !/^\/[\w/-]+$/.test(data.lockedMenuPath)))) throw invalid()
  return { ...data, monthlyDays, through }
}

export function monthDay(date: string | null) {
  return date ? Number(date.slice(5, 7)) + ' 月 ' + Number(date.slice(8)) + ' 日' : ''
}

export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return rest + ' 分钟'
  return hours + ' 小时' + (rest > 0 ? ' ' + rest + ' 分' : '')
}

function written(data: Report) {
  const notes = [data.thoughts > 0 ? data.thoughts + ' 条闪念' : '', data.memos > 0 ? data.memos + ' 篇笔记' : ''].filter(Boolean)
  const done = [data.tasks > 0 ? data.tasks + ' 件待办' : '', data.goals > 0 ? data.goals + ' 个目标' : ''].filter(Boolean)
  const memories = [data.events > 0 ? data.events + ' 场活动' : '', data.milestones > 0 ? data.milestones + ' 个里程碑' : ''].filter(Boolean)
  return [
    data.statusDays > 0 ? '有 ' + data.statusDays + ' 天，记下了自己的状态' : '',
    notes.length > 0 ? '写下了 ' + notes.join('、') : '',
    done.length > 0 ? '完成了 ' + done.join('、') : '',
    memories.length > 0 ? '记下了 ' + memories.join('、') : '',
    data.honors > 0 ? '收获了 ' + data.honors + ' 份荣誉' : '',
  ].filter(Boolean)
}

function sameDay(sources: string[]) {
  const phrases = sources.map(key => actions[key])
  const lines: string[] = []
  for (let i = 0; i < phrases.length; i += 2) {
    const last = i + 2 >= phrases.length
    const lead = i === 0 ? '那天，你' : last ? '还' : ''
    lines.push(lead + phrases.slice(i, i + 2).join('，') + (last ? '。' : '，'))
  }
  return lines
}

export function chapters(data: Report, name: string): Chapter[] {
  const { year, activeDays, first, monthlyDays, streakDays, streakStart, exercise, time, books, movies, moment } = data
  const { devices, clothes, outfits, household, memberships, footprints } = data
  if (!first?.sources) return [{
    scene: 'bridge', label: 'AIO LIFE  /  ' + year, title: '等一趟列车',
    lines: [year + ' 年还没有可回顾的记录。', data.lockedMenuPath ? '可以解锁更多记录，或看看别的年份。' : '换个年份，看看沿途的风景吧。'],
  }]
  const [start, second] = first.sources
  const pages: Chapter[] = [{
    scene: 'bridge', label: 'AIO LIFE  /  年度专列', title: '重返 ' + year,
    lines: [(name ? name + '，' : '') + '还记得 ' + monthDay(first.date) + '吗？',
      second ? '那天，你' + actions[start] + '，也' + actions[second] + '。' : openings[start]],
  }]
  const peak = Math.max(...monthlyDays)
  const peakMonth = monthlyDays.indexOf(peak) + 1
  const months = monthlyDays.filter(value => value > 0).length
  const rhythm = [streakDays > 1 ? '从 ' + monthDay(streakStart) + '起，连续记录了 ' + streakDays + ' 天。' : '',
    activeDays === 1 ? '这一年的日历上，有一盏灯为你亮着。'
      : monthlyDays.filter(value => value === peak).length === 1
        ? peakMonth + ' 月，你在 ' + peak + ' 个日子里留下了记录。'
        : '翻过 ' + months + ' 个月，都能找到你的足迹。']
  pages.push({ scene: 'coast', label: '有记录的日子', title: activeDays + ' 天', lines: rhythm.filter(Boolean) })
  if (time) {
    pages.push({ scene: 'clock', label: '时间的去向', title: duration(time.minutes),
      lines: ['翻开 ' + time.days + ' 天的时迹，时间都去哪了？'] })
  }
  if (exercise) {
    const favorite = exercise.favoriteDays > 0 && exercise.favorite
      ? '其中 ' + exercise.favoriteDays + ' 天，你选择了「' + exercise.favorite + '」。' : ''
    pages.push({ scene: 'bike', label: '身体的节拍', title: exercise.days + ' 个运动日',
      lines: [favorite, exercise.days === 1 ? '那次出发，值得被记住。' : '每一次出发，都算数。'].filter(Boolean) })
  }
  if (footprints) {
    const { count, cities } = footprints
    pages.push({ scene: 'lake', label: '地图上的你', title: cities ? cities + ' 座城市' : count + ' 处足迹',
      lines: [cities ? '这一年，你在地图上记下了 ' + count + ' 条足迹。' : '地图上的每一点，都有一段故事。',
        '再想起那里的风，会是哪一种味道？'] })
  }
  if (books || movies) {
    const total = (books?.count ?? 0) + (movies?.count ?? 0)
    const counts = [books ? '读完 ' + books.count + ' 本书' : '', movies ? '看完 ' + movies.count + ' 部影视作品' : ''].filter(Boolean)
    const lines = ['这一年，你' + counts.join('，') + '。']
    if (books) lines.push(monthDay(books.firstDate) + '，读完了《' + books.firstTitle + '》。')
    if (movies) lines.push(monthDay(movies.firstDate) + '，看完了《' + movies.firstTitle + '》。')
    pages.push({ scene: 'window', label: '书页与银幕', title: total + ' 个故事', lines })
  }
  if (devices) {
    pages.push({ scene: 'camera', label: '设备墙上的新伙伴', title: devices.count + ' 台设备',
      lines: [monthDay(devices.firstDate) + '，还记得「' + devices.firstName + '」吗？', '这一年，它最先登上了你的设备墙。'] })
  }
  if (clothes || outfits > 0) {
    const lines: string[] = []
    if (clothes) lines.push(monthDay(clothes.firstDate) + '，衣橱里多了「' + clothes.firstName + '」。')
    if (outfits > 0 && clothes) lines.push('你还存下了 ' + outfits + ' 套搭配。')
    if (lines.length < 2) lines.push('哪一身，最像这一年的你？')
    pages.push({ scene: 'closet', label: '衣橱里的四季', title: clothes ? clothes.count + ' 件衣物' : outfits + ' 套搭配', lines })
  }
  if (household || memberships > 0) {
    const lines: string[] = []
    if (household) lines.push(monthDay(household.firstDate) + '，「' + household.firstName + '」走进了日常。')
    if (memberships > 0 && household) lines.push('这一年，你还开通了 ' + memberships + ' 项订阅。')
    if (lines.length < 2) lines.push('日子里，有了小小的仪式感。')
    pages.push({ scene: 'home', label: '生活的细节', title: household ? household.count + ' 件生活用品' : memberships + ' 项订阅', lines })
  }
  const lines = written(data)
  if (moment || lines.length > 0) {
    if (moment?.sources) {
      if (lines.length) lines[0] = '这一年，' + (data.statusDays ? '' : '你') + lines[0]
      lines.unshift(...sameDay(moment.sources))
    }
    pages.push({ scene: 'town', label: moment ? '藏在同一天里的事' : '认真生活的痕迹',
      title: moment ? monthDay(moment.date) : '一笔一划', lines })
  }
  pages.push({ scene: 'stars', label: '你的年度关键词', title: '', lines: [] })
  return pages
}

/** 只从确实发生的经历中挑选，每个词都带可追溯的理由。 */
export function keywords(data: Report): Keyword[] {
  const { activeDays, monthlyDays, streakDays, exercise, books, movies, tasks, goals, thoughts, memos, milestones, events } = data
  if (activeDays === 0) return []
  const list: Keyword[] = []
  if (monthlyDays.every(n => n > 0)) list.push({ word: '四季常在', reason: '一年十二个月，每个月都有你的记录。' })
  if (streakDays >= 7) list.push({ word: '坚持', reason: '最长的那一次，你连续记录了 ' + streakDays + ' 天。' })
  if (exercise) list.push({ word: '跃动', reason: '在 ' + exercise.days + ' 个日子里，你让身体动了起来。' })
  if (data.footprints) list.push({ word: '在路上', reason: '地图上，留下了你这一年的 ' + data.footprints.count + ' 条足迹。' })
  if (data.devices) list.push({ word: '好奇心', reason: '这一年，你的设备墙上多了 ' + data.devices.count + ' 台设备。' })
  if (data.clothes || data.outfits > 0) list.push({ word: '风格', reason: data.outfits > 0
    ? '你留下了 ' + data.outfits + ' 套自己的搭配。' : '衣橱里，多了 ' + data.clothes?.count + ' 件衣物。' })
  if (data.household || data.memberships > 0) list.push({ word: '用心', reason: data.household
    ? '日常里，你添了 ' + data.household.count + ' 件生活用品。' : '这一年，你开通了 ' + data.memberships + ' 项订阅。' })
  if (data.statusDays > 0) list.push({ word: '觉察', reason: '有 ' + data.statusDays + ' 天，你记下了当时的状态。' })
  if (data.honors > 0) list.push({ word: '闪光', reason: '这一年，有 ' + data.honors + ' 份荣誉值得纪念。' })
  if (books) list.push({ word: '纸上远行', reason: '翻到最后一页的书，有 ' + books.count + ' 本。' })
  if (movies) list.push({ word: '入戏', reason: '有 ' + movies.count + ' 部影视作品，陪你走到了片尾。' })
  if (thoughts + memos > 0) list.push({ word: '拾光', reason: '你落笔 ' + (thoughts + memos) + ' 次，留住当时的自己。' })
  if (tasks + goals > 0) list.push({ word: '行动派', reason: '你给 ' + (tasks + goals) + ' 件计划中的事，画上了句号。' })
  if (milestones + events > 0) list.push({ word: '在场', reason: '你特意记下了 ' + (milestones + events) + ' 个值得回看的时刻。' })
  if (data.time) list.push({ word: '有迹可循', reason: '你把 ' + duration(data.time.minutes) + '，写进了时迹。' })
  if (list.length === 0) list.push({ word: '留心', reason: '你把这一年的 ' + activeDays + ' 天，留在了这里。' })
  return list
}

/** 海报只接收安全摘要，避免分类、片名、书名、日期明细和身份信息进入导出的图片。 */
export function posterSummary(data: Report, keyword: Keyword) {
  return {
    year: data.year, word: keyword.word, reason: keyword.reason,
    days: data.activeDays, months: data.monthlyDays.filter(days => days > 0).length,
    streak: data.streakDays, through: data.through, monthlyDays: data.monthlyDays,
  }
}
