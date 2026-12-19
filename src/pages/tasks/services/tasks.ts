import { session } from '../../../services/session.ts'
import { request } from '../../../services/api.ts'
import { goalDisplayStatus, refreshGoalRows } from '../../../services/goal-progress.ts'
import { recordId } from '../../../services/records/contracts.ts'
export async function fetchGoals(filters = {}) { const token = session.token; const { status, ...query } = filters; const rows = await refreshGoalRows(await request<any[]>('/goals', 'GET', query), request, () => session.token === token); return status ? rows.filter(row => goalDisplayStatus(row) === status) : rows }
export function saveGoal(payload) { return request<any>('/goals', payload.id ? 'PUT' : 'POST', payload) }
export function setGoalPinned(id, isPinned) { return request<any>('/goals/' + recordId(id) + '/pin', 'PUT', { isPinned }) }
export function deleteGoal(id) { return request('/goals/batchDelete', 'POST', { idList: [recordId(id)] }) }
