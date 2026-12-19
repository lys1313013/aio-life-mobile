import catalog from './catalog.generated.json'

interface LocalIcon {
  body: string;
  width: number;
  height: number;
  left?: number;
  top?: number;
}

export const exerciseIconPresets = catalog.exercisePresets
export const anniversaryIconPresets = catalog.anniversaryIcons.presets
export const defaultAnniversaryIcon = anniversaryIconPresets[0].icon
const anniversaryNames = new Map(
  [...anniversaryIconPresets, ...catalog.anniversaryIcons.displayOnly].map(({ icon, name }) => [icon, name]),
)

export function anniversaryIconName(icon?: string) {
  return anniversaryNames.get(icon || defaultAnniversaryIcon)
}

const icons: Record<string, LocalIcon> = catalog.icons
export default { icons }
