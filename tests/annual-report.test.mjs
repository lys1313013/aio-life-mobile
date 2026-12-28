import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build, transform } from 'esbuild';
import spacing from '../src/styles/spacing.json' with { type: 'json' };
import typography from '../src/styles/typography.json' with { type: 'json' };

const src = await readFile(new URL('../src/pages/annual-report/report.ts', import.meta.url), 'utf8');
const { code } = await transform(src, { loader: 'ts', format: 'esm' });
const { readReport, chapters, keywords, duration, posterSummary } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const empty = {
  year: 2024, currentYear: 2024, through: '2024-03-01',
  activeDays: 0, monthlyDays: Array(12).fill(0), first: null, streakDays: 0, streakStart: null,
  moment: null, time: null, exercise: null, movies: null, books: null, thoughts: 0, memos: 0,
  tasks: 0, goals: 0, events: 0, milestones: 0, lockedMenuPath: null, expiresInMillis: null,
  devices: null, clothes: null, outfits: 0, household: null, memberships: 0, footprints: null, statusDays: 0, honors: 0,
};
const day = { date: '2024-02-29', sources: ['book'] };
const first = {
  ...empty, activeDays: 1, monthlyDays: [0, 1, ...Array(10).fill(0)], first: day, streakDays: 1,
  streakStart: day.date, books: { count: 1, firstDate: day.date, firstTitle: '私人的书名' },
};

test('竖屏按正文和底部安全区分配画幅，拉高窗口不扩大页脚间距', async () => {
  const result = await build({ entryPoints: ['src/pages/annual-report/scene-layout.ts'], bundle: true, format: 'esm', write: false });
  const { reportViewport, sceneLayout } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
  for (const [width, height, inset] of [[320, 520, 0], [390, 796, 34], [440, 908, 0], [820, 1132, 20]]) {
    const view = reportViewport(width, height, false, inset, typography.roles);
    assert.equal(view.body + spacing.controlMin + spacing.page + inset, height);
    const cover = sceneLayout('bridge', view);
    assert.deepEqual(cover, sceneLayout('bridge', view, view.coverCopy));
    const extra = typography.roles.prose.lineHeight * 2;
    const longer = sceneLayout('town', view, view.coverCopy + extra);
    assert.equal(cover.top - longer.top, extra);
    assert.equal(view.body - cover.top - view.coverCopy, view.compact ? spacing.inline : spacing.modal);
    assert.ok(cover.artHeight > cover.top);
    assert.ok(sceneLayout('town', view, view.body).top > 0);
    const header = 54 + spacing.controlMin;
    const full = reportViewport(width, height, false, inset, typography.roles, header);
    assert.ok(sceneLayout('town', full, full.body).top >= header);
    const wide = reportViewport(height, width, true, inset, typography.roles, header);
    const panel = sceneLayout('bridge', wide);
    assert.equal(panel.artHeight, width);
    assert.equal(panel.top, header);
  }
});

test('无可见记录时保留年份、解锁提示，不拼接虚构章节或关键词', () => {
  const data = readReport({ ...empty, lockedMenuPath: '/record/memo' });
  const pages = chapters(data, '');
  assert.deepEqual(pages.map(p => p.scene), ['bridge']);
  assert.match(pages[0].lines.join(''), /解锁/);
  for (const cover of [pages[0], chapters(readReport(empty), '')[0]]) {
    assert.doesNotMatch(cover.lines.join(''), /年份/);
  }
  assert.deepEqual(keywords(data), []);
});

test('只有闰日的一本书也有首日和结尾，没有无关的空章节', () => {
  const data = readReport(first);
  const pages = chapters(data, '小雨');
  assert.deepEqual(pages.map(p => p.scene), ['bridge', 'coast', 'window', 'stars']);
  assert.match(pages[0].lines[0], /小雨，还记得 2 月 29 日吗/);
  assert.match(pages[0].lines[1], /一本书/);
  assert.match(pages[2].lines.join(''), /《私人的书名》/);
  assert.deepEqual(keywords(data).map(k => k.word), ['纸上远行']);
});

test('同日多来源由服务端去重，关键词和海报摘要只含可见统计', () => {
  const moment = { date: day.date, sources: ['time', 'exercise', 'book', 'movie', 'task'] };
  const data = readReport({
    ...first, first: moment, moment, time: { days: 1, minutes: 60, categories: [{ name: '私人的分类', minutes: 60 }] },
    exercise: { days: 1, favorite: '私人的运动', favoriteDays: 1 }, tasks: 1,
    movies: { count: 1, firstTitle: '私人的片名', firstDate: day.date }, expiresInMillis: 2000, lockedMenuPath: '/record/memo',
  });
  const pages = chapters(data, '私人的昵称');
  assert.equal(pages[1].title, '1 天');
  assert.equal(pages[2].title, '1 小时');
  assert.equal(pages[4].title, '2 个故事');
  assert.equal(pages[5].title, '2 月 29 日');
  assert.deepEqual(pages[5].lines.slice(0, 3), ['那天，你记下了时间，做了运动，', '读完了书，看完了影视作品，', '还完成了待办。']);
  const words = keywords(data);
  assert.deepEqual(words.map(k => k.word), ['跃动', '纸上远行', '入戏', '行动派', '有迹可循']);
  for (const word of words) {
    const summary = posterSummary(data, word);
    assert.deepEqual(Object.keys(summary).sort(), ['days', 'monthlyDays', 'months', 'reason', 'streak', 'through', 'word', 'year']);
    assert.doesNotMatch(JSON.stringify(summary), /私人的|2024-02-29|record|memo/);
  }
  assert.deepEqual([1, 59, 60, 61, 1440].map(duration), ['1 分钟', '59 分钟', '1 小时', '1 小时 1 分', '24 小时']);
});

test('拒绝错年、未来日期、越界统计、未知来源、非法有效期和缺失字段', () => {
  assert.throws(() => readReport({ ...first, currentYear: 2025 }), /数据异常/);
  for (const override of [
    { activeDays: '1' }, { activeDays: 0 }, { year: 2025 }, { through: '2024-02-30' },
    { monthlyDays: [1] }, { monthlyDays: [0, 0, 0, 1, ...Array(8).fill(0)] },
    { monthlyDays: [0, 30, ...Array(10).fill(0)], activeDays: 30 }, { streakDays: 2 },
    { first: null }, { first: { ...day, sources: ['unknown'] } }, { moment: day },
    { books: undefined }, { books: { ...first.books, firstDate: '2024-03-02' } }, { tasks: -1 },
    { exercise: { days: 1, favoriteDays: 2 } }, { time: { days: 1, minutes: 1441, categories: [] } },
    { time: { days: 1, minutes: 150, categories: Array(6).fill({ name: '多出一项', minutes: 10 }) } },
    { time: { days: 1, minutes: 10, categories: Array(2).fill({ name: '重复', minutes: 9 }) } },
    { devices: { count: 1, firstDate: '2025-01-02', firstName: '旧设备' } },
    { clothes: { count: -1, firstDate: day.date, firstName: '外套' } }, { outfits: '4' }, { household: undefined },
    { footprints: { count: 1, cities: 2 } }, { statusDays: 2 }, { honors: -1 }, { memberships: -1 },
    { lockedMenuPath: 'invalid' }, { expiresInMillis: 0 }, { expiresInMillis: 1800001 },
  ]) assert.throws(() => readReport({ ...first, ...override }), /数据异常/);
});

test('只有搭配、订阅或足迹也有独立章节，不凭空出现设备或衣物数量', () => {
  for (const [source, fields, scene, title] of [
    ['outfit', { outfits: 2 }, 'closet', '2 套搭配'],
    ['membership', { memberships: 1 }, 'home', '1 项订阅'],
    ['footprint', { footprints: { count: 2, cities: 0 } }, 'lake', '2 处足迹'],
  ]) {
    const data = readReport({ ...first, books: null, first: { ...day, sources: [source] }, ...fields });
    const pages = chapters(data, '');
    assert.deepEqual(pages.map(p => p.scene), ['bridge', 'coast', scene, 'stars']);
    assert.equal(pages[2].title, title);
    assert.doesNotMatch(JSON.stringify(pages), /undefined|0 件衣物|0 台设备/);
  }
});

test('开场、同日回忆、生活用品页和海报都使用订阅名称', () => {
  const report = readReport({ ...first, first: { ...day, sources: ['membership'] }, books: null, memberships: 3 });
  const only = chapters(report, '');
  assert.match(only[0].lines[1], /第一项订阅/);
  const word = keywords(report)[0];
  assert.match(posterSummary(report, word).reason, /3 项订阅/);
  const mixed = chapters({ ...report, household: { count: 1, firstDate: day.date, firstName: '茶壶' },
    moment: { ...day, sources: ['household', 'membership'] } }, '');
  assert.match(mixed.find(p => p.scene === 'home').lines.join(''), /3 项订阅/);
  assert.match(mixed.find(p => p.scene === 'town').lines.join(''), /开通了订阅/);
  assert.doesNotMatch(JSON.stringify([only, mixed, word]), /会员/);
});

test('物品首件名称只出现在授权章节，切换任何关键词都不会进入海报', () => {
  const item = { count: 1, firstDate: day.date, firstName: '私人物品' };
  const data = readReport({ ...first, devices: item, clothes: item, household: item, outfits: 1, honors: 1, statusDays: 1 });
  assert.equal(chapters(data, '').filter(p => p.lines.join('').includes(item.firstName)).length, 3);
  for (const word of keywords(data)) assert.doesNotMatch(JSON.stringify(posterSummary(data, word)), /私人物品/);
});

test('微信、App 用各自的临时目录预览，关闭和写入失败都回收文件，H5 不写磁盘', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
  const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
  const file = await readFile(new URL('../src/pages/annual-report/poster-file.ts', import.meta.url), 'utf8');
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  for (const [platform, target, directory] of [
    ['mp-weixin', undefined, 'user'], ['app', 'app-android', 'cache'], ['app', 'app-ios', 'cache'], ['h5', undefined, null],
  ]) {
    const context = initScopedPreContext(platform, {}, target, true).preUVueContext;
    const { code } = await transform(preprocess(file, context, { type: 'js' }), { loader: 'ts', format: 'cjs' });
    const module = { exports: {} };
    const removed = [], writes = [];
    let fail = false;
    new Function('module', 'uni', code)(module, {
      env: { USER_DATA_PATH: 'user', CACHE_PATH: 'cache' },
      base64ToArrayBuffer: text => Buffer.from(text, 'base64'),
      getFileSystemManager: () => ({
        writeFile(options) { writes.push(options.filePath); if (fail) options.fail(); else options.success(); },
        unlink({ filePath }) { removed.push(filePath); },
      }),
    });
    const { previewFile, releasePreview } = module.exports;
    await assert.rejects(previewFile('data:,'), /海报生成失败/);
    const path = await previewFile(png);
    releasePreview(path);
    if (directory) {
      assert.ok(path.startsWith(directory + '/annual-ticket-'));
      assert.deepEqual(removed, [path]);
      fail = true;
      await assert.rejects(previewFile(png), /海报文件生成失败/);
      assert.deepEqual(removed, writes);
    } else {
      assert.equal(path, png);
      assert.deepEqual(writes, []);
      assert.deepEqual(removed, []);
    }
  }
});
