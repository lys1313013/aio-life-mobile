import { withFormRequired } from './helpers/form-required-source.mjs';
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
const source=await readFile(new URL('../src/pages/goods/services/wardrobe/contract.ts',import.meta.url),'utf8')
const contract=await readFile(new URL('../src/services/contract.ts',import.meta.url),'utf8')
const moduleUrl=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
const {id,itemPayload,categoryPayload,flattenCategories,matchesItem,readItems,wardrobeStatusLabel}=await import(moduleUrl(withFormRequired(source)
  .replace("'../../../../services/contract.ts'", JSON.stringify(moduleUrl(contract)))))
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
test('分类树、系统预设保护、自身父级保护与名称校验',()=>{assert.equal(flattenCategories([{id:'1',children:[{id:'2'}]}])[1].depth,1);assert.throws(()=>categoryPayload({name:'a',sortOrder:0},{preset:true}));assert.throws(()=>categoryPayload({name:'a',sortOrder:0,parentId:'2'},{id:'2'}));assert.equal(categoryPayload({name:' 分类 ',sortOrder:'2',parentId:'1',icon:'icon'}).parentId,'1')})
test('名称颜色品牌搜索、分类/季节联合筛选',()=>{assert.equal(matchesItem({...form,season:['秋','冬']},'白',form.categoryId,'冬'),true);assert.equal(matchesItem({...form,season:['冬']},'白',form.categoryId,'夏'),false);assert.throws(()=>readItems([{...form,id:'1',season:'秋,冬'}]))})
test('衣物状态码对应衣橱展示名称', () => {
  assert.deepEqual(['1', '4', '2', '3'].map(wardrobeStatusLabel), ['使用中', '吃灰中', '已破损', '已赠出'])
})
