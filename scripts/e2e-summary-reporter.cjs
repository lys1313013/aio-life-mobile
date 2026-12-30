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

// 同一辅助断言可被多个测试、主题和尺寸调用。只有操作、定位器和期望一致时才跨声明归并。
function addFailure(groups, { failure, status }, item) {
  const message = item.error || '';
  const headline = message.trim().split(/\r?\n/, 1)[0].replace(/\b\d+ms\b/g, '<ms>');
  const locator = message.match(/^[ \t]*Locator:[ \t]*(.+)$/m)?.[1].trim();
  const expected = message.match(/^[ \t]*Expected(?: [^:\r\n]+)?:[ \t]*(.+)$/m)?.[1].trim();
  const target = locator ? [locator, expected] : item.declaration;
  const key = JSON.stringify([failure, status, headline, target]);
  if (!groups.has(key)) groups.set(key, { failure, status, cases: [] });
  groups.get(key).cases.push(item);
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
      addFailure(groups, { failure, status: result.status }, {
        declaration,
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
  const runnerErrors = new Map();
  const ids = new Set();
  const totals = new Map(Object.keys(planned).map(suite => [suite, 0]));
  if (!jobs.length) errors.push('浏览器分片计划为空');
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
    // 普通用例失败已在下方给出次数和分片，避免再逐片打印 failed。
    const explained = result.status === 'failed' && (result.counts.unexpected > 0 || result.globalErrors.length > 0);
    if (result.status !== 'passed' && !explained) errors.push(label + ' ' + result.status);
    for (const message of result.globalErrors) {
      if (!runnerErrors.has(message)) runnerErrors.set(message, new Set());
      runnerErrors.get(message).add(label);
    }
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
      for (const item of group.cases) {
        addFailure(groups, group, { declaration: group.declaration, ...item, shard: label });
      }
    }
  }
  for (const [message, labels] of runnerErrors) errors.push([...labels].join(', ') + ' ' + message);
  for (const [suite, actual] of totals) {
    if (planned[suite] !== actual) errors.push(`${suite} 计划 ${planned[suite]} 条，发现 ${actual} 条`);
  }
  if (counts.skipped || counts.flaky) errors.push('存在跳过或重试后通过的用例');
  const status = errors.length || counts.unexpected ? 'failed' : 'passed';
  return { status, counts, testIds: [...ids], groups: [...groups.values()], globalErrors: errors };
}

// 仅对可确认的结果做前后对比。按用例 ID 对齐，同一断言的不同尺寸可能只恢复了一部分。
function outcomeIndex(summary, plannedCount) {
  if (summary.globalErrors.length || summary.counts.skipped || summary.counts.flaky) return null;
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

const cell = value => String(value).replace(/[\r\n|`<>]/g, ' ');

function formatChanges(cases, previous) {
  const changes = new Map();
  for (const id of new Set(cases.map(item => item.id))) {
    const label = !Object.hasOwn(previous, id) ? '上次未覆盖' : previous[id] === 'passed' ? '新增失败' : '持续失败';
    changes.set(label, (changes.get(label) || 0) + 1);
  }
  return [...changes].map(([name, count]) => name + ' ' + count).join('，');
}

function markdown(summary, comparison) {
  const { expected, unexpected, flaky, skipped } = summary.counts;
  const lines = [
    '## Mobile E2E' + (summary.shard ? ' — 分片 ' + summary.shard.current + '/' + summary.shard.total : ''),
    '',
    summary.status + ' · 符合预期 ' + expected + ' · 失败 ' + unexpected + ' · 重试后通过 ' + flaky + ' · 跳过 ' + skipped,
  ];
  if (summary.globalErrors.length) {
    lines.push('', '### 分片或运行器错误', ...summary.globalErrors.map(message => '- ' + cell(message).slice(0, 500)));
  }
  if (comparison) lines.push('', '与 ' + comparison.sha.slice(0, 10) + ' 的同类运行对比');
  if (summary.groups.length) {
    lines.push('', '共 ' + summary.groups.length + ' 组报错，按失败位置和操作合并，不代表已经确认根因。',
      '', '| 失败位置 | 次数 | 涉及分片 | 示例用例 / 步骤 |' + (comparison ? ' 变化 |' : ''),
      '| --- | ---: | --- | --- |' + (comparison ? ' --- |' : ''));
    for (const { failure, cases } of summary.groups) {
      const example = cases[0];
      const shards = [...new Set(cases.map(item => item.shard).filter(Boolean))].join(', ');
      const fields = [failure, cases.length, shards || '本地', example.title + ' / ' + example.step];
      if (comparison) fields.push(formatChanges(cases, comparison.previous));
      lines.push('| ' + fields.map(cell).join(' | ') + ' |');
    }
  }
  // 本次失败的变化已合入上表。没再执行的用例单独标明，不计为恢复。
  if (comparison) {
    const { previous, current } = comparison;
    const earlier = new Map();
    for (const [id, location] of Object.entries(previous)) {
      if (location === 'passed') continue;
      const key = !Object.hasOwn(current, id) ? 'missing' : current[id] === 'passed' ? 'fixed' : null;
      if (!key) continue;
      if (!earlier.has(location)) earlier.set(location, { fixed: 0, missing: 0 });
      earlier.get(location)[key]++;
    }
    if (earlier.size) {
      lines.push('', '| 上次失败位置 | 恢复通过 | 本次未覆盖 |', '| --- | ---: | ---: |');
      for (const [location, { fixed, missing }] of earlier) lines.push('| ' + cell(location) + ' | ' + fixed + ' | ' + missing + ' |');
    }
  }
  if (summary.status !== 'passed') {
    lines.push('', '各用例的失败步骤、原始报错和附件路径见 summary.json。按分片查看 Playwright 报告、截图和 trace。');
  }
  return lines.join('\n') + '\n';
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
    // CI 只在汇总作业发布一次。各分片仍保留独立 JSON 和完整的 Playwright 报告。
    if (process.env.GITHUB_STEP_SUMMARY && !process.env.AIO_E2E_SHARD) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(summary));
    }
    // 不修改 Playwright 的结果；flaky/中断/启动失败均如实记录。
  }
  printsToStdio() { return false; }
}

module.exports = E2ESummaryReporter;
module.exports.summaryFor = summaryFor;
module.exports.markdown = markdown;
module.exports.combine = combine;
module.exports.outcomeIndex = outcomeIndex;

if (require.main === module) {
  const jobs = JSON.parse(process.env.BROWSER_JOBS);
  const counts = JSON.parse(process.env.BROWSER_COUNTS);
  const summary = combine(jobs, counts, label => {
    const file = path.join(process.argv[2], 'summary-' + label, 'summary.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  });
  let comparison;
  if (process.argv[3]) {
    const suites = new Set(jobs.map(job => job.suite));
    const current = outcomeIndex(summary, [...suites].reduce((sum, suite) => sum + counts[suite], 0));
    if (current) {
      fs.writeFileSync(path.join(process.argv[3], 'outcomes.json'), JSON.stringify(current));
      const file = path.join(process.argv[3], 'previous', 'outcomes.json');
      if (fs.existsSync(file) && process.env.BEFORE_SHA) {
        comparison = { previous: JSON.parse(fs.readFileSync(file, 'utf8')), current, sha: process.env.BEFORE_SHA };
      }
    }
    if (summary.status !== 'passed') {
      const output = path.join(process.argv[3], 'combined');
      fs.mkdirSync(output, { recursive: true });
      fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
    }
  }
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(summary, comparison));
  if (summary.status !== 'passed') process.exitCode = 1;
}
