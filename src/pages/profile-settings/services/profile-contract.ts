import { bindingUsesApiKey, missingRequired } from '../../../services/form-required.ts';
import { platforms, platformInfo } from '../../../services/binding-platforms.ts';
export { platforms, platformInfo } from '../../../services/binding-platforms.ts';
export function readBindings(data) {
  if (
    !Array.isArray(data) ||
    data.some(
      (item) =>
        !item ||
        typeof item.id !== 'string' ||
        !item.id ||
        typeof item.platform !== 'string' ||
        typeof item.enabled !== 'boolean'
    )
  )
    throw new Error('绑定信息异常，请重试')
  // 凭证与同步元数据不进入编辑表单或持久存储。
  return data.map((item) => ({
    id: item.id,
    platform: item.platform,
    enabled: item.enabled,
    platformUsername:
      typeof item.platformUsername === 'string' ? item.platformUsername : ''
  }))
}
export function bindingPayload(form) {
  if (!platforms.some((item) => item.value === form.platform))
    throw new Error('请选择支持的平台')
  const username = form.platformUsername.trim()
  const credential = form.accessToken.trim()
  if (missingRequired('binding', form, 'platformUsername'))
    throw new Error('请输入账号或用户名')
  if (missingRequired('binding', form, 'accessToken'))
    throw new Error('请输入' + platformInfo(form.platform).label + ' API Key')
  if (form.id && typeof form.id !== 'string') throw new Error('绑定 ID 异常')
  return {
    ...(form.id ? { id: form.id } : {}),
    platform: form.platform,
    ...(bindingUsesApiKey(form.platform) ? {} : { platformUsername: username }),
    ...((form.platform === 'github' || bindingUsesApiKey(form.platform)) && credential ? { accessToken: credential } : {})
  }
}
