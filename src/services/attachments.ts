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

function validateDownload(token: string, status: number) {
  current(token)
  if (status === 401) {
    clearSession()
    uni.reLaunch({ url: '/pages/login/index' })
    throw new Error('登录已过期，请重新登录')
  }
  if (status !== 200) throw new ImageResponseError(status)
}

async function downloadInternalPreview(path: string, timeout = 60000, imageOnly = true): Promise<string> {
  const token = session.token
  current(token)
  const url = apiUrl(path)
  const header = { Authorization: 'Bearer ' + token }
  // #ifdef WEB
  const response = await fetch(url, {
    headers: header, redirect: 'error', credentials: 'omit', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeout),
  })
  validateDownload(token, response.status)
  const blob = await response.blob()
  current(token)
  if (imageOnly && !blob.type.startsWith('image/')) throw new Error('图片响应格式无效')
  return URL.createObjectURL(blob)
  // #endif
  // #ifndef WEB
  // 原生端仅接受当前服务的固定图片接口，该接口直接返回图片内容。
  return new Promise((resolve, reject) => {
    uni.downloadFile({
      url, header, timeout,
      success(response) {
        try {
          validateDownload(token, response.statusCode)
          resolve(response.tempFilePath)
        } catch (reason) { reject(reason) }
      },
      fail: () => reject(new Error('附件加载失败，请重试')),
    })
  })
  // #endif
}

export async function authFileUrl(id?: null | string, fallback?: null | string): Promise<string> {
  const primary = id || fallback
  if (!primary) return ''
  const token = session.token
  try {
    return await downloadInternalPreview(privateImagePath(primary))
  } catch (reason) {
    if (id && fallback && id !== fallback && reason instanceof ImageResponseError && reason.status === 404) {
      current(token)
      return downloadInternalPreview(privateImagePath(fallback))
    }
    throw reason
  }
}

export function authStorageImageUrl(key: string) {
  return downloadInternalPreview('/system/storage/preview?key=' + encodeURIComponent(key), 120000)
}

export function authDocumentUrl(id: string) {
  return downloadInternalPreview(privateImagePath(id), 60000, false)
}
