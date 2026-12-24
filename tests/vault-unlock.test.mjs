import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { transformSync } from 'esbuild';
import { computed, effectScope, reactive, ref, watch } from 'vue';

// 执行真实页面脚本，只替换网络、加密耗时和平台 I/O。
const source = (await readFile(new URL('../src/pages/vault/index.uvue', import.meta.url), 'utf8'))
  .split('<script setup lang="ts">')[1].split('</script>')[0]
  .replace(/import[\s\S]*?from\s*['"][^'"]+['"];?/g, '');
const clipboardSource = (await readFile(new URL('../src/services/use-clipboard-copy.ts', import.meta.url), 'utf8'))
  .replace(/^import .* from 'vue'/m, '').replace('export function', 'function');
const createPage = new Function('ref', 'computed', 'watch', 'onShow', 'onHide', 'onUnload',
  'useAppLayout', 'session', 'restoreSession', 'request', 'isVaultKey', 'unlockVault', 'decryptSecret', 'missingRequired', 'uni',
  transformSync(clipboardSource + '\n' + source, { loader: 'ts' }).code
    + '\nreturn { rows, ready, error, master, password, unlocking, saving, formError, copyingId, copiedId, askUnlock, unlock, copyPassword, load, lock, edit, closeEditor, form, editing, detailLoading, detailError };');

const wrapped = 'k1.' + 'a'.repeat(64) + '.' + 'b'.repeat(120);

function fixture(t, count = 100) {
  const scope = effectScope();
  t.after(() => scope.stop());
  const hooks = {}, calls = [], clipboard = [], toasts = [];
  const session = reactive({ token: 'vault-fixture-token' });
  const rows = Array.from({ length: count }, (_, i) => ({
    id: String(9007199254740993n + BigInt(i)), title: '模拟密码' + i,
    password: 'cipher-' + i, salt: '02'.repeat(32),
  }));
  const control = { wrappedKey: wrapped, pending: null, failCopy: false, onWrite: null };
  const page = scope.run(() => createPage(ref, computed, watch,
    fn => { hooks.show = fn; }, fn => { hooks.hide = fn; }, fn => { hooks.unload = fn; },
    () => ({}), session, () => {},
    async path => {
      if (path === '/password/key') return { ownerId: '1', wrappedKey: control.wrappedKey };
      if (path === '/password/list') return rows;
      return rows.find(row => path === '/password/' + row.id);
    },
    value => value === wrapped,
    async (key, ownerId, cipher) => {
      calls.push({ cipher, key, ownerId });
      if (key !== 'fixture-master') throw new Error('模拟密钥验证失败');
      return 'fixture-data-key';
    },
    async (cipher, key, salt) => {
      calls.push({ cipher, key, salt });
      if (control.pending) await control.pending;
      if (key !== 'fixture-data-key') throw new Error('模拟解密失败');
      return cipher.replace('cipher-', 'secret-');
    },
    (_kind, value) => !value.password,
    {
      setClipboardData(options) {
        if (control.onWrite) return control.onWrite(options);
        if (control.failCopy) options.fail();
        else { clipboard.push(options.data); options.success(); }
      },
      showToast: options => toasts.push(options.title),
    }));
  t.after(() => page.lock());
  return { page, hooks, calls, clipboard, toasts, session, control, rows };
}

test('百条密码解锁只验证一次，刷新不解密全库，明文不写入列表', async t => {
  const f = fixture(t), p = f.page;
  await p.load(); p.askUnlock(); p.password.value = 'fixture-master';
  await p.unlock();
  assert.equal(p.master.value, 'fixture-data-key');
  assert.equal(p.unlocking.value, false);
  assert.deepEqual(f.calls, [{ cipher: wrapped, key: 'fixture-master', ownerId: '1' }]);
  await p.load();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(p.rows.value, f.rows);
  await p.copyPassword(f.rows[99].id);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].cipher, 'cipher-99');
  assert.deepEqual(f.clipboard, ['secret-99']);
  assert.deepEqual(p.rows.value, f.rows);
});

test('复制触发解锁后只解密目标密码；错误主密码保留弹窗且不复制', async t => {
  const f = fixture(t), p = f.page;
  await p.load(); await p.copyPassword(f.rows[1].id);
  p.password.value = 'wrong-fixture'; await p.unlock();
  assert.equal(p.unlocking.value, true);
  assert.equal(p.master.value, '');
  assert.match(p.formError.value, /主密码不正确/);
  assert.deepEqual(f.clipboard, []);
  f.calls.length = 0;
  p.password.value = 'fixture-master'; await p.unlock();
  assert.deepEqual(f.calls.map(call => call.cipher), [wrapped, 'cipher-1']);
  assert.deepEqual(f.clipboard, ['secret-1']);
  assert.equal(p.copyingId.value, '');
});

for (const reason of ['lock', 'hide', 'logout']) {
  test(`密码解密期间 ${reason} 阻止迟到的剪贴板写入`, async t => {
    const f = fixture(t), p = f.page;
    await p.load(); p.master.value = 'fixture-data-key';
    let release;
    f.control.pending = new Promise(resolve => { release = resolve; });
    const pending = p.copyPassword(f.rows[1].id);
    assert.equal(p.copyingId.value, f.rows[1].id);
    await p.copyPassword(f.rows[1].id);
    assert.equal(f.calls.length, 1);
    if (reason === 'lock') p.lock();
    if (reason === 'hide') f.hooks.hide();
    if (reason === 'logout') f.session.token = '';
    release(); await pending;
    assert.deepEqual(f.clipboard, []);
    assert.equal(p.copyingId.value, '');
  });
}

test('剪贴板失败后保留解锁状态并允许重试', async t => {
  const f = fixture(t), p = f.page;
  await p.load(); p.master.value = 'fixture-data-key'; f.control.failCopy = true;
  await p.copyPassword(f.rows[1].id);
  assert.deepEqual(f.toasts, ['复制失败，请重试']);
  assert.equal(p.copyingId.value, '');
  assert.equal(p.copiedId.value, '');
  f.control.failCopy = false;
  await p.copyPassword(f.rows[1].id);
  assert.deepEqual(f.clipboard, ['secret-1']);
});

test('只有最近复制成功的密码显示对勾，再次复制重新计时', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t, 2), p = f.page;
  await p.load();
  p.master.value = 'fixture-data-key';
  await p.copyPassword(f.rows[0].id);
  assert.equal(p.copiedId.value, f.rows[0].id);
  t.mock.timers.tick(1000);
  await p.copyPassword(f.rows[1].id);
  t.mock.timers.tick(500);
  assert.equal(p.copiedId.value, f.rows[1].id);
  t.mock.timers.tick(1000);
  assert.equal(p.copiedId.value, '');
});

test('锁定后迟到的剪贴板回调不覆盖重新解锁后的复制反馈', async t => {
  const f = fixture(t, 2), p = f.page;
  await p.load();
  p.master.value = 'fixture-data-key';
  let startWrite;
  const started = new Promise(resolve => { startWrite = resolve; });
  f.control.onWrite = startWrite;
  const firstCopy = p.copyPassword(f.rows[0].id);
  const write = await started;
  assert.equal(p.copiedId.value, '');
  p.lock();
  p.master.value = 'fixture-data-key';
  f.control.onWrite = null;
  await p.copyPassword(f.rows[1].id);
  write.success();
  await firstCopy;
  assert.equal(p.copiedId.value, f.rows[1].id);
});

for (const reason of ['close', 'lock', 'hide', 'logout']) {
  test(`详情解密期间 ${reason} 后忽略原记录的明文`, async t => {
    const f = fixture(t, 2), p = f.page;
    await p.load();
    p.master.value = 'fixture-data-key';
    let release;
    f.control.pending = new Promise(resolve => { release = resolve; });
    const first = p.edit(f.rows[0]);
    await Promise.resolve();
    assert.equal(p.editing.value, true);
    assert.equal(p.detailLoading.value, true);
    if (reason === 'close') {
      p.closeEditor();
      f.control.pending = null;
      await p.edit(f.rows[1]);
    }
    if (reason === 'lock') p.lock();
    if (reason === 'hide') f.hooks.hide();
    if (reason === 'logout') f.session.token = '';
    release();
    await first;
    assert.equal(p.editing.value, reason === 'close');
    assert.equal(p.detailLoading.value, false);
    assert.equal(p.detailError.value, '');
    if (reason === 'close') assert.equal(p.form.value.password, 'secret-1');
    else assert.deepEqual(p.form.value, {});
  });
}

test('缺少密钥且存在密码记录时不允许把现有密码库当作新库初始化', async t => {
  const { page, control } = fixture(t, 1);
  control.wrappedKey = null;
  await page.load();
  assert.equal(page.ready.value, false);
  assert.match(page.error.value, /密钥状态异常/);
  page.askUnlock();
  assert.equal(page.unlocking.value, false);
  control.wrappedKey = wrapped;
  await page.load();
  assert.equal(page.ready.value, true);
  assert.equal(page.error.value, '');
});
