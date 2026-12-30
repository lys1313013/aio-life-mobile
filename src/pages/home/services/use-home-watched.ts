import { ref } from 'vue'
import { request } from '../../../services/api.ts'
import { getWatched, type WatchedTask } from '../../../services/dashboard.ts'
import { newestFirst } from '../../../services/task-model.ts'

interface WatchedActions {
  capture: () => () => boolean
  changed: () => void
  report: (message: string) => void
}

// 单条操作只影响当前任务。撤销完成时恢复上一次状态，刷新后由服务端列表接管。
export function useHomeWatched(actions: WatchedActions) {
  const watched = ref<WatchedTask[]>([])
  const taskBusy = ref<Record<string, boolean>>({})
  const priorStatus = new Map<string, number>()
  const originals = new Map<string, WatchedTask>()
  let edits = 0

  function replace(task: WatchedTask) {
    watched.value = watched.value.map(item => item.id === task.id ? task : item)
  }

  function rollbackPending() {
    if (!originals.size) return false
    taskBusy.value = {}
    for (const task of originals.values()) replace(task)
    originals.clear()
    return true
  }

  function reset() {
    taskBusy.value = {}
    originals.clear()
    priorStatus.clear()
    watched.value = []
    edits++
  }

  async function read() {
    const version = edits
    const rows = await getWatched()
    return () => {
      if (version !== edits || originals.size) return false
      watched.value = rows
      priorStatus.clear()
      return true
    }
  }

  function saveEdit(task: WatchedTask) {
    edits++
    priorStatus.delete(task.id)
    actions.changed()
    watched.value = watched.value.map(item => item.id === task.id ? task : item)
      .filter(item => item.isStarred === 1)
      .sort((a, b) => b.priority - a.priority || newestFirst(a, b))
  }

  async function completeWatched(task: WatchedTask) {
    const current = actions.capture()
    const pending = taskBusy.value
    if (!current() || pending[task.id]) return
    const status = task.status === 2 ? (priorStatus.get(task.id) ?? 0) : 2
    originals.set(task.id, task)
    pending[task.id] = true
    actions.report('')
    replace(Object.assign({}, task, { status }))
    edits++
    try {
      const saved = await request<WatchedTask>('/tasks/' + task.id + '/state', 'PUT', { version: task.version, status })
      if (pending !== taskBusy.value) return
      if (!current()) { replace(task); return }
      if (status === 2) priorStatus.set(task.id, task.status)
      else priorStatus.delete(task.id)
      edits++
      actions.changed()
      replace(saved)
    } catch (error) {
      if (pending !== taskBusy.value) return
      replace(task)
      if (current()) actions.report(error.message || '保存失败，请重试')
    } finally {
      if (pending === taskBusy.value) {
        originals.delete(task.id)
        delete pending[task.id]
      }
    }
  }
  return { watched, taskBusy, completeWatched, saveEdit, read, reset, rollbackPending }
}
