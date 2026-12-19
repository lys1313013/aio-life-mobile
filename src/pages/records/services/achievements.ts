import { apiUrl, request } from '../../../services/api.ts';
import type { AchievementItemVO, AchievementOverviewVO, AchievementSeenReq } from '../../../services/api-payload.ts';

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

export async function loadOverview(refresh = false): Promise<Overview> {
  const data = await request<AchievementOverviewVO>(refresh ? '/achievements/refresh' : '/achievements', refresh ? 'POST' : 'GET');
  if (!Array.isArray(data?.items) || !data.items.every(validItem) ||
      new Set(data.items.map(item => item.code)).size !== data.items.length ||
      !Array.isArray(data.failedSources) || typeof data.refreshing !== 'boolean') {
    throw new Error('成就数据异常，请重试');
  }
  const items = data.items.map(item => {
    const mask = item.lockedMenuPath || (item.hidden && !item.unlocked);
    return { ...item, name: mask ? '' : item.name || '', condition: mask ? '' : item.condition || '', unit: item.unit || '' };
  });
  return { items, updatedAt: data.updatedAt ?? null, refreshing: data.refreshing, failedSources: data.failedSources };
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

export function markSeen(codes: string[]) {
  const payload: AchievementSeenReq = { codes };
  return request<null>('/achievements/seen', 'POST', payload);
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
export function ratio(item: Achievement) {
  if (concealed(item)) return 0;
  if (item.unlocked) return 1;
  if (item.current == null || !item.target) return 0;
  return Math.min(item.current / item.target, 0.99);
}
export function timeline(items: Achievement[]) {
  return items.filter(item => item.unlocked && !item.lockedMenuPath)
    .sort((a, b) => (b.unlockedOn || '').localeCompare(a.unlockedOn || ''));
}

export function grouped(items: Achievement[], history: boolean) {
  const groups = new Map<string, Achievement[]>();
  for (const item of items) {
    const group = history ? item.unlockedOn?.slice(0, 4) : item.category;
    if (!group) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(item);
  }
  return Array.from(groups, ([title, items]) => ({ title, items }));
}
