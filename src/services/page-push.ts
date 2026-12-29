// 在权限检查前占用来源页，避免连点重启解锁或覆盖待交接的编辑数据。
// 只保留栈深和目标地址，不持有页面实例、表单或回调。
type PagePush = { depth: number; url: string; entered: boolean }
let pending: PagePush | null = null

export function resetPagePush() {
  pending = null
}

// 微信的成功回调可能早于目标页入栈。页面挂载时也确认一次，系统手势返回无需经过 navigateBack。
export function observePageStack() {
  if (pending && getCurrentPages().length > pending.depth) pending.entered = true
}

export function canPushPage(url?: string) {
  if (!pending) return true
  const depth = getCurrentPages().length
  if (depth > pending.depth) {
    pending.entered = true
    // 新页面可立即继续跳转，包括同路由不同参数的榜单、人物等详情页。
    return pending.url !== url
  }
  return pending.entered || depth < pending.depth
}

type PushOptions = {
  url: string
  prepare?: () => void
  success?: () => void
  fail?: (error: { errMsg: string }) => void
}

export function pushPage(options: PushOptions) {
  const { url, prepare, success, fail } = options
  if (!canPushPage(url)) return false
  const attempt = { depth: getCurrentPages().length, url, entered: false }
  pending = attempt
  function failed(error: { errMsg: string }) {
    if (pending === attempt) {
      resetPagePush()
      // #ifdef MP-WEIXIN
      // 微信偶尔在目标页已打开后才回报超时。仅向仍停留在来源页的用户提示重试。
      if (!fail && error.errMsg === 'navigateTo:fail timeout' && !attempt.entered && getCurrentPages().length === attempt.depth) {
        uni.showToast({ title: '页面打开超时，请重试', icon: 'none' })
      }
      // #endif
    }
    fail?.(error)
  }
  try {
    prepare?.()
    uni.navigateTo({
      url,
      success() {
        if (pending === attempt) observePageStack()
        success?.()
      },
      fail: failed,
    })
  } catch {
    failed({ errMsg: 'navigateTo:fail 无法打开页面' })
    if (!fail) uni.showToast({ title: '无法打开页面，请重试', icon: 'none' })
  }
  return true
}
