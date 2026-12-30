import tabs from './tab-bar.generated.json'

// 原生控制器只显示选项，选中项以 switchTab 实际到达的页面为准。
// 侧栏和底栏共用一个显示状态，防止旧页面的 hide 事件覆盖新页面。
type TabPage = { path: string; modal: boolean; dark: boolean; measure: () => void }
let current: TabPage | null = null
let listening = false
let sideInset = 0
let bottomHidden = false

// 系统状态区与原生侧栏可能占用同一侧，取较大值，不能叠加。
export function iosTabSafeArea<T extends { left: number; right: number }>(path: string, safe: T): T {
  // 首次切换时新页的导航可能先于 onShow 测量，不能用上一页的选中状态判断。
  if (!sideInset || !safe || !tabs.some(tab => tab.pagePath === path)) return safe
  return { ...safe, left: Math.max(safe.left || 0, -sideInset), right: Math.max(safe.right || 0, sideInset) }
}

function syncBottom() {
  if (!current) return
  const hide = current.modal || sideInset !== 0
  if (hide === bottomHidden) return
  bottomHidden = hide
  const success = () => current?.measure()
  if (hide) uni.hideTabBar({ animation: false, success })
  else uni.showTabBar({ animation: false, success })
}

function sendState() {
  const index = current && !current.modal ? tabs.findIndex(item => item.pagePath === current?.path) : -1
  uni.$emit('aio-tabs-state', JSON.stringify({ index, dark: current?.dark ?? false }))
}

function listen() {
  if (listening) return
  listening = true
  uni.$on('aio-tabs-ready', sendState)
  uni.$on('aio-tabs-vertical', (inset: number) => {
    if (!Number.isFinite(inset) || sideInset === inset) return
    sideInset = inset
    syncBottom()
    uni.$emit('aio-safe-area-change')
  })
  uni.$on('aio-tabs-select', (index: number) => {
    const target = tabs[index]
    if (!sideInset || !current || current.modal || !target || current.path === target.pagePath) return
    uni.switchTab({ url: '/' + target.pagePath })
  })
}

export function updateIOSTabs(page: TabPage, visible: boolean) {
  if (!visible && current?.path !== page.path) return
  listen()
  current = visible ? page : null
  sendState()
  syncBottom()
}
