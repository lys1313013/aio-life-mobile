import test from 'node:test'
import assert from 'node:assert/strict'
import { transformSync } from 'esbuild'
import * as XLSX from 'xlsx'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { computed, nextTick, reactive, readonly, ref, shallowRef, watch, effectScope } from 'vue'
import { utils as codepage } from 'xlsx/dist/cpexcel.full.mjs'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext
function load(path, env, expose = '') {
  let source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  if (path.endsWith('.uvue')) source = source.split('<script setup lang="ts">')[1].split('</script>')[0]
  source = preprocess(source, context, { type: 'js' })
  // 微信的分包不会提供动态 import 返回的 Promise。
  assert.doesNotMatch(source, /import\s*\(\s*['"]xlsx\/dist\/cpexcel/)
  const { code } = transformSync(source.replace(/^import .*$/gm, '') + expose, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('module', ...Object.keys(env), code)(module, ...Object.values(env))
  Object.assign(env, module.exports)
}

const parser = { XLSX }
load('pages/finance/services/import-parser.ts', parser)
const ctx={dictOptions:[{id:'9223372036854775807',label:'餐饮'}],payTypeOptions:[{id:'99',dictValue:'1',label:'支付宝'},{id:'88',dictValue:'2',label:'微信'}],defaultExpTypeId:'9223372036854775807'}
test('支付宝电脑端部分退款保留交易金额、分精度记账及大ID',()=>{const csv='交易号,商户订单号,交易创建时间,付款时间,最近修改时间,交易来源地,交易类型,交易对方,商品名称,金额（元）,收/支,交易状态,服务费（元）,成功退款（元）,备注,资金状态\nfixture1,fixtureM,2026-10-01 01:00:00,2026-10-01 01:00:00,,PC,餐饮,商店,商品,99,支出,交易成功,0,72.6,fixture,已支付';const result=parser.parseCSV(csv,ctx);assert.equal(result.transactions[0].bookkeepingAmount,26.4);assert.equal(result.transactions[0].transactionAmount,99);assert.equal(result.transactions[0].expenseTypeId,ctx.defaultExpTypeId);assert.equal(result.transactions[0].payTypeId,'99')})
test('支付宝手机端排除收入，带引号商品字段完整',()=>{const csv='交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注\n2026-10-01 00:00:00,餐饮,商店,fixture,"商品,餐点",支出,12.3,余额,交易成功,fixture2,fixture3,\n2026-10-01 00:00:00,餐饮,商店,fixture,其他,收入,99,余额,交易成功,fixture4,fixture5,';const result=parser.parseMobileCSV(csv,ctx);assert.equal(result.transactions.length,1);assert.equal(result.transactions[0].expenseDesc,'商品,餐点');assert.equal(result.transactions[0].bookkeepingAmount,12.3)})
test('微信xlsx解析器存在且仅本地模拟文件',()=>{assert.equal(typeof parser.parseWechatExcel,'function');assert.equal(parser.excelDateToString('2026-10-01 01:02:03'),'2026-10-01 01:02:03')})
test('真实本地模拟xlsx行保留大交易号并扣减部分退款',()=>{const workbook=XLSX.utils.book_new();const sheet=XLSX.utils.aoa_to_sheet([['微信账单模拟'],['交易时间','交易类型','交易对方','商品','收/支','金额','支付方式','当前状态','交易单号','商户单号','备注'],['2026-10-01 01:02:03','餐饮','模拟商店','模拟商品','支出','￥99.00','零钱','已退款(￥72.60)','9223372036854775807','fixture-merchant','fixture'],['2026-10-01 01:02:03','餐饮','模拟商店','模拟商品','支出','￥99.00','零钱','已全额退款','fixture-refund','fixture-merchant','fixture']]);XLSX.utils.book_append_sheet(workbook,sheet,'模拟账单');const result=parser.parseWechatExcel(XLSX.write(workbook,{type:'array',bookType:'xlsx'}),ctx);assert.equal(result.transactions.length,1);assert.equal(result.transactions[0].transactionId,'9223372036854775807');assert.equal(result.transactions[0].bookkeepingAmount,26.4);assert.equal(result.transactions[0].payTypeId,'88')});

test('原生GBK账单复用xlsx既有codepage能力', async () => {
  const files = { codepage }
  load('pages/finance/services/import-files.ts', files)
  const bytes = Uint8Array.from(codepage.encode(936, '模拟账单'))
  assert.equal(await files.decodeBill(bytes.buffer), '模拟账单')
  assert.equal(await files.decodeBill(new TextEncoder().encode('UTF-8模拟').buffer), 'UTF-8模拟')
})

test('加密账单提示解压后的文件类型，损坏的 ZIP 提示重新下载', async () => {
  const files = { JSZip: { loadAsync: async () => { throw new Error('Encrypted zip are not supported') } } }
  load('pages/finance/services/import-files.ts', files)
  await assert.rejects(files.parseBillFile('模拟账单.zip', new ArrayBuffer(0), ctx), /已加密.*解压.*支付宝 \.csv.*微信 \.xlsx/)
  files.JSZip.loadAsync = async () => { throw new Error('Corrupted zip') }
  await assert.rejects(files.parseBillFile('模拟账单.zip', new ArrayBuffer(0), ctx), /无法读取 ZIP.*重新下载/)
})

const csv = '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注\r\n' +
  '2026-11-01 07:00:00,餐饮,模拟早餐店,fixture,早餐,支出,9.50,余额,交易成功,fixture-1,fixture-2,\r\n'
const tick = () => new Promise(resolve => setImmediate(resolve))
async function fixture(t, save) {
  const effects = effectScope()
  t.after(() => effects.stop())
  const pages = [{ route: 'pages/finance/import' }], choices = [], messages = [], writes = []
  const session = reactive({ token: 'fixture', user: {} }), access = { expired: false }
  const hooks = { show: [], hide: [], unload: [] }
  const fire = name => hooks[name].forEach(fn => fn())
  const env = {
    computed, nextTick, reactive, readonly, ref, shallowRef, watch, session, codepage, ...parser,
    provide() {}, restoreSession() {}, getCurrentPages: () => pages,
    cachedMenuAccess: () => ({ ids: [], menus: [] }),
    lockedMenuPaths: () => access.expired ? ['/finance-management/import'] : [], isMenuUnlocked: () => false,
    onShow: fn => hooks.show.push(fn), onHide: fn => hooks.hide.push(fn),
    onUnload: fn => hooks.unload.push(fn), onUnmounted() {},
    wx: { chooseMessageFile: options => choices.push(options) },
    uni: {
      showToast: ({ title }) => messages.push(title),
      getFileSystemManager: () => ({ readFile: options => options.success({ data: Uint8Array.from(codepage.encode(936, csv)).buffer }) }),
    },
    fetchDictionary: async key => ({
      dictDetailList: key === 'pay_type' ? [{ id: '99', dictLabel: '支付宝' }] : [{ id: '81', dictLabel: '餐饮' }],
    }),
    importExpenses: async rows => { writes.push(rows); return save?.() },
  }
  load('services/list-blocks.ts', env)
  load('services/native-files.ts', env)
  load('services/display-error.ts', env)
  load('pages/finance/services/import-files.ts', env)
  load('pages/finance/services/ledger-trend.ts', env)
  load('services/calendar.ts', env)
  load('pages/finance/services/import-preview.ts', env)
  load('services/page-refresh-state.ts', env)
  load('services/page-refresh.ts', env)
  load('services/domains/page-session.ts', env)
  effects.run(() => load('pages/finance/import.uvue', env, '\nexport { choose, rows, busy, filePhase, submit, fileName, importError, cancelOpen, cancelImport, interceptBack, showSource, back, filtersOpen, statsOpen, multi }'))
  fire('show')
  await tick()
  const select = () => choices.at(-1).success({ tempFiles: [{ name: '支付宝交易明细(模拟).csv', path: 'wxfile://tmp/bill', size: 256 }] })
  return { ...env, show: () => fire('show'), hide: () => fire('hide'), unload: () => fire('unload'), choices, select, messages, writes, pages, access }
}

for (const early of [true, false]) test('微信选择GBK账单，文件回调' + (early ? '早于' : '晚于') + '页面恢复', async t => {
  const f = await fixture(t)
  const pending = f.choose()
  await f.choose()
  assert.equal(f.choices.length, 1)
  assert.equal(f.filePhase.value, 'selecting')
  f.hide()
  await tick()
  assert.equal(f.busy.value, true)
  if (early) {
    f.select()
    await tick()
    assert.equal(f.filePhase.value, 'parsing')
    assert.equal(f.rows.value.length, 0)
  }
  f.show()
  if (!early) f.select()
  await pending
  assert.equal(f.filePhase.value, 'idle')
  assert.equal(f.busy.value, false)
  assert.equal(f.rows.value.length, 1)
  assert.equal(f.rows.value[0].counterparty, '模拟早餐店')
  assert.equal(f.rows.value[0].bookkeepingAmount, 9.5)
  assert.equal(f.writes.length, 0)
  await f.submit()
  assert.equal(f.writes.length, 1)
  assert.equal(f.writes[0][0].payTypeId, '99')
})

test('微信预览分层返回，继续预览保留修改，确认取消清空且不提交', async t => {
  const f = await fixture(t)
  assert.equal(f.interceptBack(), false)
  const initial = f.choose()
  f.select()
  await initial
  f.rows.value[0].remark = '模拟修改'
  for (const layer of [f.filtersOpen, f.multi]) {
    layer.value = true
    assert.equal(f.interceptBack(), true)
    assert.equal(layer.value, false)
    assert.equal(f.cancelOpen.value, false)
  }
  f.statsOpen.value = true
  f.back()
  assert.equal(f.cancelOpen.value, true)
  await f.submit()
  assert.equal(f.writes.length, 0)
  assert.equal(f.interceptBack(), true)
  assert.equal(f.cancelOpen.value, false)
  assert.equal(f.statsOpen.value, true)
  assert.equal(f.rows.value[0].remark, '模拟修改')
  f.back()
  f.cancelImport()
  assert.equal(f.cancelOpen.value, false)
  assert.equal(f.statsOpen.value, false)
  assert.equal(f.showSource.value, true)
  assert.equal(f.rows.value.length, 0)
  assert.equal(f.fileName.value, '')
  assert.equal(f.writes.length, 0)
  assert.equal(f.interceptBack(), false)
})

test('微信返回中断文件读取，迟到的回调不覆盖新预览', async t => {
  const f = await fixture(t)
  const delayed = f.choose()
  const old = f.choices.at(-1)
  f.back()
  assert.equal(f.busy.value, false)
  const next = f.choose()
  f.select()
  await next
  f.rows.value[0].remark = '模拟修改'
  old.success({ tempFiles: [{ name: 'old.csv', path: 'wxfile://tmp/old', size: 256 }] })
  await delayed
  assert.equal(f.filePhase.value, 'idle')
  assert.equal(f.rows.value[0].remark, '模拟修改')
  assert.equal(f.writes.length, 0)
})

test('微信取消选账单静默退出，失败返回原页可重选', async t => {
  const f = await fixture(t)
  let pending = f.choose()
  f.hide()
  f.choices.at(-1).fail({ errMsg: 'chooseMessageFile:fail cancel' })
  await tick()
  f.show()
  await pending
  assert.deepEqual(f.messages, [])
  pending = f.choose()
  f.hide()
  f.choices.at(-1).fail({ errMsg: 'chooseMessageFile:fail' })
  await tick()
  assert.deepEqual(f.messages, [])
  f.show()
  await pending
  assert.match(f.messages[0], /选择器/)
  pending = f.choose()
  f.select()
  await pending
  assert.equal(f.rows.value.length, 1)
})

for (const event of ['离页返回', '卸载', '切换账号', '权限过期']) test('微信选账单期间' + event + '，丢弃旧结果', async t => {
  const f = await fixture(t)
  const pending = f.choose()
  f.hide()
  if (event === '离页返回') { f.pages.push({ route: 'pages/home/index' }); await tick(); f.pages.pop() }
  if (event === '卸载') f.unload()
  if (event === '切换账号') f.session.token = 'fixture-other'
  if (event === '权限过期') { f.select(); await tick(); f.access.expired = true }
  if (event !== '卸载') f.show()
  if (event !== '权限过期') f.select()
  await pending
  assert.equal(f.rows.value.length, 0)
  assert.equal(f.busy.value, false)
  assert.deepEqual(f.messages, [])
})

for (const changeAccount of [false, true]) test('提交中重复点击只写一次，后台完成后' + (changeAccount ? '切换账号立即丢弃旧账单' : '回到同一页面再显示成功'), async t => {
  let release
  const wait = new Promise(resolve => { release = resolve })
  const f = await fixture(t, () => wait)
  const reading = f.choose()
  f.select()
  await reading
  const submitted = f.submit()
  assert.equal(f.interceptBack(), true)
  assert.equal(f.cancelOpen.value, false)
  await f.submit()
  assert.equal(f.writes.length, 1)
  f.hide()
  release()
  await submitted
  assert.equal(f.rows.value.length, 1)
  assert.deepEqual(f.messages, [])
  if (changeAccount) f.session.token = 'fixture-other'
  f.show()
  await tick()
  assert.equal(f.fileName.value, '')
  assert.equal(f.rows.value.length, 0)
  assert.equal(f.busy.value, false)
  assert.deepEqual(f.messages, changeAccount ? [] : ['导入成功'])
})

test('提交失败保留原始预览并支持手动重试', async t => {
  let fail = true
  const f = await fixture(t, () => { if (fail) throw new Error('模拟写入失败') })
  const reading = f.choose()
  f.select()
  await reading
  await f.submit()
  assert.equal(f.rows.value.length, 1)
  assert.equal(f.importError.value, '模拟写入失败')
  assert.equal(f.busy.value, false)
  fail = false
  await f.submit()
  assert.equal(f.writes.length, 2)
  assert.equal(f.importError.value, '')
  assert.equal(f.rows.value.length, 0)
})

test('三种账单按原分类匹配类型，带逗号和转义引号不漏单，无法匹配才用默认值', () => {
  const context = { ...ctx, dictOptions: [...ctx.dictOptions, { id: '82', label: '交通' }] }
  const pc = [
    '交易号,商户订单号,交易创建时间,付款时间,最近修改时间,交易来源地,交易类型,交易对方,商品名称,金额（元）,收/支,交易状态,服务费（元）,成功退款（元）,备注,资金状态',
    'fixture1,fixtureM,,2026/1/2 9:31,,PC,交通,模拟公交,"车票,""往返""",12,支出,交易成功,0,0,,已支付',
    'fixture2,fixtureN,,2026-01-03 11:38:02,,PC,其他,模拟商店,日杂,5,支出,交易成功,0,0,,已支付',
  ].join('\n')
  const result = parser.parseCSV(pc, context)
  assert.equal(result.transactions.length, 2)
  assert.equal(result.transactions[0].expenseTypeId, '82')
  assert.equal(result.transactions[0].expenseDesc, '车票,"往返"')
  assert.equal(result.transactions[0].expenseTime, '2026-01-02 09:31:00')
  assert.equal(result.transactions[1].expenseTypeId, context.defaultExpTypeId)
  assert.equal(parser.parseMobileCSV(csv.replace('餐饮', '交通'), context).transactions[0].expenseTypeId, '82')
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['交易时间','交易类型','交易对方','商品','收/支','金额','支付方式','当前状态','交易单号','商户单号','备注'],
    ['2026-02-01 08:00:00','交通','模拟公交','车票','支出','￥3.90','零钱','支付成功','fixture3','fixtureM',''],
  ]), '模拟账单')
  const wechat = parser.parseWechatExcel(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), context)
  assert.equal(wechat.transactions[0].expenseTypeId, '82')
  assert.equal(wechat.transactions[0].payTypeId, '88')
})

test('支付宝两种导出格式都按完整金额扣退款，非法金额标明原行号', () => {
  const mobile = csv.replace('9.50', '"￥1,234.56"') +
    '2026-11-02 07:30:00,餐饮,模拟早餐店,fixture,退款,收入,"¥1,000.00",余额,退款成功,fixture-1_suffix,fixture-3,\r\n'
  const rows = parser.parseMobileCSV(mobile, ctx).transactions
  assert.equal(rows.length, 1)
  assert.equal(rows[0].transactionAmount, 1234.56)
  assert.equal(rows[0].successfulRefund, 1000)
  assert.equal(rows[0].bookkeepingAmount, 234.56)
  assert.equal(parser.parseMobileCSV(csv.replace('9.50', '￥52.00'), ctx).transactions[0].bookkeepingAmount, 52)
  for (const invalid of ['"1,23.45"', '9.501', '9.50元', '', 'NaN']) {
    assert.throws(() => parser.parseMobileCSV(csv.replace('9.50', invalid), ctx), /第 2 行交易金额/)
  }
  assert.throws(() => parser.parseMobileCSV(mobile.replace('1,000.00', '1,00.00'), ctx), /第 3 行退款金额/)
  const pc = [
    '交易号,商户订单号,交易创建时间,付款时间,最近修改时间,交易来源地,交易类型,交易对方,商品名称,金额（元）,收/支,交易状态,服务费（元）,成功退款（元）,备注,资金状态',
    'fixture1,fixtureM,,2026-01-02 09:31:00,,PC,交通,模拟公交,车票,"￥1,099.00",支出,交易成功,0,"1,072.60",,已支付',
    'fixture2,fixtureN,,2026-01-03 09:31:00,,PC,交通,模拟公交,车票,9.50,支出,交易成功,0,,,已支付',
  ].join('\n')
  const pcRows = parser.parseCSV(pc, ctx).transactions
  assert.equal(pcRows[0].bookkeepingAmount, 26.4)
  assert.equal(pcRows[1].bookkeepingAmount, 9.5)
  assert.throws(() => parser.parseCSV(pc.replace('1,072.60', '1,07.60'), ctx), /第 2 行退款金额/)
})

test('微信 Excel 识别带币种及千分位的部分退款，保留数值零', () => {
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['交易时间','交易类型','交易对方','商品','收/支','金额','支付方式','当前状态','交易单号','商户单号','备注'],
    ['2026-02-01 08:00:00','交通','模拟公交','车票','支出','￥2,345.67','零钱','已退款（￥1,000.50）','fixture1','fixtureM',''],
    ['2026-02-02 08:00:00','交通','模拟公交','车票','支出',0,'零钱','支付成功','fixture2','fixtureN',''],
  ]), '模拟账单')
  const rows = parser.parseWechatExcel(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), ctx).transactions
  assert.equal(rows[0].bookkeepingAmount, 1345.17)
  assert.equal(rows[1].bookkeepingAmount, 0)
})

const preview = {}
load('pages/finance/services/ledger-trend.ts', preview)
load('services/calendar.ts', preview)
load('pages/finance/services/import-preview.ts', preview)
const options = [{ id: '81', dictLabel: '餐饮', color: '#da7954' }, { id: '82', dictLabel: '交通' }]
const paymentTypes = [{ id: '99', dictLabel: '支付宝' }]
const sample = { ...parser.parseMobileCSV(csv, ctx).transactions[0], expenseTypeId: '81' }

test('按日和跨年月份统计记账金额，保留负退款和净额为零的分类，金额排序不改变源数据', () => {
  const rows = [
    { ...sample, transactionId: '1', expenseTime: '2026-12-31 13:10:00', bookkeepingAmount: 0.1 },
    { ...sample, transactionId: '2', expenseTime: '2026-12-31 17:15:00', bookkeepingAmount: 0.2 },
    { ...sample, transactionId: '3', expenseTime: '2027-01-01 10:00:00', bookkeepingAmount: -0.3 },
    { ...sample, transactionId: '4', expenseTime: '2027-01-01 11:00:00', transactionType: '交通', bookkeepingAmount: 5201.59 },
  ]
  const summary = preview.billSummary(rows)
  assert.equal(summary.range, '2026.12.31 – 2027.01.01')
  assert.equal(summary.amount, '¥5,201.59')
  const stats = preview.billStatistics(rows, options)
  assert.deepEqual(stats.labels, ['2026-12', '2027-01'])
  assert.deepEqual(stats.series.map(x => [x.name, x.count, x.value, x.values]), [
    ['交通', 1, 5201.59, [0, 5201.59]], ['餐饮', 3, 0, [0.3, -0.3]],
  ])
  const groups = (category, sort) => preview.billGroups(rows, options, paymentTypes, category, sort, summary, new Map(), false)
  assert.deepEqual(groups('', '日期降序').map(g => [g.label, g.cents]), [['2027年1月1日 周五', 520129], ['2026年12月31日 周四', 30]])
  const items = groups('餐饮', '金额降序')[0].items
  assert.deepEqual(items.map(r => r.index), [1, 0, 2])
  assert.equal(items[2].time, '2027-01-01 10:00')
  assert.equal(items[2].amount, '-¥0.30')
  assert.deepEqual(rows.map(row => row.transactionId), ['1', '2', '3', '4'])
})

test('原交易分类名为「全部」时，按该名称筛选与清空筛选互不混淆', () => {
  const rows = [sample, { ...sample, transactionId: '2', transactionType: '全部' }]
  const groups = category => preview.billGroups(rows, options, paymentTypes, category, '日期降序', preview.billSummary(rows), new Map(), false)
  assert.deepEqual(groups('全部').flatMap(group => group.items.map(item => item.index)), [1])
  assert.equal(groups('').flatMap(group => group.items).length, 2)
})

test('商户重复、时间串和长订单号只清理摘要，保留原文及有效商品说明', () => {
  const item = { ...sample, counterparty: '模拟商店', expenseDesc: '模拟商店_102030405060708090_900001' }
  assert.deepEqual(preview.billDescription(item), { title: '模拟商店', detail: '' })
  assert.equal(item.expenseDesc, '模拟商店_102030405060708090_900001')
  assert.equal(preview.billDescription({ ...item, expenseDesc: '模拟商店' }).detail, '')
  assert.equal(preview.billDescription({ ...item, expenseDesc: '地铁_星河路_2026-11-30 08:12:30_湖畔广场_2026-11-30 09:00:03' }).detail, '地铁 星河路 湖畔广场')
  assert.equal(preview.billDescription({ ...item, counterparty: '/', expenseDesc: '模拟商品' }).title, '模拟商品')
})

test('无效日期、重复交易、金额精度、字典失效定位到具体行，允许分精度负数', () => {
  assert.equal(parser.billDateTime('2024-2-29 09:00:03'), '2024-02-29 09:00:03')
  for (const value of ['', '2026-02-29 09:00:00', '2026-02-28 24:00:00', '2026-11-31 12:00:00', '无效']) {
    assert.equal(parser.billDateTime(value), '')
  }
  for (const value of ['2.675', '1e5', '', '1,2', 'Infinity']) assert.equal(preview.validBillAmount(value), false)
  assert.equal(preview.validBillAmount('-6.50'), true)
  const rows = [sample, { ...sample }, { ...sample, transactionId: '', expenseTime: '' },
    { ...sample, transactionId: '', payTypeId: '98' }, { ...sample, transactionId: '', expenseTypeId: '83' },
    { ...sample, transactionId: '', transactionAmount: 2.675 }, { ...sample, transactionId: 'ok' }]
  const summary = preview.billSummary(rows)
  const issues = preview.billIssues(rows, options, paymentTypes, summary.duplicates)
  assert.deepEqual([...issues.keys()], [0, 1, 2, 3, 4, 5])
  const groups = preview.billGroups(rows, options, paymentTypes, '', '日期降序', summary, issues, true)
  assert.equal(groups.at(-1).label, '日期待补全')
  assert.equal(groups.flatMap(group => group.items).length, 6)
})

test('微信三项条件按列同时命中，跳过不可见类型，支持仅商品或交易类型', () => {
  const book = XLSX.utils.book_new()
  const rows = [
    ['商户消费', '模拟平台', '单车骑行'],
    ['扫码支付', '模拟平台', '单车骑行'],
    ['商户消费', '模拟平台', '酒店'],
    ['微信红包（单发）', '其他', '单车骑行'],
    ['扫码支付', '其他', '地铁乘车费'],
    ['扫码支付', '单车骑行', '模拟平台'],
  ]
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['交易时间', '交易类型', '交易对方', '商品说明', '收/支', '金额', '支付方式', '当前状态'],
    ...rows.map(row => ['2026-10-01 01:02:03', ...row, '支出', '8.00', '零钱', '支付成功']),
  ]), '模拟账单')
  const { transactions } = parser.parseWechatExcel(XLSX.write(book, {type:'array',bookType:'xlsx'}), {
    ...ctx, dictOptions: [...ctx.dictOptions, {id: '1', label: '交通'}, {id:'2', label: '其他'}],
    wechatRules: [
      {keyword:'平台', goodsKeyword:'单车', transactionTypeKeyword:'商户', expenseTypeId:'hidden'},
      {keyword:'平台', goodsKeyword:'单车', transactionTypeKeyword:'商户', expenseTypeId:'1'},
      {keyword:'平台', goodsKeyword:'单车', transactionTypeKeyword:'', expenseTypeId:'2'},
      {keyword:'', goodsKeyword:'地铁乘车费', transactionTypeKeyword:'', expenseTypeId:'1'},
      {keyword:'', goodsKeyword:'', transactionTypeKeyword:'微信红包', expenseTypeId:'2'},
      {keyword:'', goodsKeyword:'', transactionTypeKeyword:'', expenseTypeId:'2'},
    ],
  })
  assert.deepEqual(transactions.map(row => row.expenseTypeId), ['1', '2', ctx.defaultExpTypeId, '2', '1', ctx.defaultExpTypeId])
})

test('手机账单退款按原交易号匹配首笔有效支出，保留重复行并累计多次退款', () => {
  const csv = [
    '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注',
    '2026-10-01 00:00:00,餐饮,模拟商户,fixture,退款,不计收支,3,余额,退款成功,123_A,fixture,',
    '2026-10-01 00:00:00,餐饮,模拟商户,fixture,商品,支出,12,余额,交易成功,123,fixture,',
    '2026-10-01 00:00:00,餐饮,模拟商户,fixture,商品,支出,20,余额,交易成功,123,fixture,',
    '2026-10-01 00:00:00,餐饮,模拟商户,fixture,退款,不计收支,1.5,余额,退款成功,123_B,fixture,',
  ].join('\n')
  const { transactions } = parser.parseMobileCSV(csv, ctx)
  assert.deepEqual(transactions.map(row => [row.bookkeepingAmount, row.successfulRefund]), [[7.5, 4.5], [20, 0]])
  assert.deepEqual(transactions[0].alipayRefundIds, ['123_A', '123_B'])
  assert.equal(Object.hasOwn(transactions[1], 'alipayRefundIds'), false)
})

const refundId = 'fixture-1_009223372036854775807'
const refundLine = '2026-12-01 07:00:00,餐饮,模拟早餐店,fixture,退款,收入,3,余额,退款成功,' + refundId + '\t,fixture-2,'

test('手机账单折叠退款与跨月独立负支出保留同一个完整退款单号', () => {
  const [header] = csv.split('\r\n')
  const [folded] = parser.parseMobileCSV(csv + refundLine, ctx).transactions
  const [standalone] = parser.parseMobileCSV(header + '\n' + refundLine, ctx).transactions
  assert.equal(folded.bookkeepingAmount, 6.5)
  assert.equal(folded.successfulRefund, 3)
  assert.deepEqual(folded.alipayRefundIds, [refundId])
  assert.equal(standalone.bookkeepingAmount, -3)
  assert.equal(standalone.successfulRefund, 0)
  assert.equal(standalone.transactionId, refundId)
  assert.deepEqual(standalone.alipayRefundIds, [refundId])
  const [zero] = parser.parseMobileCSV(csv + refundLine.replace('3,余额', '0,余额'), ctx).transactions
  assert.equal(Object.hasOwn(zero, 'alipayRefundIds'), false)
})

test('手机账单拒绝缺少批次、重复退款、退款单号与原交易号冲突', () => {
  for (const id of ['', '_A', '123', '123_', '123__A', '123_a b', '123_' + 'A'.repeat(97)]) {
    assert.throws(() => parser.parseMobileCSV(csv + refundLine.replace(refundId, id), ctx), /第 3 行退款/)
  }
  const duplicate = refundLine + '\n' + refundLine.replace('3,余额', '2,余额').replace('\t', '')
  for (const source of [csv, csv.replace('交易成功', '交易关闭'), csv.split('\n')[0] + '\n']) {
    assert.throws(() => parser.parseMobileCSV(source + duplicate, ctx), /退款单号重复/)
  }
  assert.throws(() => parser.parseMobileCSV(csv.replace('fixture-1', refundId) + refundLine, ctx), /退款单号与交易号冲突/)
})

test('退款批次冲突时保留预览、编辑内容及批次，允许重试', async t => {
  let fail = true
  const f = await fixture(t, () => { if (fail) throw new Error('退款单号已存在') })
  const reading = f.choose()
  f.select()
  await reading
  f.rows.value = parser.parseMobileCSV(csv + refundLine, {
    ...ctx, dictOptions: [{ id: '81', label: '餐饮' }],
  }).transactions
  f.rows.value[0].remark = '模拟修改'
  await f.submit()
  assert.equal(f.importError.value, '退款单号已存在')
  assert.equal(f.rows.value[0].remark, '模拟修改')
  assert.deepEqual(f.rows.value[0].alipayRefundIds, [refundId])
  fail = false
  await f.submit()
  assert.deepEqual(f.writes[1][0].alipayRefundIds, [refundId])
  assert.equal(f.rows.value.length, 0)
})
