import { request } from '../../../services/api.ts'
import type { UserDictDataVO } from '../../../services/api-payload.ts'
import { stringId } from '../../../services/admin/contract.ts'
import catalog from '../../../services/icons/catalog.ts'
import { readPageTotal } from '../../../services/pagination.ts'
import { queryPath } from '../../../services/query-path.ts'
import { queryAdmin } from './index.ts'

type DictionaryPage = { items: UserDictDataVO[]; total: number | null }

export async function checkAdminIcons(current: () => boolean) {
  const used = new Set<string>()
  const missing = new Map<string, string[]>()
  let empty = 0
  function check(icon: string | undefined, source: string) {
    if (icon != null && typeof icon !== 'string') throw Error('图标编号格式异常')
    if (!icon?.trim()) {
      empty++
      return
    }
    // 与 CategoryIcon 的精确查找一致。微信端只检查键名，不解压 SVG。
    used.add(icon)
    if (Object.prototype.hasOwnProperty.call(catalog.icons, icon)) return
    const sources = missing.get(icon) || []
    sources.push(source)
    missing.set(icon, sources)
  }

  const menus = await queryAdmin('menus', {})
  if (!current()) return
  for (const row of menus.items) check(row.meta?.icon, '菜单 · ' + row.title + ' · ' + row.path)

  // 不带类型、父级或启用状态过滤，包含各级公共字典及停用项。
  const seen = new Set<string>()
  for (let page = 1; current(); page++) {
    const data = await request<DictionaryPage>(queryPath('/userDictData/admin/query', { page, pageSize: 200 }))
    if (!current()) return
    if (!Array.isArray(data?.items)) throw Error('公共字典数据异常，请重试')
    const total = readPageTotal(data.total)
    if (!data.items.length) {
      if (total != null && seen.size !== total) throw Error('公共字典未读取完整，请重试')
      break
    }
    for (const row of data.items) {
      const id = stringId(row.id)
      if (seen.has(id)) throw Error('公共字典分页发生变化，请重新检查')
      seen.add(id)
      check(row.icon, '字典 · ' + (row.dictLabel || row.dictValue || id) + ' · ' + row.dictType)
    }
    if (total != null && seen.size > total) throw Error('公共字典数量发生变化，请重新检查')
    if (seen.size === total) break
  }
  return {
    menuCount: menus.items.length, dictCount: seen.size, iconCount: used.size, empty,
    missing: Array.from(missing, ([icon, sources]) => ({ icon, sources })),
  }
}
