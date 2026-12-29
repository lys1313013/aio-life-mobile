import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { build, transform } from 'esbuild'
import { computed, nextTick, reactive, ref, watch } from 'vue'

const bundle = await build({ entryPoints: ['src/pages/home/time-donut-image.ts'], bundle: true, write: false, format: 'esm' })
const { timeDonutImage, timeDonutSectors } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const formatSource = await readFile(new URL('../src/services/dashboard-format.ts', import.meta.url), 'utf8')
const { summaryDonutRotation } = await import(`data:text/javascript;base64,${Buffer.from(formatSource).toString('base64')}`)
const goalBundle = await build({ entryPoints: ['src/pages/home/goal-progress-image.ts'], bundle: true, write: false, format: 'esm' })
const { goalProgressImage } = await import(`data:text/javascript;base64,${Buffer.from(goalBundle.outputFiles[0].text).toString('base64')}`)

async function registry() {
  const source = await readFile(new URL('../src/services/modal-presence.ts', import.meta.url), 'utf8')
  const js = (await transform(source.replace(/import[^\n]+\n/g, '').replace(/export /g, ''), { loader: 'ts' })).code
  return new Function('computed', 'ref', js + '\nreturn { modalOpen, registerModal }')(computed, ref)
}

async function donut() {
  const source = await readFile(new URL('../src/pages/home/TimeDonut.uvue', import.meta.url), 'utf8')
  const stack = [true]
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
    .split('\n').filter(line => {
      const directive = line.match(/\/\/ #(ifdef|ifndef) (\S+)/)
      if (directive) {
        const matches = directive[2] === 'MP-WEIXIN'
        stack.push(stack.at(-1) && (directive[1] === 'ifdef' ? matches : !matches))
        return false
      }
      if (line.includes('// #endif')) { stack.pop(); return false }
      return stack.at(-1)
    }).join('\n').replace(/import[^\n]+\n/g, '')
  const js = (await transform(script, { loader: 'ts' })).code
  const modals = await registry()
  const props = reactive({ groups: [{ id: 'one', minutes: 60, color: '#faad14' }], active: true })
  const isDark = ref(false)
  const fixture = {
    computed, ref, watch, nextTick, isDark, timeDonutImage, iconSource: svg => svg,
    defineProps: () => props,
    // 此夹具直接执行脚本，补齐编译宏，并保留调用方使用的响应式 props 引用。
    withDefaults: (values, defaults) => {
      for (const [key, value] of Object.entries(defaults)) {
        if (values[key] === undefined) values[key] = value
      }
      return values
    },
    // 小程序分支不能再申请屏幕 Canvas，弹窗、滚动和离页均不需要原生层恢复。
    uni: { createCanvasContextAsync: () => assert.fail('微信时迹不应创建 Canvas') },
  }
  const component = new Function(...Object.keys(fixture), js + '\nreturn { imageSource, failed, imageVisible, retryImage }')(...Object.values(fixture))
  return { ...modals, ...component, props, isDark }
}

test('嵌套弹窗全部关闭才恢复，重复释放不影响后续弹窗', async () => {
  const h = await registry()
  const first = h.registerModal(), second = h.registerModal()
  assert.equal(h.modalOpen.value, true)
  first(); first(); assert.equal(h.modalOpen.value, true)
  second(); assert.equal(h.modalOpen.value, false)
  const third = h.registerModal()
  assert.equal(h.modalOpen.value, true)
  third(); assert.equal(h.modalOpen.value, false)
})

test('微信环图在嵌套弹窗、离页和返回时始终使用普通图像，更新保留最新数据', async () => {
  const h = await donut()
  assert.equal(h.props.animateOnMount, true)
  const close = h.registerModal(), closeNested = h.registerModal()
  h.props.groups = [{ id: 'two', minutes: 30, color: '#722ed1' }]
  h.isDark.value = true
  await nextTick()
  assert.match(h.imageSource.value, /stroke="#722ed1"/)
  close(); await nextTick()
  assert.equal(h.modalOpen.value, true)
  assert.match(h.imageSource.value, /stroke="#722ed1"/)
  h.props.active = false; closeNested(); await nextTick()
  assert.equal(h.modalOpen.value, false)
  h.props.active = true; await nextTick()
  assert.match(h.imageSource.value, /stroke="#722ed1"/)
  h.props.groups = []; await nextTick()
  assert.match(h.imageSource.value, /stroke="#45474d"/)
  h.isDark.value = false; await nextTick()
  assert.match(h.imageSource.value, /stroke="#c9c9cc"/)
})

test('微信图片加载失败可重新挂载重试，数据变化清除旧错误', async () => {
  const h = await donut()
  h.failed.value = true
  const retry = h.retryImage()
  assert.equal(h.failed.value, false)
  assert.equal(h.imageVisible.value, false)
  await retry
  assert.equal(h.imageVisible.value, true)
  h.failed.value = true
  h.props.groups = [{ id: 'new', minutes: 1, color: '#13c2c2' }]
  await nextTick()
  assert.equal(h.failed.value, false)
  assert.match(h.imageSource.value, /stroke="#13c2c2"/)
})

test('分段随标注旋转并按时长顺时针分布，留缝不改变中点，极短分类仍有可绘制的弧长', () => {
  assert.deepEqual(timeDonutSectors([]), [])
  assert.deepEqual(timeDonutSectors([{ minutes: 0 }]), [])
  for (const minutes of [[1440], [525, 525], [476, 437, 145, 62, 15, 11], [1439, 1], [1437, 1, 1, 1]]) {
    const groups = minutes.map((minutes, index) => ({ id: String(index), color: String(index), minutes }))
    const rows = timeDonutSectors(groups)
    const total = minutes.reduce((sum, duration) => sum + duration, 0)
    let start = -Math.PI / 2 + summaryDonutRotation(groups)
    assert.equal(rows.length, minutes.length)
    for (const [index, row] of rows.entries()) {
      const end = start + minutes[index] / total * Math.PI * 2
      assert.equal(row.color, String(index))
      assert.ok(Math.abs((row.start + row.end) - (start + end)) < 1e-10)
      assert.ok(row.end > row.start)
      if (rows.length === 1) {
        assert.equal(row.start, start)
        assert.equal(row.end, end)
        assert.equal(row.corner, 0)
      } else {
        // 圆角描边占用两侧空间，剩余的间隔必须透明。
        const halfGap = (row.start - start) * 48 - row.corner
        assert.ok(halfGap > 0 && halfGap <= 1 + 1e-10)
        assert.ok(row.corner > 0 && row.corner <= 1.5)
      }
      start = end
    }
  }
})

test('微信矢量环图单分类完整闭合，多分类留透明细缝、圆角和透明中心，颜色属性转义', () => {
  const single = timeDonutImage([{ id: 'single', minutes: 1440, color: '#faad14' }], false)
  assert.match(single, /r="48" fill="none" stroke="#faad14" stroke-width="12"/)
  assert.doesNotMatch(single, /<path/)
  const small = timeDonutImage([{ id: 'large', minutes: 1439, color: '#faad14' }, { id: 'small', minutes: 1, color: '#13c2c2' }], false)
  assert.equal((small.match(/<path /g) || []).length, 2)
  assert.doesNotMatch(small, /<circle|NaN/)
  assert.equal((small.match(/<polyline /g) || []).length, 1)
  assert.match(small, /<polyline [^>]+stroke="#faad14"/)
  assert.match(small, /A52\.5,52\.5 0 1,1/)
  assert.match(small, /A43\.5,43\.5 0 1,0/)
  assert.match(small, /fill="#13c2c2" stroke="#13c2c2"/)
  assert.equal((small.match(/stroke-linejoin="round"/g) || []).length, 2)
  const escaped = timeDonutImage([{ id: 'color', minutes: 1, color: '"/><script>&' }], false)
  assert.doesNotMatch(escaped, /<script>/)
  assert.match(escaped, /&quot;\/&gt;&lt;script&gt;&amp;/)
})

test('微信目标进度图的零进度不画圆点，满进度闭合，超界进度按边界显示', () => {
  for (const value of [0, -1]) assert.doesNotMatch(goalProgressImage(value, '#427bea'), /<circle/)
  for (const value of [100, 101]) {
    const svg = goalProgressImage(value, '#427bea')
    assert.match(svg, /r="24\.5"/)
    assert.match(svg, /stroke-width="5"/)
    assert.doesNotMatch(svg, /stroke-dasharray/)
  }
  for (const percent of [25, 99]) {
    const svg = goalProgressImage(percent, '#30d158')
    const arc = Number(svg.match(/stroke-dasharray="([\d.]+) /)[1])
    assert.ok(Math.abs(arc + 5 - Math.PI * 49 * percent / 100) < 0.001)
  }
})
