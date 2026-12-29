import { pushPage } from '../../services/page-push.ts';
import { isDark } from '../../services/theme.ts';
import { useDailyStatus, type DailyStatus } from './useDailyStatus.ts';
import type { StatusDay } from './model.ts';

export const calendarUrl = '/pages/daily-status/index';

// 只在本次月历和统计页之间交接，导航参数不携带记录。系统返回也能取到最后浏览的月份。
export type StatsVisit = { month: string; days?: StatusDay[]; date?: string };
let pending: StatsVisit | null = null;

export function openStats(state: DailyStatus) {
  const visit: StatsVisit = { month: state.month, days: state.ready ? state.days : undefined };
  const started = pushPage({
    url: '/pages/daily-status/stats?month=' + state.month,
    prepare: () => { pending = visit; },
    fail: () => clearVisit(visit),
  });
  return started ? visit : null;
}

export function takeVisit(month: string) {
  const visit = pending;
  pending = null;
  return visit?.month === month ? visit : null;
}

export function clearVisit(visit: StatsVisit | null) {
  if (pending === visit) pending = null;
}

export function createStats(initial: StatsVisit, annual = false) {
  const state = useDailyStatus(isDark, () => {}, initial);
  state.toggleStats();
  state.setAnnual(annual);
  return state;
}
