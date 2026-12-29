import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../src/services/dashboard-format.ts', import.meta.url), 'utf8');
const typography = JSON.parse(await readFile(new URL('../src/styles/typography.json', import.meta.url), 'utf8'));
const labelLine = typography.roles['chart-label'].lineHeight;
const { timeSummary, summaryDonutLabels, summaryDonutRotation, webLink } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
test('时迹闭区间含末分钟，按父类聚合，保留字符串 ID 与最近记录顺序', () => {
  const result = timeSummary([{ id: '9223372036854775807', name: '学习', color: '#00f' }, { id: '2', parentId: '9223372036854775807', name: '阅读', icon: 'lucide:book-open' }], [{ id: 'a', categoryId: '2', startMinute: 0, endMinute: 59 }, { id: 'b', categoryId: '2', startMinute: 90, endMinute: 90 }]);
  assert.equal(result.total, '1h 1m');
  assert.deepEqual(result.groups.map(g => [g.id, g.minutes]), [['9223372036854775807', 61]]);
  assert.equal(result.recent[0].rangeLabel, '01:30~01:30');
  assert.equal(result.recent[0].durationLabel, '1m');
  assert.equal(result.recent[1].rangeLabel, '00:00~00:59');
  assert.equal(result.recent[0].name, '学习 / 阅读');
  assert.equal(result.recent[0].icon, 'lucide:book-open');
  assert.deepEqual(timeSummary([], []), { total: '0m', groups: [], recent: [] });
});
test('业务链接只接受 HTTPS 或站内路径，拒绝脚本与协议相对 URL', () => {
  assert.equal(webLink('/task/todo'), 'https://aiolife.top/#/task/todo');
  assert.equal(webLink('https://github.com/example'), 'https://github.com/example');
  for (const path of ['javascript:alert(1)', '//example.com', 'http://example.com', null]) assert.equal(webLink(path), '');
});

test('圆心时长仅在小时和分钟之间留空，明细时长仍紧凑显示', () => {
  for (const [minutes, total, duration] of [
    [1, '1m', '1m'], [60, '1h', '1h'], [525, '8h 45m', '8h45m'],
    [1439, '23h 59m', '23h59m'], [1440, '24h', '24h'],
  ]) {
    const result = timeSummary([], [{ id: 'record', categoryId: 'one', startMinute: 0, endMinute: minutes - 1 }]);
    assert.equal(result.total, total);
    assert.equal(result.recent[0].durationLabel, duration);
  }
});

test('环图按分类总时长降序排列，合并同类记录并保留一分钟的小分类', () => {
  const groups = ['阅读', '工作', '散步'].map((name, id) => ({ id: String(id), name }));
  const result = timeSummary(groups, [
    { id: 'a', categoryId: '0', startMinute: 0, endMinute: 29 },
    { id: 'b', categoryId: '1', startMinute: 30, endMinute: 99 },
    { id: 'c', categoryId: '0', startMinute: 100, endMinute: 149 },
    { id: 'd', categoryId: '2', startMinute: 150, endMinute: 150 },
  ]);
  assert.deepEqual(result.groups.map(group => [group.name, group.minutes]), [['阅读', 80], ['工作', 70], ['散步', 1]]);
  assert.equal(result.total, '2h 31m');
});

test('圆环标注保留分类累计时长，集中扇区的标签不会重叠或越界', () => {
  const groups = [{ id: 'large', name: '休息', minutes: 430, color: '#faad14' },
    ...Array.from({ length: 5 }, (_, i) => ({ id: String(i), name: '分类' + i, minutes: 30, color: '#00f' }))];
  const labels = summaryDonutLabels(groups);
  assert.equal(labels.length, 6);
  assert.equal(labels.find(x => x.id === 'large').duration, '7h10m');
  for (const side of ['left', 'right']) {
    const positions = labels.filter(x => x.side === side).map(x => parseFloat(x.position.top)).sort((a, b) => a - b);
    positions.forEach((top, i) => {
      assert.ok(top >= 2 && top + labelLine * 2 <= 174);
      if (i) assert.ok(top - positions[i - 1] >= labelLine * 2 - 1e-8);
    });
  }
  assert.deepEqual(summaryDonutLabels([]), []);
  assert.deepEqual(summaryDonutLabels([{ id: 'zero', minutes: 0 }]), []);
});
test('首页时迹上下标注只拐一次，短横线对准分类和时长之间并留出空隙', () => {
  const groups = [450, 33, 11, 10].map((minutes, index) => ({ id: String(index), minutes }));
  const labels = summaryDonutLabels(groups);
  assert.deepEqual(labels.map(label => label.duration), ['7h30m', '33m']);
  for (const label of labels) {
    assert.equal(label.points.length, 3);
    const [start, bend, end] = label.points;
    const direction = label.side === 'right' ? 1 : -1;
    assert.ok((bend.x - start.x) * direction > 0);
    assert.ok((end.x - bend.x) * direction > 0);
    assert.equal(bend.y, end.y);
    assert.equal(end.y, parseFloat(label.position.top) + labelLine);
    const inset = parseFloat(label.position[label.side]);
    assert.ok(inset > 0);
    const gap = 88 - 32 - inset - Math.abs(end.x - 88);
    assert.ok(gap >= 2 && gap <= 4);
  }
});
test('最近记录保留全部明细供滚动查看，重复分类仍分别保留', () => {
  const records = Array.from({ length: 8 }, (_, i) => ({ id: String(i), categoryId: '1', startMinute: i * 10, endMinute: i * 10 + 9 }));
  const result = timeSummary([{ id: '1', name: '阅读', color: '#faad14' }], records);
  assert.equal(result.recent.length, 8);
  assert.deepEqual(result.recent.map(x => x.id), ['7', '6', '5', '4', '3', '2', '1', '0']);
  assert.equal(result.recent[0].rangeLabel, '01:10~01:19');
  assert.equal(result.recent[0].durationLabel, '10m');
  assert.equal(result.recent[0].icon, 'lucide:tag');
  assert.equal(result.groups[0].minutes, 80);
});

test('首页圆环的密集标签引导线始终绕行圆环外侧，不穿过其他分类', () => {
  const groups = [
    ['休息', 476], ['项目', 437], ['吃饭', 145], ['娱乐', 62], ['交通', 15], ['卫生', 11],
  ].map(([name, minutes], index) => ({ id: String(index), name, minutes, color: '#427bea' }));
  const labels = summaryDonutLabels(groups);
  assert.equal(labels.length, 4);
  assert.equal(labels.filter(label => label.side === 'left').length, 2);
  assert.equal(labels.filter(label => label.side === 'right').length, 2);
  let elapsed = 0;
  const total = groups.reduce((sum, group) => sum + group.minutes, 0);
  for (const group of groups) {
    const label = labels.find(item => item.id === group.id);
    const angle = (elapsed + group.minutes / 2) / total * Math.PI * 2 + summaryDonutRotation(groups);
    if (label) {
      assert.ok(Math.abs(label.points[0].x - (88 + Math.sin(angle) * 54)) < 1e-8);
      assert.ok(Math.abs(label.points[0].y - (88 - Math.cos(angle) * 54)) < 1e-8);
    }
    elapsed += group.minutes;
  }
  const dense = [1290, 30, 30, 30, 30, 30].map((minutes, index) => ({ ...groups[index], minutes }));
  for (const rows of [groups, groups.slice().reverse(), dense, [{ id: 'single', name: '全天', minutes: 1440 }]]) {
    for (const label of summaryDonutLabels(rows)) {
      assert.equal(label.points.length, 3);
      for (let index = 1; index < label.points.length; index++) {
        const from = label.points[index - 1], to = label.points[index];
        assert.ok(Math.abs(to.x - 88) >= Math.abs(from.x - 88), label.name + ' 引导线折返');
        for (let step = 0; step <= 100; step++) {
          const x = from.x + (to.x - from.x) * step / 100;
          const y = from.y + (to.y - from.y) * step / 100;
          assert.ok(Math.hypot(x - 88, y - 88) >= 54 - 1e-8, label.name + ' 引导线穿环');
        }
      }
    }
  }
});
