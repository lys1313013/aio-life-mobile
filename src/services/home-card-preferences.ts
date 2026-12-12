// Small shared preference controller: no platform/UI dependencies, usable by home and settings.
export function homeCardState() {
  return { items: [], ready: false, loading: false, error: '', busy: '', toggling: {} }
}
export function createHomeCardPreferences(state, fetch, identity) {
  let generation = 0, pending = null
  let revision = 0
  const writes = new Map()
  function clear() {
    generation++; pending = null
    writes.clear()
    Object.assign(state, homeCardState())
  }
  function current(version, owner) { return version === generation && owner === identity() }
  async function load() {
    if (pending) return pending
    if (state.busy) return
    const version = generation, owner = identity(), started = revision
    const inFlight = new Set(Object.keys(state.toggling))
    state.loading = true; state.error = ''
    const task = (async () => {
      try {
        const items = await fetch('/home/cards', 'GET')
        if (current(version, owner)) {
          const local = new Map(state.items.map(item => [item.cardKey, item.isEnabled]))
          state.items = items.map(item => inFlight.has(item.cardKey) || (writes.get(item.cardKey) ?? 0) > started
            ? { ...item, isEnabled: local.get(item.cardKey) ?? item.isEnabled }
            : item)
          state.ready = true
        }
      } catch (error) {
        if (current(version, owner)) state.error = error.message || '加载失败，请重试'
      } finally {
        if (current(version, owner)) { state.loading = false; pending = null }
      }
    })()
    pending = task
    return task
  }
  function setEnabled(key, isEnabled) {
    state.items = state.items.map(item => item.cardKey === key ? { ...item, isEnabled } : item)
  }
  async function toggle(key, enabled, { optimistic = true } = {}) {
    if (!state.ready || state.busy === 'reset' || state.toggling[key]) return false
    const previous = state.items.find(item => item.cardKey === key)
    if (!previous) return false
    const isEnabled = enabled ? 1 : 0
    if (previous.isEnabled === isEnabled) return true
    const version = generation, owner = identity()
    writes.set(key, ++revision)
    state.toggling[key] = true
    if (optimistic) setEnabled(key, isEnabled)
    try {
      await fetch('/home/cards/' + encodeURIComponent(key), 'PUT', { isEnabled })
      if (!current(version, owner)) return false
      // 响应含整表快照，其他卡片和顺序可能已被并发请求修改。
      if (!optimistic) setEnabled(key, isEnabled)
      return true
    } catch (error) {
      if (optimistic && current(version, owner)) setEnabled(key, previous.isEnabled)
      throw error
    } finally { if (current(version, owner)) delete state.toggling[key] }
  }
  function applyOrder(group, ordered) {
    const byKey = new Map(state.items.map(item => [item.cardKey, item]))
    const rows = ordered.map(item => ({ ...byKey.get(item.cardKey), sortOrder: item.sortOrder }))
    let index = 0
    state.items = state.items.map(item => item.group === group ? rows[index++] : item)
  }
  async function reorder(group, keys) {
    if (!state.ready || state.loading || state.busy) return false
    const rows = state.items.filter(item => item.group === group)
    const byKey = new Map(rows.map(item => [item.cardKey, item]))
    if (keys.length !== rows.length || new Set(keys).size !== keys.length || keys.some(key => !byKey.has(key))) {
      throw new Error('卡片列表已变化，请重试')
    }
    const version = generation, owner = identity(), previous = state.items
    state.busy = group
    applyOrder(group, keys.map((cardKey, sortOrder) => ({ cardKey, sortOrder })))
    const optimistic = state.items
    try {
      const items = await fetch('/home/cards/order', 'PUT', { group, keys })
      if (!current(version, owner)) return false
      applyOrder(group, items.filter(item => item.group === group))
      return true
    } catch (error) {
      if (current(version, owner)) {
        if (state.items === optimistic) state.items = previous
        else applyOrder(group, rows)
      }
      throw error
    } finally { if (current(version, owner)) state.busy = '' }
  }
  async function reset() {
    if (!state.ready || state.loading || state.busy || Object.keys(state.toggling).length) return false
    const version = generation, owner = identity()
    state.busy = 'reset'
    try {
      const items = await fetch('/home/cards', 'DELETE')
      if (!current(version, owner)) return false
      state.items = items
      return true
    } finally { if (current(version, owner)) state.busy = '' }
  }
  return {
    clear, load,
    enabled: key => state.ready && state.items.some(item => item.cardKey === key && item.isEnabled === 1),
    order: key => state.items.find(item => item.cardKey === key)?.sortOrder ?? 9999,
    toggle, reorder, reset,
  }
}
export function moveHomeCard(items, from, to) {
  const copy = [...items]
  if (from < 0 || to < 0 || from >= copy.length || to >= copy.length) return copy
  copy.splice(to, 0, copy.splice(from, 1)[0])
  return copy
}
