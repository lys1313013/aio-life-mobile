// 先拦截同一按钮的连点，避免第一次只关闭页内详情，第二次又退出页面。
const doubleTapMs = 400
const returnTimeoutMs = 8000
const taps = new WeakMap<object, number>()
type ReturnAttempt = { started: number; lastEvent: number }
const returns = new WeakMap<object, ReturnAttempt>()
let lastNativeBack: ReturnAttempt | null = null

function topPage() {
  const pages = getCurrentPages()
  return pages[pages.length - 1]
}

export function isPageReturning(page: object | undefined = topPage(), now = Date.now()) {
  if (!page) return false
  const attempt = returns.get(page)
  // 回执成功时页面可能还在栈顶。宿主取消返回但漏发 fail 时也不能永久禁用按钮。
  return !!attempt && now - attempt.started < returnTimeoutMs
}

function returning(page: object, now: number) {
  return isPageReturning(page, now) || (lastNativeBack && now - lastNativeBack.lastEvent < doubleTapMs)
}

// 明确进入新的页内详情后允许立即返回，不清除已在进行的原生退栈。
export function resetBackTap() {
  const page = topPage()
  if (page) taps.delete(page)
}

export function allowBackTap() {
  const page = topPage()
  if (!page) return false
  const now = Date.now()
  if (returning(page, now) || now - (taps.get(page) ?? -Infinity) < doubleTapMs) return false
  taps.set(page, now)
  return true
}

function beginReturn(options: { fail?: (error: any) => void; success?: (result: any) => void }) {
  const page = topPage()
  if (!page) return
  const started = Date.now()
  if (returning(page, started)) return false
  const attempt = { started, lastEvent: started }
  returns.set(page, attempt)
  // #ifndef WEB
  // 原生转场后第二次触摸可能落在上一页。慢回执也要覆盖，但不能影响新打开的页面。
  lastNativeBack = attempt
  const success = options.success
  options.success = result => {
    attempt.lastEvent = Date.now()
    success?.(result)
  }
  // #endif
  const fail = options.fail
  options.fail = error => {
    if (returns.get(page) !== attempt) return
    returns.delete(page)
    if (lastNativeBack === attempt) lastNativeBack = null
    if (topPage() === page) fail?.(error)
  }
}

// 在权限与 H5 历史拦截器之前注册，被拦下的连点不触发业务 fail 中的备用跳转。
export function installBackGuard() {
  uni.addInterceptor('navigateBack', { invoke: beginReturn })
  // 新打开的子页允许立即返回。
  uni.addInterceptor('navigateTo', { invoke() { lastNativeBack = null } })
}

export function backOrRedirect(url: string, fail?: () => void) {
  function redirect() {
    const options = { url, fail }
    if (beginReturn(options) !== false) uni.redirectTo(options)
  }
  if (getCurrentPages().length < 2) redirect()
  else uni.navigateBack({ fail: redirect })
}
