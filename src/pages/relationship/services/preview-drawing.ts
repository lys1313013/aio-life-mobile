import spacing from '../../../styles/spacing.json';
import typography from '../../../styles/typography.json';
import { isBidirectional } from './relationship-layout.ts';
import { graphFooter } from './graph-preview.ts';
import type { Camera, Frame, GraphStyle, IndexedNetwork, Neighbourhood, PlacedNode, Point, ViewKey } from './graph-preview.ts';

type LabelRole = 'label-strong' | 'badge' | 'caption' | 'chart-label' | 'body-strong' | 'label';
type Box = Point & { w: number; h: number };
type Label = Box & { text: string; role: LabelRole; index: number; secondary: boolean };
type Dot = PlacedNode & { distance: number };
export type Scene = {
  frame: Frame;
  style: GraphStyle;
  network: IndexedNetwork;
  nodes: Dot[];
  labels: Label[];
  focus: Neighbourhood;
};

function boxOverlap(a: Box, b: Box) {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w + spacing.detail && Math.abs(a.y - b.y) * 2 < a.h + b.h + spacing.micro;
}

function labelPosition(node: Dot, index: number, role: LabelRole, above: boolean, occupied: Box[], frame: Frame): Label | null {
  const chars = Array.from(node.name || '未命名');
  const text = chars.length <= 6 ? chars.join('') : chars.slice(0, 5).join('') + '…';
  const font = typography.roles[role];
  const w = Math.ceil(Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : 0.74), 0) * font.size);
  const h = font.size + spacing.micro;
  const vertical = (node.radius + h / 2 + spacing.tight) * (above ? -1 : 1);
  const horizontal = node.radius + w / 2 + spacing.detail;
  // 优先放在节点上、下方。候选位置不够时让次要姓名在放大后再出现。
  for (const [x, y] of [[0, vertical], [0, -vertical], [horizontal, 0], [-horizontal, 0],
    [w / 3, vertical], [-w / 3, vertical], [w / 3, -vertical], [-w / 3, -vertical]]) {
    const candidate = { x: node.x + x, y: node.y + y, w, h };
    if (candidate.x - w/2 < spacing.detail || candidate.x + w/2 > frame.width - spacing.detail ||
      candidate.y - h/2 < 0 || candidate.y + h/2 > frame.height || occupied.some(b => boxOverlap(b, candidate))) continue;
    occupied.push(candidate);
    return { ...candidate, text, role, index, secondary: false };
  }
  return null;
}

function nameRole(key: ViewKey, primary: boolean, zoomed: boolean, large: boolean): LabelRole {
  if (primary) return large || zoomed ? 'body-strong' : 'label-strong';
  if (zoomed || large) return key === 'paper' ? 'caption' : 'label';
  if (key === 'paper') return 'chart-label';
  if (key === 'obsidian' || key === 'narcos') return 'badge';
  return 'caption';
}

export function projectGraph(network: IndexedNetwork, placed: PlacedNode[], frame: Frame, style: GraphStyle,
  focus: Neighbourhood, camera: Camera, pins: Map<string, Point>): Scene {
  const { origin, distances } = focus;
  const nodes = placed.map((node, i) => {
    const p = pins.get(node.id) || node;
    return { ...node, distance: distances[i], radius: node.radius * Math.sqrt(camera.scale) + (origin === i ? 1.5 : 0),
      x: p.x * camera.scale + camera.x, y: p.y * camera.scale + camera.y };
  });
  const occupied: Box[] = nodes.filter(p => origin === undefined || Number.isFinite(p.distance)).map(p => {
    const d = 2 * (p.radius + (p.distance === 0 ? spacing.detail : 0));
    return { x: p.x, y: p.y, w: d, h: d };
  });
  // #ifndef MP-WEIXIN
  const footer = graphFooter(style.key);
  const left = footer.inset + footer.infoWidth, right = footer.inset + footer.actionsWidth;
  const y = frame.height - footer.height / 2;
  occupied.push({ x: left / 2, y, w: left, h: footer.height },
    { x: frame.width - right / 2, y, w: right, h: footer.height });
  // #endif
  const labels: Label[] = [];
  const zoomed = camera.scale >= 1.34, large = frame.width >= 600;
  // 紧凑全图按可用面积递减标注。缩放、搜索和选中后移除限制，仍可访问所有人。
  const areaPerLabel = { narcos: 6100, paper: 3550, obsidian: 4050, kinnetly: 4400 }[style.key];
  const capacity = Math.max(10, Math.floor(frame.width * frame.height / areaPerLabel));
  const order = origin === undefined ? network.order : network.order.slice().sort((a,b) => distances[a] - distances[b]);
  for (const [rank, i] of order.entries()) {
    const p = nodes[i];
    if (origin !== undefined && !Number.isFinite(p.distance)) continue;
    if (p.x < 0 || p.y < 0 || p.x > frame.width || p.y > frame.height) continue;
    const primary = origin === i || (origin === undefined && rank === 0 && p.degree > 1);
    if (origin === undefined && !zoomed && labels.length >= capacity) break;
    const role = nameRole(style.key, primary, zoomed, large);
    const label = labelPosition(p, i, role, style.key === 'narcos', occupied, frame);
    if (label) labels.push(label);
  }
  if (origin !== undefined) {
    const from = nodes[origin];
    const done = new Set<number>();
    for (const { a, b, edge } of network.lines) {
      if (a !== origin && b !== origin) continue;
      const i = a === origin ? b : a;
      const to = nodes[i];
      if (to === from || done.has(i) || !edge.relationType || edge.relationType.length > 6) continue;
      done.add(i);
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < 85 || length > Math.max(frame.width, frame.height)) continue;
      const role = zoomed || large ? 'badge' : 'chart-label';
      const w = typography.roles[role].size * edge.relationType.length + spacing.detail;
      const h = typography.roles[role].lineHeight;
      for (const fraction of [0.58, 0.42, 0.7]) {
        const box = { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction, w, h };
        if (box.x < w / 2 || box.x > frame.width - w / 2 || box.y < h / 2 || box.y > frame.height - h / 2 ||
          occupied.some(other => boxOverlap(other, box))) continue;
        occupied.push(box);
        labels.push({ ...box, index: i, role, text: edge.relationType, secondary: true });
        break;
      }
    }
  }
  return { frame, style, network, nodes, labels, focus };
}

// 44px 目标相交时，优先匹配可见姓名和最近的点，避免受渲染顺序影响。
export function personAt(scene: Scene, point: Point) {
  let id = '', best = Infinity;
  for (const p of scene.nodes) {
    const dx = p.x - point.x, dy = p.y - point.y;
    const distance = dx * dx + dy * dy;
    if (distance > Math.pow(Math.max(spacing.controlMin/2, p.radius), 2)) continue;
    if (distance < best) { id = p.id; best = distance; }
  }
  if (best <= spacing.detail * spacing.detail) return id;
  const label = scene.labels.find(item => !item.secondary && Math.abs(point.x - item.x) <= item.w/2 + spacing.micro
    && Math.abs(point.y - item.y) <= item.h/2 + spacing.micro);
  return label ? scene.nodes[label.index].id : id;
}

const inks = {
  narcos:   { dot: '#eef4ff', line: '#b8ceff', selected: '#f8fbff', active: '#c0d4ff', link: '#e3eafa', opacity: 0.34 },
  paper:    { dot: '#2b2924', line: '#433e33', selected: '#aa3929', active: '#963927', link: '#914331', opacity: 0.48 },
  obsidian: { dot: '#a1a1a1', line: '#777777', selected: '#b197fc', active: '#b19cec', link: '#c8b3ff', opacity: 0.32 },
  kinnetly: { dot: '#eaa041', line: '#8a939d', selected: '#eb9015', active: '#435e89', link: '#485b7c', opacity: 0.57 },
};

function circle(ctx: any, node: Point, r: number) {
  ctx.beginPath();
  ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
}

function drawEdges(ctx: any, scene: Scene) {
  const { nodes, network, style, focus } = scene;
  const ink = inks[style.key];
  const picked = focus.origin !== undefined;
  for (const { a, b, edge } of network.lines) {
    const from = nodes[a], to = nodes[b];
    const active = picked && Math.max(from.distance, to.distance) <= focus.depth && Math.min(from.distance, to.distance) < focus.depth;
    ctx.globalAlpha = active ? 0.84 : picked ? 0.085 : ink.opacity;
    ctx.strokeStyle = active ? ink.active : ink.line;
    ctx.lineWidth = active ? 1.25 : style.key === 'paper' ? 0.72 : 0.85;
    if (a === b) {
      circle(ctx, { x: from.x, y: from.y - from.radius }, from.radius + spacing.micro);
      ctx.stroke();
      continue;
    }
    const len = Math.hypot(from.x - to.x, from.y - to.y);
    if (len <= from.radius + to.radius) continue;
    const ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
    const x = to.x - ux * to.radius, y = to.y - uy * to.radius;
    ctx.beginPath();
    ctx.moveTo(from.x + ux * from.radius, from.y + uy * from.radius);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (active && !isBidirectional(edge) && len > from.radius + to.radius + 14) {
      ctx.fillStyle = ink.active;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - ux * 7 + uy * 3, y - uy * 7 - ux * 3);
      ctx.lineTo(x - ux * 7 - uy * 3, y - uy * 7 + ux * 3);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function glow(ctx: any, p: Point, radius: number, tint: string) {
  // 部分原生 2D 上下文只支持纯色填充，保留光晕和节点。
  if (typeof ctx.createRadialGradient !== 'function') {
    const alpha = ctx.globalAlpha;
    ctx.fillStyle = tint;
    for (const step of [0.8, 0.55, 0.3]) {
      ctx.globalAlpha = alpha * (1 - step) * 0.45;
      circle(ctx, p, radius * step);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    return;
  }
  const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
  gradient.addColorStop(0, tint);
  gradient.addColorStop(1, 'rgba(85,126,225,0)');
  ctx.fillStyle = gradient;
  circle(ctx, p, radius);
  ctx.fill();
}

export function drawGraph(ctx: any, scene: Scene) {
  const { frame, style, focus, nodes, labels } = scene;
  const ink = inks[style.key];
  const picked = focus.origin !== undefined, stars = style.key === 'narcos';
  ctx.globalAlpha = 1;
  ctx.fillStyle = style.background;
  ctx.fillRect(0, 0, frame.width, frame.height);
  if (stars) glow(ctx, { x: frame.width / 2, y: frame.height / 2 }, Math.min(frame.width * 0.9, frame.height * 0.5), 'rgba(51,75,146,0.19)');
  drawEdges(ctx, scene);
  for (const p of nodes) {
    const selected = p.distance === 0, dim = picked && !Number.isFinite(p.distance);
    if (stars && !dim) {
      ctx.globalAlpha = p.degree > 2 ? 1 : 0.55;
      glow(ctx, p, p.radius * 4.4, 'rgba(103,150,255,0.38)');
      glow(ctx, p, p.radius * 2.4, 'rgba(179,206,255,0.56)');
    }
    ctx.globalAlpha = dim ? 0.16 : picked || p.degree > 2 ? 1 : 0.78;
    ctx.fillStyle = selected ? ink.selected : ink.dot;
    if (style.key === 'kinnetly' && !selected) {
      ctx.fillStyle = dim ? '#68758e' : p.distance === 2 ? '#6883b3' : p.distance === 3 ? '#8d78b1' : ink.dot;
    }
    circle(ctx, p, p.radius);
    ctx.fill();
    if (selected) {
      ctx.lineWidth = 1.55;
      ctx.strokeStyle = ink.selected;
      circle(ctx, p, p.radius + spacing.detail);
      ctx.stroke();
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = 1;
  for (const item of labels) {
    const { text, role, x, y, secondary } = item;
    const font = typography.roles[role];
    const p = nodes[item.index];
    const selected = p.distance === 0;
    ctx.font = font.weight + ' ' + font.size + 'px ' + typography.families.canvas;
    const color = secondary ? ink.link : selected ? style.accent : picked || p.degree > 2 ? style.ink : style.muted;
    // 文字描边和画布同色，只擦除穿过笔画的线，不给姓名套色块。
    ctx.strokeStyle = style.background;
    ctx.lineWidth = secondary ? 4 : 3;
    if (typeof ctx.strokeText === 'function') ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
}

