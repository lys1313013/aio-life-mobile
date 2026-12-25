import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { createReport, checkSettings, LIMIT_BYTES, WARNING_BYTES } = require('../scripts/weixin-size-report.cjs');
const config = { compileType: 'miniprogram', setting: { minified: true, minifyWXSS: true, minifyWXML: true, uploadWithSourceMap: false } };
function fixture(extra = {}, app = {}) {
  return { 'app.json': JSON.stringify({ pages: ['pages/home/index'], ...app }), 'pages/home/index.js': '', ...extra };
}
function mainOfSize(bytes) {
  const files = fixture();
  files['asset.bin'] = Buffer.alloc(bytes - Buffer.byteLength(files['app.json']));
  return files;
}

test('微信编译后的字节数保留多字节文本和二进制，不按字符数或 gzip/ZIP 大小计费', () => {
  const result = createReport(fixture({ '文档.txt': '生活🙂', 'asset.bin': Buffer.from([0, 255, 1]) }));
  const files = result.packages[0].files;
  assert.equal(files.find(file => file.path === '文档.txt').bytes, 10);
  assert.equal(files.find(file => file.path === 'asset.bin').bytes, 3);
});

test('精确处理 1900 KB 预警与 2048 KB 硬上限，超出一字节即失败', () => {
  assert.equal(createReport(mainOfSize(WARNING_BYTES)).status, 'ok');
  assert.equal(createReport(mainOfSize(WARNING_BYTES + 1)).status, 'warning');
  assert.equal(createReport(mainOfSize(LIMIT_BYTES)).status, 'warning');
  const over = createReport(mainOfSize(LIMIT_BYTES + 1));
  assert.equal(over.status, 'error');
  assert.equal(over.packages[0].remainingBytes, -1);
});

test('主包达到工程预算时仅预警，超过一字节即阻断', () => {
  const { mainBudgetKB } = require('../scripts/weixin-package-policy.json');
  const mainBudgetBytes = mainBudgetKB * 1024;
  const atBudget = createReport(mainOfSize(mainBudgetBytes), { mainBudgetBytes });
  assert.equal(atBudget.status, 'warning');
  assert.equal(atBudget.packages[0].budgetRemainingBytes, 0);
  const over = createReport(mainOfSize(mainBudgetBytes + 1), { mainBudgetBytes });
  assert.equal(over.status, 'error');
  assert.equal(over.packages[0].budgetRemainingBytes, -1);
  assert.ok(over.packages[0].remainingBytes > 0);
});

test('主包与分包独立计数，目录名称前缀相似的主包文件不会漏算', () => {
  const result = createReport(fixture({ 'pages/test/index.js': Buffer.alloc(LIMIT_BYTES), 'pages/testing/index.js': 'main', 'common/vendor.js': 'shared' }, {
    subPackages: [{ root: 'pages/test/', pages: ['index'] }],
  }));
  assert.equal(result.packages[1].bytes, LIMIT_BYTES);
  assert.equal(result.packages[1].status, 'warning');
  assert.ok(result.packages[0].files.some(file => file.path === 'pages/testing/index.js'));
  assert.ok(result.packages[0].files.some(file => file.path === 'common/vendor.js'));
  assert.ok(result.totalBytes > LIMIT_BYTES);
  assert.equal(result.status, 'warning');
});

test('独立分包超限同样阻断，兼容 subpackages 写法且文件不会重复计数', () => {
  const result = createReport(fixture({ '/pages/test/index.js': Buffer.alloc(LIMIT_BYTES + 1) }, {
    subpackages: [{ root: 'pages/test', pages: ['index'], independent: true }],
  }));
  assert.equal(result.status, 'error');
  assert.equal(result.packages[1].bytes, LIMIT_BYTES + 1);
  assert.equal(result.packages[0].files.length, 2);
});

test('编译结果或分包异常时失败，不回退为空包通过', () => {
  assert.throws(() => createReport({}), /缺少 app.json/);
  assert.throws(() => createReport({ 'app.json': '{' }));
  assert.throws(() => createReport(fixture({ 'asset': {} })), /无效的编译内容/);
  assert.throws(() => createReport(fixture({ '../asset': '' })), /无效的编译产物路径/);
  assert.throws(() => createReport(fixture({ '/app.json': '{}' })), /路径重复/);
  assert.throws(() => createReport(fixture({}, { subPackages: [{ root: 'pages/missing', pages: ['index'] }] })), /缺少编译产物/);
  assert.throws(() => createReport(fixture({}, { plugins: { example: {} } })), /不支持/);
});

test('发布压缩选项或开发工具私有编译配置漂移时阻断检查', () => {
  assert.doesNotThrow(() => checkSettings(config, { setting: { bigPackageSizeSupport: true } }));
  assert.throws(() => checkSettings({ ...config, setting: { ...config.setting, minified: false } }), /minified/);
  assert.throws(() => checkSettings(config, { setting: { minifyWXSS: false } }), /覆盖/);
  assert.throws(() => checkSettings(config, { setting: { uploadWithSourceMap: true } }), /覆盖/);
  assert.throws(() => checkSettings({ ...config, miniprogramRoot: 'other/' }), /根目录/);
});

test('报告按真实字节数排序，能直接定位最大的主包文件', () => {
  const report = createReport(fixture({ 'small.bin': Buffer.alloc(1024), 'large.bin': Buffer.alloc(4096) }));
  assert.equal(report.packages[0].files[0].path, 'large.bin');
  assert.equal(report.packages[0].files[1].path, 'small.bin');
});

test('CLI 缺失构建产物时退出失败并删除旧报告，不会伪报上次的通过结果', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-size-cli-test-'));
  try {
    const report = path.join(temp, 'report.json');
    fs.writeFileSync(report, '{"status":"ok"}');
    fs.writeFileSync(path.join(temp, 'report.txt'), '旧的通过报告');
    const child = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/check-weixin-size.cjs', import.meta.url)), '--project', path.join(temp, 'missing-build'), '--report', report], { encoding: 'utf8' });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /微信编译失败/);
    assert.equal(fs.existsSync(report), false);
    assert.equal(fs.existsSync(path.join(temp, 'report.txt')), false);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('CLI 在成功、编译失败和超时后均清理隔离的编译缓存与临时项目', async t => {
  for (const mode of ['success', 'failure', 'timeout']) {
    await t.test(mode, () => {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-size-isolation-test-'));
      try {
        const project = path.join(temp, 'project');
        fs.mkdirSync(project);
        fs.writeFileSync(path.join(project, 'project.config.json'), JSON.stringify(config));
        fs.writeFileSync(path.join(project, 'app.json'), JSON.stringify({ pages: ['pages/home/index'] }));
        fs.writeFileSync(path.join(project, 'source-marker.txt'), 'original project');
        const probe = path.join(temp, 'probe.json');
        const preload = path.join(temp, 'compiler.cjs');
        // Exercise the real CLI/worker lifecycle without uploading or compiling the app.
        // The substitute reproduces miniprogram-ci's cwd-relative cache directory.
        fs.writeFileSync(preload, `
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const Module = require('node:module');
const childProcess = require('node:child_process');
const spawnSync = childProcess.spawnSync;
childProcess.spawnSync = (command, args, options) => spawnSync(command, args, {
  ...options, timeout: ${JSON.stringify(mode)} === 'timeout' ? 3000 : options.timeout,
});
const load = Module._load;
Module._load = function (request, ...args) {
  if (request === 'miniprogram-ci/dist/config/config') return { DefaultProjectAttr: {} };
  if (request === 'miniprogram-ci') return {
    Project: class { constructor(options) { Object.assign(this, options); } },
    async getCompiledResult({ project }) {
      const cache = path.resolve(createHash('md5').update(project.projectPath + '|summer').digest('hex'));
      fs.mkdirSync(cache);
      fs.writeFileSync(path.join(cache, 'compiler.tmp'), 'temporary cache');
      fs.writeFileSync(${JSON.stringify(probe)}, JSON.stringify({
        cwd: process.cwd(),
        tempDir: fs.realpathSync(os.tmpdir()),
        project: fs.realpathSync(project.projectPath),
        cache,
      }));
      if (${JSON.stringify(mode)} === 'failure') throw new Error('simulated compiler failure');
      if (${JSON.stringify(mode)} === 'timeout') await new Promise(() => setInterval(() => {}, 1000));
      return { 'app.json': JSON.stringify({ pages: ['pages/home/index'] }), 'pages/home/index.js': 'Page({});' };
    },
    cleanCache() {},
  };
  return load.call(this, request, ...args);
};
`);
        const child = spawnSync(process.execPath, [
          fileURLToPath(new URL('../scripts/check-weixin-size.cjs', import.meta.url)),
          '--project', 'project', '--report', 'report.json',
        ], {
          cwd: temp,
          encoding: 'utf8',
          timeout: 15000,
          env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require ${JSON.stringify(preload)}` },
        });
        assert.ifError(child.error);
        assert.equal(child.status, mode === 'success' ? 0 : 1, child.stderr);
        const observed = JSON.parse(fs.readFileSync(probe, 'utf8'));
        assert.notEqual(observed.cwd, fs.realpathSync(temp));
        assert.equal(observed.tempDir, observed.cwd);
        assert.equal(path.dirname(observed.project), observed.cwd);
        assert.equal(path.dirname(observed.cache), observed.cwd);
        for (const dir of [observed.cwd, observed.project, observed.cache]) {
          assert.equal(fs.existsSync(dir), false, `未清理编译目录：${dir}`);
        }
        assert.equal(fs.readFileSync(path.join(project, 'source-marker.txt'), 'utf8'), 'original project');
        assert.equal(fs.existsSync(path.join(temp, 'report.json')), mode === 'success');
        if (mode === 'success') {
          assert.equal(JSON.parse(fs.readFileSync(path.join(temp, 'report.json'), 'utf8')).status, 'ok');
          assert.equal(fs.existsSync(path.join(temp, 'report.txt')), true);
        } else {
          assert.match(child.stderr, mode === 'timeout' ? /ETIMEDOUT/ : /simulated compiler failure/);
        }
      } finally {
        fs.rmSync(temp, { recursive: true, force: true });
      }
    });
  }
});
