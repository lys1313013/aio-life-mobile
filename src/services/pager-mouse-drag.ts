/** H5 鼠标适配：单个选择器用于横向滚动区，另传标签选择器时内容翻页由 swiper 处理。 */
export function bindPagerMouseDrag(root: HTMLElement, pagerSelector: string, tabsSelector = pagerSelector) {
  let startX = 0, startY = 0, startScroll = 0;
  let tracking = false, moved = false;
  let suppressClick = false;
  let scroll: HTMLElement | null = null;
  function down(event: MouseEvent) {
    const target = event.target as HTMLElement;
    const region = target.closest(pagerSelector + ', ' + tabsSelector);
    if (!region || target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.button !== 0) return;
    tracking = true;
    moved = false;
    suppressClick = false;
    startX = event.clientX;
    startY = event.clientY;
    // H5 scroll-view 的实际滚动节点；触屏仍走组件原生滚动。
    scroll = region.matches(tabsSelector) ? region.querySelector('.uni-scroll-view-scrollbar-hidden') : null;
    startScroll = scroll?.scrollLeft || 0;
    // 避免文字选中和图片原生拖放抢占 swiper 的 mousemove / mouseup。
    event.preventDefault();
  }
  function move(event: MouseEvent) {
    if (!tracking) return;
    const dx = event.clientX - startX, dy = event.clientY - startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 6) moved = true;
    if (scroll && moved && Math.abs(dx) > Math.abs(dy)) {
      scroll.scrollLeft = startScroll - dx;
      event.preventDefault();
    }
  }
  function up() {
    if (!tracking) return;
    tracking = false;
    suppressClick = moved;
    scroll = null;
  }
  function click(event: MouseEvent) {
    // detail=0 是键盘/辅助技术激活；正常点击在下一次 mousedown 时重新放行。
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function blur() {
    if (!tracking) return;
    // 让 swiper 收到释放，避免窗口失焦后仍跟随鼠标。
    document.dispatchEvent(new MouseEvent('mouseup', { clientX: startX, clientY: startY }));
    up();
  }
  root.addEventListener('mousedown', down, true);
  root.addEventListener('click', click, true);
  document.addEventListener('mousemove', move, true);
  document.addEventListener('mouseup', up, true);
  window.addEventListener('blur', blur);
  return () => {
    blur();
    root.removeEventListener('mousedown', down, true);
    root.removeEventListener('click', click, true);
    document.removeEventListener('mousemove', move, true);
    document.removeEventListener('mouseup', up, true);
    window.removeEventListener('blur', blur);
  };
}

/** 触控板连续发出多次横向 wheel，同一段滚动只翻一页。 */
export function bindHorizontalWheel(root: HTMLElement, step: (direction: number) => void, enabled: () => boolean,
  canStart?: (direction: number) => boolean) {
  let distance = 0, lastEvent = -Infinity, turned = false, paging = false;
  function wheel(event: WheelEvent) {
    if (!enabled() || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    const now = performance.now();
    if (now - lastEvent > 160) {
      distance = 0;
      turned = false;
      // 月内滚动即使到达边缘，惯性事件仍归原生滚动区，重新起手才翻月。
      paging = !canStart || canStart(Math.sign(event.deltaX));
    }
    lastEvent = now;
    if (!paging) return;
    event.preventDefault();
    if (turned) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientWidth : 1;
    distance += event.deltaX * unit;
    if (Math.abs(distance) < 40) return;
    turned = true;
    step(Math.sign(distance));
  }
  root.addEventListener('wheel', wheel, { passive: false });
  return () => root.removeEventListener('wheel', wheel);
}
