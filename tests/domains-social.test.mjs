import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
async function loadService(file) {
  const source = await readFile(new URL('../src/pages/' + file, import.meta.url), 'utf8')
  const mocks = "const request=(...args)=>args;const queryPath=(path,params)=>path+'?'+Object.entries(params).filter(([,v])=>v!=null).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');\n"
  const { code } = await transform(mocks + source.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'esm' })
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}
const social = Object.assign({}, ...await Promise.all([
  loadService('messages/services/messages.ts'),
  loadService('relationship/services/relationship.ts'),
  loadService('mcp/services/tools.ts'),
]))
test('关系删除按关系ID定位，更新ID无数字转换',()=>{const id='9223372036854775807';assert.deepEqual(social.deleteRelationship(id),['/relationships/'+id,'DELETE']);assert.equal(social.saveRelationship({id,sourcePersonId:'1',targetPersonId:'2'})[0],'/relationships/'+id);assert.equal(social.savePerson({id,name:'模拟人物'})[0],'/relationships/persons/'+id)})
test('会话已读和删除使用会话接口，消息删除及管理员操作使用各自接口', () => {
  const id = '9223372036854775807'
  assert.deepEqual(social.fetchConversations(1, 30, false, ''), ['/message/conversations?page=1&pageSize=30'])
  assert.deepEqual(social.fetchConversations(2, 30, true, 'a & b'), ['/message/conversations?page=2&pageSize=30&unreadOnly=true&keyword=a%20%26%20b'])
  assert.deepEqual(social.fetchHistory('system', 30, id), ['/message/conversations/system/messages?pageSize=30&beforeId=' + id])
  assert.deepEqual(social.fetchUpdates('system', 30, id), ['/message/conversations/system/messages?pageSize=30&afterId=' + id])
  assert.deepEqual(social.markConversationRead('system', id), ['/message/conversations/system/read?throughId=' + id, 'PUT'])
  assert.deepEqual(social.deleteConversation('9223372036854775807'), ['/message/conversations/9223372036854775807', 'DELETE'])
  assert.deepEqual(social.deleteMessage('99'), ['/message/99', 'DELETE'])
  assert.deepEqual(social.markAllRead(), ['/message/read-all', 'PUT'])
  assert.deepEqual(social.adminDeleteMessage('99'), ['/message/admin/99', 'DELETE'])
})
test('MCP执行参数只在主动调用时发POST，schema数据不被包装错位',()=>{assert.deepEqual(social.callTool('fixture-tool',{date:'2026-10-01'}),['/mcp/tools/call','POST',{name:'fixture-tool',arguments:{date:'2026-10-01'}}])})
