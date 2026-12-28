import { request } from '../../../services/api.ts'
import { readPageTotal } from '../../../services/pagination.ts'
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

type Wait = <R>(promise: Promise<R>) => Promise<R>
type Board = { projects: Project[]; tasks: Task[] }

// 两路可以独立失败。只在成功时推进页码，重试复用另一路已读的数据和在途请求。
function snapshot<T extends { id: string }>(path: string) {
  const items = new Map<string, T>()
  let page = 1, complete = false
  let pending: Promise<void> | null = null
  async function loadPage(wait: Wait) {
    const result = await wait(request<{ items: T[]; total: number | null }>(path, 'GET', { page, pageSize: 200 }))
    if (!Array.isArray(result?.items) || result.items.some(item => typeof item?.id !== 'string' || !item.id)) {
      throw new Error('列表读取失败，请重试')
    }
    const total = readPageTotal(result.total)
    for (const item of result.items) {
      const previous = items.get(item.id)
      items.set(item.id, previous ? { ...previous, ...item } : item)
    }
    page++
    complete = !result.items.length || (total !== null && items.size >= total)
  }
  function next(wait: Wait) {
    if (!pending) pending = loadPage(wait).finally(() => { pending = null })
    return pending
  }
  async function all(wait: Wait, current = () => true) {
    while (!complete && current()) await next(wait)
    return [...items.values()]
  }
  async function first(wait: Wait) {
    if (page === 1) await next(wait)
    return { items: [...items.values()], hasMore: !complete }
  }
  return { first, all }
}
export function projectSnapshot() {
  return snapshot<Project>('/tasks/projects').all
}
export function boardSnapshot() {
  const projects = projectSnapshot()
  const tasks = snapshot<Task>('/tasks')
  return async (wait: Wait, preview: (board: Board) => void, current: () => boolean) => {
    const [groups, first] = await Promise.all([projects(wait, current), tasks.first(wait)])
    const board = { projects: groups.sort(newestFirst), tasks: first.items.sort(newestFirst) }
    if (!first.hasMore || !current()) return board
    preview(board)
    // 阶段统计、步骤搜索与排序仍需完整集合。首批已可交互，不阻塞后续读取。
    const rows = await tasks.all(wait, current)
    return { projects: board.projects, tasks: rows.sort(newestFirst) }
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
