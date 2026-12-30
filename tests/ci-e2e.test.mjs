import assert from 'node:assert/strict';
import test from 'node:test';
import planner from '../scripts/ci-e2e.cjs';

const { previousRun, changedFiles, createPlan, planForEvent } = planner;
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

test('公共代码或未知范围覆盖所有普通回归，不把整页巡检带回推送', () => {
  for (const changes of [null, ['src/components/FormField.uvue'], ['src/services/api.ts'],
    ['src/theme.json'], ['src/styles/spacing.json'], ['src/pages.json'], ['.github/workflows/ci.yml'],
    ['package-lock.json'], ['tests/e2e/support/geometry.js'], ['tests/e2e/deleted.spec.js'],
    ['src/pages/new-domain/index.uvue'], ['src/pages/finance/import.uvue', 'src/services/theme.ts']]) {
    const result = plan(changes);
    assert.equal(result.scope, 'full', JSON.stringify(changes));
    assert.deepEqual(result.counts, { core: 2, regular: 7 });
    assert.ok(!result.files.includes('qa-domains-all-pages.spec.js'));
    for (const name of result.files) {
      const matching = Object.entries(result.filters).filter(([, pattern]) => new RegExp(pattern).test('/repo/tests/e2e/' + name));
      assert.equal(matching.length, 1, name);
      assert.equal(matching[0][0], 'regular');
    }
  }
});

test('单业务覆盖文件名、跨页入口及同批改动 spec，不能只看推送末尾的文档', () => {
  const result = plan(['src/pages/finance/import.uvue', 'tests/e2e/time.spec.js', 'docs/变更说明.md']);
  assert.equal(result.scope, 'affected');
  assert.deepEqual(result.files, ['deep-link.spec.js', 'finance-import-file.spec.js', 'relative-route.spec.js', 'time.spec.js']);
  assert.deepEqual(result.counts, { core: 2, regular: 4 });
  assert.equal(result.jobs.length, 2);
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
  const get = artifacts => previousRun(before, 10, endpoint => {
    if (endpoint.startsWith('actions/workflows/ci.yml/')) return { workflow_runs: [
      { id: 111, run_number: 11, head_sha: 'c'.repeat(40), conclusion: 'success' },
      { id: 109, run_number: 9, head_sha: before, conclusion: 'cancelled' },
      { id: 108, run_number: 8, head_sha: planned, conclusion: 'failure' },
    ] };
    assert.equal(endpoint, 'actions/runs/108/artifacts?name=browser-plan-' + planned);
    return { artifacts };
  });
  const artifact = { name: 'browser-plan-' + planned, expired: false };
  assert.deepEqual(get([artifact]), { sha: planned, run: 108 });
  assert.equal(get([{ ...artifact, expired: true }]), null);
  assert.equal(get([{ ...artifact, name: 'browser-plan-' + before }]), null);
  assert.equal(get([]), null);
  assert.equal(previousRun('0'.repeat(40), 1, () => assert.fail('新分支无需查询')), null);
});

test('按实际用例数缩放分片，不启动空组，不接收收集错误和空核心清单', () => {
  const large = createPlan({ specs: [
    spec('auth.spec.js', true),
    ...Array.from({ length: 3000 }, () => spec('home-business-cards.spec.js')),
    ...Array.from({ length: 111 }, () => spec('qa-domains-all-pages.spec.js')),
  ] }, null, undefined, 'full');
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

test('每日巡检与普通回归互斥，手动验证取并集，混合文件中的核心用例只在核心分片执行', () => {
  const audit = ['qa-platform-all-pages', 'qa-records-all-pages', 'spacing-06', 'ui-fix-audit-matrix', 'web-parity-social'].map(s => s + '.spec.js');
  const regular = ['time', 'time-month-swipe', 'life-footprints', 'tab-bar', 'ui-fix-vault', 'device-bottom-spacing', 'admin-icon-audit'].map(s => s + '.spec.js');
  const mixed = { specs: [spec(audit[0], true), spec(regular[0], true), ...[...regular, ...audit].map(name => spec(name))] };
  const daily = planForEvent(mixed, { GITHUB_EVENT_NAME: 'schedule' });
  assert.deepEqual(daily.counts, { audit: audit.length });
  assert.deepEqual(daily.jobs, [{ suite: 'audit', shard: 1, total: 1 }]);
  assert.deepEqual(daily.files, audit);
  const push = planForEvent(mixed, { GITHUB_EVENT_NAME: 'push' });
  assert.deepEqual(push.files, regular);
  assert.deepEqual(push.counts, { core: 2, regular: regular.length });
  const manual = planForEvent(mixed, { GITHUB_EVENT_NAME: 'workflow_dispatch' });
  assert.deepEqual(manual.counts, { ...push.counts, ...daily.counts });
  for (const name of [...regular, ...audit]) {
    const file = '/repo/tests/e2e/' + name;
    const group = audit.includes(name) ? 'audit' : 'regular';
    assert.equal(new RegExp(daily.filters.audit).test(file), group === 'audit');
    assert.equal(new RegExp(push.filters.regular).test(file), group === 'regular');
    assert.equal(Object.values(manual.filters).filter(p => new RegExp(p).test(file)).length, 1);
  }
  assert.throws(() => planForEvent({ specs: [spec('time.spec.js', true), spec('time.spec.js')] },
    { GITHUB_EVENT_NAME: 'schedule' }), /巡检清单为空/);
  assert.throws(() => planForEvent(mixed, { GITHUB_EVENT_NAME: 'unrecognized' }), /未知的 CI 事件/);
});

test('普通提交按整次推送、PR 基线和新分支分叉点选测，主分支没有可靠基线时扩大普通覆盖', () => {
  const base = 'a'.repeat(40), head = 'b'.repeat(40), zero = '0'.repeat(40);
  const push = { GITHUB_EVENT_NAME: 'push', GITHUB_SHA: head, GITHUB_REF: 'refs/heads/main', BEFORE_SHA: base };
  const git = (...args) => {
    if (args[0] === 'merge-base' && args[1] !== '--is-ancestor') {
      assert.deepEqual(args, ['merge-base', 'refs/remotes/origin/main', head]);
      return base + '\n';
    }
    if (args[0] === 'merge-base') return '';
    assert.deepEqual(args.slice(-3), [base, head, '--']);
    return 'tests/e2e/time.spec.js\0tests/e2e/qa-domains-all-pages.spec.js\0';
  };
  for (const env of [push, { ...push, GITHUB_EVENT_NAME: 'pull_request' },
    ...[zero, base].map(PUSH_BEFORE => ({ ...push, GITHUB_REF: 'refs/heads/feature', BEFORE_SHA: '', PUSH_BEFORE }))]) {
    assert.deepEqual(planForEvent(report, env, git).counts, { core: 2, regular: 1 });
  }
  for (const env of [{ ...push, BEFORE_SHA: '', PUSH_BEFORE: base }, { ...push, FORCE_PUSH: 'true' }]) {
    assert.deepEqual(planForEvent(report, env, () => assert.fail('基线不可用')).counts, { core: 2, regular: 7 });
  }
  const newBranch = { ...push, GITHUB_REF: 'refs/heads/new', PUSH_BEFORE: zero };
  const empty = planForEvent(report, newBranch, (...args) => args[1] === 'refs/remotes/origin/main' ? head : '');
  assert.deepEqual(empty.counts, { core: 2 }, '分支刚从主分支创建且没有改动时只跑核心用例');
});

test('仅修改巡检和单测时仍运行全部核心，辅助文件沿多级依赖选出普通回归', () => {
  assert.deepEqual(plan(['tests/e2e/qa-domains-all-pages.spec.js', 'tests/e2e-maintenance-budget.json']).counts, { core: 2 });
  const sources = {
    'deep-link.spec.js': "require('./support/bridge')",
    'support/bridge.js': "require('./request.cjs')",
    'qa-domains-all-pages.spec.js': "require('./support/request.cjs'); require('./daily')",
  };
  const read = file => sources[file] || '';
  const helper = createPlan(report, ['tests/e2e/support/request.cjs'], read);
  assert.deepEqual(helper.files, ['deep-link.spec.js']);
  assert.deepEqual(helper.counts, { core: 2, regular: 1 });
  assert.deepEqual(createPlan(report, ['tests/e2e/daily.js'], read).counts, { core: 2 });
});

test('每日结果只与上一次同类运行对照，同一提交重复巡检仍按运行编号区分', () => {
  const sha = 'c'.repeat(40);
  const previous = previousRun('', 81, endpoint => {
    if (endpoint.startsWith('actions/workflows/')) {
      assert.match(endpoint, /event=schedule/);
      return { workflow_runs: [{ id: 550, run_number: 80, conclusion: 'failure', head_sha: sha }] };
    }
    return { artifacts: [{ name: 'browser-plan-' + sha, expired: false }] };
  }, 'schedule');
  assert.deepEqual(previous, { sha, run: 550 });
});
