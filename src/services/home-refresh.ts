// 仅记录成功写入的版本，不缓存业务数据；首页返回时按区域更新。
const revisions: Record<string, number> = {}
const listeners = new Set<(keys: string[]) => void>()
export function onHomeDataChange(listener: (keys: string[]) => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function homeDataRevision(key: string) { return revisions[key] || 0 }
export function invalidateHomeMediaOrder(previous?: number | null, current?: number | null) {
  const keys: string[] = []
  if (previous === 1 || current === 1) keys.push('read')
  if (previous === 2 || current === 2) keys.push('movie')
  publish(keys)
}
export function invalidateHomeBindingNavigation() {
  publish(['access', 'links', 'overview', 'weread', 'commits'])
}
function publish(changed: string[]) {
  for (const key of changed) revisions[key] = homeDataRevision(key) + 1
  if (changed.length) for (const listener of listeners) listener(changed)
}
export function invalidateHomeAfterWrite(path: string, method: string) {
  if (/^\/wardrobe\/outfits(?:\/|$)/.test(path)) return
  if (method === 'GET' || /^\/goals\/(?:\d+\/)?period\/preview$/.test(path)) return
  const root = path.split('?')[0].split('/')[1]
  const keys: Record<string, string[]> = {
    timeRecord: ['time', 'exercise', 'overview.EXERCISE', 'overview.TIME_TRACKER'],
    timeTrackerCategory: ['time'],
    exerciseRecord: ['exercise', 'overview.EXERCISE'],
    exerciseType: ['exercise', 'time'],
    thought: ['thoughts'],
    memo: ['memo'], 'b-video': ['video'], device: ['device'], wardrobe: ['wardrobe'],
    income: ['finance', 'income'], expense: ['finance', 'expense', 'device'],
    tasks: ['watched'],
    'quick-nav': ['links'],
    goals: ['goal'], anniversaryRecords: ['anniversary'],
    'read-record': ['read'], movie: ['movie'], membership: ['member'],
    home: ['preferences'], menu: ['preferences', 'access', 'links'],
    github: ['commits', 'overview.GITHUB'], leetcode: ['overview.LEETCODE'],
    weread: ['weread', 'overview.READ', 'overview.WEREAD'], shanbay: ['overview.SHANBAY'],
    user: ['profile'], userbinds: ['profile', 'overview', 'weread'],
    auth: ['access'],
  }
  const updates = keys[root] || []
  if (['timeRecord','exerciseRecord','read-record','movie','income','expense','event-records'].includes(root)) updates.push('goal')
  publish(updates)
}
