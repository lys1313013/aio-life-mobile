import { rgb } from '../../../services/color-contrast.ts';
import themes from '../../../theme.json';

function hexColor(color: string | null) {
  const value = typeof color === 'string' ? color.trim() : '';
  return /^#[\da-f]{6}$/i.test(value) ? value : '';
}

// 图标主色随订阅返回，黑白标识用主题中性色。记录自己的黑色配色照常保留。
export function memberCardStyle(iconColor: string | null, recordColor: string | null, dark: boolean) {
  const brand = hexColor(iconColor);
  const neutral = brand === '#000000';
  const value = neutral ? (dark ? themes.dark : themes.light).secondaryTextColor : brand || hexColor(recordColor);
  if (!value) return {};
  const tint = rgb(value).join(', ');
  const alpha = neutral ? 0.18 : dark ? 0.25 : 0.20;
  // #ifdef APP
  return { backgroundImage: `linear-gradient(to bottom right, rgba(${tint}, ${alpha}), transparent 60%)` };
  // #endif
  // #ifndef APP
  return { backgroundImage: `radial-gradient(ellipse 64% 125% at 5% 8%, rgba(${tint}, ${alpha}), transparent 90%)` };
  // #endif
}
