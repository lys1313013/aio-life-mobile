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
  if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/api\/f\//.test(value)) return value
  return ''
}
