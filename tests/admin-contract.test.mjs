import { withFormRequired } from './helpers/form-required-source.mjs';
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { transformWithEsbuild } from 'vite'
const asModule = text => `data:text/javascript;base64,${Buffer.from(withFormRequired(text)).toString('base64')}`
const source = await readFile(new URL('../src/services/admin/contract.ts',import.meta.url),'utf8')
const specsSource = await readFile(new URL('../src/pages/admin/services/specs.ts',import.meta.url),'utf8')
const { stringId, queryPath, readPage, categoryPayload, flattenMenus, protectedMenu, validateConfig, orderCategories } = await import(asModule(source))
const { adminPayload } = await import(asModule(specsSource))
const responseSource = await readFile(new URL('../src/services/contract.ts', import.meta.url), 'utf8')
const id = '9223372036854775807'
test('管理员所有分页和路径保留长ID，数字ID拒绝；条件平铺编码',() => {
 assert.equal(stringId(id),id); assert.throws(()=>stringId(123),/ID/)
 assert.deepEqual(readPage({items:[{id:id}],total:1},'id'),{items:[{id:id}],total:1})
 assert.throws(()=>readPage({items:[{id:123}],total:1}),/ID/)
 assert.equal(queryPath('/query',{keyword:'a&b',page:1,empty:''}),'/query?keyword=a%26b&page=1')
})
test('管理分页读取数字总数，零和末页有效且长ID保持原样', () => {
 const page = {items:[{id}],total:21}
 assert.deepEqual(readPage(page), page)
 assert.equal(page.total, 21)
 assert.deepEqual(readPage({items:[],total:0}), {items:[],total:0})
 assert.deepEqual(readPage({items:[{id:id}],total:1}, 'id'), {items:[{id:id}],total:1})
 assert.equal(readPage({items:[],total:2147483648}).total, 2147483648)
 for (const total of [null, undefined, -1, 1.5, NaN, Infinity, 9007199254740992]) {
  assert.throws(() => readPage({items:[],total}), /列表数据异常/)
 }
})
test('管理分页拒绝字符串总数', () => {
 for (const total of ['21', '0', '1']) assert.throws(() => readPage({items:[],total}), /列表数据异常/)
})
test('公共分类覆盖使用模板ID且未改父级不发送，未知和用户字段不泄露',() => {
 const original={id:'3',templateId:id,parentId:null,preset:false}
 const form={...original,parentId:null,name:' 分类 ',color:'#123456',icon:'lucide:book',isTrackTime:1,clientOnly:true}
 const result=categoryPayload(form,original)
 assert.equal(result.id,id); assert.equal(result.templateId,id); assert.equal(result.name,'分类'); assert.equal(result.icon,'lucide:book')
 assert.equal('parentId' in result,false); assert.equal('userId' in result,false); assert.equal('clientOnly' in result,false)
 assert.throws(()=>categoryPayload({...form,color:'red'},original),/颜色/)
})
test('时迹分类按序号展示，父在子前，只有管理员提交排序',() => {
 const rows=[{id:'1',parentId:null,sortOrder:0,preset:true},{id:'2',parentId:null,sortOrder:10,preset:false},{id:'3',parentId:'1',sortOrder:0,preset:false}]
 const form = { name: '阅读', color: '#123456', sortOrder: 20, description: '模拟说明' }
 assert.equal('sortOrder' in categoryPayload(form, null), false)
 assert.equal('description' in categoryPayload(form, null), false)
 assert.equal(categoryPayload(form, null, true).description, '模拟说明')
 assert.equal(categoryPayload(form, null, true).sortOrder, 20)
 assert.deepEqual(orderCategories([...rows].reverse()).map(row=>row.id),['1','3','2'])
})
test('菜单保留额外meta，核心管理强制启用且不许改路径',() => {
 const original={id,path:'/system/menu'}
 const result=adminPayload('menus',{title:'菜单',name:'Menu',path:'/system/menu',parentId:'',visibleClients:'0',metaText:'{"keepAlive":true}'},original)
 assert.deepEqual(result.meta,{keepAlive:true,title:'菜单',icon:undefined}); assert.equal(result.visibleClients,3); assert.equal(result.id,id)
 assert.throws(()=>adminPayload('menus',{title:'菜单',name:'Menu',path:'/other',parentId:'',visibleClients:'1',metaText:'{}'},original),/不可修改/)
 assert.equal(protectedMenu(original),true)
 assert.deepEqual(flattenMenus([{id:'1',children:[{id:'2'}]}]).map(row=>row.depth),[0,1])
})
test('基础字典禁止改用户私有值，配置严格JSON与数字',() => {
 assert.throws(()=>adminPayload('user-dict',{dictType:'exercise',dictLabel:'跑步',isEnabled:1},{id,userId:'99'}),/基础值/)
 assert.equal(validateConfig({configType:'JSON'},'["'+id+'"]'),'["'+id+'"]')
 assert.throws(()=>validateConfig({configType:'JSON'},'broken'))
 assert.throws(()=>validateConfig({configType:'NUMBER'},''),/数字/)
})

test('管理员CRUD与个人/公共分类接口分离，不将长ID转number',async()=>{
 const calls=[]
 globalThis.__adminMock=(...args)=>{calls.push(args); return Promise.resolve(true)}
 const serviceSource=await readFile(new URL('../src/pages/admin/services/index.ts',import.meta.url),'utf8')
 const service=await import(asModule(serviceSource.replace("from '../../../services/contract.ts'", "from '"+asModule(responseSource)+"'").replace("import { request } from '../../../services/api.ts'","const request = globalThis.__adminMock").replace("from './specs.ts'","from '"+asModule(specsSource)+"'").replace("from '../../../services/admin/contract.ts'","from '"+asModule(source)+"'")))
 await service.saveAdmin('users',{username:'demo',nickname:'演示',role:'user'},{id})
 assert.equal(calls.at(-1)[0],'/user-center'); assert.equal(calls.at(-1)[1],'PUT'); assert.equal(calls.at(-1)[2].id,id)
 const user = {id, username:'demo', nickname:'演示', role:'admin', email:'user@example.test'}
 await service.saveAdmin('users', { ...user, nickname:'新昵称' }, user)
 assert.deepEqual(calls.at(-1), ['/user-center', 'PUT', { id, nickname:'新昵称' }])
 const previous = calls.length
 await service.saveAdmin('users', { ...user }, user)
 assert.equal(calls.length, previous)
 await service.deleteAdmin('dict-types',{id:id})
 assert.deepEqual(calls.at(-1),['/sysDictType/'+id,'DELETE'])
 const attachmentId = 'b3863ef5-d24e-4120-964e-9cc49f01c879'
 await service.replyFeedback({ id }, ' 图片已收到 ', [attachmentId])
 assert.deepEqual(calls.at(-1), ['/feedback/admin/'+id+'/reply', 'POST', {content:'图片已收到',fileIds:[attachmentId]}])
 assert.throws(() => service.replyFeedback({ id }, '错误附件', [id]), /附件 ID/)
 await service.batchCloseFeedback([id])
 assert.deepEqual(calls.at(-1),['/feedback/admin/batch','POST',{idList:[id],action:'CLOSE'}])
 const categoriesSource=await readFile(new URL('../src/pages/categories/services/categories.ts',import.meta.url),'utf8')
 const categoriesFixture = categoriesSource.replace("import { request } from '../../../services/api.ts'","const request = globalThis.__adminMock").replace("from '../../../services/admin/contract.ts'","from '"+asModule(source)+"'")
 const { code } = await transformWithEsbuild(categoriesFixture, 'categories.ts')
 const categories = await import(asModule(code))
 await categories.changeCategory({id,templateId:'9',userId:'4'},{isEnabled:0},false)
 assert.deepEqual(calls.at(-1),['/timeTrackerCategory','PUT',{id:'9',templateId:'9',isEnabled:0}])
 await categories.deleteCategory({id},true)
 assert.deepEqual(calls.at(-1),['/timeTrackerCategory/admin/'+id,'DELETE'])
 const move = { id, targetId: '9223372036854775806', after: false }
 await categories.movePublicCategory(move)
 assert.deepEqual(calls.at(-1), ['/timeTrackerCategory/admin/order', 'PUT', move])
 await categories.saveCategory({ name: '编辑分类', color: '#427bea', sortOrder: 10 }, { id, sortOrder: 10 }, true)
 assert.equal('sortOrder' in calls.at(-1)[2], false)
 const originalCategory = { id, name: '分类', color: '#427bea', description: '说明', isTrackTime: 1, sortOrder: 10, parentId: '9', inheritParent: true, preset: true }
 await categories.saveCategory({ ...originalCategory, description: '', isTrackTime: 0, sortOrder: 0, parentId: '', inheritParent: false }, originalCategory)
 assert.deepEqual(calls.at(-1)[2], { id, templateId: id, isTrackTime: 0, parentId: null, inheritParent: false })
 const publicCategory = { id, name: '公共分类', color: '#427bea', description: '说明', parentId: null }
 await categories.saveCategory({ name: publicCategory.name, color: publicCategory.color, description: '' }, publicCategory, true)
 assert.deepEqual(calls.at(-1), ['/timeTrackerCategory/admin/' + id, 'PUT', { description: null }])
 delete globalThis.__adminMock
})

test('菜单可保存主页负数排序，字典仍禁止负数', () => {
 const form={title:'主页',name:'Home',path:'/',parentId:'',visibleClients:'1',sortOrder:'-1',metaText:'{}'}
 assert.equal(adminPayload('menus',form).sortOrder,-1)
 assert.throws(()=>adminPayload('dict-data',{dictTypeId:'1',dictValue:'v',dictLabel:'名称',sortOrder:'-1'}),/非负/)
})


test('菜单图标颜色作为独立字段保存、清空并校验，不写入meta', () => {
 const form = {title:'菜单',name:'Menu',path:'/sample',parentId:'',visibleClients:'1',metaText:'{"keepAlive":true}',iconColor:' #427bea '}
 const saved = adminPayload('menus', form)
 assert.equal(saved.iconColor, '#427bea')
 assert.equal(saved.meta.iconColor, undefined)
 const cleared = adminPayload('menus', {...form,iconColor:'',roles:'',component:'',redirect:'',sortOrder:'0'})
 for (const key of ['iconColor','parentId','roles','component','redirect']) assert.equal(cleared[key], null)
 assert.equal(cleared.sortOrder, 0)
 assert.throws(() => adminPayload('menus', {...form,iconColor:'red'}), /六位颜色/)
})

test('菜单展示端通过统一接口切换当前位，不提交旧字段或改写本地状态', async () => {
 const calls=[]
 globalThis.__menuStatusMock=(...args)=>{calls.push(args); return Promise.resolve(true)}
 const serviceSource=await readFile(new URL('../src/pages/admin/services/index.ts',import.meta.url),'utf8')
 const service=await import(asModule(serviceSource.replace("from '../../../services/contract.ts'", "from '"+asModule(responseSource)+"'").replace("import { request } from '../../../services/api.ts'","const request = globalThis.__menuStatusMock").replace("from './specs.ts'","from '"+asModule(specsSource)+"'").replace("from '../../../services/admin/contract.ts'","from '"+asModule(source)+"'")))
 const row={id,path:'/sample',visibleClients:1}
 await service.setMenuVisibleClients(row,2)
 assert.deepEqual(calls.at(-1), ['/menu/admin/'+id+'/visible-clients','PUT',{visibleClients:3}])
 await service.setMenuVisibleClients(row,1)
 assert.deepEqual(calls.at(-1), ['/menu/admin/'+id+'/visible-clients','PUT',{visibleClients:0}])
 assert.deepEqual(row,{id,path:'/sample',visibleClients:1})
 delete globalThis.__menuStatusMock
})

test('菜单展示端位掩码保存零值与组合值，拒绝未知位和非整数', () => {
 const form = {title:'菜单',name:'Menu',path:'/sample',parentId:'',metaText:'{}'}
 for (const visibleClients of [0,1,2,3]) {
  const payload = adminPayload('menus', {...form, visibleClients})
  assert.equal(payload.visibleClients, visibleClients)
  assert.equal("webIsEnabled" in payload, false)
  assert.equal("mobileIsEnabled" in payload, false)
 }
 for (const visibleClients of [-1,4,5,1.5,4294967296]) assert.throws(() => adminPayload('menus', {...form, visibleClients}), /展示端/)
})

test('字典编辑省略未变字段，清空文本显式提交 null 且保留数字 0', () => {
  const row = { id, preset: true, dictType: 'exercise_type', dictLabel: '跑步', isEnabled: 1, sortOrder: 8, icon: 'run' }
  assert.deepEqual(adminPayload('user-dict', { ...row, icon: '', isEnabled: 0, sortOrder: 0 }, row),
    { id, icon: null, isEnabled: 0, sortOrder: 0 })
  const type = { id, dictName: '设备', dictType: 'device_type', remark: '旧备注' }
  assert.deepEqual(adminPayload('dict-types', { ...type, remark: '' }, type), { id, remark: null })
})

test('管理员修改用户时省略未变更的邮箱，清除邮箱发送 null', () => {
  const original = { id, username: 'fixture', role: 'user', nickname: '用户', email: 'user@example.test' }
  assert.equal('email' in adminPayload('users', original, original), false)
  assert.equal(adminPayload('users', { ...original, email: '' }, original).email, null)
  assert.equal(adminPayload('users', { ...original, email: 'other@example.test' }, original).email, 'other@example.test')
  assert.deepEqual(adminPayload('users', { ...original, email: '', role: 'admin' }, original), { id, role: 'admin', email: null })
  assert.deepEqual(adminPayload('users', { ...original, username: 'changed' }, original), { id, username: 'changed' })
  assert.deepEqual(adminPayload('users', { ...original, nickname: '用户  ' }, original), { id })
})
