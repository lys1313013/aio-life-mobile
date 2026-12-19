import { ref, shallowRef } from 'vue'
import { createAnniversaryPicker } from './anniversary-picker.generated.ts'
import { anniversaryIcons, defaultAnniversaryIcon, installAnniversaryGlyphs, isDeferredAnniversaryIcon } from './catalog.ts'

export const anniversaryPicker = shallowRef(createAnniversaryPicker(anniversaryIcons))

export function anniversaryOption(icon?: string) {
  return anniversaryPicker.value.byValue.get(icon || defaultAnniversaryIcon)
}

// 首页和编辑器可能同时请求扩展图形。失败后由选择器提供手动重试。
export const anniversaryReady = ref(!isDeferredAnniversaryIcon)
export const anniversaryError = ref('')
let pending: Promise<void> | null = null

export function loadAnniversaryGlyphs() {
  if (anniversaryReady.value || pending) return
  anniversaryError.value = ''
  pending = installAnniversaryGlyphs().then(() => {
    anniversaryPicker.value = createAnniversaryPicker(anniversaryIcons)
    anniversaryReady.value = true
  }).catch(() => {
    anniversaryError.value = '图标库加载失败'
  }).finally(() => { pending = null })
}
