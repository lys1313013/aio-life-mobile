import type { Library, Start } from './editor.ts'
import type { Garment, OutfitApi } from './model.ts'
import type { WardrobeItemPageVO, WardrobeOutfitVO } from '../../../../../services/api-payload.ts'
import { request } from '../../../../../services/api.ts'
import { queryPath } from '../../../../../services/query-path.ts'
import { openRecordEditor } from '../../../../../services/record-editor-navigation.ts'
import { readWardrobePage } from '../contract.ts'
import { fetchWardrobeCategories } from '../index.ts'

const path = '/wardrobe/outfits'
export const outfitApi: OutfitApi = {
  page: (params) => request(queryPath(path, params)),
  detail: (id) => request(path + '/' + id),
  create: (data) => request(path, 'POST', data),
  update: (id, data) => request(path + '/' + id, 'PUT', data),
  remove: (id, version) => request(path + '/' + id + '?version=' + version, 'DELETE'),
}
export const library: Library = {
  categories: fetchWardrobeCategories,
  garment: (id) => request<Garment>('/wardrobe/items/' + id),
  async page(page, pageSize) {
    const result = await request<WardrobeItemPageVO>(queryPath('/wardrobe/items', { page, pageSize }))
    return readWardrobePage(result, page)
  },
}
export const outfitRoute = '/pages/goods/wardrobe-outfit'
export function openOutfit(input: Start, saved?: (record: WardrobeOutfitVO) => void) {
  openRecordEditor(outfitRoute, { id: input.id, record: input, saved })
}
