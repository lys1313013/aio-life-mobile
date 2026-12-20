import { onUnmounted, ref } from 'vue';
import type { ModalAnchor } from '../../../../services/modal-motion.ts';
import { centered, zoomPhoto, type Point, type Pose, type Viewport } from './photo-geometry.ts';

const touchSlop = 10;

function contact(event: any) {
  const first = event.touches?.[0] ?? event;
  const last = event.touches?.[1] ?? first;
  return {
    x: (first.clientX + last.clientX) / 2, y: (first.clientY + last.clientY) / 2,
    distance: Math.hypot(last.clientX - first.clientX, last.clientY - first.clientY),
  };
}

export function usePhotoGestures(
  photo: () => ModalAnchor, viewport: () => Viewport, active: () => boolean, close: () => void,
) {
  const pose = ref<Pose>(centered);
  const pull = ref(0);
  const tracking = ref(false);
  let start: ReturnType<typeof contact> | null = null;
  let initial = centered;
  let panning = false;
  let moved = false;
  let tap: ReturnType<typeof setTimeout> | undefined;
  function cancelTap() {
    if (tap) clearTimeout(tap);
    tap = undefined;
  }
  function reset() {
    cancelTap();
    start = null;
    tracking.value = false;
    pose.value = centered;
    pull.value = 0;
  }
  function toggleZoom(point?: Point) {
    cancelTap();
    if (!active()) return;
    const box = photo();
    const focus = point ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    pose.value = pose.value.scale > 1 ? centered : zoomPhoto(box, viewport(), centered, 2.5, focus, focus);
  }
  function outsidePhoto(x: number, y: number) {
    const box = photo(), { scale, x: dx, y: dy } = pose.value;
    return Math.abs(x - box.left - box.width / 2 - dx) > box.width * scale / 2
      || Math.abs(y - box.top - box.height / 2 - dy) > box.height * scale / 2;
  }
  function click(event: any) {
    if (moved || !active()) return;
    const x = event.clientX ?? event.detail?.x, y = event.clientY ?? event.detail?.y;
    if (outsidePhoto(x, y)) return close();
    // 背景立即关闭。图片本身留出双击放大的时间。
    if (tap) return toggleZoom(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined);
    tap = setTimeout(close, 240);
  }
  function begin(event: any) {
    if (!active()) return;
    start = contact(event);
    if (start.distance && pull.value) {
      pull.value = 0;
      pose.value = centered;
    }
    initial = pose.value;
    panning = initial.scale > 1 || start.distance > 0;
    moved = start.distance > 0;
    if (moved) cancelTap();
  }
  function move(event: any) {
    if (!start || !active()) return;
    const next = contact(event);
    const dx = next.x - start.x, dy = next.y - start.y;
    if (!moved && Math.hypot(dx, dy) < (event.touches ? touchSlop : 5)) return;
    cancelTap();
    moved = true;
    tracking.value = true;
    if (panning) {
      const factor = start.distance && next.distance ? next.distance / start.distance : 1;
      pose.value = zoomPhoto(photo(), viewport(), initial, initial.scale * factor, start, next);
    } else {
      const distance = Math.max(0, dy);
      pull.value = Math.min(1, distance / (viewport().height * .36));
      pose.value = { x: dx * .45, y: distance, scale: 1 - pull.value * .28 };
    }
  }
  function end(event: any, cancelled = false) {
    if (!start) return;
    if (!cancelled && event.touches?.length) {
      // 双指变单指时沿用平移手势，不能把最后一指抬起当作下拉关闭。
      start = contact(event);
      initial = pose.value;
      return;
    }
    const down = start;
    start = null;
    tracking.value = false;
    // 轻微移动后小程序可能不派发 tap。空白处直接在抬手时关闭，照片内仍由 click 区分单双击。
    if (!cancelled && !moved && event.touches && active()) {
      const up = event.changedTouches?.[0];
      const x = up?.clientX ?? down.x, y = up?.clientY ?? down.y;
      if (Math.hypot(x - down.x, y - down.y) < touchSlop && outsidePhoto(x, y)) return close();
    }
    if (panning || !moved) return;
    if (!cancelled && pose.value.y >= Math.min(104, viewport().height * .14)) close();
    else reset();
  }
  onUnmounted(cancelTap);
  return { pose, pull, tracking, reset, toggleZoom, click, begin, move, end, cancelTap };
}
