export type ItemSort = { field: 'rating' | 'purchasePrice'; direction: 'desc' | 'asc' }

export function itemSortParam(sort: ItemSort | null) {
  return sort ? (sort.field === 'rating' ? 'RATING_' : 'PRICE_') + sort.direction.toUpperCase() : undefined
}
