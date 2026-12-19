import type { TencentMapConfig } from './map-config.ts';

/** 结束日期的特殊值；界面展示为“至今”。 */
export const PRESENT_DATE = '9999-12-31';

export interface Coordinate {
  longitude: number;
  latitude: number;
}
export const CHINA_BOUNDS: Coordinate[] = [{ longitude: 73, latitude: 54 }, { longitude: 135, latitude: 18 }];
export interface FootprintRequest extends Coordinate {
  startDate: string;
  endDate: string;
  placeName: string;
  address: null | string;
  city: null | string;
  regionCode: null | string;
  coordinateSystem: 'GCJ02';
  providerUid: null | string;
  remark: null | string;
}
export interface Footprint extends FootprintRequest {
  id: string;
}
export interface LocationResult extends Coordinate {
  placeName: string;
  address: string;
  city: string;
  coordinateSystem: 'GCJ02';
  providerUid: null | string;
  precise: boolean;
  level: string;
  region?: { districtCode: string; townCode: string | null; townName: string | null } | null;
}
export interface MapConfig {
  tencent?: TencentMapConfig;
  searchEnabled: boolean;
  coordinateSystem: 'GCJ02';
}
export interface Draft extends Omit<
  FootprintRequest,
  'latitude' | 'longitude'
> {
  id: null | string;
  latitude: null | number;
  longitude: null | number;
  confirmed: boolean;
}
export interface LocationGroup extends Coordinate {
  key: string;
  records: Footprint[];
}

export function emptyDraft(): Draft {
  return {
    id: null,
    startDate: '',
    endDate: PRESENT_DATE,
    placeName: '',
    address: null,
    city: null,
    regionCode: null,
    latitude: null,
    longitude: null,
    coordinateSystem: 'GCJ02',
    providerUid: null,
    remark: null,
    confirmed: false,
  };
}

/** 完整日历日期，与 PostgreSQL DATE 的年份范围一致。 */
export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1000 && month >= 1 && month <= 12 && day >= 1 && day <= (days[month - 1] ?? 0);
}

export function todayInChina() {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

export function draftPayload(draft: Draft): FootprintRequest {
  const startDate = draft.startDate.trim();
  const endDate = draft.endDate.trim();
  const today = todayInChina();
  if (!validDate(startDate) || !validDate(endDate))
    throw new Error('请填写有效的完整日期 YYYY-MM-DD');
  if (startDate > today || (endDate !== PRESENT_DATE && endDate > today))
    throw new Error('日期不能位于未来');
  if (endDate < startDate)
    throw new Error('结束日期不能早于开始日期');
  if (!draft.placeName.trim()) throw new Error('请填写地点');
  if (!draft.confirmed || !validCoordinate(draft))
    throw new Error('请先选择并确认地图位置');
  if (
    draft.placeName.trim().length > 100 ||
    (draft.address?.length ?? 0) > 500 ||
    (draft.remark?.length ?? 0) > 5000
  )
    throw new Error('地点、地址或备注过长');
  return {
    startDate,
    endDate,
    placeName: draft.placeName.trim(),
    address: draft.address?.trim() || null,
    city: draft.city?.trim() || null,
    regionCode: draft.regionCode || null,
    longitude: draft.longitude!,
    latitude: draft.latitude!,
    coordinateSystem: 'GCJ02',
    providerUid: draft.providerUid || null,
    remark: draft.remark?.trim() || null,
  };
}

export function validCoordinate(point: {
  latitude: null | number;
  longitude: null | number;
}): boolean {
  return (
    typeof point.longitude === 'number' &&
    Number.isFinite(point.longitude) &&
    point.longitude >= -180 &&
    point.longitude <= 180 &&
    typeof point.latitude === 'number' &&
    Number.isFinite(point.latitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90
  );
}

export function sortFootprints(records: Footprint[]): Footprint[] {
  return [...records].sort(
    (a, b) =>
      b.startDate.localeCompare(a.startDate) || b.endDate.localeCompare(a.endDate) || a.id.localeCompare(b.id),
  );
}
export interface FootprintPeriod {
  key: string;
  startDate: string;
  endDate: string;
  records: Footprint[];
}

/** 与 Web 一致，仅按相同起止日期分组展示，不合并地点或重叠时间段。 */
export function groupPeriods(records: Footprint[]): FootprintPeriod[] {
  const periods = new Map<string, FootprintPeriod>();
  for (const record of sortFootprints(records)) {
    const key = record.startDate + '/' + record.endDate;
    const period = periods.get(key);
    if (period) period.records.push(record);
    else periods.set(key, { key, startDate: record.startDate, endDate: record.endDate, records: [record] });
  }
  return [...periods.values()];
}

export function timeLabel(
  record: Pick<FootprintRequest, 'endDate' | 'startDate'>,
): string {
  return `${record.startDate.replaceAll('-', '.')} — ${record.endDate === PRESENT_DATE ? '至今' : (record.endDate || '').replaceAll('-', '.')}`;
}

// 使用同一个 Web Mercator 投影计算标记间距和可见范围。业务经纬度始终为 GCJ02。
function projectedY(latitude: number) {
  const sin = Math.sin((Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
}

export interface MapInsets {
  top: number;
  left: number;
  bottom: number;
}
const unobstructed: MapInsets = { top: 0, left: 0, bottom: 0 };

/** 只平移面板前后相差的像素，保留用户拖动后的地理中心和缩放。 */
export function reframeCenter(center: Coordinate, zoom: number, before: MapInsets, after: MapInsets) {
  const world = 256 * 2 ** zoom;
  const x = center.longitude - (after.left - before.left) * 180 / world;
  const delta = (after.bottom - after.top) - (before.bottom - before.top);
  const y = projectedY(center.latitude) + delta / (2 * world);
  return {
    longitude: x < -180 ? x + 360 : x > 180 ? x - 360 : x,
    latitude: delta ? Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI : center.latitude,
  };
}

/** 视野在未被浮层遮住的区域内居中。原生地图和 H5 使用相同的投影及像素偏移。 */
export function mapViewport(points: Coordinate[], width: number, height: number, padding: number, level = 16,
  insets: MapInsets = unobstructed) {
  const first = points[0];
  if (!first) return null;
  let west = first.longitude, east = west;
  let north = projectedY(first.latitude), south = north;
  for (const point of points) {
    west = Math.min(west, point.longitude);
    east = Math.max(east, point.longitude);
    const y = projectedY(point.latitude);
    north = Math.min(north, y);
    south = Math.max(south, y);
  }
  const single = west === east && north === south;
  const available = (size: number) => Math.max(1, size / 2, size - padding * 2);
  const scale = Math.min(available(width - insets.left) * 360 / (east - west),
    available(height - insets.top - insets.bottom) / (south - north));
  const zoom = single ? level : Math.min(20, Math.max(3, Math.floor(Math.log2(scale / 256))));
  const center = {
    longitude: (west + east) / 2,
    latitude: single ? first.latitude : Math.atan(Math.sinh(Math.PI * (1 - north - south))) * 180 / Math.PI,
  };
  return { center: reframeCenter(center, zoom, unobstructed, insets), zoom };
}

/** 按屏幕距离聚合，不合并记录，也不把雪花 ID 转为数值。 */
export function groupLocations(
  records: Footprint[],
  zoom: number,
  project: (point: Coordinate) => Coordinate = (point) => point,
): LocationGroup[] {
  const scale = 256 * 2 ** Math.min(zoom, 22),
    groups: (LocationGroup & { x: number; y: number })[] = [];
  for (const record of records) {
    if (!validCoordinate(record)) continue;
    const position = project(record);
    const x = ((position.longitude + 180) / 360) * scale;
    const y = projectedY(position.latitude) * scale;
    const group = groups.find((g) => Math.hypot(g.x - x, g.y - y) < 44);
    if (group) {
      const n = group.records.length;
      group.longitude = (group.longitude * n + record.longitude) / (n + 1);
      group.latitude = (group.latitude * n + record.latitude) / (n + 1);
      group.records.push(record);
      group.x = (group.x * n + x) / (n + 1);
      group.y = (group.y * n + y) / (n + 1);
    } else
      groups.push({
        key: record.id,
        longitude: record.longitude,
        latitude: record.latitude,
        records: [record],
        x,
        y,
      });
  }
  return groups.map(({ x: _x, y: _y, ...group }) => group);
}
