import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { transformSync } from 'esbuild';
import { computed, effectScope, reactive, ref, watch } from 'vue';
import vaultFixture from './e2e/fixtures-vault.js';

// 执行真实页面脚本，只替换网络、加密耗时和平台 I/O。
const source = (await readFile(new URL('../src/pages/vault/index.uvue', import.meta.url), 'utf8'))
  .split('<script setup lang="ts">')[1].split('</script>')[0]
  .replace(/import[\s\S]*?from\s*['"][^'"]+['"];?/g, '');
const clipboardSource = (await readFile(new URL('../src/services/use-clipboard-copy.ts', import.meta.url), 'utf8'))
  .replace(/^import .* from 'vue'/m, '').replace('export function', 'function');
const payload = await readFile(new URL('../src/services/api-payload.ts', import.meta.url), 'utf8');
const code = transformSync(payload, { loader: 'ts', format: 'esm' }).code;
const { changedFields, minimalRequestPayload } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const createPage = new Function('ref', 'computed', 'watch', 'onShow', 'onHide', 'onUnload',
  'useAppLayout', 'session', 'restoreSession', 'request', 'isVaultKey', 'unlockVault', 'decryptSecret', 'missingRequired', 'uni',
  'changedFields', 'encryptSecret', 'newSalt',
  transformSync(clipboardSource + '\n' + source, { loader: 'ts' }).code
    + '\nreturn { rows, ready, error, master, password, unlocking, saving, formError, copyingId, copiedId, askUnlock, unlock, copyPassword, load, lock, edit, save, closeEditor, form, editing, detailLoading, detailError };');

const wrapped = 'k1.' + 'a'.repeat(64) + '.' + 'b'.repeat(120);

function fixture(t, count = 100) {
  const scope = effectScope();
  t.after(() => scope.stop());
  const hooks = {}, calls = [], clipboard = [], toasts = [], writes = [], encryptions = [];
  const session = reactive({ token: 'vault-fixture-token' });
  const rows = Array.from({ length: count }, (_, i) => ({
    id: String(9007199254740993n + BigInt(i)), title: '模拟密码' + i,
    password: 'cipher-' + i, salt: '02'.repeat(32),
  }));
  const control = { wrappedKey: wrapped, pending: null, failCopy: false, onWrite: null };
  const page = scope.run(() => createPage(ref, computed, watch,
    fn => { hooks.show = fn; }, fn => { hooks.hide = fn; }, fn => { hooks.unload = fn; },
    () => ({}), session, () => {},
    async (path, method, body) => {
      if (method === 'PUT' || method === 'POST') {
        writes.push({ path, method, body: minimalRequestPayload(path, method, body) });
        if (control.conflict) throw new Error('密码或备注已被修改，请重新打开核对');
        return true;
      }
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
    async (cipher, key, salt, field) => {
      calls.push({ cipher, key, salt });
      if (control.pending) await control.pending;
      if (key !== 'fixture-data-key') throw new Error('模拟解密失败');
      if (control.decrypt) return control.decrypt(cipher, field);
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
    }, changedFields, async (value, _key, _salt, field = 'password') => {
      encryptions.push(field);
      if (control.pending) await control.pending;
      return 'encrypted-' + value;
    }, async () => 'fixture-salt'));
  t.after(() => page.lock());
  return { page, hooks, calls, clipboard, toasts, session, control, rows, writes, encryptions };
}

test('仅改标题和取消收藏时不加密，不提交未动字段，无变化不写入', async t => {
  const f = fixture(t, 1), p = f.page, row = f.rows[0];
  Object.assign(row, { favorite: true, username: 'user', remark: 'cipher-note' });
  await p.load(); p.master.value = 'fixture-data-key';
  await p.edit(row); await p.save();
  assert.equal(f.writes.length, 0);
  await p.edit(row);
  p.form.value.title = '标题';
  p.form.value.favorite = false;
  await p.save();
  assert.deepEqual(f.writes, [{ path: '/password/' + row.id, method: 'PUT', body: { title: '标题', favorite: false } }]);
  assert.deepEqual(f.encryptions, []);
});

test('另一端已改密码，旧详情仅改标题后仍可解密新密码和原备注', async t => {
  const f = fixture(t, 1), p = f.page, row = f.rows[0];
  const { encrypt, decrypt, salt } = vaultFixture.fixtureVault('mock-master-only', '1');
  f.control.decrypt = decrypt;
  Object.assign(row, { salt, password: encrypt('旧密码'), remark: encrypt('备注', 'remark') });
  await p.load(); p.master.value = 'fixture-data-key';
  await p.edit(row);
  assert.equal(p.form.value.password, '旧密码');
  row.password = encrypt('新密码');
  p.form.value.title = '更新标题';
  await p.save();
  assert.deepEqual(f.writes[0].body, { title: '更新标题' });
  Object.assign(row, f.writes[0].body);
  assert.equal(decrypt(row.password), '新密码');
  assert.equal(decrypt(row.remark, 'remark'), '备注');
});

test('密码修改和清空备注需分别携带原密文，冲突保留输入且重试复用密文', async t => {
  const f = fixture(t, 1), p = f.page, row = f.rows[0];
  row.remark = 'cipher-note';
  await p.load(); p.master.value = 'fixture-data-key';
  await p.edit(row);
  p.form.value.password = 'updated';
  p.form.value.remark = '';
  f.control.conflict = true;
  await p.save();
  assert.equal(p.form.value.password, 'updated');
  assert.match(p.formError.value, /重新打开/);
  f.control.conflict = false;
  await p.save();
  const patch = { password: 'encrypted-updated', previousPassword: row.password, previousRemark: row.remark, remark: null, salt: row.salt };
  assert.deepEqual(f.writes.map(w => w.body), [patch, patch]);
  assert.deepEqual(f.encryptions, ['password']);
  assert.equal(p.editing.value, false);
});

test('原无备注显式提交空快照，清空网站不影响密码', async t => {
  const f = fixture(t, 1), p = f.page, row = f.rows[0];
  row.website = 'fixture';
  await p.load(); p.master.value = 'fixture-data-key';
  await p.edit(row);
  p.form.value.remark = 'added';
  p.form.value.website = '';
  await p.save();
  assert.deepEqual(f.writes[0].body, { website: null, previousRemark: null, remark: 'encrypted-added', salt: row.salt });
  assert.deepEqual(f.encryptions, ['remark']);
});

test('加密时锁定不提交，重新解锁新增不复用原编辑快照', async t => {
  const f = fixture(t, 1), p = f.page;
  await p.load(); p.master.value = 'fixture-data-key';
  await p.edit(f.rows[0]);
  let release;
  f.control.pending = new Promise(resolve => { release = resolve; });
  p.form.value.password = 'cancelled';
  const saving = p.save();
  p.lock(); release(); await saving;
  assert.deepEqual(f.writes, []);
  p.master.value = 'fixture-data-key';
  p.edit();
  p.form.value.title = '新增';
  p.form.value.password = 'new';
  f.control.conflict = true;
  await p.save();
  f.control.conflict = false;
  await p.save();
  const body = {
    title: '新增', password: 'encrypted-new', salt: 'fixture-salt', username: null, website: null,
    category: '其他', favorite: false, remark: null,
  };
  assert.deepEqual(f.writes.map(w => w.body), [body, body]);
  assert.deepEqual(f.encryptions, ['password', 'password']);
});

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
