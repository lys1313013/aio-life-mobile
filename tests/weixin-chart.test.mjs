import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { build, transform } from 'esbuild'
import { nextTick, reactive, ref, watch } from 'vue'
import { setup } from './support/uvue-setup.mjs'

const source = await readFile('src/components/ChartCanvas.uvue', 'utf8')
function weixinBranch(source) {
  const stack = [true]
  return source.split('\n').filter(line => {
    const directive = line.match(/(?:\/\/|<!--) #(ifdef|ifndef) (\S+)/)
    if (directive) {
      const weixin = directive[2] === 'MP-WEIXIN'
      stack.push(stack.at(-1) && (directive[1] === 'ifdef' ? weixin : !weixin))
      return false
    }
    if (line.includes('#endif')) { stack.pop(); return false }
    return stack.at(-1)
  }).join('\n')
}

const script = weixinBranch(source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1])
  .replace(/^import[^\n]*\n/gm, '')
const { code } = await transform(script, { loader: 'ts' })
const { outputFiles } = await build({
  entryPoints: ['src/services/chart-engine-weixin.ts', 'src/services/chart-options.ts', 'src/services/bar-chart.ts'],
  outdir: 'test-bundle', bundle: true, write: false, format: 'cjs', platform: 'browser',
})
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const spacing = await readJson('src/styles/spacing.json')
const typography = await readJson('src/styles/typography.json')
let measurements = 0
const wx = {
  createOffscreenCanvas(options) {
    measurements++
    assert.deepEqual(options, { type: '2d', width: 1, height: 1 })
    return { getContext: () => ({ save() {}, restore() {}, measureText: text => ({ width: Array.from(text).length * 7 }) }) }
  },
}
function loadBundle(name) {
  const module = { exports: {} }
  new Function('module', 'wx', outputFiles.find(file => file.path.endsWith('/' + name + '.js')).text)(module, wx)
  return module.exports
}
const engine = loadBundle('chart-engine-weixin')
const options = loadBundle('chart-options')
const { createBarEntrance, layoutBarColumns } = loadBundle('bar-chart')

function harness(t, option, { width = 360, height, loadChartEngine = async () => engine } = {}) {
  const props = reactive({ option, height, label: '模拟图表' })
  const events = []
  const bounds = { width, left: 18, top: 90 }
  const fixture = {
    ref, nextTick, watch, spacing, typography, ...options, loadChartEngine,
    defineProps: () => props, defineEmits: () => (...args) => events.push(args),
    getCurrentInstance: () => ({ proxy: {} }), onMounted: () => {}, onUnmounted: callback => t.after(callback),
    useWindowResize: () => {},
    uni: {
      createSelectorQuery: () => ({
        in() { return this }, select(name) { assert.equal(name, '.aio-chart-renderer'); return this },
        boundingClientRect(callback) { callback(bounds); return this }, exec() {},
      }),
      arrayBufferToBase64: value => Buffer.from(value).toString('base64'),
      createCanvasContextAsync: () => assert.fail('微信端不应申请屏幕画布'),
    },
  }
  const component = new Function(...Object.keys(fixture), code +
    '\nreturn { initialize, imageSource, imageLoading, imageLoaded, imageFailed, error, select, resize }')(...Object.values(fixture))
  return {
    ...component, events, props, bounds,
    svg: () => Buffer.from(component.imageSource.value.split(',')[1], 'base64').toString('utf8'),
  }
}

test('微信图表以普通图片进入滚动布局', () => {
  const template = weixinBranch(source.match(/<template>([\s\S]*?)<\/template>/)[1])
  assert.match(template, /<image\b[^>]+:src="imageSource"/)
  assert.doesNotMatch(template, /<canvas\b/)
})

test('微信收支环图随卡片滚动，净退款计入合计但不绘制扇区', async t => {
  const component = 'pages/finance/components/TypeDistribution'
  const template = weixinBranch(await readFile('src/' + component + '.uvue', 'utf8'))
  assert.match(template, /<ChartCanvas\b/)
  assert.doesNotMatch(template, /<canvas\b/)
  const items = [
    { name: '餐饮', value: 28.9, color: '#427bea' },
    { name: '交通', value: 14.2, color: '#20a574' },
    { name: '净退款', value: -3.1, color: '#e05260' },
  ]
  const ring = setup(component, { defineProps: () => ({ items }), defineEmits: () => () => {} }, '({ option, total })')
  assert.equal(ring.total.value, 40)
  const h = harness(t, ring.option.value, { width: 180, height: 180 })
  await h.initialize()
  assert.equal(h.error.value, '')
  assert.match(h.svg(), /fill="#427bea"/)
  assert.match(h.svg(), /fill="#20a574"/)
  assert.doesNotMatch(h.svg(), /#e05260/)
})

test('微信时迹趋势隐藏轴线和小时单位，切换分钟刻度后重新测宽并对齐点选', async t => {
  const labels = Array.from({ length: 10 }, (_, i) => (i + 1) + '月')
  const series = [{ name: '休息', color: '#ffa500', values: [7.5, 7, 6.8, 8, 7.8, 9, 7, 10, 8, 6] }]
  const option = options.buildChartOption(labels, series, {
    kind: 'trend', axisUnit: '', showScale: true, dark: false, width: 360, selected: -1, selectionActive: false,
  })
  const chart = harness(t, option)
  await chart.initialize()
  const layout = chart.events.find(([event]) => event === 'layout')[1]
  assert.equal(option.yAxis.axisLine.show, false)
  assert.equal(option.xAxis.axisLine.show, false)
  assert.equal(option.series[0].showSymbol, false)
  assert.ok(layout.axisTicks.every(tick => tick.label === String(tick.value)))
  assert.equal(layout.left, Math.max(...layout.axisTicks.map(tick => tick.label.length * 7)) + spacing.inline)
  assert.match(chart.svg(), /stroke="#ffa500"/)
  assert.match(chart.svg(), /stroke-dasharray/)
  chart.props.option = options.buildChartOption(labels, series, {
    kind: 'trend', axisUnit: 'm', showScale: true, dark: true, width: 360, selected: -1, selectionActive: false,
  })
  await nextTick()
  await nextTick()
  const minutes = chart.events.filter(([event]) => event === 'layout').at(-1)[1]
  assert.ok(minutes.axisTicks.every(tick => tick.label === tick.value + 'm'))
  assert.ok(minutes.left > layout.left)
  const point = minutes.series[0].points[4]
  await chart.select({ changedTouches: [{ clientX: chart.bounds.left + point.x, clientY: chart.bounds.top + point.y }] })
  assert.deepEqual(chart.events.at(-1), ['select', 4])
})

test('堆叠柱和折线输出 SVG，滚动后的触摸坐标按当前容器换算', async t => {
  const settings = { kind: 'bar', dark: false, stacked: true, showScale: true, width: 360, selected: 0, selectionActive: false }
  const series = [{ name: '散步', values: [2, 5], color: '#427bea' }, { name: '跑步', values: [3, 1], color: '#e05260' }]
  const h = harness(t, options.buildChartOption(['1月', '2月'], series, settings))
  await h.initialize()
  assert.match(h.svg(), /<svg [^>]*width="360" height="228"/)
  assert.match(h.svg(), /fill="#427bea"/)
  assert.match(h.svg(), /fill="#e05260"/)
  assert.equal(h.imageLoading.value, true)
  h.imageLoaded()
  assert.deepEqual(h.events.at(-1), ['ready', true])
  const layout = h.events.find(([event]) => event === 'layout')[1]
  assert.equal(layout.series[0].points[0].bar.height < 0, true)
  h.bounds.left = -42
  h.bounds.top = -76
  await h.select({ changedTouches: [{ clientX: h.bounds.left + layout.points[1], clientY: 60 }] })
  assert.deepEqual(h.events.at(-1), ['select', 1])

  h.props.option = options.buildChartOption(['1月', '2月'], series, { ...settings, kind: 'line', stacked: false, dark: true })
  await nextTick()
  await nextTick()
  assert.match(h.svg(), /stroke="#427bea"/)
  assert.match(h.svg(), /stroke="#34373d"/)
  assert.equal(h.imageLoading.value, false)
  h.props.height = options.chartHeight + spacing.controlMin
  await nextTick()
  await nextTick()
  assert.ok(h.svg().includes(`width="360" height="${h.props.height}"`))
  const resizedLayout = h.events.filter(([event]) => event === 'layout').at(-1)[1]
  assert.equal(resizedLayout.axisTop, layout.axisTop + spacing.controlMin)
  h.bounds.width = 480
  await h.resize()
  assert.match(h.svg(), /width="480"/)
  assert.equal(measurements, 1)
})

test('环图保留中文和扇区点选，图片加载失败可重试', async t => {
  const h = harness(t, {
    animation: false,
    series: [{
      type: 'pie', radius: [35, 75], avoidLabelOverlap: false,
      data: [{ name: '模拟散步 & 瑜伽', value: 3 }, { name: '模拟跑步', value: 1 }],
    }],
  })
  await h.initialize()
  assert.match(h.svg(), /模拟散步 &amp; 瑜伽/)
  assert.match(h.svg(), /模拟跑步/)
  h.imageFailed()
  assert.match(h.error.value, /图表加载失败/)
  assert.equal(h.imageSource.value, '')
  await h.initialize()
  h.imageLoaded()
  assert.equal(h.error.value, '')
  const { left, top, width } = h.bounds
  await h.select({ changedTouches: [{ clientX: left + width / 2 + 50, clientY: top + 114 }] })
  assert.deepEqual(h.events.at(-1), ['select', 0])
  await h.select({ changedTouches: [{ clientX: left + width / 2, clientY: top + 114 }] })
  assert.deepEqual(h.events.at(-1), ['leave'])
})

test('微信收支对比在定宽和收回滚动区时同步更新 SVG、并列柱和触摸坐标', async t => {
  const labels = ['2021', '2022', '2023', '2024', '2025', '2026']
  const series = [
    { name: '收入', values: [21, 24, 26, 28, 32, 33] },
    { name: '支出', values: [10, 12, 13, 11, 9, 8] },
    { name: '结余', values: [11, 12, 13, 17, 23, 25] },
  ]
  const option = options.buildChartOption(labels, series, {
    kind: 'bar', showScale: true, roundedBars: true, separateBars: true, width: 360,
  })
  const h = harness(t, option)
  await h.initialize()
  h.imageLoaded()
  // 仅滚动内容变宽，小程序不会重建子组件，也没有窗口 resize 事件。
  for (const width of [690, 360]) {
    h.props.plotWidth = width
    await nextTick()
    await nextTick()
    const layout = h.events.filter(([event]) => event === 'layout').at(-1)[1]
    assert.equal(layout.width, width)
    assert.ok(h.svg().includes('width="' + width + '"'))
    const slot = (width - layout.left - spacing.inline) / labels.length
    const last = width - spacing.inline - slot / 2
    assert.equal(layout.points.at(-1), last)
    const bars = layoutBarColumns(layout.series, false)
    assert.equal(bars.length, 18)
    assert.ok(Math.abs(bars.at(-2).left + bars.at(-2).width / 2 - last) < 0.01)
    h.bounds.left = h.bounds.width - width
    await h.select({ changedTouches: [{ clientX: h.bounds.left + last - slot }] })
    assert.deepEqual(h.events.at(-1), ['select', 4])
  }
})

test('收支分类的角分与净退款都按有符号金额堆叠', async t => {
  const series = [
    { name: '餐饮', color: '#427bea', values: [0.2, 0] },
    { name: '交通', color: '#20a574', values: [0.1, -0.3] },
    { name: '日用', color: '#e7a638', values: [-0.15, 0] },
  ]
  const option = options.buildChartOption(['1月', '2月'], series, {
    kind: 'bar', stacked: true, showScale: true, dark: false, width: 360, selected: 0, selectionActive: false,
  })
  const chart = harness(t, option)
  await chart.initialize()
  const layout = chart.events.find(([event]) => event === 'layout')[1]
  const ticks = layout.axisTicks.map(tick => tick.value)
  assert.ok(ticks.some(value => value < 0) && ticks.some(value => value > 0 && value < 1))
  const [food, travel, household] = layout.series.map(item => item.points[0].bar)
  assert.equal(food.x, travel.x)
  assert.ok(Math.abs(food.y + food.height - travel.y) < 1, '正向分类从上一段的顶端开始')
  assert.equal(food.y, household.y)
  assert.ok(food.height < 0 && travel.height < 0 && household.height > 0, '退款从零轴向下绘制')
})

test('微信静态网格保留柱体布局，动画层按零轴合并同向色块并跳过空月', async t => {
  const series = [
    { name: '餐饮', color: '#427bea', values: [20, 0, 15] },
    { name: '交通', color: '#20a574', values: [10, 0, -5] },
  ]
  const settings = { kind: 'bar', stacked: true, separateBars: true, roundedBars: true, showScale: true, width: 360 }
  const option = options.buildChartOption(['1月', '2月', '3月'], series, settings)
  const chart = harness(t, option)
  await chart.initialize()
  const layout = chart.events.find(([event]) => event === 'layout')[1]
  const bars = layoutBarColumns(layout.series, true)
  assert.equal(bars.length, 3)
  assert.deepEqual(bars[0].segments.map(segment => segment.color), ['#427bea', '#20a574'])
  assert.ok(Math.abs(bars[0].bottom - bars[0].top - bars[0].segments.reduce((sum, s) => sum + s.height, 0)) < 0.01)
  assert.equal(bars[1].left, bars[2].left)
  assert.equal(bars[1].negative, false)
  assert.equal(bars[2].negative, true)
  assert.equal(bars[1].bottom, bars[2].top)
  for (const path of chart.svg().match(/<path[^>]+fill="#(?:427bea|20a574)"[^>]*>/g) ?? []) {
    assert.match(path, /(?:fill-)?opacity="0"/)
  }
  const grouped = harness(t, options.buildChartOption(['1月', '2月', '3月'], series, { ...settings, stacked: false }))
  await grouped.initialize()
  const columns = layoutBarColumns(grouped.events.find(([event]) => event === 'layout')[1].series, false)
  assert.equal(columns.length, 4)
  assert.ok(columns.every((bar, index) => !index || bar.left > columns[index - 1].left))
})

test('同周期刷新保留原来的动画时段，恢复图例不重播', () => {
  const entrance = createBarEntrance()
  assert.deepEqual(entrance('周', []), {})
  const bars = [{ key: 'a', height: 100 }, { key: 'b', height: 20 }, { key: 'c', height: 100 }]
  const first = entrance('周', bars)
  assert.ok(parseInt(first.b.animationDuration) < parseInt(first.a.animationDuration))
  assert.deepEqual(entrance('周', bars.map(bar => ({ ...bar, height: 50 }))), first)
  const remaining = { b: first.b, c: first.c }
  assert.deepEqual(entrance('周', bars.slice(1)), remaining)
  assert.deepEqual(entrance('周', bars), remaining)
  assert.deepEqual(entrance('周', bars, false), {})
  assert.deepEqual(entrance('周', bars), {})
  assert.deepEqual(entrance('月', [bars[1]]), { b: { animationDelay: '0ms', animationDuration: '600ms' } })
})

test('等高柱首尾舒缓、中段稍快，每根紧接上一根，密集图也有独立的生长时间', () => {
  const entrance = createBarEntrance()
  for (const count of [1, 2, 3, 6, 7, 10, 12, 20, 21, 31]) {
    const bars = Array.from({ length: count }, (_, i) => ({ key: String(i), height: 100 }))
    const animations = entrance(String(count), bars)
    let end = 0
    for (const { key } of bars) {
      const { animationDelay, animationDuration } = animations[key]
      assert.equal(animationDelay, end + 'ms')
      const duration = parseInt(animationDuration, 10)
      assert.ok(duration >= 80 && duration <= 600)
      end += duration
    }
    if (count > 2) {
      assert.ok(parseInt(animations[0].animationDuration) > parseInt(animations[Math.floor(count / 2)].animationDuration))
      assert.equal(animations[0].animationDuration, animations[count - 1].animationDuration)
    }
    if (count === 12) assert.ok(end > 2000 && end < 3000)
    assert.ok(end <= 3000)
  }
})
