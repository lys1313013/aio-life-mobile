import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { transform } from 'esbuild'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const source = await readFile(new URL('../src/services/api-payload.ts', import.meta.url), 'utf8')
const code = (await transform(source, { loader: 'ts', format: 'esm' })).code
const payloadUrl = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
const { changedFields, minimalRequestPayload, pickQuery } = await import(payloadUrl)

test('局部更新不回写未动字段，清空和零值能穿过请求白名单', () => {
  const before = { name: '设备', purchasePrice: 1, endDate: '2026-01-01', rating: 1 }
  const changes = changedFields(before, { name: '设备', purchasePrice: 0, endDate: null, rating: undefined })
  assert.deepEqual(minimalRequestPayload('/device/1', 'PUT', changes), { purchasePrice: 0, endDate: null })
  assert.deepEqual(changedFields({ items: [{ a: 1, b: 2 }] }, { items: [{ b: 2, a: 1 }] }), {})
  assert.deepEqual(changedFields({ items: [1], enabled: true }, { items: [], enabled: false }), { items: [], enabled: false })
  assert.deepEqual(minimalRequestPayload('/timeRecord/1', 'PUT', { exercises: [null] }), { exercises: [null] })
})

test('时迹更新保留明细字符串ID、零次数及清空描述，新增项无ID且剔除归属审计字段', () => {
  const exercises = [
    { id: '9223372036854775001', exerciseTypeId: '9223372036854775002', exerciseCount: 0, description: null, userId: 'other', timeRecordId: 'other-time', createTime: '2000-01-01' },
    { exerciseTypeId: '77', exerciseCount: 20 },
  ]
  const before = structuredClone(exercises)
  const exerciseVersion = 'version-at-open'
  assert.deepEqual(minimalRequestPayload('/timeRecord/9223372036854775000', 'PUT', { exercises, exerciseVersion }), {
    exerciseVersion,
    exercises: [
      { id: '9223372036854775001', exerciseTypeId: '9223372036854775002', exerciseCount: 0, description: null },
      { exerciseTypeId: '77', exerciseCount: 20 },
    ],
  })
  assert.deepEqual(exercises, before)
})

test('会员平台关联保留长 ID、明确解绑和停用，剔除只读派生字段', () => {
  const id = '9007199254740993'
  for (const providerId of [id, null]) {
    assert.deepEqual(minimalRequestPayload('/membership', 'PUT', {
      id, providerId, providerName: '腾讯视频', providerIconKey: 'tencent_video', providerIconColor: '#049BFF', providerIdProvided: true,
    }), { id, providerId })
  }
  assert.deepEqual(minimalRequestPayload('/membership', 'PUT', { id, providerId: undefined }), { id })
  assert.deepEqual(minimalRequestPayload('/system/membership-providers/' + id, 'PUT', {
    name: '腾讯视频', code: 'tencent_video', category: 'video', iconKey: null, iconColor: null,
    sortOrder: 0, isEnabled: 0, id, createUser: '1',
  }), { name: '腾讯视频', category: 'video', iconKey: null, sortOrder: 0, isEnabled: 0 })
})

test('任务新增、更新、状态、删除保留版本与嵌套步骤字符串 ID', () => {
  const fields = { title: '任务', projectId: null, priority: 0, steps: [{ id: '9007199254740992', title: '步骤', isCompleted: 0 }] }
  const row = { ...fields, id: '9007199254740993', userId: '11', isDeleted: 1, version: 0, projectName: '只读' }
  assert.deepEqual(minimalRequestPayload('/tasks', 'POST', row), fields)
  assert.deepEqual(minimalRequestPayload('/tasks/9007199254740993', 'PUT', row), { ...fields, version: 0 })
  assert.deepEqual(minimalRequestPayload('/tasks/9007199254740993/state', 'PUT', { ...row, status: 0 }), { status: 0, version: 0 })
  assert.deepEqual(minimalRequestPayload('/tasks/projects/9007199254740993/delete', 'POST', row), { version: 0 })
})

test('嵌套事件、空附件及明确 null 保留清空语义', () => {
  assert.deepEqual(minimalRequestPayload('/thought/1', 'PUT', { remark: '备注', events: [], userId: '11' }), { remark: '备注' })
  assert.deepEqual(minimalRequestPayload('/honorRecords', 'PUT', { id: '1', fileIds: [], files: [{ id: '2' }] }), { id: '1', fileIds: [] })
  assert.deepEqual(minimalRequestPayload('/timeTrackerCategory', 'PUT', { id: '1', parentId: null, isDeleted: 1 }), { id: '1', parentId: null })
})

test('GET 精确路径优先，筛选保留 false 和零', () => {
  assert.deepEqual(pickQuery('/relationships/persons/search', { keyword: '人', userId: '11' }), { keyword: '人' })
  assert.deepEqual(pickQuery('/movie/page', { page: 0, inProgressFirst: false, userId: '11' }), { page: 0, inProgressFirst: false })
})

test('移动分页白名单统一保留 page/pageSize，游标及业务筛选不被误删', () => {
  for (const path of ['/tasks/projects', '/tasks', '/read-record/page', '/movie/page', '/message/admin/list', '/github/recent-commits']) {
    assert.deepEqual(pickQuery(path, { page: 2, pageSize: 20, ignored: true }), { page: 2, pageSize: 20 }, path)
  }
  assert.deepEqual(pickQuery('/weread/recent', { cursor: '1791163200:9007199254740993', pageSize: 6, ignored: true }), { cursor: '1791163200:9007199254740993', pageSize: 6 })
})

test('视频封面批量查询保留完整字符串 ID 并拒绝用户归属参数', () => {
  const ids = '9007199254740993,9223372036854775806'
  assert.deepEqual(minimalRequestPayload('/b-video/covers', 'GET', { ids, userId: '11' }), { ids })
})

for (const platform of ['h5', 'app-ios']) test(platform + ' uni.request 边界筛选参数，只在 iOS 将 GET 布尔值编码为文本', async () => {
  const ios = platform === 'app-ios'
  const context = initScopedPreContext(ios ? 'app' : platform, {}, ios ? platform : undefined, true).preUVueContext
  const apiSource = preprocess((await readFile(new URL('../src/services/get-retry.ts', import.meta.url), 'utf8')) + '\n' +
  (await readFile(new URL('../src/services/api.ts', import.meta.url), 'utf8')).replace(/^import .*get-retry.*$/m, ''), context, { type: 'js' })
  const refreshSource = await readFile(new URL('../src/services/home-refresh.ts', import.meta.url), 'utf8')
  const refreshCode = (await transform(refreshSource, { loader: 'ts', format: 'esm' })).code
  const refreshUrl = 'data:text/javascript;base64,' + Buffer.from(refreshCode).toString('base64')
  const { homeDataRevision } = await import(refreshUrl)
  const apiCode = (await transform(apiSource
    .replace("'./api-payload.ts'", JSON.stringify(payloadUrl))
    .replace("'./home-refresh.ts'", JSON.stringify(refreshUrl))
    .replace(/^import .* from '\.\/(binding-navigation|contract|session|secondary-lock|menu-access-cache|menu-visuals|page-refresh-state)\.ts'\n/gm, '')
    .replaceAll('import.meta.env', '{}')
    + '\nconst isAccountBindingWrite = () => false; const refreshBindingNavigation = async () => {};'
    + '\nconst menuVisuals={afterWrite:()=>{}}; const invalidatePageAfterWrite=()=>{}; const session = {token:"fixture"}; const unlockNavigationRevision=()=>0; const readResponse=(_status,data)=>{if(_status>=400)throw Error("失败");return data.data}; const readUser=v=>v; const clearSession=()=>{}; const saveToken=()=>{}; const requestUnlock=()=>Promise.resolve(); const invalidateMenuAccessAfterWrite=()=>{}; const invalidateMenuAccessCache=()=>{};', { loader: 'ts', format: 'esm' })).code
  const { request } = await import('data:text/javascript;base64,' + Buffer.from(apiCode).toString('base64'))
  const previous = globalThis.uni
  let sent
  globalThis.uni = { request(options) { sent = options; options.success({statusCode: 200, data: {code:0, data: {items:[],total:0}}}) } }
  try {
    const row = {id:'9007199254740993',title:'任务',userId:'11',isDeleted:1}
    const original = structuredClone(row)
    const watchedRevision = homeDataRevision('watched')
    await request('/tasks/9007199254740993','PUT',row)
    assert.equal(homeDataRevision('watched'), watchedRevision + 1)
    assert.deepEqual(sent.data,{title:'任务'})
    await request('/message/9007199254740993/weekly-analysis', 'GET', { userId: 'other', weeklyStart: '2026-01-01' })
    assert.deepEqual(sent.data, {})
    assert.deepEqual(row,original)
    const cursor = '1791163200:9007199254740993'
    for (const page of [{}, { cursor }]) {
      const query = Object.freeze({ ...page, pageSize: 6, includeProgress: false, userId: 'other' })
      await request('/weread/recent', 'GET', query)
      assert.deepEqual(sent.data, { ...page, pageSize: 6, includeProgress: ios ? 'false' : false })
    }
    await request('/memo', 'POST', { content: '测试', hiddenContent: false, favorite: true })
    assert.deepEqual(sent.data, { content: '测试', hiddenContent: false, favorite: true })
    const data = await request('/movie/page','GET',{page:1,pageSize:20,inProgressFirst:false,userId:'11'})
    assert.deepEqual(sent.data,{page:1,pageSize:20,inProgressFirst:ios ? 'false' : false})
    assert.deepEqual(data,{items:[],total:0})
    assert.equal(homeDataRevision('watched'), watchedRevision + 1)
    for (const path of ['/goals', '/anniversaryRecords']) {
      await request(path, 'POST', { title: '固定记录', isPinned: 1, pinnedSortOrder: -99, userId: 'other' })
      assert.deepEqual(sent.data, { title: '固定记录', isPinned: 1 })
      await request(path, 'PUT', { id: row.id, isPinned: 0, pinnedSortOrder: -99, userId: 'other' })
      assert.deepEqual(sent.data, { id: row.id, isPinned: 0 })
      await request(`${path}/${row.id}/pin`, 'PUT', { isPinned: 0, pinnedSortOrder: -99, userId: 'other' })
      assert.deepEqual(sent.data, { isPinned: 0 })
      const ids = [row.id, '9223372036854775806']
      await request(`${path}/pinned-order`, 'PUT', { ids, userId: 'other' })
      assert.deepEqual(sent.data, { ids })
      await request(path, 'GET', { isPinned: 1, userId: 'other' })
      assert.deepEqual(sent.data, { isPinned: 1 })
    }
    for (const path of ['/read-record/page', '/movie/page']) {
      const query = { page: 2, pageSize: 20, statuses: ['not_started', 'in_progress'], inProgressFirst: true }
      await request(path, 'GET', { ...query, userId: 'other' })
      assert.deepEqual(sent.data, { ...query, inProgressFirst: ios ? 'true' : true })
    }
    const beforeFailure = homeDataRevision('watched')
    globalThis.uni.request = options => options.success({ statusCode: 503, data: {} })
    await assert.rejects(request('/tasks/1', 'DELETE'), /失败/)
    assert.equal(homeDataRevision('watched'), beforeFailure)
  } finally { globalThis.uni = previous }
})
