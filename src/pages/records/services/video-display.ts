import { statusLabels as statusNames } from '../../../services/records/contracts.ts';

export const statusLabels = {
  not_started: '未开始',
  in_progress: statusNames[1],
  completed: statusNames[2],
  on_hold: '已暂停',
};

export function clockDuration(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
}
