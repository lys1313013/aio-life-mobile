import assert from 'node:assert/strict'
import test from 'node:test'
import { useCollection } from '../src/pages/goods/services/wardrobe/outfit/collection.ts'
import { useDetails, useEditor } from '../src/pages/goods/services/wardrobe/outfit/editor.ts'
import { useGestures } from '../src/pages/goods/services/wardrobe/outfit/gestures.ts'
import { arrange, crop, fit, scale } from '../src/pages/goods/services/wardrobe/outfit/layout.ts'
import { classifier, payload, readLook } from '../src/pages/goods/services/wardrobe/outfit/model.ts'

const categories = [
  { id: '4', name: '配饰', children: [{ id: '403', name: '手表' }] },
  {
    id: '261219040000001200',
    name: '首饰',
    children: [
      { id: '261219040000001206', name: '戒指' },
      { id: '261219040000001201', name: '项链' },
      { id: '900719925474099399', name: '个人首饰' },
    ],
  },
]
const rows = [
  '1',
  '2',
  '3',
  '261219040000001206',
  '261219040000001206',
  '403',
  '261219040000001201',
  '261219040000001100',
  '900719925474099399',
  '5',
].map((categoryId, i) => ({
  id: '91123456789012345' + i,
  name: '衣物' + i,
  categoryId,
  fileId: null,
}))
const classify = classifier(categories)
const key = '9223372036854775807'
const rect = { left: 10, top: 20, width: 200, height: 200 }
const hand = { x: 110, y: 64 }
const outside = { x: 110, y: 240 }
const library = {
  categories: async () => categories,
  page: async () => ({ items: rows, total: rows.length }),
  garment: async () => rows[0],
}
function record(data, id = key) {
  return {
    ...data,
    id,
    version: 1,
    items: data.items.map(({ itemId, ...layouts }) => ({
      ...layouts,
      item: rows.find((r) => r.id === itemId),
    })),
  }
}
function outfit(id = key) {
  const editor = useEditor({}, library)
  editor.choose(rows[0])
  editor.look.scene = '聚会'
  return record(payload(editor.look), id)
}
function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}
function check(p) {
  const a = (p.r * Math.PI) / 180,
    s = Math.abs(Math.sin(a)),
    c = Math.abs(Math.cos(a))
  assert.ok(p.w > 0 && p.h > 0 && p.z > 0 && Math.abs(p.r) <= 360)
  assert.ok(Math.abs(p.x - 50) + (c * p.w + s * p.h) / 2 <= 50.000001)
  assert.ok(Math.abs(p.y - 50) + (s * p.w + c * p.h) / 2 <= 50.000001)
}

test('两种布局覆盖所有单品和旋转边界，首饰和个人子类继承父级', () => {
  assert.equal(classify(rows[8]).group, '首饰')
  assert.equal(classify(rows[5]).group, '配饰')
  assert.equal(classify(rows[9]).group, '上衣')
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 52, 150]) {
    const input = Array.from({ length: n }, (_, i) => ({
      item: { ...rows[i % rows.length], id: '9100' + i },
      wearLayout: {},
      flatLayout: {},
    }))
    for (const field of ['flatLayout', 'wearLayout']) {
      arrange(input, field, classify)
      const positions = input.map((p) => p[field])
      assert.equal(new Set(positions.map((p) => p.z)).size, n)
      for (const p of positions) {
        check(p)
        for (const r of [-270, -15, 45, 89, 135, 170, 360]) check(scale(fit({ ...p, r, x: 0, y: 100 }), 3))
      }
    }
    if (n === 8) {
      assert.ok(input[6].wearLayout.y < input[3].wearLayout.y)
      assert.ok(input[3].wearLayout.y < input[7].wearLayout.y)
    }
  }
  assert.deepEqual(crop(5, -3, 8), { zoom: 4, x: -1.5, y: 1.5 })
})

test('手调按模式保留，叠戴、替换与撤销使用同一份选品，取景不转移', async () => {
  const editor = useEditor({}, library)
  await editor.start({})
  for (const item of rows.slice(0, 5)) editor.choose(item)
  assert.equal(editor.pieces.length, 5)
  editor.select(rows[3].id)
  editor.adjust('rotate')
  editor.setFrame(crop(2, 0.1, -0.2))
  const original = JSON.stringify(editor.pickedLayout)
  editor.chooseGroup('全部')
  editor.choose(rows[5])
  assert.equal(JSON.stringify(editor.pieces[3].wearLayout), original)
  editor.select(rows[3].id)
  editor.changeMode('FLAT')
  assert.equal(editor.pickedLayout.manual, false)
  assert.equal(editor.pickedLayout.frame, null)
  editor.changeMode('WEAR')
  editor.choose({ ...rows[3], id: '999' })
  assert.equal(editor.pickedLayout.frame, null)
  assert.equal(editor.pickedLayout.r, 15)
  editor.travel(false)
  assert.equal(JSON.stringify(editor.pieces[3].wearLayout), original)
  editor.travel(true)
  assert.equal(editor.pieces[3].item.id, '999')
  editor.choose(rows[4])
  assert.equal(editor.pieces.length, 6)
  assert.equal(new Set(editor.selectedIds).size, 6)
})

test('越过任意一边后放开才移除，双指、返回和中断不删除，拖入同类替换', async () => {
  const editor = useEditor({}, library)
  await editor.start({ itemId: rows[0].id })
  const g = useGestures(editor),
    id = rows[0].id
  g.begin(id, [hand], rect)
  g.move([outside])
  g.cancel()
  assert.equal(editor.pieces[0].wearLayout.manual, false)
  g.begin(id, [hand], rect)
  g.move([outside])
  g.end(hand)
  assert.equal(editor.pieces.length, 1)
  g.begin(id, [hand], rect)
  g.rebase([hand, { x: 160, y: 64 }])
  g.move([hand, { x: 200, y: 64 }])
  g.end(hand, [outside])
  g.end(outside)
  assert.ok(editor.pieces[0].wearLayout.w > 38)
  for (const edge of [outside, { x: 3, y: 64 }, { x: 223, y: 64 }, { x: 110, y: 1 }]) {
    g.begin(id, [hand], rect)
    g.move([edge])
    g.end(edge)
    assert.equal(editor.pieces.length, 0)
    editor.travel(false)
    assert.equal(editor.pieces.length, 1)
  }
  g.grab(rows[9], outside, rect, false)
  g.carry(hand)
  g.release(hand)
  assert.deepEqual(editor.selectedIds, [rows[9].id])
  editor.changeMode('FLAT')
  g.grab(rows[1], outside, rect, false)
  g.carry({ x: 150, y: 140 })
  g.release({ x: 150, y: 140 })
  assert.equal(editor.pieces[1].flatLayout.x, 70)
  assert.equal(editor.pieces[1].flatLayout.y, 60)
  assert.equal(editor.pieces[1].wearLayout.manual, false)
})

test('单改角度和取景会持久化，元数据局部提交，保存失败保留草稿', async () => {
  const changes = []
  const editor = useEditor(
    {
      detail: async () => outfit(),
      update: async (id, data) => {
        assert.equal(id, key)
        changes.push(data)
        throw Error('版本冲突')
      },
    },
    library,
  )
  await editor.start({ id: key })
  editor.look.scene = '  '
  await assert.rejects(editor.save(), /版本冲突/)
  assert.deepEqual(changes[0], { version: 1, scene: null })
  editor.select(rows[0].id)
  editor.adjust('rotate')
  editor.setFrame(crop(2))
  await assert.rejects(editor.save(), /版本冲突/)
  assert.equal(changes[1].items[0].wearLayout.r, 15)
  assert.equal(changes[1].items[0].wearLayout.frame.zoom, 2)
  assert.equal(editor.saving, false)
  assert.equal(editor.dirty, true)
  assert.equal(changes[1].items[0].itemId, rows[0].id)
  assert.equal('item' in changes[1].items[0], false)
  const copy = readLook(outfit(), true)
  assert.equal(copy.id, '')
  assert.equal(copy.version, 0)
  editor.look.scene = '其他'
  await assert.rejects(editor.save(), /具体场景/)
})

test('保存弹窗取消不改原数据，无变化关闭不提交，空白场景可清除', async () => {
  const writes = []
  const editor = useEditor(
    {
      detail: async () => outfit(),
      update: async (id, patch) => {
        writes.push(patch)
        return { ...outfit(), ...patch, version: 2 }
      },
    },
    library,
  )
  await editor.start({ id: key })
  const first = useDetails(editor)
  first.form.name = '不保存'
  first.form.season.push('冬')
  first.chooseScene('正式')
  assert.equal(editor.dirty, false)
  const current = useDetails(editor)
  assert.equal(current.form.scene, '聚会')
  assert.equal(current.custom.value, true)
  assert.equal(await editor.save(current.form), false)
  assert.equal(writes.length, 0)
  current.chooseScene('其他')
  await editor.save(current.form)
  assert.deepEqual(writes, [{ version: 1, scene: null }])
})

test('筛选顺序与分页，已移除的最后一个场景退回全部，过期请求不覆盖', async () => {
  const first = deferred(),
    calls = []
  const result = { items: [outfit()], total: 1, scenes: ['聚会'] }
  const api = {
    page: async (params) => {
      calls.push(params)
      return calls.length === 1 ? first.promise : result
    },
  }
  const shelf = useCollection(api, 1)
  const old = shelf.load()
  await shelf.load()
  first.resolve({ items: [], total: 0, scenes: [] })
  await old
  assert.equal(shelf.rows[0].id, key)
  result.scenes = []
  result.items[0].scene = null
  shelf.filters.scene = '聚会'
  await shelf.load()
  assert.equal(shelf.filters.scene, undefined)
  assert.deepEqual(shelf.scenes, [])
  assert.equal(calls.length, 4)
  result.total = 2
  await shelf.load()
  api.page = async () => {
    throw Error('读失败')
  }
  await shelf.load(2)
  assert.equal(shelf.page, 1)
  assert.equal(shelf.rows.length, 1)
  api.page = async (params) => {
    assert.equal(params.page, 2)
    return { items: [outfit('222')], total: 2, scenes: null }
  }
  await shelf.load(2)
  assert.deepEqual(
    shelf.rows.map((r) => r.id),
    [key, '222'],
  )
  assert.equal(shelf.hasMore, false)
})
