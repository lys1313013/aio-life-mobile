import { iconSource } from '../../../../services/icon-source.ts';
import { themePalette } from '../../../../services/theme.ts';

function radial(count: number, path: string) {
  return Array.from({ length: count }, (_, i) =>
    `<path transform="rotate(${i * 360 / count} 16 16)" d="${path}"/>`
  ).join('');
}

// 32 × 32 单色线稿。春夏取 41，秋为 F010 右倾 41°，冬取 43。
const halfLeaf = '<path d="M16 2L13 10L9 7L10 14L4 10L6 17L3 18L11 23L10 26L16 24"/>';
const drawings: Record<string, string> = {
  春: radial(5, 'M11.64 10C9 1 23 1 20.36 10') + '<circle cx="16" cy="16" r="3.4"/>',
  夏: '<circle cx="16" cy="16" r="7"/>' + radial(8, 'M16 2V5'),
  秋: `<g transform="rotate(41 16 16) translate(16 16) scale(0.95 1) translate(-16 -16)">
    ${halfLeaf}<g transform="translate(32 0) scale(-1 1)">${halfLeaf}</g><path d="M16 30V23"/></g>`,
  冬: radial(6, 'M16 12V2M13 5L16 8L19 5') + '<circle cx="16" cy="16" r="4"/>',
};

export function seasonFilterTab(label: string, selected: boolean) {
  const palette = themePalette();
  const color = selected ? palette.tabSelectedColor : palette.tabColor;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none"
    stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${drawings[label]}</svg>`;
  return { label, selected, leadingSrc: iconSource(svg, 18) };
}
