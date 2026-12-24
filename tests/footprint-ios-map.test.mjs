import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { transform } from 'esbuild';
import { ref } from 'vue';
import { setup } from './support/uvue-setup.mjs';

const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const dir = 'src/pages/life-footprints/';
const source = await readFile(dir + 'ios-map.ts', 'utf8');
const { code: model } = await transform(await readFile(dir + 'model.ts', 'utf8'), { loader: 'ts', format: 'esm' });
const { emptyDraft, validCoordinate, todayInChina, draftPayload } = await import('data:text/javascript;base64,' + Buffer.from(model).toString('base64'));

async function mapAdapter(platform, configured, open = () => false) {
  const { preUVueContext } = initScopedPreContext(platform, {}, undefined, true);
  const script = preprocess(source, preUVueContext, { type: 'js' }).replace(/^import .*$/gm, '').replaceAll('export ', '');
  const { code } = await transform(script, {
    loader: 'ts', define: { 'import.meta.env.VITE_IOS_MAP_CONFIGURED': JSON.stringify(configured) },
  });
  const messages = [];
  const adapter = new Function('validCoordinate', 'openExternalWeb', 'uni', code +
    '\nreturn {iosMapUnavailable, open: typeof openTencentLocation === "function" ? openTencentLocation : null}');
  return { ...adapter(validCoordinate, open, { showToast: ({ title }) => messages.push(title) }), messages };
}

test('仅缺少 SDK 配置的 iOS 构建默认进入时间线', async () => {
  for (const [platform, flag, unavailable] of [
    ['app-ios', '0', true], ['app-ios', '1', false], ['app-android', '0', false], ['h5', '0', false], ['mp-weixin', '0', false],
  ]) {
    const adapter = await mapAdapter(platform, flag);
    assert.equal(adapter.iosMapUnavailable, unavailable, platform);
    if (platform !== 'app-ios') assert.equal(adapter.open, null);
  }
});

test('外部地图只接收有效的纬度和经度，不传业务数据，打开失败可重试', async () => {
  const urls = [];
  const adapter = await mapAdapter('app-ios', '0', url => urls.push(url) > 1);
  const point = { longitude: 120.1, latitude: 30.2, address: '示例地址', placeName: '模拟地点', remark: '仅在本地' };
  for (const value of [NaN, 91, -91, '20', null]) assert.equal(adapter.open({ ...point, latitude: value }), false);
  assert.equal(urls.length, 0);
  assert.equal(adapter.open(point), false);
  assert.equal(adapter.messages.length, 1);
  assert.equal(adapter.open(point), true);
  const url = new URL(urls[1]);
  assert.equal(url.origin + url.pathname, 'https://apis.map.qq.com/uri/v1/marker');
  assert.deepEqual([...url.searchParams], [['marker', 'coord:30.2,120.1;title:位置'], ['referer', 'aiolife']]);
  assert.equal(url.hash, '');
});

const noop = () => {};
const deps = {
  session: { token: 'fixture' }, todayInChina, iosMapUnavailable: true,
  uni: { getWindowInfo: () => ({ windowWidth: 756, windowHeight: 1158 }) },
  useWindowResize: noop, onShow: noop, onHide: noop, onLoad: noop, onBackPress: noop, onUnload: noop,
  useMapConfig: () => ({ config: ref({ searchEnabled: true }), loading: ref(false), error: ref('') }),
};

test('无内嵌地图时统计筛选可退回，关闭筛选后继续返回会退出页面', () => {
  const page = setup('pages/life-footprints/index', {
    ...deps, readNavigationCapsule: noop, useRefreshTheme: noop,
  }, '{ panel, listOnly, filter, showStat, showPanel, withinPage, closePanel }', 'app-ios');
  assert.equal(page.listOnly.value, true);
  assert.equal(page.panel.value, 'timeline');
  page.showPanel('stats');
  page.showStat({ title: '模拟省份', key: '33' });
  assert.equal(page.panel.value, 'timeline');
  assert.equal(page.listOnly.value, true);
  assert.equal(page.withinPage(), true);
  assert.equal(page.filter.value, null);
  assert.equal(page.panel.value, 'stats');
  assert.equal(page.withinPage(), false);
  page.closePanel();
  assert.equal(page.panel.value, 'timeline');
  assert.equal(page.withinPage(), false);
});

test('位置外部核对成功后仍需手动确认，更换搜索结果后重新核对', () => {
  let opened = false;
  const editor = setup('pages/life-footprints/edit', {
    ...deps, validCoordinate, createRecordScope: noop, regionCity: noop, openTencentLocation: () => opened,
  }, '{ form, canConfirm, selectCandidate, checkTencentLocation, confirmPosition }', 'app-ios');
  editor.form.value = { ...emptyDraft(), startDate: '2020-01-01', endDate: '2021-01-01' };
  const first = { longitude: 120.1, latitude: 30.2, placeName: '模拟地点', precise: true };
  editor.selectCandidate(first);
  editor.checkTencentLocation();
  editor.confirmPosition();
  assert.equal(editor.canConfirm.value, false);
  assert.throws(() => draftPayload(editor.form.value), /确认/);
  opened = true;
  editor.checkTencentLocation();
  assert.equal(editor.canConfirm.value, true);
  assert.throws(() => draftPayload(editor.form.value), /确认/);
  editor.confirmPosition();
  assert.equal(draftPayload(editor.form.value).latitude, 30.2);
  editor.selectCandidate({ ...first, latitude: 32.3 });
  assert.equal(editor.canConfirm.value, false);
  assert.throws(() => draftPayload(editor.form.value), /确认/);
});
