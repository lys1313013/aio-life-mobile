import { apiUrl, request } from '../../../services/api.ts';
import type { AchievementOverviewVO, AchievementSeenReq } from '../../../services/api-payload.ts';
import { parseOverview, type Achievement, type Overview } from '../../../services/records/achievement-badges.ts';

export type { Achievement, Overview };

export async function loadOverview(refresh = false): Promise<Overview> {
  return parseOverview(await request<AchievementOverviewVO>(refresh ? '/achievements/refresh' : '/achievements', refresh ? 'POST' : 'GET'));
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
