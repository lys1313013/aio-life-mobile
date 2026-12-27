export const defaultDeviceIconColor = '#000000'

const colors = [
  '#4ecdc4', '#1890ff', '#6366f1', '#a855f7', '#ec4899', '#ef4444',
  '#f97316', '#eab308', '#22c55e', '#64748b',
]
const standardColors = [...colors, '#000000', '#ffffff']
const deviceColors = [defaultDeviceIconColor, ...colors, '#ffffff']

export function categoryColorPresets(dictType: string) {
  return dictType === 'device_type' ? deviceColors : standardColors
}

export function categoryIconColor(dictType?: string | null, color?: string | null) {
  return color || (dictType === 'device_type' ? defaultDeviceIconColor : undefined)
}

// 列表和编辑预览沿用同一底色，纯黑和纯白图标在同色主题中也要可见。
export function categoryIconTint(color: string | undefined | null, dark: boolean, fallback: string) {
  const value = (color || '').toLowerCase()
  if (value === (dark ? '#000000' : '#ffffff')) return '#808080'
  return /^#[\da-f]{6}$/.test(value) ? value + (dark ? '29' : '19') : fallback
}
