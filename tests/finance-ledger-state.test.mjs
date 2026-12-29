import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { transformSync } from 'esbuild';

// 执行当前组件的真实逻辑，网络与挂载事件使用明确模拟；不复制分页实现。
const source = (await readFile(new URL('../src/pages/finance/ledger.uvue', import.meta.url), 'utf8'))
  .split('<script setup lang="ts">')[1].split('</script>')[0]
  .replace(/import[\s\S]*?from\s*['"][^'"]+['"];?/g, '');
const paginationCode = transformSync(await readFile(new URL('../src/services/pagination.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
const paginationURL = 'data:text/javascript;base64,' + Buffer.from(paginationCode).toString('base64');
let fixtureNumber = 0;
function gate() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
async function fixture(kind = 'expense', count = 101, initialCreate = false) {
  const id = ++fixtureNumber;
  const calls = [], hooks = {};
  const currentYear = new Date().getFullYear();
  const server = Array.from({ length: count }, (_, i) => ({ id: String(i + 1), bookkeepingAmount: 1, grossAmount: 1, transactionAmount: 1, incomeDate: currentYear + '-10-03', expenseDate: currentYear + '-10-03', expenseTime: '12:00:00' }));
  const controls = { listFailure: false, statsFailure: false, mutationFailure: false, pendingList: null, pendingMutation: null, pendingStatistics: null };
  const api = {
    openRecordEditor: (route, options) => calls.push(['editor', route, options]),
    ledgerId: row => row.id || '',
    fetchDictionary: async () => ({ dictDetailList: [{ id: 'type', dictLabel: '模拟分类' }] }),
    fetchLedger: async (_kind, params) => {
      const { page, pageSize, year } = params;
      calls.push(['list', page, params]);
      if (controls.listFailure) throw Error('模拟列表失败');
      const dateKey = kind === 'expense' ? 'expenseDate' : 'incomeDate';
      const matched = year ? server.filter(row => row[dateKey].startsWith(year + '-')) : server;
      const snapshot = { items: matched.slice((page - 1) * pageSize, page * pageSize).map(x => ({ ...x })), total: matched.length, totalAmount: matched.reduce((sum, row) => sum + Number(row[kind === 'expense' ? 'bookkeepingAmount' : 'grossAmount']), 0).toFixed(2) };
      const pending = controls.pendingList; controls.pendingList = null;
      if (pending) await pending.promise;
      return snapshot;
    },
    fetchFinanceStatistics: async (_kind, period) => {
      calls.push(['statistics', period]);
      if (controls.statsFailure) throw Error('模拟统计失败');
      const snapshot = [{ year: currentYear, month: period === 'Month' ? 10 : undefined, detail: [{ bookkeepingAmount: server.reduce((n, x) => n + x.bookkeepingAmount, 0), grossAmount: server.reduce((n, x) => n + x.grossAmount, 0) }] }];
      const pending = controls.pendingStatistics; controls.pendingStatistics = null;
      if (pending) await pending.promise;
      return snapshot;
    },
    saveLedger: async (_kind, row) => {
      calls.push(['save', row.id]);
      if (controls.pendingMutation) await controls.pendingMutation.promise;
      if (controls.mutationFailure) throw Error('模拟写入失败');
      const existing = server.find(x => x.id === row.id);
      if (existing) Object.assign(existing, row);
      else server.unshift({ ...row, id: 'new' });
    },
    deleteLedger: async (_kind, rowId) => {
      if (controls.mutationFailure) throw Error('模拟写入失败');
      if (controls.pendingMutation) await controls.pendingMutation.promise;
      server.splice(server.findIndex(x => x.id === rowId), 1);
    },
    deleteExpenses: async ids => {
      if (controls.mutationFailure) return false;
      for (const rowId of ids) server.splice(server.findIndex(x => x.id === rowId), 1);
    },
  };
  globalThis.__ledgerFixtures ||= {};
  globalThis.__ledgerFixtures[id] = { api, hooks };
  const vue = new URL('../node_modules/vue/index.mjs', import.meta.url).href;
  const prefix = `import { readPageTotal, hasMorePageItems } from ${JSON.stringify(paginationURL)};
import { ref, computed, watch } from ${JSON.stringify(vue)};
const {api,hooks}=globalThis.__ledgerFixtures[${id}];
const {openRecordEditor,fetchLedger,fetchDictionary,saveLedger,deleteLedger,deleteExpenses,ledgerId,fetchFinanceStatistics}=api;
const calendarToday=()=>'${currentYear}-10-03';
const useAppLayout=()=>({appGridItem:()=>({})});
const useListBlocks=()=>{};
const defineExpose=()=>{};
const onMounted=fn=>{hooks.mount=fn},onUnmounted=fn=>{hooks.unmount=fn},defineProps=()=>({kind:${JSON.stringify(kind)},initialCreate:${initialCreate}});`;
  const exports = 'export {applyTagBatch,tagMode,initialize,edit,resume,suspend,appliedWrites,load,loadMore,loadStatistics,refresh,save,remove,removeSelected,rows,page,total,pageEnded,moreError,error,statisticsError,statisticsBusy,overviewRows,loading,refreshing,draft,selected,modal,formError,changeOverviewYear,overviewYear,filters,sort,totalAmount};';
  const code = transformSync(prefix + source + exports, { loader: 'ts', format: 'esm' }).code;
  const state = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  delete globalThis.__ledgerFixtures[id];
  return { state, server, controls, calls, hooks };
}
for (const kind of ['expense', 'income']) test(`${kind} 切年保留筛选与排序，旧年度分页晚到不覆盖新年度明细和合计`, async () => {
  const { state: s, server, controls, calls } = await fixture(kind);
  const year = String(new Date().getFullYear() - 1);
  server.push({ ...server[0], id: '102', incomeDate: year + '-01-01', expenseDate: year + '-01-01', expenseTime: '00:00:00', grossAmount: 12, bookkeepingAmount: 12 });
  const typeKey = kind + 'TypeId';
  s.filters.value[typeKey] = 'type';
  s.sort.value = '金额降序';
  await s.initialize();
  assert.equal(s.total.value, 101);
  s.selected.value = ['1'];
  const pending = gate();
  controls.pendingList = pending;
  const oldPage = s.load(false);
  await s.changeOverviewYear(year);
  pending.resolve();
  await oldPage;
  assert.equal(s.overviewYear.value, year);
  assert.deepEqual(s.selected.value, []);
  assert.deepEqual(s.rows.value.map(row => row.id), ['102']);
  assert.equal(s.totalAmount.value, '12.00');
  assert.equal(s.total.value, 1);
  assert.equal(s.page.value, 1);
  const params = calls.at(-1)[2];
  assert.equal(params.year, year);
  assert.equal(params[typeKey], 'type');
  assert.equal(params.sort, 'AMOUNT_DESC');
  const count = calls.length;
  await s.changeOverviewYear(year);
  assert.equal(calls.length, count);
});
for (const kind of ['expense', 'income']) test(`${kind} 删除首屏记录后重新建立分页，不跳过第51条`, async () => {
  const { state: s, server } = await fixture(kind);
  await s.initialize();
  await s.remove(s.rows.value[0]);
  assert.equal(s.rows.value.length, 50); assert.equal(s.page.value, 1);
  await s.load(false);
  assert.deepEqual(s.rows.value.map(x => x.id), server.map(x => x.id));
  assert.equal(s.total.value, 100);
});
test('批量删除后分页完整；空页停止，重复触底不重入', async () => {
  const { state: s, server, controls, calls } = await fixture();
  await s.initialize(); s.selected.value = ['1', '3', '5']; await s.removeSelected();
  const pending = gate(); controls.pendingList = pending;
  const next = s.load(false); s.loadMore(); s.loadMore();
  assert.equal(calls.filter(x => x[0] === 'list' && x[1] === 2).length, 1);
  pending.resolve(); await next;
  assert.deepEqual(s.rows.value.map(x => x.id), server.map(x => x.id));
  const before = calls.length; await s.load(false); assert.equal(calls.length, before);
});
test('收入增改删及下拉刷新同步更新月度概览和逐笔明细', async () => {
  const { state: s, server, calls } = await fixture('income', 1);
  const incomeDate = server[0].incomeDate;
  await s.initialize();
  s.edit(); s.draft.value = { incomeDate, grossAmount: 200 }; await s.save();
  assert.equal(s.overviewRows.value[0].detail[0].amount, 201);
  assert.equal(s.rows.value.find(row => row.id === 'new').grossAmount, 200);
  s.edit({ id: 'new', incomeDate, grossAmount: 300 }); await s.save();
  assert.equal(s.overviewRows.value[0].detail[0].amount, 301);
  await s.remove({ id: 'new' }); assert.equal(s.overviewRows.value[0].detail[0].amount, 1);
  server.push({ id: 'external', incomeDate, grossAmount: 40 }); await s.refresh();
  assert.equal(s.overviewRows.value[0].detail[0].amount, 41);
  assert.deepEqual(s.rows.value.map(row => row.id), ['1', 'external']);
  assert.ok(calls.filter(([type]) => type === 'statistics').every(([, period]) => period === 'Month'));
  assert.equal(s.refreshing.value, false);
});
test('删除后重查失败保留已有内容，重试从第一页恢复且统计错误独立', async () => {
  const { state: s, server, controls } = await fixture(); await s.initialize();
  const original = [...s.rows.value]; controls.listFailure = true;
  await s.remove(original[0]);
  assert.deepEqual(s.rows.value, original); assert.equal(s.error.value, '模拟列表失败');
  assert.equal(s.overviewRows.value[0].detail[0].amount, 100);
  controls.listFailure = false; controls.statsFailure = true;
  await s.refresh(); assert.equal(s.rows.value[0].id, '2'); assert.equal(s.error.value, '');
  assert.equal(s.statisticsError.value, '模拟统计失败'); assert.equal(s.overviewRows.value[0].detail[0].amount, 100);
  controls.statsFailure = false; await s.loadStatistics(); await s.load(false);
  assert.deepEqual(s.rows.value.map(x => x.id), server.map(x => x.id)); assert.equal(s.statisticsError.value, '');
});
test('分页失败保留页码/列表，仅重试失败页', async () => {
  const { state: s, controls, calls } = await fixture(); await s.initialize();
  controls.listFailure = true; await s.load(false);
  assert.equal(s.rows.value.length, 50); assert.equal(s.page.value, 1); assert.equal(s.moreError.value, '模拟列表失败');
  controls.listFailure = false; await s.load(false);
  assert.equal(s.rows.value.length, 100); assert.equal(s.page.value, 2);
  assert.deepEqual(calls.filter(x => x[0] === 'list').map(x => x[1]), [1,2,2]);
});
test('写入使旧分页及旧统计失效，写入中的刷新不能重建旧快照', async () => {
  const { state: s, controls } = await fixture(); await s.initialize();
  const oldPage = gate(), oldStats = gate(), write = gate();
  controls.pendingList = oldPage; const pageRequest = s.load(false);
  controls.pendingStatistics = oldStats; const statsRequest = s.loadStatistics();
  controls.pendingMutation = write; const deletion = s.remove({ id: '1' });
  await s.refresh(); oldPage.resolve(); oldStats.resolve(); await Promise.all([pageRequest, statsRequest]);
  assert.equal(s.rows.value.length, 50);
  write.resolve(); await deletion;
  assert.equal(s.rows.value[0].id, '2'); assert.equal(s.page.value, 1);
  assert.equal(s.overviewRows.value[0].detail[0].amount, 100);
});
test('旧分页晚于写入后重查返回也不能覆盖；离页响应忽略', async () => {
  const { state: s, controls, hooks } = await fixture(); await s.initialize();
  const pending = gate(); controls.pendingList = pending; const old = s.load(false);
  await s.remove({ id: '1' }); pending.resolve(); await old;
  assert.equal(s.rows.value.length, 50); assert.equal(s.rows.value[0].id, '2');
  const leaving = gate(); controls.pendingList = leaving; const final = s.load(false);
  hooks.unmount(); leaving.resolve(); await final; assert.equal(s.rows.value.length, 50);
});
test('写入失败保留列表和表单，批量删除 false 不伪装成功', async () => {
  const { state: income, controls: incomeControls } = await fixture('income');
  await income.initialize();
  incomeControls.mutationFailure = true;
  income.modal.value = true; income.draft.value = { grossAmount: 5 }; await income.save();
  assert.equal(income.modal.value, true); assert.equal(income.formError.value, '模拟写入失败');
  const { state: s, controls, server } = await fixture(); await s.initialize(); controls.mutationFailure = true;
  assert.equal(s.rows.value.length, 50); s.selected.value = ['1'];
  await assert.rejects(s.removeSelected(), /记录未更新/); assert.equal(server.length, 101); assert.deepEqual(s.selected.value, ['1']);
});

test('首页记一笔等待真实账单加载，失败可重试且只自动打开一次', async () => {
  const { state: s, controls, calls } = await fixture('expense', 1, true);
  const entries = () => calls.filter(([name]) => name === 'editor');
  controls.listFailure = true;
  await s.initialize();
  assert.equal(entries().length, 0);
  controls.listFailure = false;
  await s.initialize();
  assert.equal(s.modal.value, false);
  const [, route, options] = entries()[0];
  assert.equal(route, '/pages/finance/expense-edit');
  assert.equal(options.id, '');
  assert.equal(options.record.item, null);
  assert.equal(options.record.types[0].id, 'type');
  assert.equal(options.record.payments[0].id, 'type');
  await s.initialize();
  assert.equal(entries().length, 1);
});

test('支出第二页编辑原位更新，设备和备注不查询，改金额仅更新合计和统计', async () => {
  const { state: s, server, calls } = await fixture();
  await s.initialize();
  await s.load(false);
  const row = s.rows.value[65];
  s.edit(row);
  const [, , editor] = calls.at(-1);
  const before = calls.length;
  s.suspend(false);
  editor.saved({ id: row.id, deviceName: '模拟设备' });
  editor.saved({ id: row.id, remark: '模拟备注' });
  await s.resume(false);
  assert.equal(calls.length, before);
  assert.equal(s.rows.value[65].deviceName, '模拟设备');
  assert.equal(s.rows.value[65].remark, '模拟备注');
  s.suspend(false);
  server[65].bookkeepingAmount = 2.25;
  editor.saved({ id: row.id, bookkeepingAmount: 2.25 });
  await s.resume(false);
  assert.deepEqual(calls.slice(before), [['statistics', 'Month']]);
  assert.equal(s.totalAmount.value, '102.25');
  assert.equal(s.appliedWrites.expense, 3);
  assert.equal(s.page.value, 2);
  await s.load(false);
  assert.equal(s.rows.value.length, 101);
});

test('支出编辑改变排序后同步已浏览页，保留筛选和分页深度', async () => {
  const { state: s, server, calls } = await fixture();
  s.sort.value = '金额降序';
  s.filters.value.payTypeId = '9';
  await s.initialize();
  await s.load(false);
  s.edit(s.rows.value[72]);
  const [, , editor] = calls.at(-1);
  s.suspend(false);
  const [moved] = server.splice(72, 1);
  moved.bookkeepingAmount = 20;
  server.unshift(moved);
  editor.saved(moved);
  assert.equal(s.appliedWrites.expense, 0);
  await s.resume(true);
  assert.equal(s.page.value, 2);
  assert.equal(s.rows.value.length, 100);
  assert.equal(s.rows.value[0].id, moved.id);
  assert.equal(s.filters.value.payTypeId, '9');
  assert.equal(s.sort.value, '金额降序');
  await s.load(false);
  assert.deepEqual(s.rows.value.map(row => row.id), server.map(row => row.id));
});

test('支出标签批量写入在筛选补查完成前离页，不抵消刷新版本', async () => {
  const { state, controls } = await fixture();
  await state.initialize();
  const id = state.rows.value[0].id;
  state.tagMode.value = 'UNTAGGED';
  const pending = gate();
  controls.pendingList = pending;
  const result = state.applyTagBatch([{ id, tags: [{ id: '9007199254741093' }] }]);
  state.suspend();
  pending.resolve();
  await result;
  assert.equal(state.appliedWrites.expense, 0);
});
test('无筛选时批量修改只更新受影响行并记录已处理版本', async () => {
  const { state, calls } = await fixture();
  await state.initialize();
  const count = calls.length;
  const id = state.rows.value[0].id;
  await state.applyTagBatch([{ id, tags: [{ id: '9007199254741093' }] }]);
  assert.equal(state.rows.value[0].tags[0].id, '9007199254741093');
  assert.equal(state.rows.value[1].tags, undefined);
  assert.equal(calls.length, count);
  assert.equal(state.appliedWrites.expense, 1);
});

test('新增收入慢请求只提交一次，失败保留草稿，关闭后的迟到点击不会重复记账', async () => {
  const { state: s, server, calls, controls } = await fixture('income', 1);
  await s.initialize();
  s.edit();
  s.draft.value = { incomeDate: server[0].incomeDate, grossAmount: 200 };
  controls.pendingMutation = gate();
  controls.mutationFailure = true;
  const writing = s.save();
  await s.save();
  assert.equal(calls.filter(([name]) => name === 'save').length, 1);
  controls.pendingMutation.resolve();
  await writing;
  assert.equal(s.modal.value, true);
  assert.equal(s.draft.value.grossAmount, 200);
  assert.equal(s.formError.value, '模拟写入失败');
  controls.mutationFailure = false;
  await s.save();
  assert.equal(s.modal.value, false);
  await s.save();
  assert.equal(calls.filter(([name]) => name === 'save').length, 2);
  assert.equal(server.length, 2);
});
