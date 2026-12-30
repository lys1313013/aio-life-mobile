import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import diagnostics from './e2e/support/diagnostics.cjs';
import Reporter from '../scripts/e2e-summary-reporter.cjs';

test('诊断路径去掉查询值、片段参数和动态 ID，不收集凭据或正文', () => {
  assert.equal(diagnostics.safePath('https://example.test/api/users/9223372036854775807?token=secret'), '/api/users/:value');
  assert.equal(diagnostics.safePath('https://example.test/#/pages/auth/policy?email=private@example.test'), '/pages/auth/policy');
  assert.equal(diagnostics.safePath('https://example.test/api/user/private%40example.test'), '/api/user/:value');
  assert.equal(diagnostics.safePath('invalid'), '(unknown)');
});

test('请求记录有界，并区分 HTTP 响应、请求结束和仍未结束的请求', () => {
  const recorder = diagnostics.createRecorder(3);
  const request = { url: () => 'https://example.test/api/auth/legal?private=secret', method: () => 'GET' };
  const other = { url: () => 'https://example.test/api/goals', method: () => 'GET' };
  recorder.request(request);
  recorder.response({ request: () => request, status: () => 403 });
  assert.equal(recorder.snapshot().pending.length, 1);
  recorder.finish(request, true);
  recorder.request(other);
  const snapshot = recorder.snapshot();
  assert.equal(snapshot.events.length, 3);
  assert.equal(snapshot.dropped, 1);
  assert.deepEqual(snapshot.events.map(event => event.type), ['response', 'requestfailed', 'request']);
  assert.deepEqual(snapshot.pending.map(event => event.path), ['/api/goals']);
  assert.ok(!JSON.stringify(snapshot).includes('secret'));
  recorder.finish(other);
  assert.equal(recorder.snapshot().pending.length, 0);
});

function fakeTest(title, { line = 20, declaration = 10, outcome = 'unexpected', results } = {}) {
  return {
    titlePath: () => [title], expectedStatus: 'passed', outcome: () => outcome,
    location: { file: '/repo/tests/e2e/example.spec.js', line: declaration, column: 1 },
    results: results || [{ status: 'failed', retry: 0, attachments: [], steps: [{
      titlePath: () => ['打开协议', 'expect.toBeVisible'], category: 'expect', error: {}, steps: [],
      location: { file: '/repo/tests/e2e/example.spec.js', line, column: 3 },
    }] }],
  };
}

test('矩阵同一失败位置归组，但不同断言和不同测试声明不合并', () => {
  const suite = { allTests: () => [fakeTest('390 light'), fakeTest('768 dark'), fakeTest('另一个断言', { line: 30 }), fakeTest('其他流程', { declaration: 40 })] };
  const result = Reporter.summaryFor(suite, '/repo', { status: 'failed' }, [], null);
  assert.equal(result.counts.unexpected, 4);
  assert.deepEqual(result.groups.map(group => group.cases.length), [2, 1, 1]);
  assert.match(Reporter.markdown(result), /不代表已经确认根因/);
});

test('摘要跳过已成功轮询的中间错误，按实际失败的断言或步骤外异常定位', () => {
  const file = '/repo/tests/e2e/example.spec.js';
  const poll = { steps: [{
    titlePath: () => ['等待布局', '中间读数'], location: { file, line: 12, column: 3 },
    error: { message: '尺寸错误', stack: 'at poll' },
  }] };
  const assertion = { message: '尺寸错误', stack: 'at button', location: { file, line: 23, column: 5 } };
  const button = { titlePath: () => ['检查按钮高度'], error: assertion };
  const outside = { message: '加载失败', location: { file, line: 25, column: 7 } };
  const failed = (error, steps) => ({ status: 'failed', retry: 0, attachments: [], errors: [error], steps });
  const suite = { allTests: () => [
    fakeTest('按钮', { results: [failed(assertion, [poll, button])] }),
    fakeTest('异常', { results: [failed(outside, [poll])] }),
  ] };
  const { groups } = Reporter.summaryFor(suite, '/repo', { status: 'failed' }, [], null);
  assert.deepEqual(groups.map(group => [group.failure, group.cases[0].step]), [
    ['tests/e2e/example.spec.js:23:5', '检查按钮高度'],
    ['tests/e2e/example.spec.js:25:7', '（无匹配步骤）'],
  ]);
});

test('摘要保留重试后通过、跳过、中断及运行器错误，不把它们伪装成全通过', () => {
  const flaky = fakeTest('flaky', { outcome: 'flaky' });
  flaky.results.push({ status: 'passed', retry: 1, attachments: [], steps: [] });
  const skipped = fakeTest('skipped', { outcome: 'skipped', results: [{ status: 'skipped' }] });
  const result = Reporter.summaryFor({ allTests: () => [flaky, skipped] }, '/repo', { status: 'interrupted' }, ['preview failed'], null);
  assert.equal(result.counts.flaky, 1);
  assert.equal(result.counts.skipped, 1);
  assert.equal(result.groups.length, 1);
  assert.equal(result.status, 'interrupted');
  assert.match(Reporter.markdown(result), /preview failed/);
});

test('新运行先清除旧摘要，服务启动失败也留下独立的本次诊断', () => {
  const outputDir = mkdtempSync(path.join(os.tmpdir(), 'e2e-diagnostics-'));
  const previousSummary = process.env.GITHUB_STEP_SUMMARY;
  delete process.env.GITHUB_STEP_SUMMARY;
  try {
    writeFileSync(path.join(outputDir, 'summary.json'), '{"status":"passed"}');
    const reporter = new Reporter({ root: '/repo', outputDir });
    reporter.onBegin({ shard: { current: 2, total: 4 } }, { allTests: () => [] });
    assert.equal(existsSync(path.join(outputDir, 'summary.json')), false);
    reporter.onError({ message: 'preview failed' });
    assert.equal(reporter.onEnd({ status: 'failed' }), undefined);
    const result = JSON.parse(readFileSync(path.join(outputDir, 'summary.json'), 'utf8'));
    assert.equal(result.status, 'failed');
    assert.deepEqual(result.globalErrors, ['preview failed']);
    assert.deepEqual(result.shard, { current: 2, total: 4 });
  } finally {
    if (previousSummary !== undefined) process.env.GITHUB_STEP_SUMMARY = previousSummary;
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('跨分片汇总合并同一断言，保留原分片和不同用例数量', () => {
  const jobs = [1, 2].map(shard => ({ suite: 'audit', shard, total: 2 }));
  const summaries = jobs.map(({ shard }) => Reporter.summaryFor({
    allTests: () => [{ ...fakeTest('主题 ' + shard), id: 'case-' + shard }],
  }, '/repo', { status: 'failed' }, [], { current: shard, total: 2 }));
  const result = Reporter.combine(jobs, { audit: 2 }, label => summaries[label === 'audit-1' ? 0 : 1]);
  assert.equal(result.status, 'failed');
  assert.equal(result.counts.unexpected, 2);
  assert.equal(result.groups.length, 1);
  assert.deepEqual(result.groups[0].cases.map(c => [c.shard, c.title]), [['audit-1', '主题 1'], ['audit-2', '主题 2']]);
  const text = Reporter.markdown(result);
  assert.match(text, /2 \| audit-1, audit-2/);
  assert.doesNotMatch(text, /audit-1 failed/);
});

test('汇总核对全部计划，缺报告、错片、重复、跳过或数量不足都不能报通过', () => {
  const jobs = [{ suite: 'core', shard: 1, total: 1 }];
  const report = {
    status: 'passed', counts: { expected: 1, unexpected: 0, flaky: 0, skipped: 0 },
    testIds: ['test-id'], groups: [], globalErrors: [],
  };
  const check = result => Reporter.combine(jobs, { core: 1 }, () => result);
  assert.equal(Reporter.combine(jobs, { core: 1, regular: 10 }, () => report).status, 'failed');
  assert.equal(Reporter.combine([], {}, () => report).status, 'failed');
  assert.equal(check(report).status, 'passed');
  assert.match(Reporter.markdown(check(null)), /缺少摘要/);
  assert.match(Reporter.markdown(check({ ...report, shard: { current: 1, total: 2 } })), /编号与计划不符/);
  assert.match(Reporter.markdown(check({ ...report, testIds: ['x', 'x'] })), /用例重复/);
  assert.match(Reporter.markdown(check({ ...report, testIds: [] })), /计划 1 条，发现 0 条/);
  assert.match(Reporter.markdown(check({ ...report, counts: { ...report.counts, expected: 0 } })), /结果数量/);
  assert.equal(check({ ...report, counts: { ...report.counts, expected: 0, skipped: 1 } }).status, 'failed');
});

test('相邻推送按用例对比，缩小选测范围不能把没再执行的用例记为恢复', () => {
  const suite = { allTests: () => [
    { ...fakeTest('仍然失败'), id: 'same' },
    { ...fakeTest('已修正', { outcome: 'expected', results: [] }), id: 'fixed' },
    { ...fakeTest('新增失败'), id: 'new' },
    { ...fakeTest('本轮加入'), id: 'added' },
  ] };
  const shard = Reporter.summaryFor(suite, '/repo', { status: 'failed' }, [], null);
  const summary = Reporter.combine([{ suite: 'core', shard: 1, total: 1 }], { core: 4 }, () => shard);
  const current = Reporter.outcomeIndex(summary, 4);
  assert.equal(current.fixed, 'passed');
  assert.equal(current.same, 'tests/e2e/example.spec.js:20:3');
  assert.equal(Reporter.outcomeIndex(summary, 5), null, '缺少分片不能当成完整基线');
  const previous = { same: 'old.js:1', fixed: 'old.js:2', new: 'passed', absent: 'old.js:3' };
  const report = Reporter.markdown(summary, { previous, current, sha: 'a'.repeat(40) });
  assert.match(report, /上次失败位置 \| 恢复通过 \| 本次未覆盖/);
  assert.match(report, /old.js:2 \| 1 \| 0/);
  assert.match(report, /old.js:3 \| 0 \| 1/);
  assert.equal(report.split('tests/e2e/example.spec.js:20:3').length, 2, '同一失败位置不重复显示');
  for (const text of ['持续失败 1', '新增失败 1', '上次未覆盖 1']) assert.ok(report.includes(text));
});

test('同一个辅助操作跨声明合并，但区分定位器、操作和失败状态，原始附件保留', () => {
  const at = { file: '/repo/tests/e2e/modal.js', line: 7, column: 32 };
  function failure(id, locator, operation = 'toBeVisible', status = 'failed', expected = 'visible') {
    const message = 'Error: expect(locator).' + operation + '() failed\nLocator: ' + locator + '\nExpected: ' + expected + '\nTimeout: ' + id + 'ms';
    const error = { message, location: at };
    const result = { status, errors: [error], attachments: [{ name: 'trace', path: '/repo/results/' + id + '.zip' }] };
    return { id: String(id), ...fakeTest('场景 ' + id, { declaration: id, results: [result] }) };
  }
  const cases = [
    failure(1, 'dialog'), failure(2, 'dialog'), failure(3, 'toolbar'),
    failure(4, 'dialog', 'toBeHidden'), failure(5, 'dialog', 'toBeVisible', 'timedOut'),
    failure(6, 'title', 'toHaveText', 'failed', '支出'), failure(7, 'title', 'toHaveText', 'failed', '收入'),
  ];
  const output = Reporter.summaryFor({ allTests: () => cases }, '/repo', { status: 'failed' }, []);
  assert.deepEqual(output.groups.map(group => group.cases.length), [2, 1, 1, 1, 1, 1]);
  assert.deepEqual(output.groups[0].cases.map(c => c.attachments[0].path), ['results/1.zip', 'results/2.zip']);
  assert.notEqual(output.groups[0].cases[0].declaration, output.groups[0].cases[1].declaration);
  assert.equal(output.counts.unexpected, 7);
});

test('相同运行器错误合并并标出所有分片，不能将其写成可比较的成功基线', () => {
  const jobs = [1, 2].map(shard => ({ suite: 'regular', shard, total: 2 }));
  const combined = Reporter.combine(jobs, { regular: 2 }, label => ({
    shard: { current: Number(label.at(-1)), total: 2 },
    status: 'failed', counts: { expected: 1, unexpected: 0, flaky: 0, skipped: 0 },
    testIds: [label], groups: [], globalErrors: ['preview failed', 'preview failed'],
  }));
  assert.equal(combined.status, 'failed');
  assert.deepEqual(combined.globalErrors, ['regular-1, regular-2 preview failed']);
  assert.equal(Reporter.outcomeIndex(combined, 2), null);
});

test('CI 分片只写诊断文件，不向 GitHub 重复追加分片摘要', () => {
  const outputDir = mkdtempSync(path.join(os.tmpdir(), 'e2e-diagnostics-'));
  const file = path.join(outputDir, 'github-step.md');
  const env = { GITHUB_STEP_SUMMARY: process.env.GITHUB_STEP_SUMMARY, AIO_E2E_SHARD: process.env.AIO_E2E_SHARD };
  try {
    process.env.GITHUB_STEP_SUMMARY = file;
    process.env.AIO_E2E_SHARD = '1/2';
    const reporter = new Reporter({ root: '/repo', outputDir });
    reporter.onBegin({ shard: { current: 1, total: 2 } }, { allTests: () => [fakeTest('矩阵失败')] });
    reporter.onEnd({ status: 'failed' });
    assert.equal(existsSync(file), false);
    assert.match(readFileSync(path.join(outputDir, 'summary.md'), 'utf8'), /矩阵失败/);
    assert.equal(JSON.parse(readFileSync(path.join(outputDir, 'summary.json'), 'utf8')).counts.unexpected, 1);
  } finally {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(outputDir, { recursive: true, force: true });
  }
});
