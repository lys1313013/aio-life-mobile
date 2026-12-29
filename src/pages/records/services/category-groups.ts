import { ref } from 'vue'
import type { UserDictDataVO } from '../../../services/api-payload.ts'
import { fetchDictionary } from '../../../services/dictionary.ts'
import { localIcon } from '../../../services/icons/catalog.ts'
import { mergePageResult } from '../../../services/pagination.ts'
import { fetchCategoryPage } from './exercise.ts'

type Item = UserDictDataVO & { id: string }
type Group = {
  items: Item[]
  loaded: boolean
  loading: boolean
  error: string
  nextPage: number
  partial: Item[]
}

// 预设分类没有图标时用本地图形，用户配置始终优先，不写回字典。
const artwork: Record<string, string[]> = {
  口腔护理: ['svg:household', '#2875bc', '#87c7ff'],
  洗发护发: ['mdi:shower', '#7861bd', '#c3afff'],
  身体护理: ['lucide:bath', '#188079', '#78d9ce'],
  面部护肤: ['mdi:water', '#337ca6', '#91d2f6'],
  美妆彩妆: ['lucide:sparkle', '#b44b7b', '#ffa9cc'],
  个人护理: ['lucide:heart', '#bb5861', '#ffabb4'],
  香氛用品: ['ph:flower-tulip-duotone', '#9261a6', '#ddadf4'],
  纸品卫生: ['lucide:file-text', '#58728c', '#a6c4df'],
  家居清洁: ['lucide:house', '#188079', '#78d9ce'],
  厨房用品: ['lucide:utensils', '#b16b24', '#ffc881'],
  床上用品: ['lucide:bed-double', '#7861bd', '#c3afff'],
  卫浴用品: ['mdi:shower', '#2875bc', '#87c7ff'],
  收纳用品: ['ant-design:inbox-outlined', '#b16b24', '#ffc881'],
}
export function categoryArtwork(item: Item, dark: boolean) {
  const name = item.dictLabel || ''
  const [fallback, light, night] = Object.hasOwn(artwork, name) ? artwork[name] : ['lucide:package', '#536eb8', '#a2baff']
  const icon = item.icon && localIcon(item.icon) ? item.icon : fallback
  const color = /^#[\da-f]{6}$/i.test(item.color || '') ? item.color! : dark ? night : light
  return { icon, color, backgroundColor: color + (dark ? '24' : '18') }
}

// 业务字典仅含启用项，一次读取所有卡片的预览。展开时再按父 ID 读管理列表（含停用项）。
export async function categoryPreviews(type: string) {
  const data = await fetchDictionary(type, true)
  if (!Array.isArray(data?.dictDetailList)) throw Error('分类预览加载失败，请重试')
  const previews: Record<string, Item[]> = {}
  for (const item of data.dictDetailList) {
    if (!item.parentId) continue
    if (typeof item.parentId !== 'string' || typeof item.id !== 'string') throw Error('分类预览加载失败，请重试')
    const siblings = previews[item.parentId] || (previews[item.parentId] = [])
    siblings.push(item)
  }
  return previews
}

export function useCategoryGroups(wait: <T>(promise: Promise<T>) => Promise<T>) {
  const groups = ref<Record<string, Group>>({})
  const expandedIds = ref<string[]>([])
  const previews = ref<Record<string, Item[]>>({})
  const writes = new Map<string, Map<string, number | null>>()

  function reset() {
    groups.value = {}
    expandedIds.value = []
    previews.value = {}
    writes.clear()
  }
  function ensureGroup(parentId: string) {
    if (!groups.value[parentId]) {
      groups.value[parentId] = { items: [], loaded: false, loading: false, error: '', nextPage: 1, partial: [] }
    }
    return groups.value[parentId]
  }
  // 运动目录一次返回全部项目。只有管理接口返回的记录能作为编辑、排序的依据。
  function installDirectory(items: Record<string, Item[]>, detailed: string[]) {
    reset()
    previews.value = items
    for (const id of detailed) {
      const group = ensureGroup(id)
      group.items = items[id]
      group.loaded = true
    }
  }
  function applyChange(items: Item[], id: string, status: number | null) {
    const index = items.findIndex(item => item.id === id)
    if (index < 0) return
    if (status === null) items.splice(index, 1)
    else items[index].isEnabled = status
  }
  function commit(parentId: string, id: string, status: number | null) {
    // 从收起的预览直接进入编辑时，完整的子列表可能尚未读取成功。
    if (previews.value[parentId]) applyChange(previews.value[parentId], id, status)
    const group = groups.value[parentId]
    if (!group) return
    writes.get(parentId)?.set(id, status)
    applyChange(group.items, id, status)
    applyChange(group.partial, id, status)
  }
  async function loadChildren(type: string, parentId: string, retry = false) {
    const group = ensureGroup(parentId)
    if (group.loading) return
    group.loading = true
    group.error = ''
    if (!retry) {
      group.nextPage = 1
      group.partial = []
    }
    const changes = new Map<string, number | null>()
    writes.set(parentId, changes)
    try {
      // 一张卡片内的子项组成完整的同级排序范围，失败时只重试未完成的页。
      while (true) {
        const result = await wait(fetchCategoryPage(group.nextPage, type, null, parentId))
        if (groups.value[parentId] !== group) return
        const page = mergePageResult<Item>(group.partial, result)
        for (const [id, status] of changes) applyChange(page.items, id, status)
        // 刷新到末页再替换，避免已有内容在翻页或失败时消失。
        if (!group.loaded || !page.hasMore) group.items = page.items
        if (!page.hasMore) {
          group.partial = []
          break
        }
        group.partial = page.items
        group.nextPage++
      }
      group.loaded = true
    } catch (reason) {
      if (reason.name !== 'PageInactiveError') group.error = reason.message || '子分类加载失败，请重试'
    } finally {
      group.loading = false
      if (writes.get(parentId) === changes) writes.delete(parentId)
    }
  }
  function ensureChildren(type: string, parentId: string) {
    const group = groups.value[parentId]
    if (!group?.loaded && !group?.error) void loadChildren(type, parentId)
  }
  async function refreshGroups(type: string, roots: Item[], preview: Record<string, Item[]>) {
    previews.value = preview
    const expanded = expandedIds.value.filter(id => roots.some(row => row.id === id))
    expandedIds.value = expanded
    groups.value = Object.fromEntries(expanded.map(id => [id, groups.value[id]]))
    await Promise.all(expanded.map(id => loadChildren(type, id)))
  }
  return { groups, expandedIds, previews, reset, commit, loadChildren, ensureChildren, refreshGroups, installDirectory }
}
