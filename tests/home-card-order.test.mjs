import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
const spacing = JSON.parse(await readFile(new URL('../src/styles/spacing.json', import.meta.url), 'utf8'))
const source = await readFile(new URL('../src/pages/home/services/home-card-order.ts', import.meta.url), 'utf8')
const { mergeVisibleCardOrder, closestCard, cardDropIndex, projectCardLayout } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
const items = ['time', 'links', 'goal', 'reading', 'movie'].map((key, sortOrder) => ({ cardKey: 'section.' + key, group: 'section', isEnabled: (key !== 'links') ? 1 : 0, sortOrder }))
test('加号触摸跳过整卡排序，释放或取消后卡片仍可正常长按', async () => {
  const cell = await readFile(new URL('../src/pages/home/HomeCardSortCell.uvue', import.meta.url), 'utf8')
  const script = cell.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
    .replace(/import[^\n]+\n/g, '')
    .replace(/\/\/ #ifdef WEB\n[\s\S]*?\/\/ #endif/g, '')
  const js = (await transform(script, { loader: 'ts' })).code
  const provided = new Map(), calls = []
  const props = { cardKey: 'section.time', group: 'section', disabled: false, order: {
    start: (...args) => calls.push(['start', ...args]),
    finish: event => calls.push(['finish', event]),
    cancel: () => calls.push(['cancel']),
  } }
  const handlers = new Function('defineProps', 'withDefaults', 'provide', 'ref', 'uni', 'useWindowResize', js + '\nreturn { start, finish, cancel }')(
    () => props, value => value, (key, value) => provided.set(key, value),
    value => ({ value }), { getWindowInfo: () => ({ windowWidth: 390 }) }, () => {},
  )
  const touch = { touches: [{ clientX: 300, clientY: 100 }] }
  const actionTouch = provided.get('home-card-action-touch')
  actionTouch(); handlers.start(touch); handlers.finish(touch)
  assert.deepEqual(calls, [['finish', touch]])
  handlers.start(touch)
  assert.deepEqual(calls.at(-1), ['start', 'section', 'section.time', touch])
  actionTouch(); handlers.cancel(); handlers.start(touch)
  assert.deepEqual(calls.slice(-2), [['cancel'], ['start', 'section', 'section.time', touch]])
})
test('首页排序完整覆盖分组，关闭与空卡片留在原位，不改开关', () => {
  const before = structuredClone(items)
  assert.deepEqual(mergeVisibleCardOrder(items, 'section', ['section.reading', 'section.time', 'section.goal']), ['section.reading', 'section.links', 'section.time', 'section.goal', 'section.movie'])
  assert.deepEqual(items, before)
  assert.throws(() => mergeVisibleCardOrder(items, 'section', ['section.goal', 'section.goal']))
  assert.throws(() => mergeVisibleCardOrder(items, 'section', ['overview.read']))
})
const rects = [
  { key: 'section.time', left: 10, right: 190, top: 100, bottom: 400, height: 300, width: 180 },
  { key: 'section.goal', left: 200, right: 380, top: 100, bottom: 240, height: 140, width: 180 },
  { key: 'section.reading', left: 10, right: 190, top: 412, bottom: 650, height: 238, width: 180 },
]
test('不等高多列卡片按实际二维区域命中，边缘落点可找最近卡片', () => {
  assert.equal(closestCard(rects, 300, 200), 'section.goal')
  assert.equal(closestCard(rects, 100, 350), 'section.time')
  assert.equal(closestCard(rects, 100, 600), 'section.reading')
  assert.equal(closestCard(rects, 500, 170), 'section.goal')
})
async function harness(web, rows = rects, weixin = false, floating = web || weixin) {
  let controller = await readFile(new URL('../src/pages/home/services/use-home-card-order.ts', import.meta.url), 'utf8')
  controller = controller.replace(/import[^\n]+\n/g, '')
    .replace(/\/\/ #ifdef WEB\n([\s\S]*?)\/\/ #endif/g, (_, code) => web ? code : '')
    .replace(/\/\/ #ifndef WEB\n([\s\S]*?)\/\/ #endif/g, (_, code) => web ? '' : code)
    .replace(/\/\/ #ifdef MP-WEIXIN\n([\s\S]*?)\/\/ #endif/g, (_, code) => weixin ? code : '')
  const js = (await transform(controller.replace('export function', 'function'), { loader: 'ts' })).code
  const timers = new Map(), intervals = new Map(), saves = [], actions = [], listeners = new Map(), selectors = []
  let version = 'A', disabled = false, measure, sequence = 0
  const fixture = {
    ref: value => ({ value }), getCurrentInstance: () => null, onUnmounted() {}, cardDropIndex, projectCardLayout,
    spacing,
    setTimeout: fn => { const id = ++sequence; timers.set(id, fn); return id }, clearTimeout: id => timers.delete(id),
    setInterval: fn => { const id = ++sequence; intervals.set(id, fn); return id }, clearInterval: id => intervals.delete(id),
    window: { addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) },
    uni: { vibrateShort() {}, createSelectorQuery: () => ({ in() { return this }, select() { return this }, selectAll(selector) { selectors.push(selector); return this }, boundingClientRect() { return this }, exec(fn) { measure = fn } }) },
  }
  const create = new Function(...Object.keys(fixture), js + '\nreturn useHomeCardOrder')(...Object.values(fixture))
  const order = create({ bottomInset: () => floating ? spacing.tabBarHeight : 0, rows: () => rows.map(rect => ({ cardKey: rect.key })), disabled: () => disabled, signature: () => version, save: async (group, keys) => saves.push({ group, keys }), openActions: key => actions.push(key) })
  const point = (x, y) => ({ touches: [{ clientX: x, clientY: y }], preventDefault() {}, stopPropagation() {} })
  function measured() { measure([{ top: 0, bottom: 700, height: 700 }, { height: 1500 }, rows.map(rect => ({ ...rect, id: 'home-order-' + rect.key }))]) }
  function held() { for (const [id, fn] of timers) { timers.delete(id); fn() } }
  function begin() { order.start('section', 'section.time', point(100, 170)); held(); measured() }
  return { order, saves, actions, timers, intervals, listeners, selectors, point, begin, held, measured, stale: () => { version = 'B' }, disable: () => { disabled = true } }
}
test('微信从首页跨组件测量卡片，H5 保持普通选择器', async () => {
  const weixin = await harness(false, rects, true)
  const web = await harness(true)
  weixin.begin(); web.begin()
  assert.deepEqual(weixin.selectors, ['.dashboard-content >>> .home-order-section'])
  assert.deepEqual(web.selectors, ['.home-order-section'])
})
test('整卡拖动到悬浮底栏上沿就能滚动，App 回退原生底栏时使用页面下沿', async () => {
  for (const [web, weixin, floating] of [[true, false, true], [false, true, true], [false, false, true], [false, false, false]]) {
    const h = await harness(web, rects, weixin, floating)
    h.begin()
    h.order.move(h.point(100, 620))
    for (const fn of h.intervals.values()) fn()
    assert.equal(h.order.scrollTop.value, floating ? 8 : 0)
    h.order.cancel()
  }
})
for (const web of [true, false]) {
  test(`首页 ${web ? 'H5' : '原生'} 拖动跨列，松手仅提交一次，取消不保存`, async () => {
    const h = await harness(web)
    h.begin(); h.order.move(h.point(300, 200)); h.order.finish(); h.order.finish()
    assert.deepEqual(h.saves, [{ group: 'section', keys: ['section.goal', 'section.time', 'section.reading'] }])
    assert.equal(h.intervals.size, 0)
    h.begin(); h.order.move(h.point(100, 600)); h.order.cancel(); h.order.finish()
    assert.equal(h.saves.length, 1)
    // A resting card must not create a containing block for its fixed editors.
    assert.deepEqual(h.order.style('section.time'), {})
  })
  test(`首页 ${web ? 'H5' : '原生'} 边缘自动滚动及滚动补偿，过期测量/配置变化不保存`, async () => {
    const h = await harness(web)
    h.begin(); h.order.move(h.point(100, 695)); for (const fn of h.intervals.values()) fn()
    assert.equal(h.order.scrollTop.value, 8)
    h.order.scrolled({ detail: { scrollTop: 8 } })
    assert.equal(h.order.target.value, 'section.reading')
    h.stale(); h.order.finish(); assert.deepEqual(h.saves, [])
    h.order.start('section', 'section.time', h.point(100, 170)); h.held(); h.order.cancel(); h.measured()
    assert.equal(h.order.dragging.value, '')
    assert.equal(h.intervals.size, 0)
  })
}

for (const web of [true, false]) test(`首页 ${web ? 'H5' : '原生'} 长按前不拦截短按与滚动，取消清理定时器`, async () => {
  const h = await harness(web)
  h.order.start('section', 'section.time', h.point(100, 170))
  assert.equal(h.order.dragging.value, '')
  assert.equal(h.order.clickBlocked(), false)
  h.order.finish(); assert.equal(h.timers.size, 0)
  h.order.start('section', 'section.time', h.point(100, 170))
  h.order.move(h.point(100, 210)); assert.equal(h.timers.size, 0)
  h.held(); assert.equal(h.order.dragging.value, '')
  h.begin(); assert.equal(h.order.clickBlocked(), true)
  h.order.cancel(); assert.equal(h.order.clickBlocked(), true)
  assert.deepEqual(h.saves, [])
})

test('仅剩一张卡片时原地长按仍能打开操作，同时屏蔽松手点击', async () => {
  const h = await harness(false, rects.slice(0, 1))
  h.order.start('section', 'section.time', h.point(100, 170)); h.held()
  h.order.finish(); h.order.finish()
  assert.deepEqual(h.actions, ['section.time'])
  assert.deepEqual(h.saves, [])
  assert.equal(h.order.clickBlocked(), true)
})

test('拖动回原位、触摸取消或配置变化后松手均不打开卡片操作', async () => {
  const h = await harness(true)
  h.begin(); h.order.move(h.point(300, 200)); h.order.move(h.point(100, 170)); h.order.finish()
  h.begin(); h.order.cancel(); h.order.finish()
  h.begin(); h.stale(); h.order.finish()
  assert.deepEqual(h.actions, [])
  assert.deepEqual(h.saves, [])
})

test('不等高卡片重新排布与实际换行一致，保留行间距', () => {
  const layout = projectCardLayout(rects, ['section.goal', 'section.reading', 'section.time'])
  assert.deepEqual(layout.map(({key,left,top,bottom}) => ({key,left,top,bottom})), [
    { key: 'section.goal', left: 10, top: 100, bottom: 240 },
    { key: 'section.reading', left: 200, top: 100, bottom: 338 },
    { key: 'section.time', left: 10, top: 350, bottom: 650 },
  ])
})
test('单列卡片落在上半部插前面，下半部插后面，越过间隙仍按最终插入位置预览', () => {
  const rows = [
    { key: 'a', left: 0, right: 300, top: 0, bottom: 100, height: 100, width: 300 },
    { key: 'b', left: 0, right: 300, top: 108, bottom: 408, height: 300, width: 300 },
    { key: 'c', left: 0, right: 300, top: 416, bottom: 556, height: 140, width: 300 },
  ]
  assert.equal(cardDropIndex(rows, 'c', 150, 120), 1)
  assert.equal(cardDropIndex(rows, 'c', 150, 400), 2)
  assert.equal(cardDropIndex(rows, 'a', 150, 120), 0)
  assert.equal(cardDropIndex(rows, 'a', 150, 400), 1)
  assert.deepEqual(projectCardLayout(rows, ['c', 'a', 'b']).map(rect => rect.top), [0, 148, 256])
})
for (const web of [true, false]) test(`首页 ${web ? 'H5' : '原生'} 拖动预览真实让位，提交与预览一致，取消恢复且不留 transform`, async () => {
  const h = await harness(web)
  h.begin(); h.order.move(h.point(300, 200))
  const preview = ['section.goal', 'section.time', 'section.reading']
  assert.deepEqual(h.order.previewKeys.value, preview)
  assert.deepEqual(h.order.ordered('section', rects, rect => rect.key).map(rect => rect.key), preview)
  assert.equal(h.order.style('section.time').height, '300px')
  assert.match(h.order.contentStyle('section.time').transform, /translate/)
  h.order.finish()
  assert.deepEqual(h.saves[0].keys, preview)
  assert.deepEqual(h.order.previewKeys.value, [])
  assert.deepEqual(h.order.contentStyle('section.time'), {})
})

test('书架横向滚动只取消待触发的长按，惯性滚动不重复更新排序预览', async () => {
  const h = await harness(false, rects, true)
  h.order.start('section', 'section.time', h.point(100, 170))
  assert.equal(h.timers.size, 1)
  h.order.cancelPending()
  assert.equal(h.timers.size, 0)
  const preview = h.order.previewKeys.value
  h.order.cancelPending()
  assert.equal(h.order.previewKeys.value, preview)
  h.begin()
  h.order.cancelPending()
  assert.equal(h.order.dragging.value, 'section.time')
  h.order.cancel()
})
