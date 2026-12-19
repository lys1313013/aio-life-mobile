// 与服务端地区选择器共用 NBS-2023 快照。只在目录升级时运行，独立克隆使用已生成文件。
// 数据来自 modood/Administrative-divisions-of-China (WTFPL)，详见 docs/功能与接口.md。
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const source = process.argv[2] || resolve(__dirname, '../../aio-life-server/sql/migrations/V20261110_02_009__regions.sql');
const sql = readFileSync(source, 'utf8');
const provinces = {}, cities = {}, direct = new Set();
let prefectures = 0;
for (const [, code, parent, name, level] of sql.matchAll(/\(\d+, '(\d+)', (?:NULL|'(\d+)'), '([^']+)', ([123]), 'NBS-2023'/g)) {
  if (level === '1') provinces[code] = name;
  if (level === '2') {
    if (!provinces[parent] || !code.startsWith(parent)) throw new Error('市级编码归属异常 ' + code);
    prefectures++;
    if (name.endsWith('直辖县级行政区划')) direct.add(code);
    else if (name !== '市辖区' && name !== '县') cities[code] = name;
  }
  // 省直辖县级单位没有上一级地市。直辖市的区县统一计入直辖市。
  if (level === '3' && direct.has(parent)) cities[code] = name;
}
if (Object.keys(provinces).length !== 31 || prefectures !== 342 || direct.size !== 4 || Object.keys(cities).length < 342)
  throw new Error('地区快照不完整，请核对来源及版本');
const dest = resolve(__dirname, '../src/pages/life-footprints/regions.generated.json');
writeFileSync(dest, JSON.stringify({ provinces, cities }, null, 2) + '\n');
