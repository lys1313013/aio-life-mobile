import { withFormRequired } from './helpers/form-required-source.mjs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const options = await readFile(new URL('../src/services/binding-platforms.ts', import.meta.url), 'utf8');
const source = await readFile(new URL('../src/pages/profile-settings/services/profile-contract.ts', import.meta.url), 'utf8');
const { bindingPayload, readBindings, platforms } = await import(`data:text/javascript;base64,${Buffer.from(withFormRequired(source
  .replace(/^import .*binding-platforms.*$/m, options)
  .replace(/^export .*binding-platforms.*$/m, ''))).toString('base64')}`);

test('绑定保留长 ID，拒绝数字 ID，丢弃凭证和服务端元数据', () => {
  const id = '9223372036854775807';
  assert.deepEqual(readBindings([{ id, platform: 'github', enabled: false, platformUsername: 'demo', accessToken: 'secret-fixture', metaJson: '{}' }]), [{ id, platform: 'github', enabled: false, platformUsername: 'demo' }]);
  assert.throws(() => readBindings([{ id, platform: 'github', enabled: 0 }]), /绑定信息异常/);
  assert.throws(() => readBindings([{ id: 123, platform: 'github', enabled: true }]), /绑定信息异常/);
});
test('编辑留空保留凭证，不能把旧平台凭证传到新平台', () => {
  assert.deepEqual(bindingPayload({ id: '99', platform: 'github', platformUsername: ' demo ', accessToken: ' ' }), { id: '99', platform: 'github', platformUsername: 'demo' });
  assert.deepEqual(bindingPayload({ platform: 'duolingo', platformUsername: ' learner ', accessToken: 'stale-fixture' }), { platform: 'duolingo', platformUsername: 'learner' });
  assert.deepEqual(bindingPayload({ platform: 'csdn', platformUsername: 'demo', accessToken: 'stale-fixture' }), { platform: 'csdn', platformUsername: 'demo' });
});
test('绑定平台均有契约校验，微信读书新建必需 Key，编辑可保留', () => {
  for (const platform of platforms.filter(p => !['weread', 'shanbay'].includes(p.value))) assert.throws(() => bindingPayload({ platform: platform.value, platformUsername: ' ', accessToken: '' }), /请输入账号/);
  assert.throws(() => bindingPayload({ platform: 'weread', platformUsername: '', accessToken: '' }), /API Key/);
  assert.deepEqual(bindingPayload({ id: '9', platform: 'weread', platformUsername: '', accessToken: '' }), { id: '9', platform: 'weread' });
  const shanbay = { platform: 'shanbay', platformUsername: 'obsolete-fixture-id', accessToken: '' };
  assert.throws(() => bindingPayload(shanbay), /扇贝单词 API Key/);
  assert.deepEqual(bindingPayload({ ...shanbay, accessToken: ' fixture-key ' }), { platform: 'shanbay', accessToken: 'fixture-key' });
  assert.deepEqual(bindingPayload({ ...shanbay, id: '9' }), { id: '9', platform: 'shanbay' });
});
