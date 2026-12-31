import data from './home-scenes.generated.json'

const holidays: Record<string, string> = data.dates
const fixed: Record<string, string> = data.fixed
const greetings: Record<string, string> = data.greetings
const palettes: Record<string, string[][]> = data.palettes
const darkPalettes: Record<string, string[]> = data.dark.palettes
const slots: Record<string, string> = data.slots
const dayMs = 86400000

// 固定使用北京时间，时迹卡片切换历史日期不影响问候和插画。
function holidayAt(date: Date, iso: string) {
  const today = holidays[iso] || fixed[iso.slice(5)]
  if (today) return today
  // 农历正日和公历节日优先于初二到初七的春节延续。
  if (date.getUTCMonth() < 2) {
    for (let i = 1; i <= 6; i++) {
      const day = new Date(date.getTime() - dayMs * i).toISOString().slice(0, 10)
      if (holidays[day] === 'spring-festival') return 'spring-festival'
    }
  }
  return ''
}

export function homeScene(timestamp: number, dark = false) {
  const date = new Date(timestamp + 8 * 3600000)
  const month = date.getUTCMonth() + 1
  const holiday = holidayAt(date, date.toISOString().slice(0, 10))
  const theme = holiday || data.seasons[(Math.floor(month / 3) + 3) % 4]
  const index = data.periods.filter(item => item.start <= date.getUTCHours()).length - 1
  const period = data.periods[index]
  const key = theme + '/' + period.id
  const version = dark ? data.dark.version : data.version
  const [background, color, dateColor] = dark ? darkPalettes[theme] : palettes[slots[theme] || theme][index]
  return {
    path: '/assets/home-scenes/' + version + '/' + key + '.webp',
    background, color, dateColor,
    holiday: !!holiday,
    greeting: greetings[holiday] || period.greeting,
    date: month + '月' + date.getUTCDate() + '日　星期' + '日一二三四五六'[date.getUTCDay()],
  }
}
