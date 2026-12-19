import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive, watch } from 'vue'
import { transform } from 'esbuild'

const source = await readFile(new URL('../src/services/menu-visuals.ts', import.meta.url), 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'cjs' })
const module = { exports: {} }
new Function('require', 'module', 'exports', code)(name => {
  if (name === 'vue') return { reactive, watch }
  if (name === './session.ts') return { session: reactive({ token: 'test' }) }
  throw Error(name)
}, module, module.exports)
const { createMenuVisuals } = module.exports
const reading = { menuId: '9007199254740993', icon: 'lucide:book-open', iconColor: '#123456' }
const data = { menus: [reading], cards: { 'section.reading': reading } }
const state = () => reactive({ menus: [], cards: {}, ready: false, loading: false, error: '' })
const deferred = () => { let resolve; return { promise: new Promise(done => { resolve = done }), resolve: value => resolve(value) } }

test('移动端未关联时迹菜单时，首页只取时迹卡片由菜单派生的图标和颜色', async () => {
  const c = createMenuVisuals(state(), () => 'A')
  const cards = [
    { cardKey: 'section.reading', title: '时迹', icon: 'lucide:book-open', iconColor: '#123456' },
    { cardKey: 'section.time', title: '时间记录', icon: 'mdi:history', iconColor: '#4776ed' },
  ]
  const missing = { menuId: null, path: null, icon: 'lucide:layout-dashboard', iconColor: null }
  await c.load(async () => ({ menus: [], cards: { 'section.time': missing } }))
  assert.deepEqual(c.visual('section.time', cards), { icon: 'mdi:history', iconColor: '#4776ed' })
  assert.equal(c.visual('section.reading', cards).icon, missing.icon)
  assert.equal(c.visual('section.time', []).icon, missing.icon)
  await c.load(async () => ({ menus: [], cards: {} }), true)
  cards[1].icon = 'mdi:clock-outline'
  cards[1].iconColor = ''
  assert.deepEqual(c.visual('section.time', cards), { icon: 'mdi:clock-outline', iconColor: undefined })
})

test('时迹已有菜单关联时，以当前菜单为准，显式选择四宫格和清空颜色也生效', async () => {
  const c = createMenuVisuals(state(), () => 'A')
  const cards = [{ cardKey: 'section.time', icon: 'mdi:history', iconColor: '#4776ed' }]
  const time = { menuId: '1301', path: '/time/time-tracker', icon: 'lucide:clock', iconColor: '#16865b' }
  await c.load(async () => ({ menus: [], cards: { 'section.time': time } }))
  assert.deepEqual(c.visual('section.time', cards), { icon: time.icon, iconColor: time.iconColor })
  const updated = { ...time, icon: 'lucide:layout-dashboard', iconColor: null }
  await c.load(async () => ({ menus: [], cards: { 'section.time': updated } }), true)
  assert.deepEqual(c.visual('section.time', cards), { icon: updated.icon, iconColor: undefined })
})

test('卡片和菜单共享图标颜色，配置变更及颜色清空后同步更新', async () => {
  const s = state(), c = createMenuVisuals(s, () => 'A')
  let value = data, calls = 0
  const fetch = async path => { assert.equal(path, '/menu/visuals?client=mobile'); calls++; return value }
  await Promise.all([c.load(fetch), c.load(fetch)])
  assert.equal(calls, 1)
  assert.deepEqual(c.visual('section.reading'), c.menuVisual(reading.menuId))
  const changed = { ...reading, icon: 'lucide:library', iconColor: '#abcdef' }
  value = { menus: [changed], cards: { 'section.reading': changed } }
  c.afterWrite('/menu/admin/7', 'PUT')
  await c.load(fetch)
  assert.deepEqual(c.visual('section.reading'), { icon: 'lucide:library', iconColor: '#abcdef' })
  changed.iconColor = ''
  await c.load(fetch, true)
  assert.equal(c.visual('section.reading').iconColor, undefined)
})

test('刷新失败保留配置，旧响应不覆盖新配置，切换账号清空缓存', async () => {
  const s = state(); let owner = 'A'
  const c = createMenuVisuals(s, () => owner)
  await c.load(async () => data)
  await c.load(async () => { throw Error('network') }, true)
  assert.equal(c.visual('section.reading').iconColor, '#123456')
  assert.equal(s.error, 'network')
  const gate = deferred()
  const old = c.load(() => gate.promise, true)
  await c.load(async () => ({ menus: [], cards: {} }), true)
  gate.resolve(data); await old
  assert.equal(c.visual('section.reading').icon, 'lucide:layout-dashboard')
  const next = deferred(), pending = c.load(() => next.promise, true)
  owner = 'B'; c.clear(); next.resolve(data); await pending
  assert.equal(s.ready, false)
  assert.deepEqual(s.menus, [])
})
