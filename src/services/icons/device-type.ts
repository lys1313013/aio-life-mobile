import catalog from './catalog.ts'
import { defaultDeviceIconColor } from './category-colors.ts'

export function deviceTypeVisual(icon?: string | null, color?: string | null) {
  const name = icon?.trim() || ''
  return {
    icon: catalog.icons[name] ? name : 'solar:devices-line-duotone',
    color: color && /^#[\da-f]{6}$/i.test(color) ? color : defaultDeviceIconColor,
  }
}
