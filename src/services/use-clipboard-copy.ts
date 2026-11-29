import { ref } from 'vue'

export function useClipboardCopy() {
  const copyingId = ref('')
  const copiedId = ref('')
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function reset() {
    generation++
    clearTimeout(timer)
    copyingId.value = ''
    copiedId.value = ''
  }

  async function copy(id: string, text: string | (() => Promise<string>), isCurrent = () => true) {
    if (copyingId.value) return false
    reset()
    const attempt = generation
    const current = () => attempt === generation && isCurrent()
    copyingId.value = id
    try {
      const data = typeof text === 'string' ? text : await text()
      if (!current()) return false
      await new Promise<void>((resolve, reject) => uni.setClipboardData({
        data,
        showToast: false,
        success: () => resolve(),
        fail: () => reject(new Error('复制失败，请重试')),
      }))
      if (!current()) return false
      copiedId.value = id
      timer = setTimeout(() => { copiedId.value = '' }, 1500)
      return true
    } catch (error) {
      if (current()) uni.showToast({ title: error instanceof Error ? error.message : '复制失败，请重试', icon: 'none' })
      return false
    } finally {
      if (attempt === generation) copyingId.value = ''
    }
  }

  return { copyingId, copiedId, copy, reset }
}
