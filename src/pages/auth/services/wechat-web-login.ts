import { request } from '../../../services/api.ts'
import { getWechatCode } from '../../../services/wechat-auth.ts'

export async function scanWebLogin(scene) {
  return request('/auth/wechat/web/scan', 'POST', { scene })
}
export async function confirmWebLogin(scene, purpose) {
  if (purpose !== 'LOGIN' && purpose !== 'PASSWORD' && purpose !== 'EMAIL' && purpose !== 'CHANGE_EMAIL') throw new Error('请重新扫码')
  const loginCode = await getWechatCode()
  return request('/auth/wechat/web/confirm', 'POST', { scene, purpose, loginCode })
}
export async function cancelWebLogin(scene) {
  return request('/auth/wechat/web/cancel', 'POST', { scene })
}
