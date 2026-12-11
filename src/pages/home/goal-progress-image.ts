// 与 Canvas 共用几何参数，2px 描边保持原圆环的外径。
export const goalRingRadius = 26
export const goalRingStrokeWidth = 2

export function goalProgressPercent(percent: number) {
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
}
export function goalProgressImage(percent: number, color: string) {
  const value = goalProgressPercent(percent)
  const circumference = 2 * Math.PI * goalRingRadius
  const dash = value < 100
    ? ` stroke-dasharray="${circumference * value / 100} ${circumference}"`
    : ''
  const ring = value > 0
    ? `<circle cx="28" cy="28" r="${goalRingRadius}" fill="none" stroke="${color}" stroke-width="${goalRingStrokeWidth}" stroke-linecap="round" transform="rotate(-90 28 28)"${dash}/>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">${ring}</svg>`
}
