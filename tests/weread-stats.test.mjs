import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

async function load(relativePath) {
  const bundle = await build({
    entryPoints: [new URL(relativePath, import.meta.url).pathname],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  })
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'))
}
const { formatCompactWereadDuration, formatWereadDuration, readingBars } = await load('../src/services/weread-chart.ts')
const { barHeights } = await load('../src/services/bar-chart.ts')
const { wereadTrend } = await load('../src/pages/records/services/weread-trend.ts')
const {
  readWereadStats,
  readWereadStatsGranularity,
  saveWereadStatsGranularity,
  wereadBucketDate,
  wereadBucketLabel,
  wereadStatsChange,
} = await load('../src/pages/home/services/weread-stats.ts')

function payload(overrides = {}) {
  return {
    connected: true,
    granularity: 'week',
    periodStart: '2026-11-02',
    periodEnd: '2026-11-08',
    elapsedDays: 5,
    buckets: [
      { key: '2026-11-02', label: '周一', seconds: 2100 },
      { key: '2026-11-03', label: '周二', seconds: 1800 },
      { key: '2026-11-04', label: '周三', seconds: 0 },
    ],
    totalSeconds: 3900,
    dailyAverageSeconds: 780,
    previousPeriodStart: '2026-10-26',
    previousPeriodEnd: '2026-10-30',
    previousTotalSeconds: 3000,
    refreshInterval: 600,
    ...overrides,
  }
}

test('阅读统计响应校验粒度、数值与柱子结构', () => {
  assert.deepEqual(readWereadStats(payload(), 'week'), payload())
  assert.equal(readWereadStats(payload({ connected: false, buckets: [], totalSeconds: 0 }), 'week').connected, false)
  assert.throws(() => readWereadStats(payload({ granularity: 'month' }), 'week'), /阅读统计数据异常/)
  assert.throws(() => readWereadStats(payload({ totalSeconds: -1 }), 'week'), /阅读统计数据异常/)
  assert.throws(() => readWereadStats(payload({ elapsedDays: 0 }), 'week'), /阅读统计数据异常/)
  assert.throws(() => readWereadStats(payload({ refreshInterval: 0 }), 'week'), /阅读统计数据异常/)
  assert.throws(() => readWereadStats(payload({ buckets: [{ key: '1', label: '周一', seconds: '10' }] }), 'week'), /阅读统计数据异常/)
  assert.throws(() => readWereadStats(payload({ connected: true, buckets: [] }), 'week'), /阅读统计数据异常/)
})

test('时段粒度按账号保存，未知值回退周', () => {
  const values = new Map()
  const storage = {
    getStorageSync: key => values.get(key) ?? '',
    setStorageSync: (key, value) => values.set(key, value),
  }
  assert.equal(readWereadStatsGranularity('user1', storage), 'week')
  saveWereadStatsGranularity('user1', 'month', storage)
  assert.equal(readWereadStatsGranularity('user1', storage), 'month')
  assert.equal(readWereadStatsGranularity('user2', storage), 'week')
  saveWereadStatsGranularity('user2', 'year', storage)
  assert.equal(readWereadStatsGranularity('user2', storage), 'year')
  values.set('aio-life-mobile:home:weread-stats:granularity:user3', 'day')
  assert.equal(readWereadStatsGranularity('user3', storage), 'week')
})

test('首页与紧凑看板按同一规则取整，缺失值、零和不足一分钟可以区分', () => {
  assert.equal(formatCompactWereadDuration(undefined), '—')
  assert.equal(formatCompactWereadDuration(null), '—')
  assert.equal(formatCompactWereadDuration(0), '0分钟')
  assert.equal(formatCompactWereadDuration(35), '不足1分钟')
  assert.equal(formatCompactWereadDuration(3590), '1小时')
  for (const seconds of [60, 89, 90, 3599, 3600, 6150, 7200]) {
    assert.equal(formatCompactWereadDuration(seconds), formatWereadDuration(seconds).replaceAll(' ', ''))
  }
  assert.equal(formatCompactWereadDuration(6150), '1小时43分')
})

test('时长格式化与同期变化覆盖零值、增长和下降', () => {
  assert.equal(formatWereadDuration(0), '0 分钟')
  assert.equal(formatWereadDuration(40), '不足 1 分钟')
  assert.equal(formatWereadDuration(35 * 60 + 20), '35 分钟')
  assert.equal(formatWereadDuration(3900), '1 小时 5 分')
  assert.equal(formatWereadDuration(7200), '2 小时')
  assert.deepEqual(wereadStatsChange(3900, 3000), { direction: 1, text: '+30%' })
  assert.deepEqual(wereadStatsChange(3000, 3900), { direction: -1, text: '-23%' })
  assert.deepEqual(wereadStatsChange(3000, 0), { direction: 1, text: '新增' })
  assert.deepEqual(wereadStatsChange(0, 0), { direction: 0, text: '—' })
  assert.deepEqual(wereadStatsChange(3000, 3000), { direction: 0, text: '持平' })
})

test('柱高按最大值等比缩放，零值不绘制柱体', () => {
  const points = readingBars([3600, 1800, 0].map((seconds, index) => ({
    key: String(index), label: String(index + 1), detail: '11月' + (index + 1) + '日', seconds,
  })))
  assert.deepEqual(points.map(point => point.description), ['11月1日，1 小时', '11月2日，30 分钟', '11月3日，未阅读'])
  assert.deepEqual(points.map(point => point.tip), ['11月1日 · 1 小时', '11月2日 · 30 分钟', '11月3日 · 未阅读'])
  const heights = barHeights(points, 100)
  assert.equal(heights[0], 100)
  assert.equal(heights[1], 50)
  assert.equal(heights[2], 0)
  assert.deepEqual(barHeights([], 100), [])
  assert.deepEqual(barHeights([{ value: 0 }, { value: 0 }], 4), [0, 0])
})

test('年视图按月、周与月视图按日生成提示日期', () => {
  assert.equal(wereadBucketDate({ key: '2026-11-02' }, 'week'), '11月2日')
  assert.equal(wereadBucketDate({ key: '2026-11-02' }, 'month'), '11月2日')
  assert.equal(wereadBucketDate({ key: '2026-03' }, 'year'), '2026年3月')
})

test('横轴简写周和月份，提示日期保留完整单位', () => {
  assert.deepEqual(['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map(label => wereadBucketLabel({ label }, 'week')), ['一', '二', '三', '四', '五', '六', '日'])
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => wereadBucketLabel({ label: (i + 1) + '月' }, 'year')), Array.from({ length: 12 }, (_, i) => String(i + 1)))
  assert.equal(wereadBucketLabel({ label: '29' }, 'month'), '29')
})

test('读书页趋势按北京时间归桶，补齐周、闰月、全年刻度，累计按年排序', () => {
  const seconds = time => Date.parse(time) / 1000
  const readTimes = {
    [seconds('2024-02-28T15:59:59Z')]: 60,
    [seconds('2024-02-28T16:00:00Z')]: 35,
    [seconds('2024-03-01T12:00:00Z')]: 120,
    [seconds('2023-05-01T12:00:00Z')]: 300,
    invalid: 200,
  }
  const week = wereadTrend(readTimes, '周', '2024-02-29')
  assert.deepEqual(week.map(p => p.label), ['2/26', '2/27', '2/28', '2/29', '3/1', '3/2', '3/3'])
  assert.deepEqual(week.map(p => p.seconds), [0, 0, 60, 35, 120, 0, 0])
  const month = wereadTrend(readTimes, '月', '2024-02-29')
  assert.equal(month.length, 29)
  assert.deepEqual(month.at(-1), { key: '2024-02-29', label: '29', detail: '2月29日', seconds: 35 })
  const year = wereadTrend(readTimes, '年', '2024-02-29')
  assert.equal(year.length, 12)
  assert.deepEqual(year.slice(0, 3).map(p => p.seconds), [0, 95, 120])
  assert.deepEqual(wereadTrend(readTimes, '累计', '2024-02-29').map(p => [p.label, p.seconds]), [['2023', 300], ['2024', 215]])
})
