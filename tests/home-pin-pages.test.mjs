import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build, transform } from 'esbuild';
import { fileURLToPath } from 'node:url';

async function pageHarness(kind) {
  const path = kind === 'goal' ? 'tasks/goals' : 'records/anniversary';
  const source = await readFile(new URL(`../src/pages/${path}.uvue`, import.meta.url), 'utf8');
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  const js = (await transform(script, { loader: 'ts', format: 'esm' })).code.replace(/^import[\s\S]*?;\n/gm, '');
  const records = [{ id: '9223372036854775807', title: '模拟记录', isPinned: 0 }];
  const hooks = {}, writes = [], toasts = [];
  const editor = { value: null };
  let failPin = false, heldRead = null;
  const pin = async (id, isPinned) => {
    writes.push({ id, isPinned });
    if (failPin) throw new Error('模拟固定失败');
    return { ...records[0], isPinned };
  };
  const goalSource = await readFile(new URL('../src/services/goal-progress.ts', import.meta.url), 'utf8');
  const goalRules = await import('data:text/javascript;base64,' + Buffer.from(goalSource).toString('base64'));
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/services/records/anniversary-colors.ts', import.meta.url))],
    bundle: true, write: false, format: 'esm',
  });
  const { anniversaryColors } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
  const pinSource = await readFile(new URL('../src/services/records/record-pin.ts', import.meta.url), 'utf8');
  const pinCode = (await transform(pinSource, { loader: 'ts', format: 'esm' })).code
    .replace(/^import.*\n/gm, '').replace(/export \{[\s\S]*?\};/, '');
  const uni = { getWindowInfo: () => ({ windowWidth: 390 }), showToast: value => toasts.push(value) };
  const useRecordPin = new Function('reactive', 'uni', pinCode + 'return useRecordPin;')(value => value, uni);
  const fixture = { ...goalRules, anniversaryColors, useRecordPin,
    openRecordEditor(route, options) {
      assert.equal(route, '/pages/tasks/goal-edit');
      editor.value = options.record ? { ...options.record } : { isPinned: options.query === 'pinned=1' ? 1 : 0 };
    },
    ref: value => ({ value }), computed: fn => ({ get value() { return fn(); } }),
    onMounted: fn => { hooks.mount = fn; }, onLoad: fn => { hooks.load = fn; }, onShow: () => {}, onUnmounted: () => {},
    useWindowResize: () => {},
    defaultAnniversaryIcon: '🎁',
    useAppLayout: () => ({ appGridCell: () => ({}) }),
    usePageRefresh: load => load,
    createRecordScope: () => ({ wait: promise => promise }),
    fetchGoals: async () => heldRead || records, fetchEvents: async () => records,
    setGoalPinned: pin, setAnniversaryPinned: pin,
    goalTypes: ['日'], statusLabels: [], statuses: [],
    textTags: value => value || '', daysFromToday: () => 0,
    uni,
  };
  const api = new Function(...Object.keys(fixture), `${js}\nreturn { load, open, sortedRows, togglePin, isPinning, saved, deleted, ${kind === 'goal' ? '' : 'form,'} rows: ${kind === 'goal' ? 'goals' : 'rows'} };`)(...Object.values(fixture));
  if (kind === 'goal') api.form = editor;
  return { ...api, hooks, records, writes, toasts, holdRead: promise => { heldRead = promise; }, failPin: (value = true) => { failPin = value; } };
}

for (const kind of ['goal', 'anniversary']) {
  test(`${kind} 首页新增默认固定，编辑深链只打开一次并保留字符串 ID`, async () => {
    const page = await pageHarness(kind);
    page.hooks.load({ create: '1', home: '1' });
    page.hooks.mount?.();
    assert.equal(page.form.value.isPinned, 1);
    page.open();
    assert.equal(page.form.value.isPinned, 0);
    page.hooks.load({ editId: page.records[0].id });
    await page.load();
    assert.equal(page.form.value.id, '9223372036854775807');
    page.form.value = null;
    await page.load();
    assert.equal(page.form.value, null);
  });

  test(`${kind} 固定成功更新原行，失败保留原状态且可重试`, async () => {
    const page = await pageHarness(kind);
    await page.load();
    await page.togglePin(page.rows.value[0]);
    assert.deepEqual(page.writes[0], { id: '9223372036854775807', isPinned: 1 });
    assert.equal(page.rows.value[0].isPinned, 1);
    page.failPin();
    await page.togglePin(page.rows.value[0]);
    assert.equal(page.rows.value[0].isPinned, 1);
    assert.equal(page.isPinning(page.rows.value[0].id), false);
    assert.equal(page.toasts[0].title, '模拟固定失败');
    page.failPin(false);
    await page.togglePin(page.rows.value[0]);
    assert.equal(page.rows.value[0].isPinned, 0);
  });

  test(`${kind} 固定后排到前面，取消和失败都恢复原顺序`, async () => {
    const page = await pageHarness(kind);
    const second = { id: '2', title: '第二条', isPinned: 0 };
    page.records.push(second);
    await page.load();
    const ids = () => page.sortedRows.value.map(item => item.id);
    const original = ids();
    const pending = page.togglePin(second);
    assert.deepEqual(ids(), ['2', original[0]]);
    await pending;
    assert.deepEqual(ids(), ['2', original[0]]);
    await page.togglePin(second);
    assert.deepEqual(ids(), original);
    page.failPin();
    await page.togglePin(second);
    assert.deepEqual(ids(), original);
  });

  test(`${kind} 已删除记录深链不给出空白编辑表单`, async () => {
    const page = await pageHarness(kind);
    page.hooks.load({ editId: 'missing-record' });
    await page.load();
    assert.equal(page.form.value, null);
    assert.match(page.toasts[0].title, /已删除或不可访问/);
  });
}

test('目标保存或删除后，未完成的旧列表响应不得覆盖局部成功状态', async () => {
  const page = await pageHarness('goal'); await page.load();
  const old = { ...page.rows.value[0], title: '旧标题' };
  let resolve; const slow = new Promise(done => { resolve = done; }); page.holdRead(slow);
  const pending = page.load(); page.saved({ ...old, title: '新标题' }); resolve([old]); await pending;
  assert.equal(page.rows.value[0].title, '新标题');
  let finish; page.holdRead(new Promise(done => { finish = done; }));
  const pendingDelete = page.load();
  // 删除时列表仍在加载，页面会重新请求当前筛选结果。新请求不能复用删除前的快照。
  let refresh;
  page.holdRead(new Promise(done => { refresh = done; }));
  page.deleted(old.id);
  assert.deepEqual(page.rows.value, []);
  finish([old]); await pendingDelete;
  assert.deepEqual(page.rows.value, []);
  refresh([]); await new Promise(done => setImmediate(done));
  assert.deepEqual(page.rows.value, []);
});
