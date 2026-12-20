import { reactive } from 'vue'

const tokenKey = 'aio-life-mobile.access-token.v1'
export const session = reactive({ token: '', user: null, initialized: false })

export function restoreSession() {
  if (session.initialized) return
  try {
    const token = uni.getStorageSync(tokenKey)
    session.token = typeof token === 'string' ? token : ''
  } catch (_) {
    session.token = ''
  }
  session.initialized = true
}

export function saveToken(token) {
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('登录结果异常，请重试')
  }
  try {
    uni.setStorageSync(tokenKey, token)
  } catch (_) {
    throw new Error('无法保存登录状态，请检查设备存储后重试')
  }
  session.token = token
  session.user = null
  session.initialized = true
}

export function clearSession() {
  session.token = ''
  session.user = null
  session.initialized = true
  try {
    uni.removeStorageSync(tokenKey)
  } catch (_) {
    // 部分平台删除失败时尝试覆盖，避免下次启动恢复旧登录。
    try { uni.setStorageSync(tokenKey, '') } catch (_) { /* 内存登录态仍已清理 */ }
  }
}

// 只保存本次扫码场景，不接受任意跳转地址，也不持久化浏览器凭证。
let pendingScene = ''
let pendingAt = 0
export function rememberWebLoginScene(value) {
  let scene = ''
  try { scene = decodeURIComponent(typeof value === 'string' ? value : '') } catch (_) {}
  pendingScene = /^[a-f0-9]{32}$/.test(scene) ? scene : ''
  pendingAt = Date.now()
  return pendingScene
}
export function clearWebLoginScene() { pendingScene = ''; pendingAt = 0 }
export function webLoginReturnPath() {
  if (!pendingScene || Date.now() - pendingAt >= 300000) { clearWebLoginScene(); return '' }
  return '/pages/auth/web-login?scene=' + pendingScene
}
