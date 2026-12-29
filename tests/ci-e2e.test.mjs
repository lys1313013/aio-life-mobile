import assert from 'node:assert/strict';
import test from 'node:test';
import planner from '../scripts/ci-e2e.cjs';

const { previousBase, changedFiles, createPlan } = planner;
const spec = (file, core = false) => ({ file, tags: core ? ['core'] : [], tests: [{}] });
const report = {
  suites: [
    { specs: [spec('auth.spec.js', true), spec('auth.spec.js'), spec('time.spec.js', true)] },
    { suites: [{ specs: [
      spec('time.spec.js'), spec('finance-import-file.spec.js'), spec('qa-domains-all-pages.spec.js'),
      spec('deep-link.spec.js'), spec('relative-route.spec.js'), spec('new.feature.spec.js'), spec('new-feature.spec.js'),
    ] }] },
  ],
};
const plan = changes => createPlan(report, changes, file => ({
  'deep-link.spec.js': "page.goto('/#/pages/finance/import')",
  'relative-route.spec.js': "const route = 'finance/cards';",
})[file] || '');

test('公共代码、未知范围和手动或 PR 完整收集，新文件也自动入组', () => {
  for (const changes of [null, [], ['src/components/FormField.uvue'], ['src/services/api.ts'],
    ['src/theme.json'], ['src/styles/spacing.json'], ['src/pages.json'], ['.github/workflows/ci.yml'],
    ['package-lock.json'], ['tests/e2e/support/geometry.js'], ['tests/e2e/deleted.spec.js'],
    ['src/pages/new-domain/index.uvue'], ['src/pages/finance/import.uvue', 'src/services/theme.ts']]) {
    const result = plan(changes);
    assert.equal(result.scope, 'full', JSON.stringify(changes));
    assert.deepEqual(result.counts, { core: 2, regular: 6, audit: 2 });
    for (const name of result.files) {
      const matching = Object.entries(result.filters).filter(([, pattern]) => new RegExp(pattern).test('/repo/tests/e2e/' + name));
      assert.equal(matching.length, 1, name);
      assert.equal(matching[0][0], /^(?:qa-|time\.)/.test(name) ? 'audit' : 'regular');
    }
  }
});

test('单业务覆盖文件名、跨页入口及同批改动 spec，不能只看推送末尾的文档', () => {
  const result = plan(['src/pages/finance/import.uvue', 'tests/e2e/time.spec.js', 'docs/变更说明.md']);
  assert.equal(result.scope, 'affected');
  assert.deepEqual(result.files, ['deep-link.spec.js', 'finance-import-file.spec.js', 'qa-domains-all-pages.spec.js', 'relative-route.spec.js', 'time.spec.js']);
  assert.deepEqual(result.counts, { core: 2, regular: 3, audit: 2 });
  assert.equal(result.jobs.length, 3);
  const union = plan(['src/pages/finance/import.uvue', 'src/pages/time/TimeTab.uvue', 'tests/e2e/time.spec.js']);
  assert.equal(union.scope, 'affected');
  assert.deepEqual(union.files, result.files);
  assert.equal(plan(['src/pages/about/index.uvue']).scope, 'full', '没有业务用例时不得悄悄跳过');
  assert.deepEqual(plan(['README.md', 'tests/finance.test.mjs']).jobs, [{ suite: 'core', shard: 1, total: 1 }]);
  const single = plan(['tests/e2e/new.feature.spec.js']);
  assert.deepEqual(single.counts, { core: 2, regular: 1 });
  assert.doesNotMatch('/repo/tests/e2e/new-feature.spec.js', new RegExp(single.filters.regular));
});

test('通过底栏、嵌套辅助文件和共享路由进入的流程纳入选测，递归不越出 E2E 目录', () => {
  const files = {
    'tap.spec.js': "page.locator('uni-tabbar').getByText(label).click()",
    'browse.spec.js': "require('./support/browse')",
    'support/browse.js': "require('../links.js'); require('../../src/styles/theme.js')",
    'links.js': "require('./support/browse'); const route = 'finance/cards'; page.locator('uni-tabbar')",
    'other.spec.js': "page.goto('/#/pages/tasks/todo')",
  };
  const specs = Object.keys(files).filter(file => file.endsWith('.spec.js'));
  const selected = area => planner.selectFiles(['src/pages/' + area + '/index.uvue'], specs, name => {
    assert.ok(Object.hasOwn(files, name), name);
    return files[name];
  }).files;
  for (const area of ['home', 'life', 'profile', 'time']) {
    assert.deepEqual(selected(area), ['browse.spec.js', 'tap.spec.js']);
  }
  assert.deepEqual(selected('finance'), ['browse.spec.js']);
  assert.deepEqual(selected('tasks'), ['other.spec.js']);
  const missing = planner.selectFiles(['src/pages/tasks/index.uvue'], specs, name => {
    if (name === 'links.js') throw Object.assign(new Error('目录入口'), { code: 'ENOENT' });
    return files[name];
  });
  assert.equal(missing.scope, 'full');
});

test('上游取消时纳入中间提交，允许有浏览器计划的失败运行，排除重跑时更新的提交和失效计划', () => {
  const before = 'a'.repeat(40), planned = 'b'.repeat(40);
  const get = artifacts => previousBase(before, 10, endpoint => {
    if (endpoint.startsWith('actions/workflows/ci.yml/')) return { workflow_runs: [
      { id: 111, run_number: 11, head_sha: 'c'.repeat(40), conclusion: 'success' },
      { id: 109, run_number: 9, head_sha: before, conclusion: 'cancelled' },
      { id: 108, run_number: 8, head_sha: planned, conclusion: 'failure' },
    ] };
    assert.equal(endpoint, 'actions/runs/108/artifacts?name=browser-plan-' + planned);
    return { artifacts };
  });
  const artifact = { name: 'browser-plan-' + planned, expired: false };
  assert.equal(get([artifact]), planned);
  assert.equal(get([{ ...artifact, expired: true }]), null);
  assert.equal(get([{ ...artifact, name: 'browser-plan-' + before }]), null);
  assert.equal(get([]), null);
  assert.equal(previousBase('0'.repeat(40), 1, () => assert.fail('新分支无需查询')), null);
});

test('按实际用例数缩放分片，不启动空组，不接收收集错误和空核心清单', () => {
  const large = createPlan({ specs: [
    spec('auth.spec.js', true),
    ...Array.from({ length: 3000 }, () => spec('home-business-cards.spec.js')),
    ...Array.from({ length: 111 }, () => spec('time.spec.js')),
  ] }, null);
  assert.deepEqual(large.jobs.filter(job => job.suite === 'regular').map(job => job.shard), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(large.jobs.slice(-2), [{ suite: 'audit', shard: 1, total: 2 }, { suite: 'audit', shard: 2, total: 2 }]);
  assert.throws(() => createPlan({ errors: [{ message: '语法错误' }] }, null), /语法错误/);
  assert.throws(() => createPlan({ specs: [spec('auth.spec.js')] }, null), /清单为空/);
});

test('Git 比较覆盖整次推送和重命名两端，缺少基线或无法比较时回到全量', () => {
  const before = 'a'.repeat(40), sha = 'b'.repeat(40);
  const git = (...args) => {
    if (args[0] === 'merge-base') {
      assert.deepEqual(args, ['merge-base', '--is-ancestor', before, sha]);
      return '';
    }
    assert.deepEqual(args, ['diff', '--no-renames', '--name-only', '-z', before, sha, '--']);
    return '原文件.js\0new name.js\0README.md\0';
  };
  assert.deepEqual(changedFiles(before, sha, git), ['原文件.js', 'new name.js', 'README.md']);
  assert.equal(changedFiles(sha, before, () => { throw Error('not an ancestor'); }), null);
  assert.equal(changedFiles('0'.repeat(40), sha, git), null);
  assert.equal(changedFiles(undefined, sha, git), null);
});
