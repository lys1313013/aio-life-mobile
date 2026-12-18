// 底轨、Canvas 与微信图片保持 54px 外径。
export const goalRingStrokeWidth = 5
export const goalRingRadius = (54 - goalRingStrokeWidth) / 2
const circumference = 2 * Math.PI * goalRingRadius

export function goalRingArcLength(percent: number) {
  if (percent >= 100) return circumference
  // 两个圆头合计占一个线宽，扣除后 99% 仍有缺口。
  return Math.max(0.01, circumference * percent / 100 - goalRingStrokeWidth)
}

export function goalProgressPercent(percent: number) {
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
}
export function goalProgressImage(percent: number, color: string) {
  const value = goalProgressPercent(percent)
  const dash = value < 100
    ? ` stroke-dasharray="${goalRingArcLength(value)} ${circumference}"`
    : ''
  const ring = value > 0
    ? `<circle cx="28" cy="28" r="${goalRingRadius}" fill="none" stroke="${color}" stroke-width="${goalRingStrokeWidth}" stroke-linecap="round" transform="rotate(-90 28 28)"${dash}/>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">${ring}</svg>`
}
