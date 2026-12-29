import type { GraphEdge, GraphNode } from './relationship-layout.ts';
import spacing from '../../../styles/spacing.json';

export const graphStyles = [
  { key: 'narcos', name: '星光', reference: 'Narcos', background: '#0d1019', ink: '#edf2ff', muted: '#a3adc5', accent: '#ffd677', panel: '#1b2131', dark: true },
  { key: 'paper', name: '纸墨', reference: '红楼梦', background: '#f3efdf', ink: '#26231e', muted: '#746e60', accent: '#a33928', panel: '#fcf9ee', dark: false },
  { key: 'obsidian', name: '黑曜石', reference: 'Obsidian', background: '#1b1b1b', ink: '#e3e3e3', muted: '#a2a2a2', accent: '#baa4ff', panel: '#282828', dark: true },
  { key: 'kinnetly', name: '名片', reference: 'Kinnetly', background: '#faf8f2', ink: '#202a39', muted: '#626b7b', accent: '#a25b0b', panel: '#ffffff', dark: false },
] as const;
export type GraphStyle = typeof graphStyles[number];
export type ViewKey = GraphStyle['key'];
export type Network = { nodes: GraphNode[]; edges: GraphEdge[] };
export type Point = { x: number; y: number };
export type Frame = { width: number; height: number };
export type Camera = Point & { scale: number };
export const homeCamera = (): Camera => ({ x: 0, y: 0, scale: 1 });

export function previewStyle(key: string) {
  return graphStyles.find(style => style.key === key) ?? graphStyles[0];
}

// 全图和选中态共用两个角的占位，切换人物时不改变画布或重新排图。
export function graphFooter(key: ViewKey) {
  const cards = key === 'kinnetly';
  return {
    infoWidth: spacing.controlMin * 3,
    actionsWidth: spacing.controlMin * (cards ? 2 : 1),
    height: spacing.controlMin + (cards ? spacing.modal + spacing.inline * 2 : 0),
    inset: spacing.overlayInline,
  };
}

// 人数按另一端 ID 去重，关系条数保留平行边。单向关系也可以从两端查到。
export function indexNetwork(data: Network) {
  const nodes = data.nodes.slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const indices = new Map(nodes.map((node, i) => [node.id, i]));
  const neighbours = nodes.map(() => new Set<number>());
  const lines: { a: number; b: number; edge: GraphEdge }[] = [];
  const pairs: [number, number][] = [];
  for (const edge of data.edges) {
    const a = indices.get(edge.source), b = indices.get(edge.target);
    if (a === undefined || b === undefined) continue;
    lines.push({ a, b, edge });
    if (a === b || neighbours[a].has(b)) continue;
    neighbours[a].add(b);
    neighbours[b].add(a);
    pairs.push(a < b ? [a, b] : [b, a]);
  }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const order = nodes.map((_, i) => i).sort((a, b) => neighbours[b].size - neighbours[a].size || a - b);
  return { nodes, indices, lines, pairs, neighbours, order };
}
export type IndexedNetwork = ReturnType<typeof indexNetwork>;

export function neighbourhood(net: IndexedNetwork, selected: string, depth: number) {
  const origin = net.indices.get(selected);
  const distances = net.nodes.map(() => Infinity);
  if (origin !== undefined) {
    distances[origin] = 0;
    const queue = [origin];
    for (let i = 0; i < queue.length; i++) {
      const index = queue[i];
      if (distances[index] >= depth) continue;
      for (const next of net.neighbours[index]) {
        if (distances[next] !== Infinity) continue;
        distances[next] = distances[index] + 1;
        queue.push(next);
      }
    }
  }
  return { origin, distances, depth };
}
export type Neighbourhood = ReturnType<typeof neighbourhood>;

// 图形几何分别控制布局长宽、点的大小和簇之间的距离。姓名和点击区不随世界坐标缩小。
const shapes = {
  narcos:   { ratio: 1.35, distance: 0.68, spread: 0.80, small: 2.4, large: 13.5, phase: 0.2 },
  paper:    { ratio: 0.96, distance: 0.78, spread: 0.73, small: 2.1, large: 8.2, phase: 1.5 },
  obsidian: { ratio: 1.96, distance: 1.24, spread: 1.12, small: 2.2, large: 7.5, phase: 2.4 },
  kinnetly: { ratio: 1.48, distance: 0.91, spread: 0.86, small: 3.7, large: 10, phase: 0.9 },
};
export type PlacedNode = Point & { id: string; name: string; radius: number; degree: number };

// 在归一化坐标中求力导向布局。只在数据、样式或尺寸改变时执行，选中、缩放不会重新排图。
export function placeNetwork(net: IndexedNetwork, key: ViewKey, frame: Frame): PlacedNode[] {
  const { nodes, neighbours, order, pairs } = net;
  const size = nodes.length;
  if (!size) return [];
  const shape = shapes[key], maxDegree = Math.max(1, neighbours[order[0]].size);
  const pad = spacing.overlayInline + spacing.inline;
  const width = Math.max(1, frame.width - pad * 2);
  const height = Math.max(1, frame.height - pad * 2);
  const portrait = height >= width;
  const aspect = shape.ratio + Math.min(0.45, Math.max(0, size - 40) / 135);
  const preferred = Math.max(124, Math.sqrt(size) * (key === 'obsidian' ? 102 : 88));
  const across = Math.min(portrait ? width : height, preferred);
  // 竖屏按人数估算纵向空间，避免屏宽限制同时压缩上下两端。
  const base = portrait ? preferred : across;
  // 手机横屏中上下操作区可能占去近半高度，改用两侧留白容纳相邻的点。
  const span = Math.max(base * Math.max(1, aspect), portrait ? 0 : Math.sqrt(size) * 84);
  const along = Math.min(portrait ? height : width, span);
  const w = portrait ? across : along, h = portrait ? along : across;
  const positions = nodes.map((node, i) => {
    const degree = neighbours[i].size;
    const importance = degree / Math.max(5, maxDegree);
    const radius = shape.small + (shape.large - shape.small) * Math.pow(importance, key === 'narcos' ? 0.82 : 0.63);
    return { id: node.id, name: node.name, degree, radius, x: 0, y: 0 };
  });
  const unit = Math.sqrt(w * h / size), sx = w / unit, sy = h / unit;
  // 邻接表的返回顺序可能改变，以 ID 和度数初始化确定性螺旋。
  order.forEach((index, rank) => {
    const theta = 2.39996323 * rank + shape.phase;
    const r = Math.sqrt((rank + 0.2) / size) * 0.5;
    positions[index].x = sx * r * Math.cos(theta);
    positions[index].y = sy * r * Math.sin(theta);
  });
  const dx = new Array<number>(size), dy = new Array<number>(size);
  // 目标规模 30–100 人。大库限制成对计算量，始终保留全量节点。
  const iterations = Math.min(145, Math.floor(3600000 / (size * size)));
  for (let pass = 0; pass < iterations; pass++) {
    const cool = 1 - pass / iterations;
    for (let i = 0; i < size; i++) {
      const p = positions[i];
      const gravity = 0.045 + 0.028 * Math.sqrt(p.degree);
      dx[i] = -p.x * gravity * sy / sx;
      dy[i] = -p.y * gravity * sx / sy;
    }
    for (let i = 0; i < size; i++) {
      const a = positions[i];
      for (let j = i + 1; j < size; j++) {
        const b = positions[j];
        const x = a.x - b.x, y = a.y - b.y, d2 = x * x + y * y + 0.001;
        const force = shape.spread / (d2 * (1 + 0.15 * d2));
        dx[i] += x * force;
        dy[i] += y * force;
        dx[j] -= x * force;
        dy[j] -= y * force;
      }
    }
    for (const [i, j] of pairs) {
      const a = positions[i], b = positions[j];
      const x = a.x - b.x, y = a.y - b.y;
      const ideal = shape.distance + 0.1 * Math.sqrt(a.degree + b.degree);
      const force = (1 - ideal / Math.max(0.01, Math.sqrt(x * x + y * y))) * 0.62;
      dx[i] -= x * force;
      dy[i] -= y * force;
      dx[j] += x * force;
      dy[j] += y * force;
    }
    for (let i = 0; i < size; i++) {
      const step = Math.min(0.22, (0.31 * cool + 0.002) / Math.max(0.001, Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i])));
      positions[i].x += dx[i] * step;
      positions[i].y += dy[i] * step;
    }
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of positions) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scaleX = w / Math.max(0.1, maxX - minX), scaleY = h / Math.max(0.1, maxY - minY);
  for (const p of positions) {
    p.x = frame.width / 2 + (p.x - (minX + maxX) / 2) * Math.min(scaleX, scaleY * 2);
    p.y = frame.height / 2 + (p.y - (minY + maxY) / 2) * Math.min(scaleY, scaleX * 2);
  }
  // 把拥挤节点推向最近的空位，保留连通簇的形状，预留画面边缘的点击范围。
  const separation = Math.min(spacing.controlMin + (frame.width > 600 ? spacing.card : 0), unit * 0.89);
  // #ifndef MP-WEIXIN
  // 微信的底栏在绘图区外，只有覆盖画布的底栏需要额外避让。
  const footer = graphFooter(key);
  const left = footer.inset + footer.infoWidth + pad;
  const right = frame.width - footer.inset - footer.actionsWidth - pad;
  const above = frame.height - footer.height - pad;
  // #endif
  for (let pass = 0; pass < Math.min(64, iterations); pass++) {
    let moved = false;
    for (let i = 0; i < size; i++) {
      const a = positions[i];
      for (let j = i + 1; j < size; j++) {
        const b = positions[j];
        const target = Math.max(separation, a.radius + b.radius + spacing.inline);
        const x = b.x - a.x, y = b.y - a.y;
        if (Math.abs(x) >= target || Math.abs(y) >= target) continue;
        const d = Math.sqrt(x*x + y*y);
        if (d >= target - 0.05) continue;
        const move = (target - d) * 0.5;
        const mx = d ? x / d * move : move, my = d ? y / d * move : 0;
        a.x -= mx; a.y -= my;
        b.x += mx; b.y += my;
        moved = true;
      }
    }
    for (const p of positions) {
      p.x = Math.max(pad, Math.min(frame.width - pad, p.x));
      p.y = Math.max(pad, Math.min(frame.height - pad, p.y));
      // #ifndef MP-WEIXIN
      // 两角附近就近向上或向中间让位，保留底部中央的可用高度。
      if (p.y > above && (p.x < left || p.x > right)) {
        const x = p.x < left ? left : right;
        if (left <= right && Math.abs(p.x - x) < p.y - above) p.x = x;
        else p.y = Math.max(pad, above);
        moved = true;
      }
      // #endif
    }
    if (!moved) break;
  }
  return positions;
}

export function zoomAt(camera: Camera, factor: number, center: Point): Camera {
  const scale = Math.min(5, Math.max(0.55, camera.scale * factor));
  const ratio = scale / camera.scale;
  return { x: center.x - (center.x - camera.x) * ratio, y: center.y - (center.y - camera.y) * ratio, scale };
}

