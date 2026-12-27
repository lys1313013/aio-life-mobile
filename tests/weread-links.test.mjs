import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';
import { parse } from '@vue/compiler-sfc';

let instance = 0;
async function load(source) {
  const code = transformSync(source, { loader: 'ts', format: 'esm' }).code;
  // 同一平台编译后的模块相同，每个用例都需要独立的页面状态和跳转记录。
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64') + '#' + instance++);
}
const links = await load(fs.readFileSync(new URL('../src/services/weread-links.ts', import.meta.url), 'utf8'));

test('微信读书书籍 ID 与网页 hash 分离，保留长 ID，拒绝注入', () => {
  assert.equal(links.wereadAppLink('9223372036854775807'), 'weread://reading?bId=9223372036854775807&style=1');
  for (const value of ['', undefined, '1&bId=2', '1#Intent;package=evil', '1/2']) assert.equal(links.wereadAppLink(value), '');
  assert.equal(links.wereadWebLink('https://weread.qq.com/book-detail?type=1&v=mock-hash'), 'https://weread.qq.com/web/reader/mock-hash');
  for (const value of ['javascript:alert(1)', 'https://weread.qq.com.evil.test/book', 'https://user@weread.qq.com/web/reader/1', 'https://weread.qq.com/book-detail?v=', 'https://weread.qq.com/book-detail?v=%ZZ']) assert.equal(links.wereadWebLink(value), '');
});

test('手机浏览器即时唤起及安全的网页回退，桌面 UA 不误判', () => {
  const web = 'https://weread.qq.com/web/reader/mock-hash';
  assert.match(links.wereadBrowserLink('123', 'Android Chrome', web), new RegExp('^intent://reading\\?bId=123&style=1#Intent;'));
  assert.ok(links.wereadBrowserLink('123', 'Android Chrome', web).includes(`S.browser_fallback_url=${encodeURIComponent(web)};end`));
  assert.ok(!links.wereadBrowserLink('123', 'Android Chrome', 'https://evil.test').includes('fallback'));
  for (const ua of ['iPhone Safari', 'Android MicroMessenger']) assert.equal(links.wereadBrowserLink('123', ua, web), links.wereadAppLink('123'));
  assert.equal(links.isMobileBrowser('Macintosh', 5), true);
  assert.equal(links.isMobileBrowser('Macintosh', 0), false);
  assert.equal(links.isMobileBrowser('Windows', 5), false);
});

test('Android 原生入口指定微信读书包；未安装/系统拒绝可回退，非法目标不启动', async () => {
  let source = fs.readFileSync(new URL('../src/uni_modules/aio-weread-launcher/utssdk/app-android/index.uts', import.meta.url), 'utf8');
  source = source.replace(/^import .*$/gm, '');
  const mock = `
    export const calls = [];
    export const state = { fail: false };
    class Intent { static ACTION_VIEW = 'view'; constructor(action, uri) { this.action = action; this.uri = uri; } setPackage(value) { this.packageName = value; } }
    const Uri = { parse(value) { const u = new URL(value); return { value, getScheme: () => u.protocol.slice(0,-1), getHost: () => u.hostname, getUserInfo: () => u.username || u.password || null }; } };
    const UTSAndroid = { getUniActivity() { return { startActivity(intent) { if (state.fail) throw Error('not installed'); calls.push(intent); } }; } };
  `;
  const native = await load(mock + source);
  assert.equal(native.openWereadBook('123'), true);
  assert.equal(native.calls[0].packageName, 'com.tencent.weread');
  assert.equal(native.calls[0].uri.value, 'weread://reading?bId=123&style=1');
  assert.equal(native.openWereadBook('1&evil=1'), false);
  assert.equal(native.openWereadWeb('https://evil.test'), false);
  assert.equal(native.openWereadWeb('https://user@weread.qq.com/'), false);
  native.state.fail = true;
  assert.equal(native.openWereadBook('123'), false);
  assert.equal(native.openWereadWeb('https://weread.qq.com/web/reader/mock'), false);
  native.state.fail = false;
  assert.equal(native.openWereadWeb('https://weread.qq.com/web/reader/mock'), true);
  assert.equal(native.calls.length, 2);
});

async function pageRuntime(platform, ua = '') {
  let source = parse(fs.readFileSync(new URL('../src/pages/records/weread.uvue', import.meta.url), 'utf8')).descriptor.scriptSetup.content;
  const active = [true];
  const preprocess = value => value.split('\n').filter(line => {
    const start = line.match(/\/\/ #if(n?)def (.+)/);
    if (start) { active.push(active.at(-1) && (start[1] ? start[2] !== platform : start[2].split(' || ').includes(platform))); return false; }
    if (line.includes('// #endif')) { active.pop(); return false; }
    return active.at(-1);
  }).join('\n').replace(/^import[\s\S]*?from ['"][^'"]+['"];?/gm, '');
  source = preprocess(source);
  const blocks = preprocess(fs.readFileSync(new URL('../src/services/list-blocks.ts', import.meta.url), 'utf8')).replace(/export /g, '');
  const images = preprocess(fs.readFileSync(new URL('../src/services/image-path.ts', import.meta.url), 'utf8')).replace(/export /g, '');
  const navigation = preprocess(fs.readFileSync(new URL('../src/services/weread-navigation.ts', import.meta.url), 'utf8')).replace(/export /g, '');
  const helper = fs.readFileSync(new URL('../src/services/weread-links.ts', import.meta.url), 'utf8').replace(/export /g, '');
  const dates = fs.readFileSync(new URL('../src/services/time-format.ts', import.meta.url), 'utf8').replace(/export /g, '');
  const calendar = fs.readFileSync(new URL('../src/services/calendar.ts', import.meta.url), 'utf8').replace(/export /g, '');
  const chart = preprocess(fs.readFileSync(new URL('../src/services/weread-chart.ts', import.meta.url), 'utf8')).replace(/export /g, '');
  const trendSource = preprocess(fs.readFileSync(new URL('../src/pages/records/services/weread-trend.ts', import.meta.url), 'utf8')).replace(/export /g, '');
  const mocks = `
    export const calls = []; export const state = { nativeOK: true };
    const ref = value => ({ value }), shallowRef = ref, reactive = value => value, computed = get => ({ get value() { return get(); } });
    const watch = () => {}, session = { token: 'fixture-weread-links' };
    const useAppLayout = () => ({ appGridItem: () => ({}) });
    const usePageRefresh = load => load;
    const onLoad = () => {}, onShow = () => {};
    const createRecordScope = () => ({ wait: value => value });
    const navigator = { userAgent: ${JSON.stringify(ua)}, maxTouchPoints: 0 };
    const window = { location: { assign: url => calls.push(['scheme', url]) }, open: url => { calls.push(['window', url]); return { location: { replace: link => calls.push(['replace', link]) }, close: () => {} }; } };
    const uni = { showToast: value => calls.push(['toast', value]), setClipboardData: value => calls.push(['copy', value.data]) };
    const openWereadBook = id => { calls.push(['native', id]); return state.nativeOK; };
    const openWereadWeb = url => { calls.push(['native-web', url]); return true; };
    const openExternalWeb = openWereadWeb;
    const fetchWereadBookLink = async id => { calls.push(['query', id]); return { deepLink: 'https://weread.qq.com/book-detail?type=1&v=mock-hash' }; };
  `;
  return load([mocks, blocks, images, helper, navigation, dates, calendar, trendSource, chart, 'const readingTime = formatCompactWereadDuration;', source,
    'export { openRankBook, openWebBook, showWebFallback, bookLinkErrors, date, mode, timestamp, stats, snapshot, rankItems, failedCovers, trend, readingMetrics, trendBars };'].join('\n'));
}

test('排行保留原有书名和跳转 ID，缺名按同一版本补全，封面失败可回退', async () => {
  const page = await pageRuntime('APP-ANDROID');
  const id = '9223372036854775807', otherId = '9223372036854775806';
  page.snapshot.value = {
    shelf: { books: [{ bookId: id, title: '模拟书名', cover: '/shelf.svg' }, { bookId: otherId, title: '另一版本' }] },
    notebooks: { books: [{ bookId: id, book: { title: '模拟笔记本书名' } }] },
  };
  const readLongest = [
    { book: { bookId: id, title: ' 未知书籍 ', cover: '/rank.svg' }, readTime: 7200 },
    { book: { bookId: 'missing', title: '未知书籍' }, readTime: 5400 },
    { book: { bookId: otherId, title: ' 统计原名 ' }, readTime: 3600 },
    { albumInfo: { name: '模拟音频' }, readTime: 1800 },
  ];
  page.stats.value = { readLongest };
  const rows = page.rankItems.value;
  assert.deepEqual(rows.map(row => [row.title, row.readTime]), [['模拟书名', 7200], ['统计原名', 3600], ['模拟音频', 1800]]);
  assert.equal(rows[0].cover, '/rank.svg');
  page.failedCovers.value['/rank.svg'] = true;
  assert.equal(page.rankItems.value[0].cover, '/shelf.svg');
  await page.openRankBook(rows[0].book);
  assert.deepEqual(page.calls, [['native', id]]);
  assert.equal(readLongest.length, 4);
  assert.equal(readLongest[0].book.title, ' 未知书籍 ');
});

test('累计排行中只有时长的记录不占名次，阅读总时长不变', async () => {
  const page = await pageRuntime('WEB');
  page.mode.value = '累计';
  const unnamed = { readTime: 6 * 3600 + 35 * 60 };
  page.stats.value = {
    totalReadTime: 7 * 3600 + unnamed.readTime + 1800,
    readLongest: [
      { book: { bookId: 'first', title: '模拟第一本' }, readTime: 7 * 3600 },
      unnamed,
      { book: { bookId: 'next', title: '模拟下一本' }, readTime: 1800 },
    ],
  };
  assert.deepEqual(page.rankItems.value.map(row => row.title), ['模拟第一本', '模拟下一本']);
  assert.equal(page.readingMetrics.value[0].value, '14小时5分');

  page.stats.value = { totalReadTime: unnamed.readTime, readLongest: [unnamed] };
  assert.deepEqual(page.rankItems.value, []);
  assert.equal(page.readingMetrics.value[0].value, '6小时35分');
});

test('看板统计和图表提示展示相同的分钟数', async () => {
  const page = await pageRuntime('APP-ANDROID');
  page.date.value = '2026-10-04';
  page.mode.value = '周';
  page.stats.value = { totalReadTime: 6150, dayAverageReadTime: 30, readDays: 1, readTimes: { [page.timestamp()]: 6150 } };
  assert.deepEqual(page.readingMetrics.value.map(item => item.value), ['1小时43分', '1 天', '不足1分钟']);
  assert.match(page.trendBars.value.find(point => point.value > 0).tip, /1 小时 43 分$/);
});

test('实际页面统计日期不依赖 Android locale，上海零点有效且拒绝非法日期', async () => {
  const page = await pageRuntime('APP-ANDROID');
  assert.match(page.date.value, /^\d{4}-\d{2}-\d{2}$/);
  page.date.value = '2026-10-04';
  assert.equal(page.timestamp(), Date.parse('2026-10-03T16:00:00Z') / 1000);
  const monthBoundary = Date.parse('2026-09-30T16:00:00Z') / 1000;
  page.stats.value = { readTimes: { [monthBoundary]: 60 } };
  for (const [mode, detail] of [['年', '2026年10月'], ['月', '10月1日'], ['累计', '2026年']]) {
    page.mode.value = mode;
    assert.deepEqual(page.trend.value.filter(point => point.seconds > 0).map(point => [point.detail, point.seconds]), [[detail, 60]]);
  }
  page.mode.value = '年';
  for (const value of ['10/4/2026', '2026-02-30', '', 'NaN']) {
    page.date.value = value;
    assert.throws(() => page.timestamp(), /有效日期/);
  }
  page.mode.value = '累计';
  assert.equal(page.timestamp(), 0);
});

test('实际页面手机 H5 使用点击内唤起；网页回退按需查询并打开解析后的阅读页', async () => {
  const page = await pageRuntime('WEB', 'Android Chrome');
  const book = { bookId: '123' };
  await page.openRankBook(book);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0][0], 'scheme');
  assert.match(page.calls[0][1], /^intent:\/\/reading\?bId=123/);
  assert.equal(page.showWebFallback.value['123'], true);
  await page.openWebBook(book);
  assert.deepEqual(page.calls.slice(1), [['window', 'about:blank'], ['query', '123'], ['replace', 'https://weread.qq.com/web/reader/mock-hash']]);
});

for (const platform of ['APP-ANDROID', 'APP-IOS']) test(`实际页面 ${platform} 无需先请求网页；唤起失败保留当前页面及网页回退`, async () => {
  const page = await pageRuntime(platform);
  const book = { bookId: '123' };
  await page.openRankBook(book);
  assert.deepEqual(page.calls, [['native', '123']]);
  page.state.nativeOK = false;
  await page.openRankBook(book);
  assert.equal(page.showWebFallback.value['123'], true);
  assert.match(page.bookLinkErrors.value['123'], /无法打开/);
  await page.openWebBook(book);
  assert.deepEqual(page.calls.slice(2), [['query', '123'], ['native-web', 'https://weread.qq.com/web/reader/mock-hash']]);
});
