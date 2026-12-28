import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import {build,transform} from 'esbuild'
import * as XLSX from 'xlsx'
const sourceImport=source=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
async function service(name) {
  let source = await readFile(new URL('../src/pages/records/services/' + name + '.ts', import.meta.url), 'utf8')
  source = source
    .replace(/import \{ request \} from ['"][^'"]*\/api\.ts['"]/, 'const request = globalThis.__mediaRequest')
    .replace(/import \{ recordId \} from ['"][^'"]*\/contracts\.ts['"]/, 'const recordId = value => { if(typeof value !== "string") throw Error("ID"); return value }')
  if (source.includes('query-path.ts')) {
    const query = await build({ entryPoints: [new URL('../src/services/query-path.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm' })
    const queryURL = 'data:text/javascript;base64,' + Buffer.from(query.outputFiles[0].text).toString('base64')
    source = source.replace("'../../../services/query-path.ts'", JSON.stringify(queryURL))
  }
  return sourceImport((await transform(source, { loader: 'ts', format: 'esm' })).code)
}
test('阅读和观影的状态按重复查询键发送，不由微信序列化数组', async () => {
  const calls = []
  globalThis.__mediaRequest = async (...args) => calls.push(args)
  try {
    const api = await service('media')
    await api.fetchLibrary('movie', { page: 1, pageSize: 30, title: '片名 & 原名', statuses: ['in_progress'], rankingListId: '9223372036854775807' })
    await api.fetchLibrary('read', { page: 1, pageSize: 7, title: '', statuses: ['not_started', 'completed'] })
    await api.fetchLibrary('read', { page: 2, pageSize: 30, statuses: [] })
    assert.deepEqual(calls, [
      ['/movie/page?page=1&pageSize=30&title=' + encodeURIComponent('片名 & 原名') + '&statuses=in_progress&rankingListId=9223372036854775807'],
      ['/read-record/page?page=1&pageSize=7&statuses=not_started&statuses=completed'],
      ['/read-record/page?page=2&pageSize=30'],
    ])
  } finally {
    delete globalThis.__mediaRequest
  }
})
test('运动/分类/设备/活动实际契约保持字符串关联且不用1000条截断统计接口',async()=>{const calls=[];globalThis.__mediaRequest=async(...args)=>{calls.push(args);return args[0]==='/exerciseRecord/statistics/summary'?[]:true};const exercise=await service('exercise'),eventRecord=await service('event-record');await exercise.fetchExercisePage(2,'9223372036854775807');await exercise.saveExercise({id:'9223372036854775807',timeRecordId:'9223372036854775806'});await exercise.deleteExercises(['9223372036854775807']);await exercise.saveCategory({id:'81',dictType:'exercise_type',sortOrder:10});await eventRecord.saveEventRecord({id:'89',fileIds:[]});assert.deepEqual(calls[0],['/exerciseRecord/query','GET',{page:2,pageSize:20,exerciseTypeId:'9223372036854775807',startDate:'',endDate:''}]);assert.equal(calls[1][0],'/exerciseRecord/9223372036854775807');assert.equal(calls[1][2].timeRecordId,'9223372036854775806');assert.deepEqual(calls[2][2],{idList:['9223372036854775807']});assert.equal(calls[3][0],'/userDictData');assert.deepEqual(calls[4],['/event-records','PUT',{id:'89',fileIds:[]}]);await exercise.fetchExerciseStatistics('9223372036854775807','2023-01-01','2026-10-19');assert.deepEqual(calls.at(-1),['/exerciseRecord/statistics/summary','GET',{exerciseTypeId:'9223372036854775807',startDate:'2023-01-01',endDate:'2026-10-19'}]);delete globalThis.__mediaRequest})
test('微信读书同步POST查询参数及长超时，笔记/进度实际GET契约',async()=>{const calls=[];globalThis.__mediaRequest=async(...args)=>calls.push(args);const api=await service('weread');await api.syncWeread('monthly',1790784000);await api.fetchWereadNotes('book-1');await api.fetchWereadProgress('book-1');assert.equal(calls[0][0],'/weread/sync?mode=monthly&baseTime=1790784000');assert.equal(calls[0][1],'POST');assert.equal(calls[0][6],120000);assert.deepEqual(calls[1].slice(0,3),['/weread/notes','GET',{bookId:'book-1'}]);assert.deepEqual(calls[2].slice(0,3),['/weread/progress','GET',{bookId:'book-1'}]);delete globalThis.__mediaRequest})
test('视频四个状态分别发送关键词与分页参数', async () => {
  const calls = []
  globalThis.__mediaRequest = async (...args) => calls.push(args)
  try {
    const api = await service('video')
    for (const status of ['not_started', 'in_progress', 'on_hold', 'completed']) {
      await api.fetchVideoPage(3, status, '模拟标题')
      assert.deepEqual(calls.at(-1), ['/b-video/query', 'GET', { page: 3, pageSize: 30, status, keyword: '模拟标题' }])
    }
  } finally {
    delete globalThis.__mediaRequest
  }
})
test('视频BV/av解析保留标识及分P信息服务字段',async()=>{globalThis.__mediaRequest=async()=>true;const api=await service('video');assert.deepEqual(api.extractVideoId('https://www.bilibili.com/video/BV1234567890?p=2'),{bvid:'BV1234567890'});assert.deepEqual(api.extractVideoId('av1234'),{aid:'1234'});assert.throws(()=>api.extractVideoId('https://example.com'),/BV/);delete globalThis.__mediaRequest})
test('豆瓣工作簿保留原样标题和长 ID，并校验日期和评分', async () => {
  globalThis.__mediaXlsx = XLSX.default || XLSX
  try {
    const file = new URL('../src/pages/records/services/douban-import.ts', import.meta.url)
    const source = (await readFile(file, 'utf8'))
      .replace("import * as XLSX from 'xlsx';", 'const XLSX = globalThis.__mediaXlsx;')
    const api = await sourceImport((await transform(source, { loader: 'ts', format: 'esm' })).code)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['format', 'aio-life-douban-movies'],
      ['version', '1'],
      ['source', 'douban'],
      ['douban_user_id', 'fixture-user'],
    ]), '_Meta')
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['douban_subject_id', 'title', 'type', 'director', 'url', 'status', 'marked_date', 'rating', 'remark'],
      ['9223372036854775807', '  模拟影片  ', 'movie', '模拟导演', 'https://movie.douban.com/subject/9223372036854775807/', 'completed', 46326, 5, '模拟评价'],
      ['22', '错误评分', 'movie', '', 'https://movie.douban.com/subject/22/', 'completed', '2026-10-01', 6, ''],
    ]), 'Movies')
    const parsed = api.parseDoubanWorkbook(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }))
    assert.equal(parsed.total, 2)
    assert.equal(parsed.request.records.length, 1, JSON.stringify(parsed.issues))
    const record = parsed.request.records[0]
    assert.equal(record.doubanSubjectId, '9223372036854775807')
    assert.equal(record.title, '  模拟影片  ')
    assert.match(record.markedDate, /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(parsed.issues.length, 1)
    assert.match(parsed.issues[0].message, /rating/)
  } finally {
    delete globalThis.__mediaXlsx
  }
})

test('个人分类编辑保留未改动的预设字段并显式清除自定义图标', async () => {
  const { categoryChanges } = await service('exercise')
  const row = { id: '83', dictLabel: '跑步', isEnabled: 1, color: '#f0f', icon: 'run', sortOrder: 20 }
  assert.deepEqual(categoryChanges(row, { ...row, sortOrder: 0, isEnabled: 0, icon: '' }), { id: '83', isEnabled: 0, icon: null })
})

test('个人分类改名不会覆盖分类标识和备注', async () => {
  const { categoryChanges } = await service('exercise')
  const row = { id: '83', dictLabel: '跑步', dictValue: 'run', remark: '模拟备注' }
  assert.deepEqual(categoryChanges(row, { dictLabel: '慢跑', dictValue: '', remark: '' }), { id: '83', dictLabel: '慢跑' })
})
