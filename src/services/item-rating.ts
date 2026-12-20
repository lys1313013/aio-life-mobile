export const itemRating = {
  label: '喜爱度',
  unrated: 0,
  levels: [1, 2, 3, 4, 5],
} as const

export function ratingHeartLabel(value: number) {
  return itemRating.label + ' ' + value + ' 颗红心'
}
