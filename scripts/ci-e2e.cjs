const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const tabs = new Set(require('../src/services/tab-bar.generated.json').map(tab => tab.pagePath.split('/')[1]));

// 按业务选择测试，再按耗时分片。audit/regular 只影响分片，不代表重要程度。
const audit = /^(qa-|time[.-]|ui-fix-|web-parity-|spacing-|tab-bar\.|life-footprints\.)/;
// 除直接访问业务路由的 spec，还要包含通过菜单、首页、公共 fixture 进入的流程。
const related = {
  about: /^(auth-policy|profile|navigation|qa-platform-)/,
  admin: /^(admin-|dict-|menu-|storage-admin|users-|user-dict|bank-card-covers-admin|membership-providers|qa-platform-|ui-fix-audit)/,
  'annual-report': /^annual-report/,
  auth: /^(auth|secondary-unlock|web-scan|binding-menu|qa-platform-)/,
  'body-profile': /^(body-profile|ui-fix-body|profile|qa-domains-)/,
  categories: /^(categor|exercise-|time[.-]|wardrobe-categories|business-icons|finance-category|ui-fix-categories|qa-domains-)/,
  coding: /^(coding-|ui-fix-coding|loading-states|dashboard|qa-domains-)/,
  'daily-status': /^(daily-status|calendar|qa-records-)/,
  'data-export': /^(data-export|profile|qa-platform-)/,
  finance: /^(finance-|expense-|bank-card-|ledger-|wechat-bill|home-finance-|home-summary-|web-parity-finance|qa-domains-)/,
  goods: /^(device-|wardrobe-|household|home-wardrobe|home-business|home-summary|web-parity-finance|qa-domains-)/,
  home: /^(home-|dashboard|overview-|business-|card-pin-|loading-states|tab-bar|auth|secondary-unlock|qa-platform-)/,
  'home-settings': /^(home-|dashboard|profile|qa-platform-)/,
  life: /^(life\.|navigation|menu-|binding-menu|secondary-unlock|tab-bar|qa-platform-)/,
  'life-footprints': /^life-footprints/,
  login: /^(auth|secondary-unlock|web-scan|client-reset|qa-platform-)/,
  mcp: /^(mcp-|api-keys|qa-platform-)/,
  member: /^(member|home-membership|home-business|qa-domains-)/,
  messages: /^(messages-|weekly-analysis|web-parity-social|qa-domains-)/,
  personality: /^(personality-|profile|qa-domains-)/,
  profile: /^(profile|achievement|menu-|api-keys|secondary-unlock|tab-bar|qa-platform-)/,
  'profile-settings': /^(profile|preferences|menu-|numeric-secondary|secondary-unlock|qa-platform-)/,
  records: /^(record|activity-|anniversary|exercise-|honor-|library|media-|movie-|note-|reading-|top250|video-|weread-|home-|time[.-]|qa-records-|web-parity-records)/,
  relationship: /^(relationship|card-pin-|ui-fix-relationship|web-parity-social|qa-domains-)/,
  'scan-login': /^(web-scan|auth|qa-platform-)/,
  tasks: /^(tasks-|records-tasks|goal-|home-|dashboard|ui-fix-goals|web-parity-tasks|qa-records-)/,
  time: /^(time[.-]|exercise-|home-time-|dashboard|category-|tab-bar|qa-records-|web-parity-tasks)/,
  vault: /^(vault|ui-fix-vault|secondary-unlock|qa-domains-)/,
};

const validSha = value => /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);

// GitHub 可取消前一个 push。跨过未完成的运行，保留从上次已生成计划的提交到当前提交的所有变化。
// 单测或镜像失败时浏览器仍可能已排期，因此不能只查全绿的 Validate。
function previousBase(before, runNumber, api) {
  if (!validSha(before)) return null;
  const { workflow_runs: runs } = api('actions/workflows/ci.yml/runs?branch=main&event=push&status=completed&per_page=20');
  const previous = runs.find(run => run.run_number < runNumber && ['success', 'failure'].includes(run.conclusion));
  if (!previous || !validSha(previous.head_sha)) return null;
  const name = 'browser-plan-' + previous.head_sha;
  const { artifacts } = api(`actions/runs/${previous.id}/artifacts?name=${name}`);
  return artifacts.some(artifact => artifact.name === name && !artifact.expired) ? previous.head_sha : null;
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

function selectFiles(changes, files, read = name => fs.readFileSync(path.join(__dirname, '../tests/e2e', name), 'utf8')) {
  const all = reason => ({ scope: 'full', reason, files });
  if (!changes?.length) return all('完整验证或变更范围不可用');
  const areas = new Set();
  const edited = new Set();
  for (const file of changes) {
    if (/^(docs\/|(?:README|AGENTS)\.md$|tests\/[^/]+\.test\.mjs$)/.test(file)) continue;
    const spec = file.match(/^tests\/e2e\/(.+)$/)?.[1];
    if (spec && files.includes(spec)) {
      edited.add(spec);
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
  if (areas.size) {
    try {
      for (const name of files) entries.set(name, entrySources(name, cached));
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
  if (!edited.size) return { scope: 'core', reason: '仅文档或单元测试变更', files: [] };
  const reason = areas.size ? '业务目录 ' + [...areas].join('、') + ' 和改动的用例' : '改动的浏览器用例';
  return { scope: 'affected', reason, files: [...edited].sort() };
}

// 使用 Playwright 实际发现的用例计数。参数化测试、嵌套 describe 和文件内混合标签均计入。
function createPlan(report, changes, read) {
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
  const selected = selectFiles(changes, [...sizes.keys()], read);
  const jobs = [{ suite: 'core', shard: 1, total: 1 }];
  const counts = { core };
  const filters = {};
  // 让耗时较长的 regular 分片先排队。小范围改动不启动空分片。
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
  return { ...selected, counts, jobs, filters };
}

if (require.main === module && process.argv[2] === '--base') {
  const { GITHUB_REPOSITORY: repo, GITHUB_RUN_NUMBER: number, BEFORE_SHA: before } = process.env;
  try {
    const sha = previousBase(before, Number(number), endpoint =>
      JSON.parse(execFileSync('gh', ['api', 'repos/' + repo + '/' + endpoint], { encoding: 'utf8' })));
    if (sha) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'sha=' + sha + '\n');
  } catch {
    console.warn('无法核对上一次浏览器计划，本次执行全量回归。');
  }
} else if (require.main === module) {
  const { GITHUB_SHA: sha, GITHUB_EVENT_NAME: event, BEFORE_SHA: before } = process.env;
  const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const plan = createPlan(report, event === 'push' ? changedFiles(before, sha) : null);
  const version = require('@playwright/test/package.json').version;
  fs.writeFileSync(process.argv[3], JSON.stringify({ sha, version, before, ...plan }, null, 2));
  const summary = [
    '## 浏览器测试计划', '',
    plan.reason + ' · 选定 ' + plan.files.length + ' 个文件，始终包含核心用例',
    event !== 'push' ? '核心与全部扩展用例在本次运行中执行。'
      : plan.jobs.length === 1 ? '本次只需运行核心用例。'
        : '核心用例随 Validate 执行。扩展结果见同一提交的 Browser regression。',
    '',
  ];
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n'));
  console.log(summary.join('\n'));
}
module.exports = { previousBase, changedFiles, selectFiles, createPlan };
