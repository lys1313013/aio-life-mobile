import type { GoalUpdateReq } from '../../../services/api-payload.ts';
import { changedFields } from '../../../services/api-payload.ts';
import { tagsList } from '../../../services/records/contracts.ts';

type GoalDraft = Omit<GoalUpdateReq, 'id'>;

function numberOrNull(value) {
  return value === '' || value == null ? null : Number(value);
}

export function goalDraft(form): GoalDraft {
  return {
    title: (form.title ?? '').trim(),
    type: Number(form.type),
    status: form.status,
    isPinned: form.isPinned,
    description: form.description ?? '',
    tags: Array.isArray(form.tags) ? [...form.tags] : tagsList(form.tags),
    startDate: form.startDate || null,
    endDate: form.endDate || null,
    targetValue: numberOrNull(form.targetValue),
    currentValue: numberOrNull(form.currentValue),
    cycleRule: form.cycleRule ? JSON.parse(JSON.stringify(form.cycleRule)) : null,
    viewMeasure: !form.cycleRule && form.progressMode === 'view' && form.viewMeasure
      ? JSON.parse(JSON.stringify(form.viewMeasure)) : null,
    progressMode: form.progressMode,
    targetOperator: form.targetOperator,
    ...(form.progressMode === 'graphql' ? {
      progressQuery: form.progressQuery,
      progressValuePath: form.progressValuePath,
      progressVariables: form.progressVariables,
      progressVariableBindings: form.progressVariableBindings,
    } : {}),
  };
}

export function goalUpdate(original: GoalDraft, payload): GoalUpdateReq | null {
  const draft = goalDraft(payload);
  // 开始编辑时保留当前值用于切回手动时比较，自动模式保存时始终忽略。
  if (draft.cycleRule || draft.progressMode === 'view' || draft.progressMode === 'graphql') delete draft.currentValue;
  const changes = changedFields(original, draft);
  return Object.keys(changes).length ? { ...changes, id: payload.id } : null;
}
