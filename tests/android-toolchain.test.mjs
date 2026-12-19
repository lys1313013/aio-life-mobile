import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assertVaporVersion, gradleWrapperProperties } from '../scripts/android-toolchain.mjs';

test('DCloud 编译依赖、npm 锁文件和本地安装统一为 5.39 正式版', () => {
  const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
  const pkg = read('package.json');
  const { packages } = read('package-lock.json');
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (!name.startsWith('@dcloudio/') || name === '@dcloudio/types') continue;
    assert.equal(version, '3.0.0-5030920261208003', name);
    assert.equal(packages['node_modules/' + name].version, version, name);
    assert.equal(read('node_modules/' + name + '/package.json').version, version, name);
  }
});

test('5.39 原生资源要求 Vapor 字节码规则 2，拒绝旧编译器或旧规则混用', () => {
  const check = override => assertVaporVersion({
    'uni-app-x': { vapor: true, compilerVersion: '5.39', compilerRuleVersion: 2, ...override },
  });
  assert.doesNotThrow(() => check({}));
  for (const invalid of [{ vapor: false }, { compilerVersion: '5.32' }, { compilerRuleVersion: 1 }, { compilerRuleVersion: undefined }]) {
    assert.throws(() => check(invalid), /5\.39 Vapor/);
  }
});

test('5.39 SDK 的 Gradle 包固定使用官方 9.2.1-all 校验值，拒绝意外切换发行包', () => {
  const url = 'distributionUrl=https\\://mirrors.cloud.tencent.com/gradle/gradle-9.2.1-all.zip';
  const props = url + '\r\ndistributionSha256Sum=' + '0'.repeat(64) + '\r\n';
  const fixed = gradleWrapperProperties(props);
  assert.equal(fixed, url + '\r\ndistributionSha256Sum=f86344275d1b194688dd330abf9f6f2344cd02872ffee035f2d1ea2fd60cf7f3\r\n');
  assert.equal(gradleWrapperProperties(fixed), fixed);
  assert.throws(() => gradleWrapperProperties(url));
  assert.throws(() => gradleWrapperProperties(props.replace('-all.zip', '-bin.zip')));
});
