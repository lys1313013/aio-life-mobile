import type { WeeklyAnalysisVO } from '../../../services/api-payload.ts'
import { request } from '../../../services/domains/session-guard.ts'

export function getWeeklyAnalysis(id: string) {
  return request<WeeklyAnalysisVO>('/message/' + encodeURIComponent(id) + '/weekly-analysis')
}

export const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

export function analysisView(report: WeeklyAnalysisVO) {
  const { time, exercise, reading } = report;
  const categories = (time?.categories ?? []).map((row) => ({
    ...row,
    width: time?.minutes ? (row.minutes * 100) / time.minutes : 0,
  }));
  const workouts = exercise?.workouts ?? [];
  const days = reading?.days ?? [];
  const peak = Math.max(0, ...days.map(day => day.seconds));
  return {
    ...report,
    metrics: [time?.metric, exercise?.metric, reading?.metric].filter(metric => metric != null),
    leading: categories.slice(0, 3),
    categories,
    workouts,
    activity: weekdays.map((label, index) => ({ label, active: workouts.some(day => day.weekday === index + 1) })),
    peakIndex: Math.max(0, days.findIndex(day => day.seconds === peak)),
    days: days.map((day, index) => {
      const label = day.weekday || '周' + weekdays[index]
      return { key: label, label, value: day.seconds,
        description: label + ' · ' + (day.value ?? '—') + (peak > 0 && day.seconds === peak ? ' · 本期最多' : '') }
    }),
  };
}
