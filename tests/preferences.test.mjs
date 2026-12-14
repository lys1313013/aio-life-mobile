import { withFormRequired } from './helpers/form-required-source.mjs';
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
const source = await readFile(new URL('../src/pages/profile-settings/services/preferences-contract.ts', import.meta.url), 'utf8')
const { flattenMenuOptions, passwordPayload, notificationPayload } = await import(`data:text/javascript;base64,${Buffer.from(withFormRequired(source)).toString('base64')}`)
test('菜单隐藏继承父级，保存字符串长ID；密码不擅自裁剪',()=>{
 const items=flattenMenuOptions([{id:'root',title:'记录',children:[{id:'9223372036854775807',title:'笔记',children:[]}]}],[],false,['root'])
 assert.deepEqual(items,[{id:'9223372036854775807',title:'记录 / 笔记',hidden:true}])
 assert.throws(()=>flattenMenuOptions([{id:1,title:'无效'}]))
 assert.deepEqual(passwordPayload({oldPassword:' old ',password:' new ',confirm:' new '}),{oldPassword:' old ',newPassword:' new '})
 assert.throws(()=>passwordPayload({oldPassword:'a',password:'a',confirm:'b'}))
})
test('通知保存保留隐藏业务项',()=>{
 assert.deepEqual(notificationPayload([{bizType:'B',visible:false,channels:[{channel:'EMAIL',isEnabled: 1}]}]),{items:[{bizType:'B',channel:'EMAIL',isEnabled: 1}]})
})

test('菜单设置排除顶层首页，同名分组子项仍可隐藏', () => {
  for (const title of ['首页', '主页']) {
    const items = flattenMenuOptions([
      { id: 'home', title },
      { id: 'group', title: '记录', children: [{ id: 'child', title }] },
    ], [], false, ['home', 'group'])
    assert.deepEqual(items, [{ id: 'child', title: `记录 / ${title}`, hidden: true }])
  }
})
