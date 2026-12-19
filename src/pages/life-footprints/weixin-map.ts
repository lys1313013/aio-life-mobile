import { validCoordinate } from './model.ts';
import type { Coordinate } from './model.ts';

// 微信内置地图只接收用户主动选择的 GCJ02 坐标，不传住址、备注或时间。
export function openWeixinMap(point: Coordinate, onOpened?: () => void) {
  if (!validCoordinate(point)) return;
  uni.openLocation({
    latitude: point.latitude,
    longitude: point.longitude,
    scale: 16,
    success: () => onOpened?.(),
    fail: () => uni.showToast({ title: '无法打开微信地图，请重试', icon: 'none' }),
  });
}

// 不直接展示宿主返回的技术信息，错误码可用于区分网络和配置故障。
export function mapFailureMessage(code?: number) {
  if (code === 1000) return '地图网络连接失败';
  if (code === 1400001 || (code != null && code <= -100 && code >= -500)) {
    return '地图服务授权不可用';
  }
  return '微信地图加载失败';
}
