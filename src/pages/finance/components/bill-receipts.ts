import { iconSource } from '../../../services/icon-source.ts';
import { themePalette } from '../../../services/theme.ts';

// 票据插图使用方形画布，Android 由 iconSource 等比转成 PNG。
export function billReceipts() {
  const palette = themePalette();
  return iconSource(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
    <g stroke="${palette.tabColor}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
      <g transform="rotate(-12 41 48)">
        <path d="M18 23Q18 18 23 18H59Q64 18 64 23V80H18Z" fill="${palette.skeletonColor}"/>
        <path d="M27 28h21m-21 9h26m-26 9h26m-26 9h26m-26 9h26" opacity=".42"/>
      </g>
      <g transform="rotate(9 58 49)">
        <path d="M33 17Q33 12 38 12H78Q83 12 83 17V86l-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5 4Z" fill="${palette.surfaceColor}"/>
        <path d="M43 24h14" stroke="${palette.tabSelectedColor}" stroke-width="3.5"/>
        <path d="M42 35h32M42 62h32" stroke-dasharray="2 3" opacity=".55"/>
        <path d="M42 43h13m12 0h7M42 49h8m13 0h11M42 55h16m10 0h6" opacity=".75"/>
        <path d="M43 69v6m3-6v6m6-6v6m4-6v6m4-6v6m3-6v6m7-6v6m3-6v6" stroke-width="1.2" stroke-linecap="butt"/>
        <path d="M49 69v6m18-6v6" stroke-width="2.8" stroke-linecap="butt"/>
      </g>
    </g>
  </svg>`, 96);
}
