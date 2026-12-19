// 首页使用同一份完整任务快照，局部编辑也保留项目、步骤、日期和插画。
export interface TaskStep {
  id?: string
  title: string
  isCompleted: number
  sortOrder?: number
  draftKey?: string
}
export interface TaskDraft {
  id?: string
  version?: number
  projectId: string | null
  title: string
  remark: string | null
  status: number
  priority: number
  isStarred: number
  plannedDate: string | null
  startTime: string | null
  endTime: string | null
  dueDate: string | null
  coverKey: string | null
  steps: TaskStep[]
}
export interface Task extends TaskDraft {
  id: string
  version: number
  createTime: string
  projectName: string | null
  completedAt: string | null
  steps: Array<TaskStep & { id: string; sortOrder: number }>
}
export const priorities = ['普通', '中', '高']
export const stages = ['待开始', '进行中', '已完成']

export function setPlan(task: TaskDraft, date: string) {
  task.plannedDate = date || null
  for (const key of ['startTime', 'endTime'] as const) {
    const value = task[key]
    task[key] = date && value ? date + value.slice(10) : null
  }
}
export function setClock(task: TaskDraft, key: 'startTime' | 'endTime', time: string) {
  task[key] = task.plannedDate && time ? task.plannedDate + ' ' + time + ':00' : null
  if (!task.startTime) task.endTime = null
}
export function taskId(value: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('任务 ID 异常，请重新加载')
  return value
}
export function taskPayload(draft: TaskDraft) {
  const title = draft.title.trim()
  if (!title || title.length > 100) throw new Error('请输入 1 至 100 字的任务名称')
  if ((draft.remark?.length ?? 0) > 1000) throw new Error('备注不能超过 1000 字')
  if (draft.startTime && draft.startTime.slice(0, 10) !== draft.plannedDate) throw new Error('开始时间须在计划当天')
  if (draft.endTime && (!draft.startTime || draft.endTime <= draft.startTime || draft.endTime.slice(0, 10) !== draft.plannedDate)) {
    throw new Error('结束时间须在计划当天且晚于开始时间')
  }
  return {
    ...(draft.id == null ? {} : { version: draft.version }),
    title, remark: draft.remark?.trim() || null,
    projectId: draft.projectId == null ? null : taskId(draft.projectId),
    status: draft.status, priority: draft.priority, isStarred: draft.isStarred,
    plannedDate: draft.plannedDate, startTime: draft.startTime, endTime: draft.endTime,
    dueDate: draft.dueDate, coverKey: draft.coverKey,
    steps: draft.steps.map(step => {
      const title = step.title.trim()
      if (!title || title.length > 100) throw new Error('请输入 1 至 100 字的步骤内容')
      return { ...(step.id == null ? {} : { id: taskId(step.id) }), title, isCompleted: step.isCompleted }
    }),
  }
}
export function newestFirst(a: { createTime: string; id: string }, b: { createTime: string; id: string }) {
  return b.createTime.localeCompare(a.createTime) || b.id.length - a.id.length || b.id.localeCompare(a.id)
}
