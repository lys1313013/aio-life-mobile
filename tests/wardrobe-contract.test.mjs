import { build } from 'esbuild'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/pages/goods/services/wardrobe/contract.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { id, itemPayload, categoryPayload, flattenCategories, wardrobeQuery, readWardrobePage, readItems, wardrobeStatusLabel } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const form={status:"4",isPinned:1,rating:4,name:' 冬衣 ',categoryId:'9223372036854775807',color:'白',brand:'A',season:['冬'],purchaseDate:'2026-01-01',purchasePrice:'99.50',fileId:'b3863ef5-d24e-4120-964e-9cc49f01c879',size:'M',remark:'保留备注'}
test('衣物提交长ID与完整字段，季节数组、购入价数字，负价拒绝',()=>{assert.deepEqual(itemPayload(form),{...form,name:'冬衣',purchasePrice:99.5});assert.throws(()=>itemPayload({...form,purchasePrice:'-1'}));assert.throws(()=>itemPayload({...form,season:['未知']}));assert.throws(()=>id(123))})
test('衣物附件只接受 UUIDv4，清空时发送 null', () => {
  assert.throws(() => itemPayload({ ...form, fileId: '9223372036854775806' }), /附件 ID 无效/)
  assert.equal(itemPayload({ ...form, fileId: '' }).fileId, null)
})
test('衣物编辑保留零值，空选项显式清除', () => {
  const cleared = itemPayload({ ...form, categoryId: '', color: '', remark: '', season: [], purchaseDate: '', purchasePrice: null, isPinned: 0, rating: 0 })
  assert.deepEqual(cleared.season, [])
  for (const key of ['categoryId', 'color', 'remark', 'purchaseDate', 'purchasePrice']) assert.equal(cleared[key], null)
  assert.equal(cleared.isPinned, 0)
  assert.equal(cleared.rating, 0)
  assert.equal(itemPayload({ ...form, purchasePrice: 0 }).purchasePrice, 0)
})
test('衣橱分类新增和更换父级追加到同级末尾，普通编辑不提交序号', () => {
  const form = { name: ' 分类 ', parentId: '1', icon: 'icon' }
  const siblings = [{ sortOrder: 95 }, { sortOrder: 10 }]
  assert.equal(flattenCategories([{ id: '1', children: [{ id: '2' }] }])[1].depth, 1)
  assert.throws(() => categoryPayload(form, { preset: true }, siblings), /预设/)
  assert.throws(() => categoryPayload(form, { id: '1' }, siblings), /自身/)
  assert.throws(() => categoryPayload({ ...form, name: ' ' }, null, siblings), /名称/)
  const values = { name: '分类', parentId: '1', icon: 'icon' }
  assert.deepEqual(categoryPayload(form, null, []), { ...values, sortOrder: 0 })
  assert.deepEqual(categoryPayload(form, null, siblings), { ...values, sortOrder: 105 })
  assert.deepEqual(categoryPayload(form, { id: '2', parentId: null }, siblings), { ...values, sortOrder: 105 })
  assert.deepEqual(categoryPayload(form, { id: '2', parentId: '1', sortOrder: 7 }, siblings), values)
})
test('分页查询保留分类长 ID、多选季节和排序方向，重置后不指定排序', () => {
  for (const [field, prefix] of [['rating', 'RATING'], ['purchasePrice', 'PRICE']]) {
    for (const direction of ['asc', 'desc']) {
      assert.deepEqual(wardrobeQuery(' 白 ', form.categoryId, ['春', '秋'], { field, direction }), {
        keyword: '白', categoryId: form.categoryId, season: ['春', '秋'], sort: prefix + '_' + direction.toUpperCase(),
      })
    }
  }
  assert.equal(wardrobeQuery('', '', [], null).sort, undefined)
})
test('衣橱保留后端页序和完整统计，零价、未定价与跨季结果不按当前页重算', () => {
  const items = [
    { ...form, id: '3', season: ['秋', '冬'], purchasePrice: 0 },
    { ...form, id: '1', purchasePrice: null },
  ]
  const page = { items, usedCategoryIds: [form.categoryId], total: 43, totalValue: 529.02, seasonCount: { 春: 2, 夏: 0, 秋: 19, 冬: 31 } }
  assert.deepEqual(readWardrobePage(page), { ...page, seasonCount: [2, 0, 19, 31] })
  assert.throws(() => readWardrobePage({ ...page, usedCategoryIds: [123] }))
  assert.throws(() => readWardrobePage({ ...page, usedCategoryIds: null }))
  assert.throws(() => readWardrobePage(page, 2))
  assert.equal(readWardrobePage({ ...page, usedCategoryIds: null }, 2).usedCategoryIds, null)
  assert.throws(() => readWardrobePage({ ...page, total: '43' }))
  assert.throws(() => readWardrobePage({ ...page, seasonCount: { ...page.seasonCount, 夏: '0' } }))
  assert.throws(() => readWardrobePage(items))
  assert.throws(() => readItems([{ ...form, id: '1', season: '秋,冬' }]))
})
test('衣物状态码对应衣橱展示名称', () => {
  assert.deepEqual(['1', '4', '2', '3'].map(wardrobeStatusLabel), ['使用中', '吃灰中', '已破损', '已赠出'])
})
