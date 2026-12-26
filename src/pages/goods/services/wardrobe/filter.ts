// 季节是多选集合，点选顺序不影响查询结果。
export function sameSeasons(current: string[] = [], next: string[] = []) {
  return current.length === next.length && current.every(value => next.includes(value));
}
