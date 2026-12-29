import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const bundle = await build({
  entryPoints: [new URL('../src/pages/records/services/exercise-categories.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { exerciseSiblings, exerciseOverview, exerciseSections, sectionAt } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'))

const roots = [
  { id: '9007199254740993', dictLabel: '户外', isEnabled: 1, color: '#1890ff' },
  { id: '9007199254740994', dictLabel: '有氧', isEnabled: 0 },
  { id: '9007199254740995', dictLabel: '空组', isEnabled: 1 },
]
const types = [
  ...roots,
  { id: '1', parentId: roots[0].id, dictLabel: '散步', isEnabled: 1, frequentRank: 8 },
  { id: '2', parentId: roots[0].id, dictLabel: '健走', isEnabled: 1, frequentRank: 6 },
  { id: '3', parentId: roots[0].id, dictLabel: '爬坡', isEnabled: 1, frequentRank: 4 },
  { id: '4', parentId: roots[0].id, dictLabel: '跑步', isEnabled: 1, frequentRank: 3, recentRank: 1, extraData: '{"aliases":["慢跑","Jogging"]}' },
  { id: '5', parentId: roots[0].id, dictLabel: '登山', isEnabled: 0, frequentRank: 2 },
  { id: '6', parentId: roots[0].id, dictLabel: '徒步', isEnabled: 1, frequentRank: 7 },
  { id: '7', parentId: roots[1].id, dictLabel: '骑行', isEnabled: 0, frequentRank: 1 },
  { id: '8', parentId: roots[0].id, dictLabel: '越野', isEnabled: 1, extraData: '损坏的配置' },
]
const overview = await exerciseOverview(roots, types, async parentId => {
  assert.equal(parentId, roots[1].id)
  return [{ ...types.find(row => row.id === '7'), isEnabled: 1 }]
})
function view(options = {}) {
  return exerciseSections(roots, id => overview.items[id], {
    ranks: overview.ranks, pending: {}, deleting: {}, childStatus: null, search: '', dark: true, accent: '#ffffff', ...options,
  })
}
const labels = items => items.map(item => item.row.dictLabel)

test('管理页仅按 frequentRank 计算常用，最近记录仍参与，有效项不足四个时不补无排名项', () => {
  assert.deepEqual(overview.detailed, [roots[1].id])
  assert.deepEqual(labels(view().shortcuts), ['跑步', '爬坡', '健走', '徒步'])
  assert.deepEqual(labels(view({ ranks: { '2': 1 } }).shortcuts), ['健走'])
  assert.deepEqual(view({ ranks: {} }).shortcuts, [])
  assert.deepEqual(view().sections[2].items, [])
  assert.equal(view().sections[1].items[0].row.isEnabled, 1)
  assert.deepEqual(labels(view({ pending: { '4': 0 } }).shortcuts), ['爬坡', '健走', '徒步', '散步'])
  assert.equal(view({ pending: { '4': 0 } }).sections[0].items.find(item => item.row.id === '4').busy, true)
  assert.equal(overview.items[roots[0].id].find(item => item.id === '4').isEnabled, 1)
})

test('分组、名称和别名可合并检索，状态筛选隐藏不匹配的分组，不改变原顺序', () => {
  const search = view({ search: ' 户外   JoGGing ' })
  assert.deepEqual(labels(search.sections[0].items), ['跑步'])
  assert.deepEqual(search.shortcuts, [])
  assert.equal(search.sections[0].items[0].color, roots[0].color)
  assert.deepEqual(labels(view({ search: '慢跑' }).sections[0].items), ['跑步'])
  assert.deepEqual(labels(view({ search: '越野' }).sections[0].items), ['越野'])
  assert.equal(view({ search: '户外' }).sections[0].items.length, 7)
  assert.deepEqual(view({ search: '慢跑', childStatus: 0 }).sections, [])
  assert.deepEqual(view({ childStatus: 0 }).sections.map(group => labels(group.items)), [['登山']])
  assert.deepEqual(view({ childStatus: 0 }).shortcuts, [])
})

test('完整分组读取按实际合并数量翻页，未知总量读取到空页，字符串 ID 不丢精度', async () => {
  const pages = [roots.slice(0, 1), roots.slice(1, 2), roots.slice(2), []]
  for (const total of [null, 3]) {
    const calls = []
    const rows = await exerciseSiblings(async page => {
      calls.push(page)
      return { items: pages[page - 1], total }
    }, { items: pages[0], total })
    assert.deepEqual(rows, roots)
    assert.deepEqual(calls, total === null ? [2, 3, 4] : [2, 3])
  }
  await assert.rejects(exerciseSiblings(async () => ({ items: roots, total: '3' })), /读取失败/)
  await assert.rejects(exerciseOverview(roots, [{ ...types[3], parentId: 1 }], async () => []), /数据异常/)
})

test('联动按真实组首位置选中，短末组在触底时高亮，内容不足一屏时保留首组', () => {
  const offsets = [0, 170, 430, 675]
  assert.deepEqual([0, 150, 170, 422, 431, 610].map(top => sectionAt(offsets, top, 610, 1)), [0, 0, 1, 1, 2, 3])
  assert.equal(sectionAt([0, 80], 0, 0, 1), 0)
})
