import { menuVisuals } from './menu-visuals.ts'
import { isAccountBindingWrite, refreshBindingNavigation } from './binding-navigation.ts'
import { minimalRequestPayload } from './api-payload.ts'
import { isAttachmentKey, readResponse, readUser } from './contract.ts'
import { clearSession, saveToken, session } from './session.ts'
import { requestUnlock, unlockNavigationRevision } from './secondary-lock.ts'
import { invalidateMenuAccessAfterWrite, invalidateMenuAccessCache } from './menu-access-cache.ts'
import { invalidateHomeAfterWrite } from './home-refresh.ts'
import { invalidatePageAfterWrite } from './page-refresh-state.ts'

// 发布包默认连接线上后端，避免普通构建遗漏临时环境变量后指向手机自身。
let baseURL = import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? 'https://aiolife.top/api' : 'http://127.0.0.1:45678/api')
// #ifdef WEB
baseURL = import.meta.env.VITE_WEB_API_BASE_URL || '/api'
// #endif
baseURL = baseURL.replace(/\/$/, '')

export function apiUrl(path: string) {
  if (!path.startsWith('/') || path.startsWith('//') || /[\\\s]/.test(path)) throw new Error('接口地址无效')
  return baseURL + path
}

// #ifdef MP-WEIXIN
let sentRequests = 0
export function weixinRequestCount() { return sentRequests }
// #endif
export function request<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', data: any = null, authenticated = true, tokenOverride: string | null = null, unlockAttempt = false, timeoutMs = 60000): Promise<T> {
  const token = tokenOverride != null ? tokenOverride : (authenticated ? session.token : '')
  const navigationRevision = unlockNavigationRevision()
  const sessionToken = session.token
  return new Promise<T>((resolve, reject) => {
    const header: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token.length > 0) header.Authorization = 'Bearer ' + token
    const url = apiUrl(path)
    let payload = minimalRequestPayload(path, method, data)
    // #ifdef APP-IOS
    // iOS 的 uni.request 会把 GET 布尔值拼成 0/1，查询 DTO 只接受 true/false。
    if (method === 'GET' && payload != null && typeof payload === 'object' && !Array.isArray(payload)) {
      const query: Record<string, unknown> = { ...payload }
      for (const [key, value] of Object.entries(query)) {
        if (typeof value === 'boolean') query[key] = String(value)
      }
      payload = query
    }
    // #endif
    let retries = 0
    const rejectStaleSession = () => {
      if (authenticated && (session.token !== sessionToken || (tokenOverride == null && token && token !== session.token))) {
        const error = new Error('登录状态已变化，请重试')
        error.name = 'StaleSessionError'
        reject(error)
        return true
      }
      return false
    }
    // 仅 GET 遇到非超时网络故障或 HTTP 5xx 时退避重试。
    const retry = () => {
      if (method !== 'GET' || retries >= 5) return false
      const delay = 1000 * 2 ** retries
      retries++
      setTimeout(send, delay)
      return true
    }
    const send = () => {
      if (rejectStaleSession()) return
      if (retries > 0 && navigationRevision !== unlockNavigationRevision()) {
        const error = new Error('页面已变化，请重新操作')
        error.name = 'RequestCancelledError'
        reject(error)
        return
      }
      try {
        // #ifdef MP-WEIXIN
        sentRequests++
        // #endif
        uni.request({
          url,
          method,
          data: payload,
          header,
          timeout: timeoutMs,
          success: (response) => {
            if (rejectStaleSession()) return
            if (response.statusCode >= 500 && response.statusCode < 600 && retry()) return
            try {
              const result = readResponse(response.statusCode, response.data)
              if (token && token === session.token && path !== '/userbinds/verify') {
                invalidateMenuAccessAfterWrite(path, method)
                menuVisuals.afterWrite(path, method)
                invalidateHomeAfterWrite(path, method)
                invalidatePageAfterWrite(path, method)
                if (path === '/expense' && method === 'POST' && payload?.newDevice) invalidatePageAfterWrite('/device', method)
              }
              if (token && token === session.token && result !== false && isAccountBindingWrite(path, method))
                void refreshBindingNavigation(request, true)
              resolve(result)
            } catch (error) {
              if (error.name === 'SecondaryLockRequiredError' && token && session.token === token) invalidateMenuAccessCache()
              if (error.name === 'SecondaryLockRequiredError' && !unlockAttempt && token && session.token === token) {
                if (navigationRevision !== unlockNavigationRevision()) { reject(new Error('页面已变化，请重新操作')); return }
                // 2001 是服务端在执行操作前拒绝的请求，解锁后仅重发一次。
                requestUnlock(error.menuPath, token)
                  .then(() => {
                    if (session.token !== token) throw new Error('登录状态已变化，请重试')
                    return request<T>(path, method, data, authenticated, token, true, timeoutMs)
                  }).then(resolve, reject)
                return
              }
              if (error.name === 'SessionExpiredError' && token.length > 0 && session.token === token) {
                clearSession()
                uni.reLaunch({ url: '/pages/login/index' })
              }
              reject(error)
            }
          },
          fail: (error) => {
            if (rejectStaleSession()) return
            const message = error.errMsg || ''
            if (/abort|cancel/i.test(message)) {
              const cancelled = new Error('请求已取消')
              cancelled.name = 'RequestCancelledError'
              reject(cancelled)
              return
            }
            let timedOut = /timed?\s*out|超时/i.test(message)
            // H5 的 XHR 网络错误和超时都可能返回 5，只有超时会带 timeout。
            // #ifndef WEB
            timedOut = timedOut || error.errCode === 5
            // #endif
            if (timedOut) {
              reject(new Error('请求超时，请重试'))
              return
            }
            if (retry()) return
            reject(new Error('连接失败，请检查网络后重试'))
          },
        })
      } catch (error) {
        reject(error)
      }
    }
    send()
  })
}

export async function login(username, password) {
  const data = await request<{ accessToken: string }>('/auth/login', 'POST', { username: username.trim(), password }, false)
  saveToken(data == null ? '' : data.accessToken)
}

export async function fetchUser(accept: () => boolean = () => true) {
  const token = session.token
  const user = readUser(await request('/user/info'))
  // 忽略退出登录后返回的旧请求，避免重新显示上一账号的信息。
  if (session.token === token && token.length > 0 && accept()) session.user = user
  return user
}

export async function logout() {
  try {
    await request('/auth/logout', 'POST')
  } finally {
    clearSession()
  }
}

export function uploadAvatar(filePath: string): Promise<{ id: string; fileUrl: string }> {
  const token = session.token
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: baseURL + '/file/upload', filePath, name: 'file',
      formData: { bizType: 'avatar' }, header: { Authorization: 'Bearer ' + token },
      success: (response) => {
        try {
          const body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
          const data = readResponse(response.statusCode, body)
          if (!data || !isAttachmentKey(data.id) || typeof data.fileUrl !== 'string' || !data.fileUrl) throw new Error('头像上传结果异常，请重试')
          resolve({ id: data.id, fileUrl: data.fileUrl })
        } catch (error) {
          if (response.statusCode === 401) {
            if (session.token === token) {
              clearSession()
              uni.reLaunch({ url: '/pages/login/index' })
            }
            const expired = new Error('登录已过期，请重新登录'); expired.name = 'SessionExpiredError'; reject(expired)
          } else reject(error)
        }
      },
      fail: () => reject(new Error('头像上传失败，请重试')),
    })
  })
}
