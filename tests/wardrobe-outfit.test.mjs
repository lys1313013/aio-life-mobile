import assert from 'node:assert/strict'
import test from 'node:test'
import { useCollection } from '../src/pages/goods/services/wardrobe/outfit/collection.ts'
import { useDetails, useEditor } from '../src/pages/goods/services/wardrobe/outfit/editor.ts'
import { useGestures } from '../src/pages/goods/services/wardrobe/outfit/gestures.ts'
import { arrange, crop, fit, scale } from '../src/pages/goods/services/wardrobe/outfit/layout.ts'
import { classifier, outfitOrderRow, payload, readLook } from '../src/pages/goods/services/wardrobe/outfit/model.ts'

const categories = [
  { id: '5', name: '外套' },
  { id: '1', name: '上衣' },
  { id: '2', name: '下装' },
  { id: '3', name: '鞋子' },
  { id: '261219040000001100', name: '包袋' },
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
  page: async () => ({
    items: rows,
    total: rows.length,
    usedCategoryIds: [...new Set(rows.map(row => row.categoryId))],
  }),
  garment: async () => rows[0],
}
function record(data, id = key) {
  return {
    ...data,
    id,
    hasCustomOrder: false,
    version: 1,
    items: data.items.map(({ itemId, ...layouts }) => ({
      ...layouts,
      item: rows.find((r) => r.id === itemId),
    })),
  }
}
function outfit(id = key) {
  const editor = useEditor({}, library)
  editor.changeMode('WEAR')
  editor.choose(rows[0])
  editor.look.scene = ['聚会']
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

test('空白新建和用它搭配默认自由平铺，编辑与复制保留已保存的穿着排列', async () => {
  const editor = useEditor({ detail: async () => outfit() }, library)
  await editor.start({})
  assert.equal(editor.look.displayMode, 'FLAT')
  assert.equal(editor.dirty, false)
  await editor.start({ id: key })
  assert.equal(editor.look.displayMode, 'WEAR')
  await editor.start({ id: key, copy: true })
  assert.equal(editor.look.displayMode, 'WEAR')
  await editor.start({ itemId: rows[0].id })
  assert.equal(payload(editor.look).displayMode, 'FLAT')
  assert.deepEqual(editor.selectedIds, [rows[0].id])
})

test('标签按衣橱分类 ID 筛选，画布快捷入口和原排版不受影响', async () => {
  const editor = useEditor({}, library)
  await editor.start({})
  editor.changeMode('WEAR')
  assert.deepEqual(editor.tabs.map(tab => tab.label),
    ['全部', '外套', '上衣', '下装', '鞋子', '包袋', '手表', '戒指', '项链', '个人首饰'])
  assert.deepEqual(editor.slots.map(slot => slot.group), ['上衣', '下装', '鞋'])
  editor.chooseGroup('上衣')
  assert.deepEqual(editor.choices.map(item => item.categoryId), ['1', '5'])
  editor.chooseCategory('5')
  assert.equal(editor.tabs[editor.activeTab].label, '外套')
  assert.deepEqual(editor.choices.map(item => item.categoryId), ['5'])
  for (const item of [rows[9], rows[1], rows[2]]) editor.choose(item)
  const before = payload(editor.look)
  editor.chooseCategory('900719925474099399')
  assert.deepEqual(editor.choices.map(item => item.id), [rows[8].id])
  editor.chooseCategory('')
  assert.deepEqual(payload(editor.look), before)
  assert.equal(editor.choices.length, rows.length)
})

test('已用目录包含后页分类，同名按路径区分，续页失败重试保留选择', async () => {
  const custom = '900719925474099391'
  const child = { id: custom, parentId: '900719925474099390', name: '手表' }
  const parent = { id: child.parentId, name: '手作', children: [child] }
  const calls = []
  const editor = useEditor({}, {
    ...library,
    categories: async () => [...categories, parent, child],
    page: async page => {
      calls.push(page)
      if (page === 1) return { items: [rows[5]], total: null, usedCategoryIds: [custom, '403'] }
      if (calls.length === 2) throw Error('后页加载失败')
      const items = page === 2 ? [{ ...rows[8], categoryId: custom }, { id: '123', name: '未分类' }] : []
      return { items, total: null, usedCategoryIds: null }
    },
  })
  await editor.start({})
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(editor.stockError)
  assert.deepEqual(editor.tabs.map(tab => tab.label), ['全部', '配饰 / 手表', '手作 / 手表'])
  editor.chooseCategory(custom)
  assert.equal(editor.choices.length, 0)
  await editor.loadStock()
  assert.deepEqual(calls, [1, 2, 2, 3])
  assert.equal(editor.stockError, '')
  assert.deepEqual(editor.choices.map(item => item.id), [rows[8].id])
  editor.chooseCategory('')
  assert.equal(editor.choices.length, 3)
  editor.searchFor('手作')
  assert.deepEqual(editor.choices.map(item => item.id), [rows[8].id])
  editor.reset()
  assert.deepEqual(editor.tabs, [{ id: '', label: '全部' }])
})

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

test('自由平铺按件数和选入顺序构图，旋转后保留间距，分类变化不影响位置', () => {
  for (let n = 1; n <= 150; n++) {
    const pieces = Array.from({ length: n }, (_, i) => ({
      item: { id: String(i + 1), categoryId: i % 2 ? '3' : null },
      flatLayout: {},
    }))
    arrange(pieces, 'flatLayout', () => assert.fail('自由平铺不应读取分类'))
    const layouts = pieces.map(p => p.flatLayout)
    if (n === 2) assert.deepEqual(layouts.map(p => [p.x, p.y, p.w, p.r]), [[26, 40, 43, -4], [74, 60, 43, 4]])
    if (n >= 3) {
      assert.ok(new Set(layouts.map(p => p.w)).size > 1)
      assert.ok(layouts.some(p => p.r > 0) && layouts.some(p => p.r < 0))
    }
    const boxes = layouts.map(p => {
      check(p)
      const angle = Math.abs(p.r * Math.PI / 180)
      return { ...p, half: p.w * (Math.cos(angle) + Math.sin(angle)) / 2 }
    })
    for (let i = 0; i < n; i++) {
      const a = boxes[i]
      for (let j = i + 1; j < n; j++) {
        const b = boxes[j]
        assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > a.half + b.half,
          n + ' 件时第 ' + (i + 1) + ' 张与第 ' + (j + 1) + ' 张应留有间距')
      }
    }
  }
})

test('自由平铺恢复与撤销保留取景、穿着排列和手调位置', async () => {
  const editor = useEditor({}, library)
  await editor.start({})
  editor.changeMode('FLAT')
  for (const item of [rows[2], rows[0], rows[1]]) editor.choose(item)
  assert.equal(editor.canRestore, false)
  editor.select(rows[0].id)
  editor.setFrame(crop(1.4, 0.1, 0))
  editor.adjust('rotate')
  const adjusted = { ...editor.pickedLayout }
  editor.choose(rows[3])
  assert.deepEqual(editor.pieces[1].flatLayout, adjusted)
  const before = payload(editor.look)
  assert.ok(editor.canRestore)
  editor.restore()
  assert.equal(editor.canRestore, false)
  assert.deepEqual(editor.pieces[1].flatLayout.frame, adjusted.frame)
  assert.deepEqual(editor.pieces.map(p => p.wearLayout), before.items.map(p => p.wearLayout))
  editor.travel(false)
  assert.deepEqual(payload(editor.look), before)
})

test('手调按模式保留，叠戴、替换与撤销使用同一份选品，取景不转移', async () => {
  const editor = useEditor({}, library)
  await editor.start({})
  editor.changeMode('WEAR')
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

test('双指跨角度边界旋转并缩放，松一指继续拖动，整次只撤销一步', async () => {
  const editor = useEditor({}, library)
  await editor.start({ itemId: rows[0].id })
  editor.changeMode('WEAR')
  const g = useGestures(editor)
  const pair = (angle, radius = 20) => {
    const a = angle * Math.PI / 180
    return [-radius, radius].map(d => ({ x: hand.x + d * Math.cos(a), y: hand.y + d * Math.sin(a) }))
  }
  const before = payload(editor.look)
  g.begin(rows[0].id, [hand], rect)
  g.begin('', pair(179), rect)
  g.move(pair(-179))
  assert.equal(g.state.moving, '')
  g.move(pair(-151, 24))
  const layout = () => editor.pieces[0].wearLayout
  assert.ok(Math.abs(layout().r - 30) < 1e-6)
  assert.ok(Math.abs(layout().w - before.items[0].wearLayout.w * 1.2) < 1e-6)
  check(layout())
  const [first, second] = pair(-151, 24)
  g.end(first, [second])
  g.move([{ x: second.x + 20, y: second.y }])
  assert.ok(Math.abs(layout().x - 60) < 1e-6)
  assert.ok(Math.abs(layout().r - 30) < 1e-6)
  g.end(outside)
  check(layout())
  assert.deepEqual(editor.pieces[0].flatLayout, before.items[0].flatLayout)
  editor.travel(false)
  assert.deepEqual(payload(editor.look), before)
  g.begin(rows[0].id, pair(0), rect)
  g.move(pair(-90))
  assert.equal(layout().r, -90)
  g.cancel()
  assert.deepEqual(payload(editor.look), before)
})

test('越过任意一边后放开才移除，双指、返回和中断不删除，拖入同类替换', async () => {
  const editor = useEditor({}, library)
  await editor.start({ itemId: rows[0].id })
  editor.changeMode('WEAR')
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
  editor.look.scene = []
  await assert.rejects(editor.save(), /版本冲突/)
  assert.deepEqual(changes[0], { version: 1, scene: [] })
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
  editor.look.scene = ['通勤', '其他']
  await assert.rejects(editor.save(), /具体场景/)
})

test('保存弹窗取消不改原数据，无变化关闭不提交，取消最后一项清空场景', async () => {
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
  assert.deepEqual(current.form.scene, ['聚会'])
  assert.deepEqual(current.extras.value, ['聚会'])
  assert.equal(await editor.save(current.form), false)
  assert.equal(writes.length, 0)
  current.chooseScene('聚会')
  await editor.save(current.form)
  assert.deepEqual(writes, [{ version: 1, scene: [] }])
})

test('预设、已有和多个自定义场景可混选，去重后仍可逐项取消', async () => {
  const editor = useEditor({ detail: async () => outfit() }, library)
  await editor.start({ id: key, scenes: ['聚会', '露营', '通勤'] })
  const details = useDetails(editor)
  details.chooseScene('通勤')
  details.chooseScene('其他')
  assert.deepEqual(details.extras.value, ['聚会', '露营'])
  details.chooseScene('露营')
  details.draft.value = '全部'
  assert.equal(details.addScene(), false)
  for (const value of [' 夜跑 ', '聚会', '周末,约会']) {
    details.draft.value = value
    assert.equal(details.addScene(), true)
    assert.equal(details.draft.value, '')
  }
  details.chooseScene('其他')
  details.chooseScene('露营')
  assert.deepEqual(details.form.scene, ['聚会', '通勤', '夜跑', '周末,约会'])
  assert.deepEqual(editor.look.scene, ['聚会'])
})

test('已加载全部搭配时局部更新多场景，保留其他搭配共用的选项', async () => {
  let reads = 0
  const shelf = useCollection({
    page: async () => {
      reads++
      return { items: [outfit()], total: 1, scenes: ['聚会'] }
    },
    remove: async () => {},
  })
  await shelf.load()
  shelf.saved({ ...outfit('222'), scene: ['旅行', '聚会'] })
  assert.deepEqual(shelf.scenes, ['旅行', '聚会'])
  shelf.saved({ ...outfit('222'), scene: ['通勤', '聚会'] })
  assert.deepEqual(shelf.scenes, ['通勤', '聚会'])
  await shelf.remove(shelf.rows[0])
  assert.deepEqual(shelf.scenes, ['聚会'])
  assert.equal(reads, 1)
})

test('调整搭配只更新当前列表，保留翻页进度和选品，编辑后按服务端标记保留位置', async () => {
  const items = [
    { ...outfit(), name: null, scene: ['通勤'] },
    { ...outfit('222'), name: '散步', scene: ['周末'] },
    { ...outfit('333'), name: '春游', scene: ['出游'] },
  ]
  let reads = 0
  const shelf = useCollection({
    page: async ({ scene, page }) => {
      reads++
      const visible = scene ? items.filter(item => item.scene.includes(scene[0])) : items
      return { items: visible.slice(page - 1, page), total: visible.length, scenes: page === 1 ? ['通勤', '周末', '出游'] : null }
    },
  }, 1)
  shelf.filters.scene = ['通勤']
  await shelf.load()
  shelf.filters.scene = undefined
  await shelf.load()
  await shelf.load(2)
  assert.equal(shelf.sceneRows('通勤')[0].id, key)
  const [first, second] = shelf.rows
  assert.equal(outfitOrderRow(first).name, rows[0].name)
  assert.equal(first.name, '')
  shelf.ordered([second, first])
  assert.equal(shelf.sceneRows('通勤'), undefined)
  assert.equal(shelf.page, 2)
  assert.equal(shelf.hasMore, true)
  assert.deepEqual(shelf.scenes, ['通勤', '周末', '出游'])
  assert.deepEqual(shelf.rows[1].pieces, first.pieces)
  await shelf.load(3)
  shelf.saved({ ...items[0], name: '上班', hasCustomOrder: true, version: 2 })
  assert.deepEqual(shelf.rows.map(row => row.name), ['散步', '上班', '春游'])
  assert.deepEqual(shelf.scenes, ['通勤', '周末', '出游'])
  shelf.saved({ ...items[2], name: '露营', version: 2 })
  assert.deepEqual(shelf.rows.map(row => row.name), ['露营', '散步', '上班'])
  assert.equal(shelf.total, 3)
  assert.equal(reads, 4)
})

test('组合筛选只剔除失效选项，删除最后一个匹配项恢复全部', async () => {
  const calls = []
  let items = [outfit()]
  const shelf = useCollection({
    page: async ({scene}) => {
      calls.push(scene)
      return { items, total: items.length, scenes: items.length ? ['聚会'] : ['旅行'] }
    },
    remove: async () => { items = [] },
  })
  shelf.filters.scene = ['聚会', '夜跑']
  await shelf.load()
  assert.deepEqual(shelf.filters.scene, ['聚会'])
  await shelf.remove(shelf.rows[0])
  assert.deepEqual(calls, [['聚会', '夜跑'], ['聚会'], undefined])
  assert.deepEqual(shelf.scenes, ['旅行'])
  assert.equal(shelf.filters.scene, undefined)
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
  shelf.filters.scene = ['聚会']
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

test('未命名搭配可保存和复制，具名搭配复制保留副本后缀', () => {
  const row = outfit()
  assert.equal(row.name, null)
  const copy = readLook(row, true)
  assert.equal(copy.name, '')
  copy.name = '   '
  assert.equal(payload(copy).name, null)
  assert.equal(readLook({ ...row, name: '通勤' }, true).name, '通勤 副本')
  assert.throws(() => readLook({ ...row, items: [{ ...row.items[0], item: null }] }), /搭配明细异常/)
})

function collectionFixture() {
  const requests = []
  const shelf = useCollection({
    page: params => {
      const request = { ...deferred(), params }
      requests.push(request)
      return request.promise
    },
  }, 1)
  const page = (scene, total = 1) => ({
    items: scene ? [{ ...outfit(), scene: [scene], name: scene }] : [],
    scenes: ['A', 'B', 'C'],
    total,
  })
  function checkRows(names, number, total) {
    assert.deepEqual(shelf.rows.map(row => row.name), names)
    assert.equal(shelf.page, number)
    assert.equal(shelf.loaded, number > 0)
    assert.equal(shelf.total, total)
    assert.equal(shelf.hasMore, number > 0 && number < total)
  }
  return { shelf, requests, page, checkRows }
}

test('A 切换到 B+C 失败不沿用旧页，重试成功后忽略旧追加和旧单选失败', async () => {
  const { shelf, requests, page, checkRows } = collectionFixture()
  shelf.filter({ scene: ['A'] })
  requests[0].resolve(page('A', 3))
  await requests[0].promise
  checkRows(['A'], 1, 3)
  shelf.more()
  shelf.filter({ scene: ['B'] })
  checkRows([], 0, 0)
  shelf.toggleScene('C')
  assert.equal(shelf.pending, true)
  assert.equal(shelf.appending, false)
  checkRows([], 0, 0)
  requests[3].reject(Error('组合加载失败'))
  await assert.rejects(requests[3].promise)
  checkRows([], 0, 0)
  assert.equal(shelf.failure, '组合加载失败')
  assert.equal(shelf.pending, false)
  assert.equal(shelf.appendFailure, false)
  shelf.more()
  shelf.retry()
  shelf.retry()
  assert.equal(requests.length, 5)
  assert.deepEqual(requests[4].params, { page: 1, pageSize: 1, scene: ['B', 'C'] })
  assert.equal(shelf.failure, '')
  requests[1].resolve(page('A', 3))
  await requests[1].promise
  checkRows([], 0, 0)
  assert.equal(shelf.pending, true)
  requests[4].resolve(page('B', 2))
  await requests[4].promise
  requests[2].reject(Error('单选失败'))
  await assert.rejects(requests[2].promise)
  checkRows(['B'], 1, 2)
  assert.equal(shelf.failure, '')
  assert.equal(shelf.sceneRows('B'), undefined)
  shelf.filter({ scene: ['A'] })
  checkRows(['A'], 1, 3)
  requests[5].reject(Error('更新失败'))
  await assert.rejects(requests[5].promise)
  checkRows(['A'], 1, 3)
  assert.equal(shelf.failure, '更新失败')
})

test('同条件刷新与追加失败保留结果，追加只重试原页，末页停止', async () => {
  const { shelf, requests, page, checkRows } = collectionFixture()
  shelf.filter({ scene: ['C', 'B'], season: ['春', '夏'] })
  requests[0].resolve(page('B', 2))
  await requests[0].promise
  shelf.filter({ scene: ['B', 'C'], season: ['夏', '春'] })
  checkRows(['B'], 1, 2)
  requests[1].reject(Error('刷新失败'))
  await assert.rejects(requests[1].promise)
  checkRows(['B'], 1, 2)
  shelf.retry()
  requests[2].resolve(page('B', 2))
  await requests[2].promise
  shelf.more()
  shelf.more()
  assert.equal(shelf.appending, true)
  requests[3].reject(Error('追加失败'))
  await assert.rejects(requests[3].promise)
  checkRows(['B'], 1, 2)
  assert.equal(shelf.appendFailure, true)
  shelf.more()
  shelf.retry()
  requests[4].resolve({ items: [{ ...outfit('900719925474099399'), name: 'C', scene: ['C'] }], total: 2, scenes: null })
  await requests[4].promise
  checkRows(['B', 'C'], 2, 2)
  shelf.more()
  const refresh = shelf.refresh()
  requests[5].resolve(page('B', 2))
  await requests[5].promise
  requests[6].reject(Error('恢复第二页失败'))
  await refresh
  checkRows(['B', 'C'], 2, 2)
  assert.equal(shelf.appendFailure, false)
  assert.equal(shelf.failure, '恢复第二页失败')
  assert.deepEqual(requests.map(r => r.params.page), [1, 1, 1, 2, 2, 1, 2])
})

test('空结果也属于完整条件，搜索防抖、排序、关联衣物和清理均隔离旧请求', async () => {
  const { shelf, requests, page, checkRows } = collectionFixture()
  shelf.filter({ scene: ['A'] })
  requests[0].resolve(page(null, 0))
  await requests[0].promise
  checkRows([], 1, 0)
  shelf.filter({ keyword: '新条件' }, true)
  checkRows([], 0, 0)
  shelf.filter({ keyword: '', sort: 'RATING_DESC' })
  checkRows([], 0, 0)
  shelf.filter({ sort: undefined, season: ['夏'] })
  checkRows([], 0, 0)
  shelf.filter({ season: [], itemId: key })
  checkRows([], 0, 0)
  shelf.filter({ itemId: undefined })
  checkRows([], 1, 0)
  shelf.clear()
  for (const request of requests.slice(1)) request.resolve(page('A'))
  await Promise.all(requests.map(request => request.promise))
  checkRows([], 0, 0)
  assert.deepEqual(shelf.scenes, [])
  assert.equal(shelf.pending, false)
})

test('编辑移出组合后立即剔除，切换再失败也不恢复旧记录，重试仍用当前筛选', async () => {
  const { shelf, requests, page, checkRows } = collectionFixture()
  const scene = ['A', 'B']
  shelf.filter({ scene })
  requests[0].resolve(page('A'))
  await requests[0].promise
  shelf.saved({ ...page('C').items[0], version: 2 })
  checkRows([], 1, 0)
  requests[1].reject(Error('保存后刷新失败'))
  await assert.rejects(requests[1].promise)
  checkRows([], 1, 0)
  assert.equal(shelf.failure, '保存后刷新失败')
  shelf.filter({ scene: ['B'] })
  requests[2].resolve(page(null, 0))
  await requests[2].promise
  shelf.filter({ scene })
  requests[3].reject(Error('切回失败'))
  await assert.rejects(requests[3].promise)
  checkRows([], 1, 0)
  shelf.retry()
  assert.deepEqual(requests[4].params, { page: 1, pageSize: 1, scene })
  requests[4].resolve(page('B'))
  await requests[4].promise
  checkRows(['B'], 1, 1)
  assert.equal(shelf.failure, '')
})

test('保存后场景、季节各自任一匹配，同时满足关联衣物和关键词才保留，其他行不受影响', async () => {
  const item = { ...rows[0], name: '外套', brand: 'ABC', color: '深灰', categoryId: '403', categoryName: '手表' }
  const saved = {
    ...outfit(), version: 2, name: '春游', scene: ['旅行', '夜跑'], season: ['秋', '冬'],
    items: [{ ...outfit().items[0], item }],
  }
  const filters = { scene: ['通勤', '旅行'], season: ['春', '秋'], itemId: item.id, sort: 'RATING_DESC' }
  for (const [keyword, change, keep] of [
    ['春游', {}, true], ['跑', {}, true], ['外套', {}, true], ['  abC ', {}, true],
    ['灰', {}, true], ['手表', {}, true], ['配饰', {}, true],
    ['旧名', { remark: '旧名' }, false], ['通勤', {}, false],
    ['配饰', { items: [{ ...saved.items[0], item: { ...item, categoryId: '5', categoryName: '外套' } }] }, false],
    ['ABC', { season: ['夏'] }, false], ['灰', { scene: null }, false],
    ['春游', { items: [{ ...saved.items[0], item: rows[1] }] }, false],
  ]) {
    const old = { ...saved, version: 1, name: '旧名春游', scene: ['通勤', '旅行', '夜跑'] }
    const other = { ...old, id: '900719925474099399', name: keyword.trim() }
    const refresh = deferred()
    let reads = 0
    const shelf = useCollection({
      page: () => ++reads === 1
        ? Promise.resolve({ items: [old, other], total: 2, scenes: old.scene })
        : refresh.promise,
    })
    Object.assign(shelf.filters, filters, { keyword })
    await shelf.load()
    shelf.saved({ ...saved, ...change }, { categories })
    refresh.reject(Error('更新失败'))
    await assert.rejects(refresh.promise)
    assert.equal(shelf.failure, '更新失败')
    assert.equal(shelf.total, keep ? 2 : 1, keyword)
    assert.deepEqual(shelf.rows.map(row => [row.id, row.version]),
      keep ? [[key, 2], [other.id, 1]] : [[other.id, 1]], keyword)
  }
})

test('编辑移出与删除均从第一页补齐，恢复第二页失败不丢有效行，不跳过前移的记录', async () => {
  for (const action of ['编辑', '删除']) {
    const records = ['1', '2', '3', '4', '5'].map(id => ({ ...outfit(id), name: id }))
    const calls = []
    let fail = false
    const shelf = useCollection({
      page: async ({ page, pageSize }) => {
        calls.push(page)
        if (fail && page === 2) throw Error('第二页失败')
        return {
          items: records.slice((page - 1) * pageSize, page * pageSize),
          total: records.length, scenes: page === 1 ? ['聚会'] : null,
        }
      },
      remove: async () => {},
    }, 2)
    shelf.filters.scene = ['聚会']
    await shelf.load()
    await shelf.load(2)
    const first = shelf.rows[0]
    const removed = records.shift()
    fail = true
    if (action === '删除') await shelf.remove(first)
    else shelf.saved({ ...removed, version: 2, scene: ['夜跑'] })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(shelf.failure, '第二页失败')
    assert.equal(shelf.total, 4)
    assert.equal(shelf.page, 2)
    assert.deepEqual(shelf.rows.map(row => row.id), ['2', '3', '4'])
    shelf.more()
    fail = false
    shelf.retry()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(shelf.rows.map(row => row.id), ['2', '3', '4', '5'])
    assert.equal(shelf.failure, '')
    assert.equal(shelf.hasMore, false)
    assert.deepEqual(calls, [1, 2, 1, 2, 1, 2])
  }
})

test('编辑移出唯一已加载项后有后页待补，失败时不显示假空态，旧追加不能填入缺口', async () => {
  const { shelf, requests, page, checkRows } = collectionFixture()
  shelf.filter({ scene: ['A'] })
  requests[0].resolve(page('A', 2))
  await requests[0].promise
  shelf.more()
  shelf.saved({ ...page('C').items[0], version: 2 })
  requests[2].reject(Error('补页失败'))
  await assert.rejects(requests[2].promise)
  requests[1].resolve(page('A', 2))
  await requests[1].promise
  assert.equal(shelf.total, 1)
  assert.deepEqual(shelf.rows, [])
  assert.equal(shelf.loaded, false)
  assert.equal(shelf.failure, '补页失败')
  assert.equal(shelf.appendFailure, false)
  shelf.retry()
  assert.equal(requests[3].params.page, 1)
  requests[3].resolve({ ...page('A'), items: [{ ...outfit('900719925474099399'), scene: ['A'], name: '前移' }] })
  await requests[3].promise
  checkRows(['前移'], 1, 1)
})
