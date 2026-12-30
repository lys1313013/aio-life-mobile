const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const tabs = new Set(require('../src/services/tab-bar.generated.json').map(tab => tab.pagePath.split('/')[1]));

// 只将整页巡检、跨业务矩阵和 Web 对照移至每日运行。时迹、足迹和底栏仍是业务回归。
const audit = /^(?:qa-.+-all-pages|ui-fix-audit-matrix|spacing-\d+|web-parity-.+)\.spec\.js$/;
// 除直接访问业务路由的 spec，还要包含通过菜单、首页、公共 fixture 进入的流程。
const related = {
  about: /^(auth-policy|profile|navigation)/,
  admin: /^(admin-|dict-|menu-|storage-admin|users-|user-dict|bank-card-covers-admin|membership-providers)/,
  'annual-report': /^annual-report/,
  auth: /^(auth|secondary-unlock|web-scan|binding-menu)/,
  'body-profile': /^(body-profile|ui-fix-body|profile)/,
  categories: /^(categor|exercise-|time[.-]|wardrobe-categories|business-icons|finance-category|ui-fix-categories)/,
  coding: /^(coding-|ui-fix-coding|loading-states|dashboard)/,
  'daily-status': /^(daily-status|calendar)/,
  'data-export': /^(data-export|profile)/,
  finance: /^(finance-|expense-|bank-card-|ledger-|wechat-bill|home-finance-|home-summary-)/,
  goods: /^(device-|wardrobe-|household|home-wardrobe|home-business|home-summary)/,
  home: /^(home-|dashboard|overview-|business-|card-pin-|loading-states|tab-bar|auth|secondary-unlock)/,
  'home-settings': /^(home-|dashboard|profile)/,
  life: /^(life\.|navigation|menu-|binding-menu|secondary-unlock|tab-bar)/,
  'life-footprints': /^life-footprints/,
  login: /^(auth|secondary-unlock|web-scan|client-reset)/,
  mcp: /^(mcp-|api-keys)/,
  member: /^(member|home-membership|home-business)/,
  messages: /^(messages-|weekly-analysis)/,
  personality: /^(personality-|profile)/,
  profile: /^(profile|achievement|menu-|api-keys|secondary-unlock|tab-bar)/,
  'profile-settings': /^(profile|preferences|menu-|numeric-secondary|secondary-unlock)/,
  records: /^(record|activity-|anniversary|exercise-|honor-|library|media-|movie-|note-|reading-|top250|video-|weread-|home-|time[.-])/,
  relationship: /^(relationship|card-pin-|ui-fix-relationship)/,
  'scan-login': /^(web-scan|auth)/,
  tasks: /^(tasks-|records-tasks|goal-|home-|dashboard|ui-fix-goals)/,
  time: /^(time[.-]|exercise-|home-time-|dashboard|category-|tab-bar)/,
  vault: /^(vault|ui-fix-vault|secondary-unlock)/,
};

const validSha = value => /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);

// 跨过取消或尚未完成的提交。每日与推送分别找基线，即使重复巡检同一 SHA 也按运行 ID 下载。
function previousRun(before, runNumber, api, event = 'push') {
  if (event !== 'schedule' && (event !== 'push' || !validSha(before))) return null;
  const { workflow_runs: runs } = api('actions/workflows/ci.yml/runs?branch=main&event=' + event + '&status=completed&per_page=20');
  const previous = runs.find(run => run.run_number < runNumber && ['success', 'failure'].includes(run.conclusion));
  if (!previous || !validSha(previous.head_sha)) return null;
  const name = 'browser-plan-' + previous.head_sha;
  const { artifacts } = api('actions/runs/' + previous.id + '/artifacts?name=' + name);
  if (!artifacts.some(artifact => artifact.name === name && !artifact.expired)) return null;
  return { sha: previous.head_sha, run: previous.id };
}

function changedFiles(before, sha, git = (...args) => execFileSync('git', args, { encoding: 'utf8' })) {
  if (![before, sha].every(validSha)) return null;
  try {
    git('merge-base', '--is-ancestor', before, sha);
    // 比较整次推送。重命名按删除和新增处理，不能漏掉原来的业务。
    return git('diff', '--no-renames', '--name-only', '-z', before, sha, '--').split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

// 沿本地辅助文件查找入口，不执行其代码。不同用例可共用同一套菜单或路由表。
function entrySources(name, read, seen = new Set()) {
  if (seen.has(name)) return '';
  seen.add(name);
  const source = read(name);
  const parts = [source];
  for (const [, ref] of source.matchAll(/(?:\brequire\(\s*|\bfrom\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const file = path.posix.join(path.posix.dirname(name), ref);
    if (file.startsWith('../') || file === '..') continue;
    const target = path.posix.extname(file) ? file : file + '.js';
    if (/\.[cm]?js$/.test(target)) parts.push(entrySources(target, read, seen));
  }
  return parts.join('\n');
}

function selectFiles(changes, names, read = name => fs.readFileSync(path.join(__dirname, '../tests/e2e', name), 'utf8')) {
  const files = names.filter(name => !audit.test(name));
  const all = reason => ({ scope: 'full', reason, files });
  if (changes == null) return all('无法可靠确定改动范围');
  if (changes.length === 0) return { scope: 'core', reason: '与基线无文件差异', files: [] };
  const areas = new Set();
  const helpers = new Set();
  const edited = new Set();
  for (const file of changes) {
    if (/^(docs\/|(?:README|AGENTS)\.md$|tests\/[^/]+\.test\.mjs$|tests\/e2e-maintenance-budget\.json$)/.test(file)) continue;
    const spec = file.match(/^tests\/e2e\/(.+)$/)?.[1];
    if (spec && names.includes(spec)) {
      if (!audit.test(spec)) edited.add(spec);
      continue;
    }
    if (spec && !spec.endsWith('.spec.js') && /\.[cm]?js$/.test(spec)) {
      helpers.add(spec);
      continue;
    }
    const candidate = file.match(/^src\/pages\/([^/]+)\//)?.[1];
    if (!Object.hasOwn(related, candidate)) return all('公共代码、构建配置或未映射变更');
    areas.add(candidate);
  }
  const sources = new Map();
  const cached = name => {
    if (!sources.has(name)) sources.set(name, read(name));
    return sources.get(name);
  };
  const entries = new Map();
  if (areas.size || helpers.size) {
    const referenced = new Set();
    try {
      for (const name of helpers.size ? names : files) {
        const dependencies = new Set();
        entries.set(name, entrySources(name, cached, dependencies));
        for (const helper of helpers) {
          if (!dependencies.has(helper)) continue;
          referenced.add(helper);
          if (!audit.test(name)) edited.add(name);
        }
      }
      if (referenced.size !== helpers.size) return all('无法确认辅助文件的引用范围');
    } catch (error) {
      // 例如引用了目录入口或条件加载的文件，无法静态确认影响范围。真实加载错误由 --list 报告。
      if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code)) return all('无法解析用例依赖');
      throw error;
    }
  }
  for (const area of areas) {
    // 巡检表常以 'finance/import' 存路由，运行时才拼接 /#/pages/ 前缀。
    const route = new RegExp("(?:pages/|['\"`])" + area + "/");
    const matches = files.filter(name => {
      if (related[area].test(name)) return true;
      const source = entries.get(name);
      // 底栏也可能通过动态标签、序号进入，四个入口都纳入底栏交互用例。
      return route.test(source) || (tabs.has(area) && source.includes('uni-tabbar'));
    });
    if (!matches.length) return all('没有找到对应的业务测试');
    matches.forEach(name => edited.add(name));
  }
  if (!edited.size) return { scope: 'core', reason: '仅文档、单元测试或每日巡检变更', files: [] };
  const reason = areas.size ? '业务目录 ' + [...areas].join('、') + ' 和改动的用例' : '改动的用例及其辅助文件';
  return { scope: 'affected', reason, files: [...edited].sort() };
}

// 从 Playwright 实际清单计数。@core 优先于文件归类，非核心分片再通过 --grep-invert 排除它。
function createPlan(report, changes, read, mode = 'changes') {
  if (report.errors?.length) throw new Error('Playwright 收集失败：' + report.errors[0].message);
  const sizes = new Map();
  let core = 0;
  function collect(suite) {
    for (const spec of suite.specs || []) {
      if (!sizes.has(spec.file)) sizes.set(spec.file, 0);
      if (spec.tags.includes('core')) core += spec.tests.length;
      else sizes.set(spec.file, sizes.get(spec.file) + spec.tests.length);
    }
    for (const child of suite.suites || []) collect(child);
  }
  collect(report);
  if (!core || ![...sizes.values()].some(Boolean)) throw new Error('核心或扩展用例清单为空');
  const names = [...sizes.keys()];
  let selected;
  if (mode === 'changes') selected = selectFiles(changes, names, read);
  else if (mode === 'audit') selected = { scope: 'audit', reason: '每日全页巡检', files: names.filter(name => audit.test(name)) };
  else if (mode === 'full') selected = { scope: 'full', reason: '手动完整验证', files: names };
  else throw new Error('未知的浏览器测试范围 ' + mode);

  const jobs = [], counts = {}, filters = {};
  if (mode !== 'audit') {
    counts.core = core;
    jobs.push({ suite: 'core', shard: 1, total: 1 });
  }
  for (const suite of ['regular', 'audit']) {
    const files = selected.files.filter(name => sizes.get(name) && audit.test(name) === (suite === 'audit'));
    if (!files.length) continue;
    const count = files.reduce((sum, name) => sum + sizes.get(name), 0);
    counts[suite] = count;
    const total = Math.min(10, Math.ceil(count / (suite === 'audit' ? 110 : 220)));
    // Playwright 的位置参数匹配完整文件路径。只从实际清单生成，不能把变更路径当正则或命令执行。
    const escaped = files.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    filters[suite] = '/tests/e2e/(?:' + escaped.join('|') + ')$';
    for (let shard = 1; shard <= total; shard++) jobs.push({ suite, shard, total });
  }
  if (mode !== 'changes' && !counts.audit) throw new Error('全页巡检清单为空，请检查文件分组');
  return { ...selected, counts, jobs, filters };
}

function planForEvent(report, env, git = (...args) => execFileSync('git', args, { encoding: 'utf8' })) {
  const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_SHA: sha, BEFORE_SHA, FORCE_PUSH, PUSH_BEFORE } = env;
  if (event === 'schedule') return createPlan(report, null, undefined, 'audit');
  if (event === 'workflow_dispatch') return createPlan(report, null, undefined, 'full');
  if (!['push', 'pull_request'].includes(event)) throw new Error('未知的 CI 事件 ' + event);
  let before = BEFORE_SHA;
  if (event === 'push' && ref !== 'refs/heads/main') {
    before = PUSH_BEFORE;
    if (/^0{40}$/.test(before) && validSha(sha)) {
      // 新分支首次推送没有前一个 SHA，只选择与主分支分叉后的变更。
      try { before = git('merge-base', 'refs/remotes/origin/main', sha).trim(); } catch { before = null; }
    }
  }
  const changes = FORCE_PUSH === 'true' ? null : changedFiles(before, sha, git);
  return { ...createPlan(report, changes), before };
}

function outputs(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  for (const [key, value] of Object.entries(values)) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\n');
  }
}

if (require.main === module && process.argv[2] === '--base') {
  const { GITHUB_REPOSITORY: repo, GITHUB_RUN_NUMBER: number, BEFORE_SHA: before, GITHUB_EVENT_NAME: event } = process.env;
  try {
    const previous = previousRun(before, Number(number), endpoint =>
      JSON.parse(execFileSync('gh', ['api', 'repos/' + repo + '/' + endpoint], { encoding: 'utf8' })), event);
    if (previous) outputs(previous);
  } catch {
    console.warn('无法核对历史计划，按本次事件的完整范围运行。');
  }
} else if (require.main === module) {
  const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const plan = planForEvent(report, process.env);
  const version = require('@playwright/test/package.json').version;
  const { counts, filters, jobs } = plan;
  fs.writeFileSync(process.argv[3], JSON.stringify({ sha: process.env.GITHUB_SHA, version, ...plan }, null, 2));
  outputs({ matrix: jobs, filters, version, counts });
  const labels = { core: '核心', regular: '普通回归', audit: '全页巡检' };
  const summary = [
    '## 浏览器测试计划', '', plan.reason, '',
    ...Object.entries(counts).map(([suite, count]) =>
      '- ' + labels[suite] + ' · ' + count + ' 条 · ' + jobs.filter(job => job.suite === suite).length + ' 个分片'),
    '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);
}
module.exports = { previousRun, changedFiles, selectFiles, createPlan, planForEvent };
