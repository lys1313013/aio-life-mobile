import { getRetryDelay, isServerFailure, transportFailure } from './get-retry.ts'
import { chooseDocument, fileSelectionError, releaseDocument } from './native-files.ts'
import { apiUrl } from './api.ts'
import { requestUnlock, unlockNavigationRevision } from './secondary-lock.ts'
import { readResponse } from './contract.ts'
import { privateImagePath } from './image-path.ts'
import { clearSession, session } from './session.ts'

function current(token: string) {
  if (!token || token !== session.token) throw new Error('登录状态已变化，请重试')
}

export function uploadAttachment(path: string, filePath: string, formData: Record<string, string> = {}, unlockAttempt = false): Promise<any> {
  const token = session.token
  const navigationRevision = unlockNavigationRevision()
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: apiUrl(path), filePath, name: 'file', formData,
      header: { Authorization: 'Bearer ' + token },
      success(response) {
        try {
          current(token)
          const result = readResponse(response.statusCode, typeof response.data === 'string' ? JSON.parse(response.data) : response.data)
          if (!result || typeof result.id !== 'string') throw new Error('附件上传结果异常')
          resolve(result)
        } catch (reason) {
          if (reason.name === 'SecondaryLockRequiredError' && !unlockAttempt && token === session.token) {
            if (navigationRevision !== unlockNavigationRevision()) { reject(new Error('页面已变化，请重新操作')); return }
            requestUnlock(reason.menuPath, token).then(()=>{current(token);return uploadAttachment(path,filePath,formData,true)}).then(resolve,reject);return
          }
          if (reason.name === 'SessionExpiredError' && token === session.token) { clearSession(); uni.reLaunch({url:'/pages/login/index'}) }
          reject(reason)
        }
      },
      fail: () => reject(new Error('附件上传失败，请重试')),
    })
  })
}

export function chooseAndUploadAttachment(path: string, formData: Record<string, string> = {}): Promise<any> {
  const token=session.token
  return new Promise((resolve, reject) => {
    uni.chooseImage({ count: 1, success: result => {
      const filePath = result.tempFilePaths[0]
      try {current(token)} catch(error) {reject(error);return}
      uploadAttachment(path, filePath, formData).then(resolve, reject)
    }, fail: error => reject(fileSelectionError(error, '图片')) })
  })
}

export async function chooseAndUploadDocument(path: string, formData: Record<string,string> = {}): Promise<any> {
  const token=session.token
  const file=await chooseDocument()
  try{current(token);return await uploadAttachment(path,file.path,formData)}finally{await releaseDocument(file)}
}

class ImageResponseError extends Error {
  constructor(readonly status: number) { super('附件加载失败，请重试') }
}

class ImageNetworkError extends Error {
  constructor(readonly opaqueFallback = false) { super('附件加载失败，请重试') }
}

export type ImageRequest = {
  active?: () => boolean
  schedule?: (request: () => Promise<string>) => Promise<string>
}

function validateDownload(token: string | null, status: number) {
  if (token !== null) {
    current(token)
    if (status === 401) {
      clearSession()
      uni.reLaunch({ url: '/pages/login/index' })
      throw new Error('登录已过期，请重新登录')
    }
  }
  if (status !== 200) throw new ImageResponseError(status)
}

async function downloadOnce(url: string, token: string | null, timeout: number, imageOnly: boolean, allowOpaque = false): Promise<string> {
  const header = token === null ? {} : { Authorization: 'Bearer ' + token }
  // #ifdef WEB
  const signal = AbortSignal.timeout(timeout)
  let blob: Blob
  let received = false
  try {
    const response = await fetch(url, {
      mode: allowOpaque ? 'no-cors' : 'cors',
      headers: header, redirect: token === null ? 'follow' : 'error', credentials: 'omit',
      cache: token === null ? 'default' : 'no-store', referrerPolicy: 'no-referrer', signal,
    })
    received = true
    // 未开放 CORS 的第三方图片只能交给浏览器显示，不能读取状态和响应体。
    if (allowOpaque && response.type === 'opaque') return url
    validateDownload(token, response.status)
    blob = await response.blob()
  } catch (error) {
    if (signal.aborted || error.name === 'TimeoutError') throw new Error('请求超时，请重试')
    if (error instanceof TypeError && transportFailure(error.message) === 'network') {
      // 浏览器无法区分跨域策略拒绝和网络中断。仅在下一次退避后允许公开外链返回不透明响应。
      const external = !received && token === null && /^https?:/.test(url) && new URL(url).origin !== window.location.origin
      throw new ImageNetworkError(external)
    }
    throw error
  }
  if (token !== null) current(token)
  if (imageOnly && !blob.type.startsWith('image/')) throw new Error('图片响应格式无效')
  return URL.createObjectURL(blob)
  // #endif
  // #ifndef WEB
  return new Promise((resolve, reject) => {
    uni.downloadFile({
      url, header, timeout,
      success(response) {
        try {
          validateDownload(token, response.statusCode)
          if (!response.tempFilePath) throw new Error('图片加载失败')
          resolve(response.tempFilePath)
        } catch (reason) { reject(reason) }
      },
      fail(error) {
        const failure = transportFailure(error.errMsg || '', error.errCode)
        if (failure === 'network') reject(new ImageNetworkError())
        else reject(new Error(failure === 'timeout' ? '请求超时，请重试' : '请求已取消'))
      },
    })
  })
  // #endif
}

async function downloadImage(url: string, authenticated: boolean, options: ImageRequest, timeout = 60000) {
  const owner = session.token
  if (authenticated) current(owner)
  const navigation = unlockNavigationRevision()
  function check() {
    if (owner !== session.token || navigation !== unlockNavigationRevision() || options.active?.() === false)
      throw new Error('图片请求已取消')
  }
  let allowOpaque = false
  const send = async () => {
    check()
    return downloadOnce(url, authenticated ? owner : null, timeout, true, allowOpaque)
  }
  for (let retries = 0; ; retries++) {
    try {
      // 每次下载独立排队，退避等待期间把名额让给后续图片。
      return await (options.schedule ? options.schedule(send) : send())
    } catch (error) {
      const delay = getRetryDelay(retries)
      const network = error instanceof ImageNetworkError
      const server = error instanceof ImageResponseError && isServerFailure(error.status)
      if (!delay || (!network && !server)) throw error
      allowOpaque = network && error.opaqueFallback
      check()
      await new Promise<void>(resolve => setTimeout(resolve, delay))
    }
  }
}

// 只接收经过 publicImageUrl 校验的公共图片或由 apiUrl 生成的公开资源，不携带凭据。
export function downloadPublicImage(url: string, options: ImageRequest = {}) {
  if (/^\/(static|assets)\//.test(url)) return Promise.resolve(url)
  return downloadImage(url, false, options)
}

export async function authFileUrl(id?: null | string, fallback?: null | string, options: ImageRequest = {}): Promise<string> {
  const primary = id || fallback
  if (!primary) return ''
  const token = session.token
  const navigation = unlockNavigationRevision()
  try {
    return await downloadImage(apiUrl(privateImagePath(primary)), true, options)
  } catch (reason) {
    if (id && fallback && id !== fallback && reason instanceof ImageResponseError && reason.status === 404 && navigation === unlockNavigationRevision()) {
      current(token)
      return downloadImage(apiUrl(privateImagePath(fallback)), true, options)
    }
    throw reason
  }
}

export function authStorageImageUrl(key: string, options: ImageRequest = {}) {
  return downloadImage(apiUrl('/system/storage/preview?key=' + encodeURIComponent(key)), true, options, 120000)
}

export async function authDocumentUrl(id: string) {
  const token = session.token
  current(token)
  return downloadOnce(apiUrl(privateImagePath(id)), token, 60000, false)
}
