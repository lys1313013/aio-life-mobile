import { watch } from 'vue'
import { session } from './session.ts'

type EditorOptions = {
  id?: string
  query?: string
  record?: any
  saved?: (record: any) => void
  loaded?: (record: any) => void
  deleted?: (id: string) => void
}

// Keep the current list snapshot in memory for one navigation, never in the URL or storage.
let pending: (EditorOptions & { route: string; owner: string }) | null = null
watch(() => session.token, () => { pending = null }, { flush: 'sync' })

export function openRecordEditor(route: string, options: EditorOptions = {}) {
  const source = { ...options, route, owner: session.token }
  const query = [options.id ? 'id=' + encodeURIComponent(options.id) : '', options.query].filter(Boolean).join('&')
  pending = source
  uni.navigateTo({
    url: route + (query ? '?' + query : ''),
    fail: reason => {
      if (pending === source) pending = null
      if (!reason?.errMsg?.includes('已取消解锁')) uni.showToast({ title: '无法打开编辑页，请重试', icon: 'none' })
    },
  })
}

export function takeRecordEditorSource(route: string, id: string) {
  const source = pending
  if (!source || source.route !== route || (source.id || '') !== id) return null
  pending = null
  if (source.owner !== session.token) return null
  return {
    record: source.record,
    saved(record: any) { if (source.owner === session.token) source.saved?.(record) },
    loaded(record: any) { if (source.owner === session.token) source.loaded?.(record) },
    deleted(id: string) { if (source.owner === session.token) source.deleted?.(id) },
  }
}

export function leaveRecordEditor(fallback: string) {
  const redirect = () => uni.redirectTo({ url: fallback })
  if (getCurrentPages().length < 2) { redirect(); return }
  uni.navigateBack({ fail: redirect })
}
