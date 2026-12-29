import type { UserDictDataVO, ExerciseTypeVO } from '../../../services/api-payload.ts'
import { exerciseOptions } from '../../../services/exercise-minutes.ts'
import { mergePageResult } from '../../../services/pagination.ts'
import { categoryIconTint } from '../../../services/icons/category-colors.ts'

export type ExerciseCategory = UserDictDataVO & { id: string; dictLabel: string }
type CategoryPage = { items: ExerciseCategory[]; total?: number | null }
export type ExerciseItem = {
  row: ExerciseCategory
  color: string
  background: string
  busy: boolean
}
export type ExerciseSection = {
  root: ExerciseCategory
  items: ExerciseItem[]
}

// 左侧索引、跨组搜索和新增排序都需要完整的一级分组，不能只取首页。
export async function exerciseSiblings(query: (page: number) => Promise<CategoryPage>, first?: CategoryPage) {
  let items: ExerciseCategory[] = []
  for (let page = 1; ; page++) {
    const result = mergePageResult(items, page === 1 && first ? first : await query(page))
    items = result.items
    if (!result.hasMore) return items
  }
}

// 运动目录含停用项，但 isEnabled 也受父级影响。停用分组需要单独读取子项本身的开关。
export async function exerciseOverview(
  roots: ExerciseCategory[], types: ExerciseTypeVO[],
  readChildren: (parentId: string) => Promise<ExerciseCategory[]>,
) {
  const items: Record<string, ExerciseCategory[]> = {}
  const ranks: Record<string, number> = {}
  for (const root of roots) items[root.id] = []
  for (const type of types) {
    if (type.parentId == null) continue
    if (typeof type.parentId !== 'string' || typeof type.id !== 'string' || !type.id || !type.dictLabel) {
      throw Error('运动分类数据异常，请重试')
    }
    if (!items[type.parentId]) continue
    items[type.parentId].push({ ...type, id: type.id, dictLabel: type.dictLabel, dictType: 'exercise_type' })
    if (typeof type.frequentRank === 'number' && Number.isSafeInteger(type.frequentRank) && type.frequentRank > 0) {
      ranks[type.id] = type.frequentRank
    }
  }
  const disabled = roots.filter(root => root.isEnabled === 0 && items[root.id].length)
  await Promise.all(disabled.map(async root => { items[root.id] = await readChildren(root.id) }))
  return { items, ranks, detailed: disabled.map(root => root.id) }
}

type ViewOptions = {
  pending: Record<string, number>
  deleting: Record<string, boolean>
  dark: boolean
  accent: string
}

export function exerciseItem(root: ExerciseCategory, original: ExerciseCategory, options: ViewOptions): ExerciseItem {
  const { pending, deleting, dark, accent } = options
  const row = pending[original.id] == null ? original : { ...original, isEnabled: pending[original.id] }
  const color = row.color || root.color || accent
  return {
    row, color, background: categoryIconTint(color, dark, accent + (dark ? '29' : '19')),
    busy: pending[row.id] != null || !!deleting[row.id],
  }
}

export function exerciseSections(
  roots: ExerciseCategory[], itemsOf: (id: string) => ExerciseCategory[],
  options: ViewOptions & { ranks: Record<string, number>; childStatus: number | null; search: string },
) {
  const { childStatus, search, ranks } = options
  const sections: ExerciseSection[] = []
  const shortcuts: ExerciseItem[] = []
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  for (const root of roots) {
    const items: ExerciseItem[] = []
    const rootMatch = terms.every(term => root.dictLabel.toLowerCase().includes(term))
    for (const original of itemsOf(root.id)) {
      const item = exerciseItem(root, original, options)
      const row = item.row
      if (childStatus != null && row.isEnabled !== childStatus) continue
      if (!rootMatch) {
        const aliases = exerciseOptions(row.extraData)?.aliases
        const text = [root.dictLabel, row.dictLabel, ...(Array.isArray(aliases) ? aliases : [])].join(' ').toLowerCase()
        if (!terms.every(term => text.includes(term))) continue
      }
      items.push(item)
      if (!terms.length && root.isEnabled !== 0 && row.isEnabled !== 0 && ranks[row.id] != null) shortcuts.push(item)
    }
    if (items.length || (rootMatch && childStatus == null)) sections.push({ root, items })
  }
  // 管理页没有单独的「最近」，直接取当前可用的前四项。
  shortcuts.sort((a, b) => ranks[a.row.id] - ranks[b.row.id])
  return { sections, shortcuts: shortcuts.slice(0, 4) }
}

export function sectionAt(offsets: number[], position: number, max: number, tolerance: number) {
  if (!offsets.length || position <= tolerance) return 0
  if (position >= max - tolerance) return offsets.length - 1
  let index = 0
  while (index + 1 < offsets.length && offsets[index + 1] <= position + tolerance) index++
  return index
}
