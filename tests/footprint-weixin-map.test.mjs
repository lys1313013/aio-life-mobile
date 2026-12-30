import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { compile as compileTemplate } from '@vue/compiler-dom';
import * as Vue from 'vue';

const { computed, reactive, ref } = Vue;
// 在微信分支执行组件本身，替换生命周期、计时与系统 API。底图绘制另由开发者工具和真机验收。
const base = 'src/pages/life-footprints/';
const compile = async source => (await transform(source.replace(/^import .*\n/gm, '').replaceAll('export ', ''), { loader: 'ts' })).code;
const model = await compile(await readFile(base + 'model.ts', 'utf8'));
const support = await compile(await readFile(base + 'weixin-map.ts', 'utf8'));
const source = await readFile(base + 'NativeFootprintMap.uvue', 'utf8');
const component = await compile(source
  .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1].replace(/\/\/ #ifdef APP[\s\S]*?\/\/ #endif/g, ''));
const spacing = JSON.parse(await readFile('src/styles/spacing.json', 'utf8'));
const typography = JSON.parse(await readFile('src/styles/typography.json', 'utf8'));
const first = { id: '9223372036854775806', longitude: 120.12, latitude: 30.28, address: '示例地址', remark: '示例备注' };
const second = { ...first, id: '9223372036854775807', latitude: 30.29 };
function mount(options = {}) {
  const events = [], opened = [], errors = [], cleanups = [];
  const props = reactive({ point: null, height: 290, records: [first, second], ...options });
  const hooks = {}, mounts = [];
  const deps = {
    computed, ref, spacing, typography,
    uni: {
      getWindowInfo: () => ({ windowWidth: 390 }),
      createMapContext: () => ({ getScale: options.getScale || (request => request.success({ scale: api.zoom.value })) }),
      openLocation: value => opened.push(value), showToast: value => errors.push(value.title),
    },
    defineProps: () => props, withDefaults: value => value, defineExpose: () => {},
    defineEmits: () => (...args) => events.push(args),
    useNativeMapTheme: () => ({ updated() {}, sync() {} }),
    useWindowResize: () => {}, getCurrentInstance: () => null,
    onMounted: fn => mounts.push(fn), onShow: fn => { hooks.show = fn; },
    onHide: fn => { hooks.hide = fn; }, onUnmounted: fn => cleanups.push(fn),
  };
  const run = new Function(...Object.keys(deps), [model, support, component,
    'return { mapUpdated, fail, focus, china, reframe, regionChange, markerTap, mapTap, markers, center, zoom, zoomBy, openWeixinMap, mapFailureMessage };',
  ].join('\n'));
  const api = run(...Object.values(deps));
  mounts.forEach(fn => fn());
  return { ...api, hooks, events, opened, errors, props, unmount() { cleanups.forEach(fn => fn()); } };
}

test('微信首批数据到达前不创建地图，补发主题时空对象仍保留地图', () => {
  const template = source.match(/<!-- #ifdef MP-WEIXIN -->([\s\S]*?)<!-- #endif -->/)[1];
  const render = new Function('Vue', compileTemplate(template, {
    mode: 'function', prefixIdentifiers: true, comments: false,
  }).code)(Vue);
  const view = setting => render({ setting, center: first, height: 290, markers: [] }, []);
  for (const missing of [undefined, null]) assert.equal(view(missing).type, Vue.Comment);
  for (const setting of [{ enableDarkMode: false }, {}, { enableDarkMode: true }]) {
    const node = view(setting);
    assert.equal(node.type, 'map');
    assert.deepEqual(node.props.setting, setting);
  }
});

test('微信全屏地图在节点不可测时按窗口宽度展示全国，时间线不遮挡定位点', () => {
  const map = mount({ height: 844, insets: { top: 99, bottom: 388, left: 0 } });
  map.mapUpdated();
  map.china();
  assert.equal(map.zoom.value, 3);
  map.focus([first]);
  assert.equal(map.zoom.value, 16);
  assert.ok(map.center.value.latitude < first.latitude);
  assert.equal(map.center.value.longitude, first.longitude);
  const original = { ...map.center.value };
  const landscape = { top: 56, bottom: 12, left: 350 };
  map.reframe(map.props.insets, landscape);
  assert.ok(map.center.value.longitude < first.longitude);
  map.reframe(landscape, map.props.insets);
  assert.ok(Math.abs(map.center.value.longitude - original.longitude) < 1e-8);
  assert.ok(Math.abs(map.center.value.latitude - original.latitude) < 1e-8);
  assert.equal(map.zoom.value, 16);
  map.unmount();
});

test('微信首绘前不发送视野指令，首绘只通知一次，晚到的全国缩放不覆盖单点定位', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const map = mount();
  map.focus([first]);
  assert.equal(map.zoom.value, 3);
  map.mapUpdated();
  map.mapUpdated();
  t.mock.timers.tick(20000);
  assert.deepEqual(map.events, [['ready']]);
  map.china();
  assert.equal(map.center.value.longitude, 104);
  map.focus([first, second]);
  assert.equal(map.center.value.longitude, first.longitude);
  assert.ok(map.center.value.latitude > first.latitude && map.center.value.latitude < second.latitude);
  assert.ok(map.zoom.value > 3 && map.zoom.value < 16);
  map.focus([first]);
  map.regionChange({ type: 'end', causedBy: 'update', detail: { scale: 3, centerLocation: { longitude: 104, latitude: 37 } } });
  assert.deepEqual(map.center.value, { longitude: first.longitude, latitude: first.latitude });
  assert.equal(map.zoom.value, 16);
  assert.equal(map.markers.value.length, 2);
  map.props.selectedId = first.id;
  const [selected, other] = map.markers.value;
  assert.equal(selected.iconPath, '/pages/life-footprints/static/active.png');
  assert.equal(other.iconPath, '/pages/life-footprints/static/dot.png');
  assert.equal(selected.width, spacing.controlMin);
  assert.equal(selected.height, spacing.controlMin);
  map.regionChange({ type: 'end', causedBy: 'drag', detail: { scale: 14, centerLocation: { longitude: 121, latitude: 31 } } });
  assert.equal(map.center.value.longitude, 121);
  map.focus([first]);
  assert.equal(map.center.value.longitude, first.longitude);
  assert.equal(map.zoom.value, 16);
  map.unmount();
});

test('微信街区缩回全国期间打开面板，原生缩放到位后才平移，重复开合只执行最后一次', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const full = { top: 99, bottom: 98, left: 0 }, list = { ...full, bottom: 388 }, stats = { ...full, bottom: 531 };
  const reads = [];
  const map = mount({ height: 844, insets: full, getScale: req => reads.push(req) });
  map.mapUpdated();
  map.focus([first]);
  map.china();
  const initial = { ...map.center.value };
  map.reframe(full, list);
  map.regionChange({ type: 'end', causedBy: 'update', detail: { scale: 16 } });
  reads.shift().success({ scale: 15.39 });
  assert.deepEqual(map.center.value, initial);
  t.mock.timers.tick(50);
  map.reframe(list, stats);
  reads.shift().success({ scale: 3 });
  assert.deepEqual(map.center.value, initial);
  reads.shift().success({ scale: 3 });
  const shifted = { ...map.center.value };
  assert.ok(shifted.latitude < initial.latitude);
  map.reframe(stats, full);
  assert.ok(Math.abs(map.center.value.latitude - initial.latitude) < 1e-8);
  t.mock.timers.tick(5000);
  assert.ok(Math.abs(map.center.value.latitude - initial.latitude) < 1e-8);
  assert.equal(map.zoom.value, 3);
  map.unmount();
});

test('原生缩放回调丢失不阻塞地图，新定位、手势、离页与销毁均撤掉排队的平移', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const before = { top: 99, bottom: 98, left: 0 }, after = { ...before, bottom: 388 };
  for (const event of ['lost', 'focus', 'drag', 'hide', 'destroy']) {
    const reads = [];
    const map = mount({ height: 844, insets: before, getScale: req => reads.push(req) });
    map.mapUpdated();
    map.focus([first]);
    map.reframe(before, after);
    if (event === 'focus') map.china();
    if (event === 'drag') map.regionChange({ type: 'end', causedBy: 'drag', detail: { scale: 14, centerLocation: second } });
    if (event === 'hide') map.hooks.hide();
    if (event === 'destroy') map.unmount();
    const latest = { ...map.center.value };
    t.mock.timers.tick(2000);
    reads.shift().success({ scale: 16 });
    if (event === 'lost') assert.ok(map.center.value.latitude < latest.latitude);
    else assert.deepEqual(map.center.value, latest);
    map.unmount();
  }
});

test('微信手动缩放保持拖动后的中心，限制在 3 到 20 级，按比例尺重新聚合', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const map = mount();
  map.zoomBy(1);
  assert.equal(map.zoom.value, 3);
  map.mapUpdated();
  const centerLocation = { longitude: 120.128, latitude: 30.285 };
  map.regionChange({ type: 'end', causedBy: 'scale', detail: { scale: 14, centerLocation } });
  for (let i = 0; i < 10; i++) map.zoomBy(1);
  assert.equal(map.zoom.value, 20);
  assert.equal(map.markers.value.length, 2);
  for (let i = 0; i < 20; i++) map.zoomBy(-1);
  assert.equal(map.zoom.value, 3);
  assert.equal(map.markers.value.length, 1);
  assert.deepEqual(map.center.value, centerLocation);
  map.unmount();
});

test('微信地图切后台停止计时，返回重新计时，超时和卸载后忽略迟到的事件', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const map = mount();
  map.hooks.hide();
  t.mock.timers.tick(60000);
  assert.equal(map.events.length, 0);
  map.hooks.show();
  t.mock.timers.tick(11999);
  assert.equal(map.events.length, 0);
  t.mock.timers.tick(1);
  map.mapUpdated();
  map.fail('过期错误');
  assert.deepEqual(map.events, [['error', '微信地图加载超时']]);
  map.unmount();
  const closed = mount();
  closed.unmount();
  t.mock.timers.tick(30000);
  closed.mapUpdated();
  assert.deepEqual(closed.events, []);
});

test('微信错误可区分网络和授权，失败只提示一次，重建后恢复标记及原始字符串 ID', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const map = mount();
  assert.match(map.mapFailureMessage(-100), /授权/);
  assert.match(map.mapFailureMessage(1400001), /授权/);
  assert.match(map.mapFailureMessage(), /加载失败/);
  map.fail(map.mapFailureMessage(1000));
  map.mapUpdated();
  t.mock.timers.tick(12000);
  assert.deepEqual(map.events, [['error', '地图网络连接失败']]);
  map.unmount();
  const retry = mount();
  retry.mapUpdated();
  assert.equal(retry.markers.value.length, 1);
  assert.equal(retry.markers.value[0].label.content, '2');
  assert.equal(retry.markers.value[0].width, spacing.controlMin);
  retry.markerTap({ detail: { markerId: 1 } });
  assert.deepEqual(retry.events.at(-1)[1].records.map(item => item.id), [first.id, second.id]);
  retry.focus([second]);
  retry.markerTap({ markerId: 2 });
  assert.equal(retry.events.at(-1)[1].records[0].id, second.id);
  retry.unmount();
});

test('只接收已就绪且允许选点的地图点击，微信外部查看不传住址或备注', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const map = mount();
  map.mapUpdated();
  map.mapTap({ detail: first });
  assert.deepEqual(map.events, [['ready']]);
  map.props.picking = true;
  map.mapTap({ detail: { ...first, latitude: 100 } });
  map.mapTap({ detail: first });
  assert.deepEqual(map.events, [['ready'], ['pick', { longitude: first.longitude, latitude: first.latitude }]]);
  let checked = false;
  map.openWeixinMap({ ...first, longitude: NaN });
  map.openWeixinMap(first, () => { checked = true; });
  assert.equal(map.opened.length, 1);
  const { success, fail, ...data } = map.opened[0];
  assert.deepEqual(data, { longitude: first.longitude, latitude: first.latitude, scale: 16 });
  fail();
  assert.equal(checked, false);
  assert.equal(map.errors.length, 1);
  success();
  assert.equal(checked, true);
  map.unmount();
});

test('微信删除成功后先更新原列表，等待确认层退出再返回，页面过期不再跳转', async () => {
  const editor = await compile((await readFile(base + 'edit.uvue', 'utf8'))
    .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
    .replace(/\/\/ #ifdef (?:WEB|APP-IOS)\b[\s\S]*?\/\/ #endif/g, ''));
  for (const expired of [false, true]) {
    const calls = [], owner = {};
    const dismissing = Promise.withResolvers(), left = Promise.withResolvers();
    let hide;
    const deps = {
      ref, computed, watch() {}, onShow() {}, onLoad() {}, onUnload() {}, onBackPress() {},
      session: { token: 'test' }, useMapConfig: () => ({}), useWindowResize() {},
      uni: { getWindowInfo: () => ({ windowHeight: 844 }) },
      getCurrentInstance: () => ({ root: owner }),
      createRecordScope: clear => { hide = () => clear(false); },
      deleteFootprint: async id => calls.push(['delete', id]),
      dismissModalBack: page => {
        assert.equal(page, owner);
        dismissing.resolve();
        return left.promise;
      },
      leaveRecordEditor: route => calls.push(['leave', route]),
      initial: first, deleted: id => calls.push(['removed', id]),
    };
    const setup = new Function(...Object.keys(deps), [model, editor,
      'form.value = initial; source = { deleted }; return { remove, saving };',
    ].join('\n'));
    const view = setup(...Object.values(deps));
    const result = view.remove();
    await dismissing.promise;
    assert.equal(view.saving.value, true);
    await view.remove();
    assert.deepEqual(calls, [['delete', first.id], ['removed', first.id]]);
    if (expired) hide();
    left.resolve();
    await result;
    assert.equal(view.saving.value, false);
    if (expired) assert.equal(calls.length, 2);
    else assert.deepEqual(calls[2], ['leave', '/pages/life-footprints/index']);
  }
});
