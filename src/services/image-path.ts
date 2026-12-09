import { apiUrl } from './api.ts'
import { isAttachmentKey } from './contract.ts'

export function isSharedCoverPath(value?: null | string) {
  return typeof value === 'string' && /^\/creative-works\/\d+\/(?:ranking-)?cover$/.test(value)
}

export function privateImagePath(value: string) {
  if (isSharedCoverPath(value)) return value
  if (!isAttachmentKey(value)) throw new Error('附件 ID 无效')
  return '/file/preview/' + value
}

export function publicImageUrl(value?: null | string) {
  if (typeof value !== 'string' || /[\\\s]/.test(value)) return ''
  if (/^\/(?!\/)/.test(value)) return value
  if (/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(value)) return value
  if (!value.startsWith('http://')) return ''

  const publicBase = apiUrl('/f/')
  let source = value
  // #ifdef WEB
  if (/^\/(?!\/)/.test(publicBase)) {
    const local = /^http:\/\/([a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?(\/.*)$/i.exec(value)
    const host = local?.[1]?.toLowerCase()
    // 本机后端和 H5 预览通常使用不同端口，内部图片走当前同源代理。
    if (local && (host === window.location.hostname || host === 'localhost' || host === '127.0.0.1')) {
      source = local[2]
    }
  }
  // #endif
  if (source.startsWith(publicBase) && /^[a-f0-9]{64}\.(png|jpg|webp|gif|bmp)$/.test(source.slice(publicBase.length))) {
    return source
  }
  if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/api\/f\//.test(value)) return value
  return ''
}
