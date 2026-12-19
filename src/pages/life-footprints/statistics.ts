import type { Footprint } from './model.ts';
import { todayInChina } from './model.ts';
import directory from './regions.generated.json';

export type Dimension = 'province' | 'city' | 'year';
export interface StatRow {
  key: string;
  title: string;
  subtitle: string;
  count: number;
}
export interface StatGroup {
  count: number;
  rows: StatRow[];
}

const provinces: Record<string, string> = directory.provinces;
const cities: Record<string, string> = directory.cities;
const names = new Map<string, string>();
function register(name: string, code: string) {
  // 同名、简称冲突时不推断归属。吉林省和吉林市的简称相同，保留省级精度。
  const previous = names.get(name);
  if (previous === undefined || previous === code) names.set(name, code);
  else names.set(name, previous.slice(0, 2) === code.slice(0, 2) ? code.slice(0, 2) : '');
}
for (const [code, name] of Object.entries({ ...provinces, ...cities })) {
  register(name, code);
  if (/[省市]$/.test(name)) register(name.slice(0, -1), code);
}

/** 只采用目录中已知的省市，不根据详细地址、地点名或备注猜测。 */
export function statisticalRegionCode(record: Pick<Footprint, 'regionCode' | 'city'>): string {
  const raw = record.regionCode || '';
  const code = /^(?:\d{2}|\d{4}|\d{6}|\d{9})$/.test(raw) ? raw : '';
  const named = names.get(record.city?.trim() || '') || '';
  const prefix = code.slice(0, 2);
  if (!provinces[prefix]) return named;
  // 直辖市按一个城市计算，省直辖县级单位取六位编码。
  if (provinces[prefix].endsWith('市')) return prefix;
  if (cities[code.slice(0, 6)]) return code.slice(0, 6);
  if (cities[code.slice(0, 4)]) return code.slice(0, 4);
  return named.startsWith(prefix) ? named : prefix;
}

export function footprintRegion(record: Pick<Footprint, 'regionCode' | 'city'>) {
  const code = statisticalRegionCode(record);
  const province = provinces[code.slice(0, 2)] || '';
  return { province, city: province.endsWith('市') ? province : cities[code] || '' };
}

export function statKey(record: Footprint, dimension: Dimension): string {
  return dimension === 'year' ? record.startDate.slice(0, 4) : footprintRegion(record)[dimension];
}

// 同期多个地点、互相重叠的时段都只计一次，首尾两天均计入。使用日历日，避免时区和夏令时偏移。
function recordedDays(records: Footprint[], today: string) {
  const day = (date: string) => {
    const [year, month, dateOfMonth] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, dateOfMonth) / 86400000;
  };
  let last = -Infinity, days = 0;
  for (const item of [...records].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    const start = Math.max(last + 1, day(item.startDate));
    const end = day(item.endDate > today ? today : item.endDate);
    if (end < start) continue;
    days += end - start + 1;
    last = end;
  }
  return days;
}

type Bucket = { count: number; places: Set<string> };
function collect(buckets: Map<string, Bucket>, key: string, place: string) {
  const bucket = buckets.get(key) || { count: 0, places: new Set<string>() };
  bucket.count++;
  if (place && place !== key) bucket.places.add(place);
  buckets.set(key, bucket);
}

function summarize(buckets: Map<string, Bucket>, dimension: Dimension): StatGroup {
  const rows = [...buckets].map(([key, bucket]) => {
    const places = [...bucket.places];
    return {
      key,
      title: (dimension === 'year' ? key + '年' : key) || (dimension === 'province' ? '未识别省份' : '未识别城市'),
      subtitle: !key ? '可在编辑时补充地区' : places.slice(0, 3).join('、') + (places.length > 3 ? '等' : ''),
      count: bucket.count,
    };
  });
  rows.sort((a, b) => {
    if (!a.key || !b.key) return Number(!a.key) - Number(!b.key);
    if (dimension === 'year') return b.key.localeCompare(a.key);
    return b.count - a.count || a.key.localeCompare(b.key);
  });
  return { count: buckets.size - Number(buckets.has('')), rows };
}

export function footprintStatistics(records: Footprint[], today = todayInChina()) {
  const province = new Map<string, Bucket>(), city = new Map<string, Bucket>(), year = new Map<string, Bucket>();
  for (const record of records) {
    const region = footprintRegion(record);
    collect(province, region.province, region.city);
    collect(city, region.city, region.province);
    collect(year, statKey(record, 'year'), region.city || region.province);
  }
  return {
    days: recordedDays(records, today),
    province: summarize(province, 'province'),
    city: summarize(city, 'city'),
    year: summarize(year, 'year'),
  };
}
