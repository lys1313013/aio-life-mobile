import type { ComponentPublicInstance } from 'vue';
import type { ModalAnchor } from '../../../services/modal-motion.ts';

export type BadgeOrigin = ModalAnchor & {
  artId: string;
  locate: () => Promise<ModalAnchor | null>;
};
export type BadgeSelection = { code: string; origin?: BadgeOrigin | null };

// aspectFit 的正方形图案居中显示在宽、高可能不同的格子中。
export function badgeSquare(rect: ModalAnchor) {
  const side = Math.min(rect.width, rect.height);
  return { x: rect.left + (rect.width - side) / 2, y: rect.top + (rect.height - side) / 2, side };
}

// 保留原图所属组件的查询范围。转屏、滚动或列表重排后须重新定位同一格。
export function measureBadge(scope: ComponentPublicInstance | null | undefined, selector: string) {
  return new Promise<ModalAnchor | null>(resolve => {
    if (!scope) return resolve(null);
    uni.createSelectorQuery().in(scope).select(selector).boundingClientRect(rect => {
      if (!rect || Array.isArray(rect) || !rect.width || !rect.height) return resolve(null);
      resolve({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    }).exec();
  });
}

export function reducedBadgeMotion() {
  // #ifdef WEB
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // #endif
  // #ifndef WEB
  return false;
  // #endif
}
