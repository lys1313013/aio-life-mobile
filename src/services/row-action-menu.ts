import { getCurrentInstance, onBeforeUnmount } from 'vue';

export type RowMenuAnchor = { left: number; top: number; width: number; height: number; restoreFocus?: () => void };
export type RowMenuTarget<T> = { row: T; anchor: RowMenuAnchor };

// 在按钮所属组件内测量。分页容器可将结果交给页面的 fixed 插槽，避免裁切浮层。
export function useRowMenuAnchor() {
  const instance = getCurrentInstance();
  let request = 0;
  function cancel() { request++; }
  onBeforeUnmount(cancel);
  function measure(selector: string, ready: (anchor: RowMenuAnchor) => void, keyboard = false) {
    const id = ++request;
    uni.createSelectorQuery().in(instance?.proxy).select(selector).boundingClientRect(rect => {
      if (request !== id || !rect || Array.isArray(rect)) return;
      const { left, top, width, height } = rect;
      const anchor: RowMenuAnchor = { left, top, width, height };
      // #ifdef WEB
      if (keyboard) anchor.restoreFocus = () => instance?.proxy?.$el?.querySelector?.(selector)?.focus({ preventScroll: true });
      // #endif
      ready(anchor);
    }).exec();
  }
  return { measure, cancel };
}
