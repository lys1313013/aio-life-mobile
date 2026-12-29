const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');

function failedStep(steps, error) {
  for (const step of steps || []) {
    const child = failedStep(step.steps, error);
    if (child) return child;
    // 成功的 expect.poll 也可能保留中途失败的子步骤，只匹配最终上报的首个错误。
    if (!step.error) continue;
    if (!error || (error.stack ? step.error.stack === error.stack : step.error.message === error.message)) return step;
  }
}
function relativeLocation(root, location) {
  if (!location) return '(unknown)';
  return `${path.relative(root, location.file)}:${location.line}:${location.column || 1}`;
}
function summaryFor(suite, root, run, globalErrors, shard) {
  const counts = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
  const groups = new Map();
  const tests = suite.allTests();
  for (const test of tests) {
    counts[test.outcome()]++;
    for (const result of test.results) {
      if (result.status === test.expectedStatus || result.status === 'skipped') continue;
      const error = result.errors?.[0];
      const step = failedStep(result.steps, error);
      const declaration = relativeLocation(root, test.location);
      const failure = relativeLocation(root, error?.location || step?.location || test.location);
      // 按测试声明 + 失败位置 + 状态分组，不把不同断言或不同测试合并成“同一根因”。
      const key = `${declaration}|${failure}|${result.status}`;
      if (!groups.has(key)) groups.set(key, { declaration, failure, status: result.status, cases: [] });
      groups.get(key).cases.push({
        id: test.id,
        title: test.titlePath().filter(Boolean).join(' › '),
        step: step?.titlePath().join(' › ') || '（无匹配步骤）',
        retry: result.retry,
        outcome: test.outcome(),
        error: stripVTControlCharacters(error?.message || '').slice(0, 2000),
        attachments: result.attachments.filter(item => item.path).map(item => ({
          name: item.name, path: path.relative(root, item.path),
        })),
      });
    }
  }
  return { status: run.status, startedAt: run.startTime?.toISOString(), durationMs: run.duration, shard, counts, testIds: tests.map(test => test.id), globalErrors, groups: [...groups.values()] };
}

// 从计划逐片读取，避免丢失附件或空分片被当作全绿。仅合并错误位置，不吞掉原始作业失败。
function combine(jobs, planned, read) {
  const counts = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
  const groups = new Map();
  const errors = [];
  const ids = new Set();
  const totals = new Map();
  for (const { suite, shard, total } of jobs) {
    const label = suite + '-' + shard;
    totals.set(suite, totals.get(suite) || 0);
    const result = read(label);
    if (!result) {
      errors.push(label + ' 缺少摘要');
      continue;
    }
    if ((result.shard?.current ?? 1) !== shard || (result.shard?.total ?? 1) !== total) {
      errors.push(label + ' 分片编号与计划不符');
    }
    if (result.status !== 'passed') errors.push(label + ' ' + result.status);
    for (const message of result.globalErrors) errors.push(label + ' ' + message);
    for (const key of Object.keys(counts)) counts[key] += result.counts[key];
    if (!result.testIds.length) errors.push(label + ' 没有发现用例');
    const reported = Object.keys(counts).reduce((sum, key) => sum + result.counts[key], 0);
    if (reported !== result.testIds.length) errors.push(label + ' 结果数量与分片清单不符');
    for (const id of result.testIds) {
      if (ids.has(id)) errors.push(label + ' 用例重复 ' + id);
      ids.add(id);
    }
    totals.set(suite, totals.get(suite) + result.testIds.length);
    for (const group of result.groups) {
      const key = [group.declaration, group.failure, group.status].join('|');
      if (!groups.has(key)) groups.set(key, { ...group, cases: [] });
      for (const item of group.cases) {
        groups.get(key).cases.push({ ...item, title: '[' + label + '] ' + item.title });
      }
    }
  }
  for (const [suite, actual] of totals) {
    if (planned[suite] !== actual) errors.push(`${suite} 计划 ${planned[suite]} 条，发现 ${actual} 条`);
  }
  if (counts.skipped || counts.flaky) errors.push('存在跳过或重试后通过的用例');
  const status = errors.length || counts.unexpected ? 'failed' : 'passed';
  return { status, counts, testIds: [...ids], groups: [...groups.values()], globalErrors: errors };
}

// 仅对可确认的结果做前后对比。按用例 ID 对齐，同一断言的不同尺寸可能只恢复了一部分。
function outcomeIndex(summary, plannedCount) {
  const { expected, unexpected } = summary.counts;
  if (summary.testIds.length !== plannedCount || expected + unexpected !== plannedCount) return null;
  const outcomes = new Map(summary.testIds.map(id => [id, 'passed']));
  const failures = new Set();
  for (const { cases, failure, status } of summary.groups) {
    for (const item of cases) {
      if (!outcomes.has(item.id) || item.outcome !== 'unexpected' || status === 'interrupted') return null;
      outcomes.set(item.id, failure);
      failures.add(item.id);
    }
  }
  if (failures.size !== unexpected) return null;
  return Object.fromEntries(outcomes);
}

function changesMarkdown(previous, current, sha) {
  const changes = new Map();
  function add(label, location) {
    if (!changes.has(label)) changes.set(label, new Map());
    const counts = changes.get(label);
    counts.set(location, (counts.get(location) || 0) + 1);
  }
  for (const [id, location] of Object.entries(current)) {
    if (location === 'passed') continue;
    if (!Object.hasOwn(previous, id)) add('上次未覆盖，本次失败', location);
    else add(previous[id] === 'passed' ? '新增失败' : '持续失败', location);
  }
  for (const [id, location] of Object.entries(previous)) {
    if (location === 'passed') continue;
    if (!Object.hasOwn(current, id)) add('上次失败，本次未覆盖', location);
    else if (current[id] === 'passed') add('恢复通过', location);
  }
  if (!changes.size) return '';
  const lines = ['', '### 与 ' + sha.slice(0, 10) + ' 的同层用例对比', '',
    '| 用例变化 | 报错位置 | 条数 |', '| --- | --- | ---: |'];
  for (const [label, counts] of changes) {
    for (const [location, count] of counts) lines.push(`| ${label} | ${cell(location)} | ${count} |`);
  }
  return lines.join('\n') + '\n';
}
const cell = value => String(value).replace(/[\r\n|`<>]/g, ' ');
function markdown(summary) {
  const lines = [
    `## Mobile E2E${summary.shard ? ` — 分片 ${summary.shard.current}/${summary.shard.total}` : ''}`,
    '',
    `结果：${summary.status}；符合预期 ${summary.counts.expected}，失败 ${summary.counts.unexpected}，重试后通过 ${summary.counts.flaky}，跳过 ${summary.counts.skipped}。`,
    '',
    `共 ${summary.groups.length} 个首个失败位置分组（仅用于排查，不代表已经确认根因）。`,
  ];
  if (summary.globalErrors.length) lines.push('', '分片或运行器错误：', ...summary.globalErrors.map(message => `- ${cell(message).slice(0, 500)}`));
  if (summary.groups.length) {
    lines.push('', '| 失败位置 | 次数 | 示例用例 / 步骤 |', '| --- | ---: | --- |');
    for (const group of summary.groups) {
      const example = group.cases[0];
      lines.push(`| ${cell(group.failure)} | ${group.cases.length} | ${cell(example.title)} / ${cell(example.step)} |`);
    }
  }
  lines.push('', '详情：artifacts/e2e-diagnostics/summary.json；HTML 报告中的 failure-context 附件记录 API 状态、未完成请求及页面路径。结合 trace/截图判断页面、fixture、定位器或环境问题；HTTP 错误也可能是用例故意模拟的。', '');
  return lines.join('\n');
}

class E2ESummaryReporter {
  constructor(options = {}) {
    this.globalErrors = [];
    this.root = options.root || path.resolve(__dirname, '..');
    this.output = options.outputDir || path.join(this.root, 'artifacts/e2e-diagnostics');
    if (process.argv.includes('--list')) return;
    // 本次运行即使在 onEnd 前被杀死，也不能留下上次的“通过”摘要。
    for (const file of ['summary.json', 'summary.md']) fs.rmSync(path.join(this.output, file), { force: true });
  }
  onBegin(config, suite) { this.config = config; this.suite = suite; }
  onError(error) { this.globalErrors.push(error.message || 'Unknown runner error'); }
  onEnd(run) {
    if (!this.suite || process.argv.includes('--list')) return;
    const root = this.root;
    const output = this.output;
    const summary = summaryFor(this.suite, root, run, this.globalErrors, this.config.shard);
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
    fs.writeFileSync(path.join(output, 'summary.md'), markdown(summary));
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(summary));
    // 不修改 Playwright 的结果；flaky/中断/启动失败均如实记录。
  }
  printsToStdio() { return false; }
}

module.exports = E2ESummaryReporter;
module.exports.summaryFor = summaryFor;
module.exports.markdown = markdown;
module.exports.combine = combine;
module.exports.outcomeIndex = outcomeIndex;
module.exports.changesMarkdown = changesMarkdown;

if (require.main === module) {
  const jobs = JSON.parse(process.env.BROWSER_JOBS);
  const counts = JSON.parse(process.env.BROWSER_COUNTS);
  const summary = combine(jobs, counts, label => {
    const file = path.join(process.argv[2], 'summary-' + label, 'summary.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  });
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(summary));
  if (summary.status !== 'passed') process.exitCode = 1;
  if (process.argv[3]) {
    const suites = new Set(jobs.map(job => job.suite));
    const index = outcomeIndex(summary, [...suites].reduce((sum, suite) => sum + counts[suite], 0));
    if (index) {
      fs.writeFileSync(path.join(process.argv[3], 'outcomes.json'), JSON.stringify(index));
      const file = path.join(process.argv[3], 'previous', 'outcomes.json');
      if (fs.existsSync(file)) {
        const previous = JSON.parse(fs.readFileSync(file, 'utf8'));
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, changesMarkdown(previous, index, process.env.BEFORE_SHA));
      }
    }
  }
}
