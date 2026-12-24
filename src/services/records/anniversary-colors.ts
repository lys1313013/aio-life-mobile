import { luminance, rgb } from '../color-contrast.ts';

// 保存的配色名称与 Web 相同；移动卡片使用适合白字的同色系渐变。
const palettes: Record<string, string[]> = {
  'from-pink-400 to-rose-500': ['#ae3478', '#b52048'],
  'from-cyan-400 to-blue-500': ['#08708a', '#2155a9'],
  'from-orange-400 to-red-500': ['#a04f12', '#ac3237'],
  'from-purple-400 to-indigo-500': ['#8643ad', '#4e46a6'],
  'from-emerald-400 to-teal-500': ['#177052', '#086b69'],
  'from-gray-700 to-gray-900': ['#374151', '#111827'],
};
export const anniversaryColors = Object.keys(palettes);
export function anniversaryCardStyle(color: string) {
  const [start, end] = palettes[color] || palettes[anniversaryColors[0]];
  return { backgroundColor: end, backgroundImage: `linear-gradient(135deg, ${start}, ${end})` };
}

export function anniversaryCardIconColor(iconColor: string, cardColor: string) {
  const [start, end] = palettes[cardColor] || palettes[anniversaryColors[0]];
  const background = Math.max(luminance(rgb(start)), luminance(rgb(end)));
  const channels = rgb(iconColor);
  const peak = Math.max(...channels);
  if (!peak) return '#ffffff';
  // 保留原色相，逐步混入白色，直到主线条与渐变较亮一端的对比度达到 3.6∶1。
  for (let percent = 10; percent < 100; percent += 5) {
    const white = percent / 100;
    const tint = channels.map(c => Math.round(255 * (white + (1 - white) * c / peak)));
    if ((luminance(tint) + 0.05) / (background + 0.05) >= 3.6) {
      return '#' + tint.map(c => c.toString(16).padStart(2, '0')).join('');
    }
  }
  return '#ffffff';
}
