import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: { contents: `
    export * from './src/pages/life-footprints/statistics.ts';
    export * from './src/pages/life-footprints/model.ts';
    export * from './src/pages/life-footprints/layout.ts';
  `, resolveDir: process.cwd() },
  platform: 'node', write: false, format: 'esm', bundle: true,
});
const { footprintRegion, footprintStatistics, statKey, groupPeriods, sortFootprints, PRESENT_DATE, mapViewport, footprintLayout } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const base = { id: '9223372036854775806', startDate: '2024-02-28', endDate: '2024-02-29', city: '杭州', regionCode: null };
const row = (id, startDate, endDate) => ({ ...base, id, startDate, endDate });

test('时间段按开始日、结束日倒序，组内按字符串 ID 稳定排序，不改变传入数组', () => {
  const input = [base, { ...base, id: '9223372036854775805' }, row('2', '2024-02-28', PRESENT_DATE), row('3', '2024-03-02', '2024-03-03')];
  assert.deepEqual(sortFootprints(input).map(r => r.id), ['3', '2', input[1].id, base.id]);
  assert.deepEqual(groupPeriods(input).map(group => group.records.map(r => r.id)), [['3'], ['2'], [input[1].id, base.id]]);
  assert.equal(input[0], base);
});

test('按地区目录归属省市，优先结构化编码，支持直辖市、自治州、省直辖县、乡镇及城市简称', () => {
  for (const [regionCode, city, province, expectedCity] of [
    ['330106012', '深圳', '浙江省', '杭州市'], ['33', '浙江省', '浙江省', ''], ['33', '宁波', '浙江省', '宁波市'],
    ['33', '南京市', '浙江省', ''], ['11', null, '北京市', '北京市'], ['5002', '县', '重庆市', '重庆市'],
    ['110108', null, '北京市', '北京市'], ['429004001', null, '湖北省', '仙桃市'], ['4190', null, '河南省', ''],
    ['5132', null, '四川省', '阿坝藏族羌族自治州'], [null, '吉林', '吉林省', ''], [null, '吉林市', '吉林省', '吉林市'],
    [null, ' 杭州 ', '浙江省', '杭州市'], [null, '上海', '上海市', '上海市'], [null, '市辖区', '', ''],
    ['330oops', null, '', ''], [null, '北京路', '', ''], [null, null, '', ''],
  ]) assert.deepEqual(footprintRegion({ city, regionCode, address: '北京市朝阳区', placeName: '杭州路' }), { province, city: expectedCity });
});

test('统计按省市去重、按起始年倒序，未识别项可回看但不增加省市总数', () => {
  const records = [base, { ...base, city: '杭州市' }, { ...base, regionCode: '3302' }, { ...base, regionCode: '1101' },
    { ...base, city: null, startDate: '2023-12-31' }];
  const stats = footprintStatistics(records, '2024-04-01');
  assert.deepEqual([stats.province.count, stats.city.count, stats.year.count], [2, 3, 2]);
  assert.deepEqual(stats.province.rows.map(row => [row.title, row.count]), [['浙江省', 3], ['北京市', 1], ['未识别省份', 1]]);
  assert.equal(stats.province.rows[0].subtitle, '杭州市、宁波市');
  assert.deepEqual(stats.year.rows.map(row => row.title), ['2024年', '2023年']);
  for (const dimension of ['province', 'city', 'year']) {
    assert.equal(stats[dimension].rows.reduce((n, r) => n + r.count, 0), records.length);
    for (const group of stats[dimension].rows) {
      assert.equal(records.filter(r => statKey(r, dimension) === group.key).length, group.count);
    }
  }
  assert.deepEqual(footprintStatistics([]).province, { count: 0, rows: [] });
});

test('覆盖天数含闰日和起止日，重叠、完全包含、间隔、同日、跨年和至今各只计一次', () => {
  const days = records => footprintStatistics(records, '2024-03-05').days;
  assert.equal(days([]), 0);
  assert.equal(days([base, base]), 2);
  assert.equal(days([row('1', '2024-03-05', PRESENT_DATE)]), 1);
  assert.equal(days([row('1', '2024-03-06', PRESENT_DATE)]), 0);
  assert.equal(days([row('1', '2023-12-31', '2024-01-01'), base, row('2', '2024-02-29', '2024-03-02'),
    row('3', '2024-03-01', '2024-03-01'), row('4', '2024-03-04', PRESENT_DATE)]), 8);
});

test('全屏地图避让微信胶囊、手势区和浮层，定位点落在可见区域中心', () => {
  const point = { longitude: 120, latitude: 30 };
  const projectY = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1440, 900]]) {
    const info = { windowWidth: width, windowHeight: height, statusBarHeight: 32, safeAreaInsets: { bottom: 20 } };
    const capsule = { left: width - 100, right: width - 10, top: 38, height: 32, width: 90 };
    for (const panel of ['', 'timeline', 'stats']) {
      const { top, right, dockBottom, insets, statusBarHeight } = footprintLayout(info, capsule, panel, false);
      assert.equal(statusBarHeight, info.statusBarHeight);
      assert.ok(top >= statusBarHeight && width - right < capsule.left && dockBottom > 20);
      const { center, zoom } = mapViewport([point], width, height, 44, 16, insets);
      const pixels = 256 * 2 ** zoom;
      const x = width / 2 + (point.longitude - center.longitude) * pixels / 360;
      const y = height / 2 + (projectY(point.latitude) - projectY(center.latitude)) * pixels;
      assert.ok(Math.abs(x - (width + insets.left) / 2) < 0.01);
      assert.ok(Math.abs(y - (height + insets.top - insets.bottom) / 2) < 0.01);
    }
    const desktop = footprintLayout({ ...info, screenTop: 48 }, { ...capsule, desktop: true }, '', false);
    assert.equal(desktop.statusBarHeight, 0);
  }
});
