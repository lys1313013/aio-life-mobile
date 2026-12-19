import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

async function load(path) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(path, import.meta.url))],
    bundle: true,
    format: 'esm',
    write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

const { isRequired, missingRequired, requiredFields } = await load('../src/services/form-required.ts');

test('必填只拒绝缺失和空白，金额 0、布尔 false 和密码原文不丢失', () => {
  for (const grossAmount of [0, '0', false]) {
    assert.equal(missingRequired('income', { grossAmount, incomeDate: '2026-10-03', incomeTypeId: '7' }), false);
  }
  for (const grossAmount of [undefined, null, '', '  ']) {
    assert.equal(missingRequired('income', { grossAmount, incomeDate: '2026-10-03', incomeTypeId: '7' }), true);
  }
  assert.equal(missingRequired('password', { oldPassword: ' old ', password: ' ', confirm: ' ' }), false);
  assert.equal(isRequired('member', 'price'), false);
  assert.equal(isRequired('exercise', 'exerciseCount'), false);
  assert.equal(isRequired('activity', 'participants'), true);
  assert.equal(missingRequired('activity', { id: '1', title: '演出', venue: '剧场', participants: '' }), false);
});

test('订阅标记字段与实际保存校验一致，非必填金额保留 null 和 0', async () => {
  const { memberPayload } = await load('../src/services/records/contracts.ts');
  const form = { name: '模拟订阅', expiryDate: '2026-12-01', price: 0, monthlyAmount: '' };
  for (const field of requiredFields('member')) {
    assert.equal(isRequired('member', field), true);
    assert.throws(() => memberPayload({ ...form, [field]: '  ' }), /名称和到期日期/);
  }
  assert.equal(memberPayload(form).price, 0);
  assert.equal(memberPayload(form).monthlyAmount, null);
});

test('编辑阅读和观影只提交已改动的封面，移除时显式清空', async () => {
  const { libraryDraft, movieDraft, libraryPayload, setLibraryCover } = await load('../src/pages/records/services/library-form.ts');
  const fileId = '6256d79c-07ba-499c-82f6-000000000001';
  const replacement = '6256d79c-07ba-499c-82f6-000000000002';
  for (const movie of [false, true]) {
    const draft = movie ? movieDraft : libraryDraft;
    const form = draft({ id: '9007199254740993', title: '模拟条目', type: 1, status: 'in_progress',
      fileId, currentProgress: 23, finishDate: '2026-12-10', rating: 3 });
    form.status = 'completed';
    const unchanged = libraryPayload(form, movie);
    assert.deepEqual(unchanged, { id: form.id, status: 'completed' });
    form.currentProgress = 0;
    form.finishDate = null;
    form.rating = null;
    assert.deepEqual(libraryPayload(form, movie), {
      id: form.id, status: 'completed', currentProgress: 0, finishDate: null, ...(movie ? { rating: null } : {}),
    });
    setLibraryCover(form, [{ id: replacement }]);
    assert.equal(libraryPayload(form, movie).fileId, replacement);
    setLibraryCover(form, []);
    assert.equal(libraryPayload(form, movie).fileId, null);
    const empty = draft({ id: '9007199254740994', title: '无图条目', fileId: null });
    assert.equal('fileId' in libraryPayload(empty, movie), false);
  }
});

test('绑定凭证根据平台和新增编辑状态切换，编辑留空不覆盖凭证', async () => {
  const { bindingPayload } = await load('../src/pages/profile-settings/services/profile-contract.ts');
  for (const platform of ['weread', 'shanbay']) {
    const form = { platform, platformUsername: '', accessToken: '' };
    assert.equal(isRequired('binding', 'accessToken', form), true);
    assert.equal(isRequired('binding', 'platformUsername', form), false);
    assert.throws(() => bindingPayload(form), /API Key/);
    const edit = { ...form, id: '9' };
    assert.equal(isRequired('binding', 'accessToken', edit), false);
    assert.equal('accessToken' in bindingPayload(edit), false);
  }
  assert.equal(isRequired('binding', 'platformUsername', { platform: 'github' }), true);
  assert.equal(isRequired('binding', 'accessToken', { platform: 'github' }), false);
});

test('银行卡二选一、二级密码恢复与初次设置的标记随条件变化', () => {
  assert.equal(missingRequired('card', { bankId: '', customBankName: '' }), true);
  assert.equal(missingRequired('card', { bankId: '', customBankName: '模拟银行' }), false);
  assert.equal(missingRequired('card', { bankId: '9', customBankName: '' }), false);
  assert.equal(isRequired('card', 'customBankName', { bankId: '9' }), false);
  assert.deepEqual(requiredFields('security', { mode: 'menus' }), ['password']);
  assert.deepEqual(requiredFields('security', { mode: 'recovery' }), ['password', 'confirmation', 'code']);
  assert.equal(isRequired('security', 'oldPassword', { mode: 'password', hasPassword: true }), true);
  assert.equal(isRequired('security', 'oldPassword', { mode: 'password', hasPassword: false }), false);
  assert.equal(isRequired('vaultUnlock', 'confirm', { initialized: true }), false);
});

test('MCP 根 schema 引用的必填标记与执行校验一致，嵌套 required 不被覆盖', async () => {
  const { toolFields, buildToolArguments } = await load('../src/pages/mcp/services/mcp-schema.ts');
  const schema = { $ref: '#/$defs/input', $defs: { input: {
    type: 'object', required: ['enabled', 'count', 'options'], properties: {
      enabled: { type: 'boolean' }, count: { type: 'number' },
      options: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
      note: { type: 'string' },
    },
  } } };
  const fields = toolFields(schema);
  assert.deepEqual(fields.filter(field => field.isRequired).map(field => field.name), ['enabled', 'count', 'options']);
  assert.deepEqual(fields.find(field => field.name === 'options').required, ['name']);
  assert.throws(() => buildToolArguments(schema, { count: 0, options: '{"name":"模拟"}' }), /enabled/);
  assert.deepEqual(buildToolArguments(schema, { enabled: false, count: 0, options: '{"name":"模拟"}' }), {
    enabled: false, count: 0, options: { name: '模拟' },
  });
});
