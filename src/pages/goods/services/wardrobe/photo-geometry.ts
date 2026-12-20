import type { ModalAnchor } from '../../../../services/modal-motion.ts';

export type Viewport = Pick<ModalAnchor, 'width' | 'height'>;
export type Point = { x: number; y: number };
export type Pose = Point & { scale: number };
export type PhotoTransfer = { fileId: string; origin: ModalAnchor; ratio: number; snapshot: boolean };
export const centered: Pose = { x: 0, y: 0, scale: 1 };

// aspectFit 留白不属于照片。缩略图、预览和返回位置都按同一宽高比计算。
export function fitPhoto(box: ModalAnchor, ratio: number) {
  const width = Math.min(box.width, box.height * ratio);
  const height = width / ratio;
  return { width, height, left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2 };
}

export function thumbnailPose(box: ModalAnchor | null, photo: ModalAnchor, viewport: Viewport): Pose | null {
  if (!box || box.left + box.width <= 0 || box.left >= viewport.width
    || box.top + box.height <= 0 || box.top >= viewport.height) return null;
  return {
    x: box.left + box.width / 2 - (photo.left + photo.width / 2),
    y: box.top + box.height / 2 - (photo.top + photo.height / 2),
    scale: Math.min(box.width / photo.width, box.height / photo.height),
  };
}

// 缩放时保持指尖下的像素不动。只有超过视口的方向允许平移。
export function zoomPhoto(photo: ModalAnchor, viewport: Viewport, pose: Pose, scale: number, from: Point, to: Point): Pose {
  scale = Math.max(1, Math.min(4, scale));
  const factor = scale / pose.scale;
  const axis = (center: number, length: number, screen: number, offset: number, start: number, end: number) => {
    const next = end - center - (start - center - offset) * factor;
    const half = length * scale / 2;
    // 胶囊和安全区会让初始中心偏离屏幕中心。变大时先消除边缘空白。
    if (half * 2 <= screen) return Math.max(half - center, Math.min(screen - half - center, 0));
    return Math.max(screen - half - center, Math.min(half - center, next));
  };
  return {
    scale,
    x: axis(photo.left + photo.width / 2, photo.width, viewport.width, pose.x, from.x, to.x),
    y: axis(photo.top + photo.height / 2, photo.height, viewport.height, pose.y, from.y, to.y),
  };
}
