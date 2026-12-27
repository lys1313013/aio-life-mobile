import { apiUrl, request } from '../api.ts';
import type { AchievementItemVO, AchievementOverviewVO, AchievementWearReq, AchievementWearVO } from '../api-payload.ts';

export type Achievement = AchievementItemVO & {
  code: string; menuPaths: string[]; category: string; name: string; condition: string; unit: string;
};
export type Overview = Omit<AchievementOverviewVO, 'items' | 'failedSources'> & {
  items: Achievement[]; failedSources: string[];
};

function validItem(item: AchievementItemVO): item is AchievementItemVO & {
  code: string; category: string; menuPaths: string[];
} {
  return typeof item?.code === 'string' && /^\d{2,3}$/.test(item.code)
    && Array.isArray(item.menuPaths) && item.menuPaths.every(path => typeof path === 'string' && path.startsWith('/'))
    && typeof item.category === 'string' && typeof item.unlocked === 'boolean'
    && typeof item.unread === 'boolean' && typeof item.hidden === 'boolean'
    && (item.current == null || (Number.isInteger(item.current) && item.current >= 0))
    && (item.target == null || (Number.isInteger(item.target) && item.target > 0))
    && (item.lockedMenuPath == null || typeof item.lockedMenuPath === 'string')
    && (item.unit == null || typeof item.unit === 'string')
    && (item.trackingSince == null || typeof item.trackingSince === 'string')
    && (item.unlockedOn == null || typeof item.unlockedOn === 'string')
    && ((item.hidden && !item.unlocked) || !!item.lockedMenuPath ||
      (typeof item.name === 'string' && typeof item.condition === 'string'));
}

function readWornCode(data: AchievementWearVO) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('佩戴数据异常，请重试');
  const code = data.wornCode;
  // #ifdef APP-ANDROID
  // Vapor 的 uni.request 会省略 JSON 值为 null 的属性，包括摘下徽章后的回执。
  if (code === undefined) return null;
  // #endif
  if (code !== null && (typeof code !== 'string' || !/^\d{2,3}$/.test(code))) {
    throw new Error('佩戴数据异常，请重试');
  }
  return code;
}

export function parseOverview(data: AchievementOverviewVO): Overview {
  if (!Array.isArray(data?.items) || !data.items.every(validItem) ||
      new Set(data.items.map(item => item.code)).size !== data.items.length ||
      !Array.isArray(data.failedSources) || typeof data.refreshing !== 'boolean') {
    throw new Error('成就数据异常，请重试');
  }
  const items = data.items.map(item => {
    const mask = item.lockedMenuPath || (item.hidden && !item.unlocked);
    return { ...item, name: mask ? '' : item.name || '', condition: mask ? '' : item.condition || '', unit: item.unit || '' };
  });
  const wornCode = readWornCode(data);
  if (wornCode !== null && !items.some(item => item.code === wornCode && item.unlocked && !item.lockedMenuPath)) {
    throw new Error('佩戴数据异常，请重试');
  }
  return { items, updatedAt: data.updatedAt ?? null, refreshing: data.refreshing, failedSources: data.failedSources, wornCode };
}

// 菜单树中的锁可挂在父菜单上，验证时提交原锁路径。
export function sourceLocks(config: { menus: any[]; ids: string[] }) {
  const result = new Map<string, string[]>();
  const ids = new Set(config.ids);
  function visit(menus: any[], inherited: string[]) {
    for (const menu of menus) {
      const paths = ids.has(menu.meta?.menuId) ? [...inherited, menu.path] : inherited;
      if (paths.length) result.set(menu.path, paths);
      if (menu.children?.length) visit(menu.children, paths);
    }
  }
  visit(config.menus, []);
  return result;
}

export function protect(item: Achievement, locks: Map<string, string[]>, allowed: (path: string) => boolean) {
  const blocked = item.lockedMenuPath || item.menuPaths.flatMap(path => locks.get(path) || []).find(path => !allowed(path));
  if (!blocked) return item;
  return { ...item, lockedMenuPath: blocked, name: '', condition: '', current: null, unread: false,
    unlocked: false, unlockedOn: null, trackingSince: null };
}

// 来源锁到期后，已获得的隐藏成就也要从图鉴、历程和详情中同时移除。
export function visibleAchievements(items: Achievement[], locks: Map<string, string[]>, allowed: (path: string) => boolean) {
  return items.map(item => protect(item, locks, allowed))
    .filter(item => !item.hidden || (item.unlocked && !item.lockedMenuPath));
}

// 写入中快速返回“我”页时，等该账号的请求结束再读服务端快照。
const writes = new Map<string, Promise<AchievementWearVO>>();
export async function waitForWear(owner: string) {
  await writes.get(owner)?.catch(() => null);
}

export async function saveWornBadge(owner: string, item: Achievement, worn: boolean) {
  if (!owner || !item.unlocked || item.lockedMenuPath) throw new Error('徽章不可用');
  if (writes.has(owner)) throw new Error('正在保存，请稍后重试');
  const payload: AchievementWearReq = { worn };
  const task = request<AchievementWearVO>('/achievements/' + item.code + '/wear', 'PUT', payload);
  writes.set(owner, task);
  try {
    return readWornCode(await task);
  } finally {
    writes.delete(owner);
  }
}

// 数量与图鉴顶部一致。已获得的隐藏徽章可以主动佩戴，但不计入公开数量。
export function profileBadges(items: Achievement[], wornCode: string | null) {
  const earned = items.filter(item => item.unlocked && !item.lockedMenuPath);
  return {
    count: earned.filter(item => !item.hidden).length,
    worn: earned.find(item => item.code === wornCode),
  };
}

export function concealed(item: Achievement) {
  return !!item.lockedMenuPath || (item.hidden && !item.unlocked);
}
export function badgeUrl(item: Achievement) {
  return concealed(item) ? '' : apiUrl('/achievement-badges/' + item.code + '.png');
}
export function titleOf(item: Achievement) {
  return item.lockedMenuPath ? '待验证' : item.name;
}
export function achievementDate(item: Achievement) {
  return item.unlockedOn ?? '';
}
export function progressText(item: Achievement) {
  if (item.lockedMenuPath) return '点击解锁';
  if (item.unlocked) return achievementDate(item);
  if (item.current == null || !item.target) return '暂无进度';
  return item.current + ' / ' + item.target + (item.unit ? ' ' + item.unit : '');
}
