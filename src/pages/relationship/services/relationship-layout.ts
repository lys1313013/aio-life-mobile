export type GraphNode = { id: string; name: string; category?: string };
export type GraphEdge = { source: string; target: string; relationType: string; direction?: string };

// 画布配色与 Web 的人物圆点一致。
const categoryColors: Record<string, string[]> = {
  亲属: ['#ad5046', '#e99a8c'], 社会: ['#2e5687', '#91b7f4'],
  情感: ['#8b5944', '#dbad91'], 其他: ['#537656', '#92b89b'],
};
export function categoryColor(category: string | undefined, dark: boolean) {
  return (categoryColors[category ?? ''] ?? ['#5f6b79', '#b0bacb'])[dark ? 1 : 0];
}
const oneWayTypes = new Set(['mentor', '子女', '学生', '暗恋', '母亲', '父亲', '父母', '老师']);
export function isOneWayType(type: string) {
  return oneWayTypes.has(type);
}
export function relationDirection(type: string | null, direction?: string | null) {
  return isOneWayType(type ?? '') || direction === '单向' ? '单向' : '双向';
}
export function isBidirectional(edge: GraphEdge) {
  return relationDirection(edge.relationType, edge.direction) === '双向';
}
