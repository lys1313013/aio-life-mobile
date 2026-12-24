import type { Coordinate } from './model.ts';
import { validCoordinate } from './model.ts';
// #ifdef APP-IOS
import { openExternalWeb } from '../../uni_modules/aio-external-link';
// #endif

// 仅使用构建时的能力标记，地图密钥不进入业务 JS 或接口响应。
export let iosMapUnavailable = false;
// #ifdef APP-IOS
iosMapUnavailable = import.meta.env.VITE_IOS_MAP_CONFIGURED !== '1';

// 仅用户主动点按时打开腾讯地图。只传 GCJ02 坐标，不传地点名称、地址、备注或凭据。
export function openTencentLocation(point: Coordinate): boolean {
  if (!validCoordinate(point)) return false;
  const marker = 'coord:' + point.latitude + ',' + point.longitude + ';title:' + encodeURIComponent('位置');
  const opened = openExternalWeb('https://apis.map.qq.com/uri/v1/marker?marker=' + marker + '&referer=aiolife');
  if (!opened) uni.showToast({ title: '无法打开腾讯地图，请重试', icon: 'none' });
  return opened;
}
// #endif
