import { reactive, ref } from 'vue'
import { useDomainPage } from '../../../services/domains/page-session.ts'
import { fetchCodingBindings } from './coding.ts'

interface SectionState { loading: boolean; error: string; loaded: boolean }
type Current = () => boolean

/** 同一轮共享账号绑定，各区独立完成和重试。离页或整页刷新后废弃旧响应。 */
export function useCodingSections(
  platform: string, label: string, names: string[],
  read: (key: string, account: string, current: Current) => Promise<void>,
  clearData: () => void, stopWork?: () => void,
) {
  const sections = reactive<Record<string, SectionState>>({})
  for (const name of names) sections[name] = { loading: true, error: '', loaded: false }
  const username = ref(''), loading = ref(false), refreshing = ref(false), error = ref('')
  let active = true, generation = 0
  function currentRequest() {
    const version = generation
    return () => active && version === generation
  }
  function reset() {
    clearData()
    username.value = ''
    for (const state of Object.values(sections)) {
      state.loaded = false
      state.error = ''
    }
  }
  async function load(section = '') {
    if (!active || (section ? sections[section].loading : loading.value)) return
    if (!section) { generation++; stopWork?.() }
    const current = currentRequest()
    const keys = section ? [section] : names
    loading.value = true
    error.value = ''
    for (const key of keys) { sections[key].loading = true; sections[key].error = '' }
    try {
      if (!section || !username.value) {
        const bindings = await fetchCodingBindings()
        if (!current()) return
        const account = bindings.find(item => item.platform === platform)?.platformUsername || ''
        if (username.value !== account) reset()
        username.value = account
        if (!account) throw new Error('请先绑定 ' + label + ' 账号')
      }
      await Promise.all(keys.map(async key => {
        try {
          await read(key, username.value, current)
          if (current()) sections[key].loaded = true
        } catch (reason) {
          if (current()) sections[key].error = reason instanceof Error ? reason.message : '加载失败'
        } finally {
          if (current()) sections[key].loading = false
        }
      }))
    } catch (reason) {
      if (current()) {
        error.value = reason instanceof Error ? reason.message : '加载失败'
        for (const key of keys) sections[key].loading = false
      }
    } finally {
      if (current()) {
        loading.value = Object.values(sections).some(state => state.loading)
        if (!loading.value) refreshing.value = false
      }
    }
  }
  useDomainPage(refresh => {
    active = true
    if (refresh) return load()
  }, clear => {
    active = false
    generation++
    stopWork?.()
    if (clear) { reset(); error.value = '' }
    for (const state of Object.values(sections)) state.loading = false
    loading.value = false
    refreshing.value = false
  }, {
    loading: () => loading.value,
    error: () => error.value || Object.values(sections).map(state => state.error).join(''),
    keys: () => [platform, 'userbinds'],
  })
  return { sections, username, loading, refreshing, error, load, currentRequest }
}
