import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { setup } from './support/uvue-setup.mjs';
import spacing from '../src/styles/spacing.json' with { type: 'json' };

const bundle = await build({
  stdin: {
    contents: "export * from './graph-preview.ts'; export * from './preview-drawing.ts';",
    resolveDir: fileURLToPath(new URL('../src/pages/relationship/services/', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const { graphStyles, graphFooter, previewStyle, indexNetwork, neighbourhood, placeNetwork, homeCamera, zoomAt, projectGraph, personAt, drawGraph }
  = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

function people(size) {
  return Array.from({ length: size }, (_, i) => ({
    id: String(9223372036854750000n + BigInt(i)), name: i === 1 ? '模拟名字很长的人物' : '人物' + i,
  }));
}
const edge = (a, b) => ({ source: a.id, target: b.id, relationType: '朋友', direction: '双向' });
const nodes = people(100);
const edges = nodes.slice(1).map((node, i) => edge(nodes[i % 8 ? Math.floor(i / 5) : 0], node));
const frame = { width: 390, height: 658 };

test('微信图谱初次测量后可单独 tap，触摸后合成的 tap 不会重复打开资料', async () => {
  const id = nodes[0].id, events = [];
  const props = { network: indexNetwork({ nodes: [nodes[0]], edges: [] }), design: previewStyle(''),
    active: true, selected: '', depth: 1 };
  const rect = { ...frame, left: 0, top: 91 };
  const query = {
    in() { return this; }, select() { return this; },
    boundingClientRect(callback) { return { exec: () => callback(rect) }; },
  };
  const stage = setup('pages/relationship/components/GraphStage', {
    spacing, homeCamera, neighbourhood, placeNetwork, projectGraph, personAt, modalOpen: { value: false },
    defineProps: () => props, defineEmits: () => (...args) => events.push(args),
    getCurrentInstance: () => ({ proxy: {} }), defineExpose() {}, useWindowResize() {},
    uni: { createSelectorQuery: () => query, createCanvasContextAsync: ({ success }) => success({ getContext: () => ({}) }) },
    configureCanvasSurface() {}, drawGraph() {},
  }, '({ measure, click, touchStart, touchMove, touchEnd })');
  await stage.measure();
  const point = { x: frame.width / 2, y: frame.height / 2 };
  const tap = { detail: { x: point.x, y: point.y + rect.top } };
  stage.click({}, id);
  props.selected = id;
  stage.click(tap);
  assert.deepEqual(events, [['pick', id], ['open', id]]);
  props.selected = '';
  stage.touchStart({ touches: [point] });
  stage.touchEnd({ touches: [] });
  props.selected = id;
  stage.click(tap, id);
  assert.deepEqual(events.slice(2), [['pick', id]]);
  stage.touchStart({ touches: [point] });
  stage.touchMove({ touches: [{ ...point, x: point.x + spacing.controlMin }] });
  stage.touchEnd({ touches: [] });
  stage.click(tap, id);
  assert.equal(events.length, 3);
});

test('微信搜索时隐藏画布，选择结果后恢复画布并定位同一个人物', async () => {
  const located = [];
  const preview = setup('pages/relationship/components/GraphPreview', {
    spacing, graphFooter, indexNetwork,
    defineProps: () => ({ graph: { nodes: [nodes[0]], edges: [] }, design: previewStyle(''), active: true }),
    defineEmits: () => () => {}, getCurrentInstance: () => ({}), useWindowResize() {},
    uni: { getWindowInfo: () => ({ windowWidth: frame.width, windowHeight: frame.height }) },
    navigationLayout: () => ({ rightInset: 0 }), readNavigationCapsule() {},
  }, '({ stage, stageActive, search, choose, selected })');
  preview.stage.value = { locate: id => located.push(id) };
  assert.equal(preview.stageActive.value, true);
  await preview.search();
  assert.equal(preview.stageActive.value, false);
  preview.choose(nodes[0].id);
  assert.equal(preview.stageActive.value, true);
  assert.equal(preview.selected.value.id, nodes[0].id);
  assert.deepEqual(located, [nodes[0].id]);
});

test('款式缺省或无效时默认星光，关系保留平行边，联系人双向去重并按最短路径分层', () => {
  assert.deepEqual(graphStyles.map(s => s.key), ['narcos', 'paper', 'obsidian', 'kinnetly']);
  for (const style of graphStyles) assert.equal(previewStyle(style.key), style);
  for (const unknown of ['', 'invalid', '__proto__']) assert.equal(previewStyle(unknown), graphStyles[0]);
  const [a, b, c, d, e] = nodes;
  const net = indexNetwork({ nodes: [d,b,c,a,e], edges: [
    { ...edge(b, a), direction: '单向' }, edge(a, b), edge(b, c), edge(c, d), edge(a, a), edge(a, nodes[8]),
  ] });
  assert.equal(net.lines.length, 5);
  assert.equal(net.pairs.length, 3);
  assert.equal(net.neighbours[net.indices.get(a.id)].size, 1);
  assert.deepEqual(neighbourhood(net, a.id, 1).distances, [0,1,Infinity,Infinity,Infinity]);
  assert.deepEqual(neighbourhood(net, a.id, 2).distances, [0,1,2,Infinity,Infinity]);
  assert.deepEqual(neighbourhood(net, a.id, 3).distances, [0,1,2,3,Infinity]);
  assert.equal(neighbourhood(net, '不存在', 1).origin, undefined);
});

for (const style of graphStyles) {
  test(style.name + ' · 空图、单人、百人全图在小屏保留点位，点击聚焦不重排', () => {
    assert.deepEqual(placeNetwork(indexNetwork({ nodes: [], edges: [] }), style.key, frame), []);
    const [solo] = placeNetwork(indexNetwork({ nodes: nodes.slice(0,1), edges: [] }), style.key, frame);
    assert.equal(solo.x, frame.width / 2);
    assert.equal(solo.y, frame.height / 2);
    const original = JSON.stringify({ nodes, edges });
    const net = indexNetwork({ nodes, edges });
    const reverse = indexNetwork({ nodes: [...nodes].reverse(), edges: [...edges].reverse() });
    const positions = placeNetwork(net, style.key, frame);
    assert.deepEqual(placeNetwork(reverse, style.key, frame), positions);
    assert.equal(JSON.stringify({ nodes, edges }), original);
    for (const viewport of [{ width: 320, height: 382 }, { width: 568, height: 212 }]) {
      const placed = placeNetwork(net, style.key, viewport);
      const scene = id => projectGraph(net, placed, viewport, style, neighbourhood(net, id, 1), homeCamera(), new Map());
      const full = scene('');
      const focused = scene(nodes[0].id);
      const footer = graphFooter(style.key);
      const hitRadius = spacing.controlMin / 2;
      const clearOfControls = (x, y, halfWidth, halfHeight) =>
        y + halfHeight <= viewport.height - footer.height ||
        (x - halfWidth >= footer.inset + footer.infoWidth && x + halfWidth <= viewport.width - footer.inset - footer.actionsWidth);
      assert.equal(full.nodes.length, 100);
      for (const [i, node] of full.nodes.entries()) {
        assert.ok(node.x >= hitRadius && node.x <= viewport.width - hitRadius &&
          node.y >= hitRadius && node.y <= viewport.height - hitRadius);
        assert.ok(clearOfControls(node.x, node.y, hitRadius, hitRadius));
        assert.equal(personAt(full, node), node.id);
        assert.equal(personAt(focused, node), node.id);
        assert.equal(focused.nodes[i].x, node.x);
        assert.equal(focused.nodes[i].y, node.y);
      }
      assert.ok(focused.nodes.some(p => p.distance === Infinity));
      assert.ok(focused.labels.every(l => focused.nodes[l.index].distance <= 1));
      for (const box of [...full.labels, ...focused.labels]) {
        assert.ok(clearOfControls(box.x, box.y, box.w / 2, box.h / 2));
      }
      for (const [i, box] of full.labels.entries()) {
        assert.equal(personAt(full, box), full.nodes[box.index].id);
        for (const other of full.labels.slice(0, i)) {
          assert.ok(Math.abs(box.x - other.x) * 2 >= box.w + other.w || Math.abs(box.y - other.y) * 2 >= box.h + other.h);
        }
      }
    }
  });
}

test('缩放保留手势中心，拖动只影响指定点，点击空白不选人', () => {
  const center = { x: 175, y: 297 };
  const camera = zoomAt(homeCamera(), 2, center);
  assert.equal(zoomAt(camera, 100, center).scale, 5);
  assert.equal(zoomAt(camera, 0.01, center).scale, 0.55);
  const net = indexNetwork({ nodes: nodes.slice(0, 2), edges: edges.slice(0, 1) });
  const pos = placeNetwork(net, 'paper', frame);
  const scene = projectGraph(net, pos, frame, previewStyle('paper'), neighbourhood(net, '', 1),
    camera, new Map([[nodes[0].id, center]]));
  assert.equal(scene.nodes[0].x, center.x);
  assert.equal(scene.nodes[0].y, center.y);
  assert.equal(scene.nodes[1].x, pos[1].x * 2 + camera.x);
  assert.equal(personAt(scene, { x: 0, y: 0 }), '');
});

test('选中后仅单向关系绘制箭头，画布缺少渐变和文字描边时仍画出节点与姓名', () => {
  const pair = nodes.slice(0, 2);
  const arrows = [], names = [];
  const ctx = { fillRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {},
    closePath() { arrows.push(true); }, fillText(text) { names.push(text); } };
  const draw = (type, id) => {
    const net = indexNetwork({ nodes: pair, edges: [{ ...edge(...pair), relationType: type }] });
    drawGraph(ctx, projectGraph(net, placeNetwork(net, 'narcos', frame), frame, previewStyle('narcos'),
      neighbourhood(net, id, 1), homeCamera(), new Map()));
  };
  draw('母亲', '');
  draw('朋友', pair[0].id);
  assert.equal(arrows.length, 0);
  draw('母亲', pair[1].id);
  assert.equal(arrows.length, 1);
  assert.ok(names.includes(pair[0].name));
});

test('选中时连线从两端圆周起止，保留单向箭头、关系标签和可见邻居', () => {
  const pair = nodes.slice(0, 3);
  const net = indexNetwork({ nodes: pair, edges: [{ ...edge(...pair), relationType: '母亲' }] });
  for (const style of graphStyles) {
    const layout = placeNetwork(net, style.key, frame);
    const scene = projectGraph(net, layout, frame, style, neighbourhood(net, pair[0].id, 1), homeCamera(), new Map());
    const [from, to, other] = scene.nodes;
    assert.equal(to.distance, 1);
    assert.equal(other.distance, Infinity);
    assert.ok(scene.labels.some(label => label.secondary && label.text === '母亲'));
    const lines = [];
    const ctx = { fillRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, closePath() {}, fillText() {},
      moveTo(x,y) { lines.push([{x,y}]); }, lineTo(x,y) { lines.at(-1).push({x,y}); } };
    drawGraph(ctx, scene);
    const [start,end] = lines[0];
    assert.ok(Math.abs(Math.hypot(start.x - from.x, start.y - from.y) - from.radius) < 1e-6);
    assert.ok(Math.abs(Math.hypot(end.x - to.x, end.y - to.y) - to.radius) < 1e-6);
    assert.deepEqual(lines[1][0], end);
  }
});
