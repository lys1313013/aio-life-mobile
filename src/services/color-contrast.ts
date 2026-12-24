// 用线性 sRGB 的相对亮度比较前景与底色。分类和银行卡配色均为十六进制。
export function rgb(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

export function luminance(channels: number[]) {
  const [r, g, b] = channels.map(value => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastingText(background: string) {
  if (!/^#[\da-f]{6}$/i.test(background)) return '#ffffff';
  const level = luminance(rgb(background)) + 0.05;
  return level / 0.05 > 1.05 / level ? '#000000' : '#ffffff';
}

// 保持分类色相，只在文字与表面色太接近时加深或提亮。图表和图标仍可使用原色。
export function readableTextColor(color: string, surface: string) {
  const fallback = contrastingText(surface);
  if (!/^#[\da-f]{6}$/i.test(color)) return fallback;
  const background = luminance(rgb(surface)) + 0.05;
  const channels = rgb(color);
  const target = fallback === '#000000' ? 0 : 255;
  for (let percent = 0; percent < 100; percent += 5) {
    const tint = channels.map(c => Math.round(c + (target - c) * percent / 100));
    const ink = luminance(tint) + 0.05;
    if (Math.max(ink, background) / Math.min(ink, background) >= 4.5) {
      return percent === 0 ? color : '#' + tint.map(c => c.toString(16).padStart(2, '0')).join('');
    }
  }
  return fallback;
}
