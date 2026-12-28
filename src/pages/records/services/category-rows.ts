import { computed, nextTick, ref, watch, type Ref } from 'vue'

// 微信在加载结束时会再次渲染页面。由页面直接传入列表，避免作用域插槽异步回填时丢失分组参数。
export function useCategoryRows<T>(items: Ref<T[]>, batchSize: number) {
  // #ifdef MP-WEIXIN
  const batch = Math.max(1, batchSize)
  const limit = ref(batch)
  watch(() => items.value.length, async (length, _, cleanup) => {
    let cancelled = false
    cleanup(() => { cancelled = true })
    limit.value = Math.max(batch, Math.min(limit.value, length))
    while (limit.value < length) {
      await nextTick()
      if (cancelled) return
      limit.value += batch
    }
  }, { immediate: true })
  return computed(() => items.value.length > limit.value ? items.value.slice(0, limit.value) : items.value)
  // #endif
  // #ifndef MP-WEIXIN
  return items
  // #endif
}
