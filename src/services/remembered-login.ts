const storageKey = 'aio-life-mobile.remembered-login.v1'

export function saveRememberedUsername(username: string) {
  try {
    uni.setStorageSync(storageKey, { username: username.trim() })
  } catch (_) {
    throw new Error('无法保存账号，请检查设备存储')
  }
}

// 只允许账号留在本地。旧值无法安全改写时清除整个登录提示，不影响登录会话。
export function readRememberedUsername(): string {
  try {
    const saved = uni.getStorageSync(storageKey)
    if (saved == null || saved === '') return ''
    const username = typeof saved.username === 'string' ? saved.username.trim() : ''
    if (username) {
      if (Object.keys(saved).length !== 1 || username !== saved.username) {
        saveRememberedUsername(username)
      }
      return username
    }
  } catch (_) { /* 读取或改写失败时仍尝试删除 */ }
  try {
    uni.removeStorageSync(storageKey)
  } catch (_) {
    uni.showToast({ title: '无法清理旧登录信息，请清除应用缓存', icon: 'none' })
  }
  return ''
}
