import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, shallowRef, watch } from 'vue';
import spacing from '../../../styles/spacing.json';
import { goodsCardWidth } from './goods-grid.ts';

type WaterfallProps<T> = {
  items: T[];
  columns: number;
  viewportWidth: number;
  viewportHeight: number;
  scrollOffset: number;
  active: boolean;
};

type WaterfallLayout = {
  height: number;
  bottoms: number[];
  key: unknown;
  viewportWidth: number;
  cells: { id: string; left: string; top: string; y: number; bottom: number }[];
};

// 远端分类重新挂载时，滚动容器会先按内容高度限制 scrollTop。原列表仍在时首帧就恢复实测位置和按钮留白。
// 刷新、排序、编辑和翻页都替换数组，旧布局随原数组一起释放。
const layouts = new WeakMap<object, WaterfallLayout>();

// 设备和衣物共用定位与可见窗口。影响卡高的额外数据（如设备状态字典）变化时重新测量。
export function useGoodsWaterfall<T extends { id: string }>(props: WaterfallProps<T>, measureKey: () => unknown = () => null) {
  const instance = getCurrentInstance();
  const cellWidth = computed(() => goodsCardWidth(props.columns));
  function fits(placed: WaterfallLayout) {
    return placed.bottoms.length === props.columns && placed.viewportWidth === props.viewportWidth && placed.key === measureKey();
  }
  const saved = layouts.get(props.items);
  const layout = shallowRef<WaterfallLayout | null>(saved && fits(saved) ? saved : null);
  let placedItems = props.items;
  let revision = 0;
  const measuringAll = shallowRef(false);
  const naturalLayout = shallowRef(false);

  // 每列高度不同，按单元格实测上下沿筛选。尚未定位的新增卡片需要先测高，但不下载图片。
  const rendered = computed(() => {
    const placed = layout.value;
    // 翻页器首次测量晚于单元格时先按屏高计算，避免图片一直停在占位状态。
    const height = props.viewportHeight || uni.getWindowInfo().windowHeight;
    const offset = Math.min(placed?.height ?? 0, Math.max(0, props.scrollOffset || 0));
    // 滚动偏移还包括顶部统计。上方多保留一屏，下方补偿半屏的分段更新。
    const start = offset - height * 2;
    const end = offset + height * 2.5;
    const rows: { item: T; index: number; ready: boolean }[] = [];
    // #ifdef WEB
    const focused = document.activeElement?.closest('.goods-cell')?.getAttribute('data-goods-id');
    // #endif
    for (let index = 0; index < props.items.length; index++) {
      const cell = placed?.cells[index];
      const inRange = !!cell && (!height || (cell.bottom >= start && cell.y <= end));
      if (cell && !inRange && !measuringAll.value) {
        // #ifdef WEB
        if (cell.id !== focused) continue;
        // #endif
        // #ifndef WEB
        continue;
        // #endif
      }
      rows.push({ item: props.items[index], index, ready: inRange || naturalLayout.value });
    }
    return rows;
  });

  // 节点保持接口顺序。未测量的卡片先自然换行，追加分页时接在已有布局下方。
  function cellStyle(index: number) {
    const cell = layout.value?.cells[index];
    const width = cellWidth.value;
    if (cell) return { width, position: 'absolute', left: cell.left, top: cell.top };
    // 只给尚未定位的卡片加间距，避免 App 把容器 gap 转成绝对定位卡片的外边距。
    const pendingIndex = index - (layout.value?.cells.length ?? 0);
    return {
      width,
      marginLeft: (pendingIndex % props.columns ? spacing.section : 0) + 'px',
      marginTop: (layout.value || pendingIndex >= props.columns ? spacing.section : 0) + 'px',
    };
  }

  async function measure() {
    const current = ++revision;
    const { items, columns, viewportWidth } = props;
    const key = measureKey();
    // 分页合并仅复用未修改的记录。任一旧行被替换、字典或宽度变化时重新测量全部。
    const previous = layout.value;
    const prefix = previous && fits(previous) && previous.cells.length < items.length
      && placedItems.every((row, index) => row === items[index]) ? previous : null;
    const start = prefix?.cells.length || 0;
    measuringAll.value = !prefix;
    if (layout.value?.cells.some((cell, index) => cell.id !== items[index]?.id)) layout.value = null;
    await nextTick();
    if (current !== revision || !items.length || !instance?.proxy) return;
    uni.createSelectorQuery().in(instance.proxy).selectAll(prefix ? '.goods-pending' : '.goods-cell').boundingClientRect(rects => {
      if (current !== revision) return;
      if (!Array.isArray(rects) || rects.length !== items.length - start || rects.some(rect => !rect.width || !rect.height)) {
        layout.value = null;
        measuringAll.value = false;
        naturalLayout.value = true;
        return;
      }
      // 按卡片实高依次填入最短列，包含标题、明细和价格换行。图片加载不改变预留高度。
      const bottoms = prefix ? prefix.bottoms.slice() : Array<number>(columns).fill(0);
      const cells = rects.map((rect, index) => {
        const column = bottoms.indexOf(Math.min(...bottoms));
        const top = bottoms[column] ? bottoms[column] + spacing.section : 0;
        bottoms[column] = top + rect.height;
        return { id: items[start + index].id, left: column * (rect.width + spacing.section) + 'px', top: top + 'px', y: top, bottom: top + rect.height };
      });
      // CategoryPager 已包含安全区和页面边距，只补足右下角按钮所缺的空间。
      const buttonSize = viewportWidth <= spacing.floatingActionCompactMaxWidth ? spacing.floatingActionCompactSize : spacing.floatingActionSize;
      const height = Math.max(...bottoms, bottoms[columns - 1] + buttonSize + spacing.detail);
      naturalLayout.value = false;
      measuringAll.value = false;
      placedItems = items;
      layout.value = { cells: prefix ? prefix.cells.concat(cells) : cells, height, bottoms, key, viewportWidth };
      layouts.set(items, layout.value);
    }).exec();
  }

  onMounted(() => { if (!layout.value) return measure(); });
  watch([() => props.items, () => props.columns, () => props.viewportWidth, measureKey], measure, { flush: 'post' });
  // 平移不改变卡片尺寸。只有相邻页在屏外没量到有效尺寸时才需要补测。
  watch(() => props.active, active => {
    if (active && !layout.value) void measure();
  }, { flush: 'post' });
  onUnmounted(() => { revision++; });
  return { layout, rendered, cellStyle };
}
