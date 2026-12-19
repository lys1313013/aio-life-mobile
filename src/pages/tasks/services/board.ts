import { request } from '../../../services/api.ts'
import { readPageTotal, mergePageItems } from '../../../services/pagination.ts'
import { taskId, taskPayload, newestFirst, type Task, type TaskDraft } from '../../../services/task-model.ts'

export interface ProjectDraft { id?: string; version?: number; name: string; icon: string; color: string; coverKey: string | null }
export interface Project extends ProjectDraft {
  id: string; version: number; createTime: string; totalCount: number; completedCount: number
}
export type StateChange = { status: number } | { isStarred: number } | { stepId: string; isCompleted: number }

export function saveProject(draft: ProjectDraft) {
  const name = draft.name.trim()
  if (!name || name.length > 40) throw new Error('请输入 1 至 40 字的项目名称')
  const body = { name, icon: draft.icon, color: draft.color, coverKey: draft.coverKey }
  return draft.id == null ? request<Project>('/tasks/projects', 'POST', body)
    : request<Project>('/tasks/projects/' + taskId(draft.id), 'PUT', { ...body, version: draft.version })
}
export function saveTask(draft: TaskDraft) {
  const body = taskPayload(draft)
  return draft.id == null ? request<Task>('/tasks', 'POST', body)
    : request<Task>('/tasks/' + taskId(draft.id), 'PUT', body)
}
export function changeTask(task: Task, change: StateChange) {
  return request<Task>('/tasks/' + taskId(task.id) + '/state', 'PUT', { version: task.version, ...change })
}
export function removeRecord(kind: 'project' | 'task', id: string, version: number) {
  const base = kind === 'project' ? '/tasks/projects/' : '/tasks/'
  return request<void>(base + taskId(id) + '/delete', 'POST', { version })
}

// 筛选、步骤搜索和进度均需完整列表。失败时保留本轮已读取的页，手动重试只补齐剩余页。
function snapshot<T extends { id: string }>(path: string) {
  let page = 1, complete = false
  let items: T[] = []
  return async (wait: <R>(promise: Promise<R>) => Promise<R>) => {
    while (!complete) {
      const result = await wait(request<{ items: T[]; total: number | null }>(path, 'GET', { page, pageSize: 200 }))
      if (!Array.isArray(result?.items)) throw new Error('列表读取失败，请重试')
      const total = readPageTotal(result.total)
      items = mergePageItems(items, result.items)
      page++
      complete = !result.items.length || (total !== null && items.length >= total)
    }
    return items
  }
}
export function projectSnapshot() {
  return snapshot<Project>('/tasks/projects')
}
export function boardSnapshot() {
  const projects = projectSnapshot()
  const tasks = snapshot<Task>('/tasks')
  return async (wait: Parameters<typeof projects>[0]) => {
    const groups = await projects(wait)
    const rows = await tasks(wait)
    return { projects: groups.sort(newestFirst), tasks: rows.sort(newestFirst) }
  }
}
export function applyState(task: Task, change: StateChange): Task {
  if ('stepId' in change) {
    const steps = task.steps.map(step => step.id === change.stepId ? { ...step, isCompleted: change.isCompleted } : step)
    return { ...task, steps }
  }
  return { ...task, ...change }
}
export function ungroup(tasks: Task[], id: string) {
  return tasks.map(t => t.projectId === id ? { ...t, version: t.version + 1, projectId: null, projectName: null } : t)
}
export function matchTasks(rows: Task[], filters: { keyword: string; starred: boolean; hideDone: boolean; sort: boolean }) {
  const query = filters.keyword.trim().toLowerCase()
  const visible = rows.filter(t =>
    (!filters.starred || t.isStarred === 1) && (!filters.hideDone || t.status !== 2) &&
    (!query || [t.title, t.remark, t.projectName ?? '独立任务', ...t.steps.map(step => step.title)]
      .some(text => text?.toLowerCase().includes(query))))
  if (filters.sort) visible.sort((a,b) => (a.plannedDate || '9999-99-99').localeCompare(b.plannedDate || '9999-99-99'))
  return visible
}
