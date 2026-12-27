// 与 /exerciseRecord/types 一致。即使只测某个动作，也必须包含它的一级分组。
function exerciseTypes(items) {
  const root = { id: '9007199254741811', dictLabel: '模拟分组', isEnabled: 1 };
  return [root, ...items.map(item => ({ parentId: root.id, isEnabled: 1, ...item }))];
}
module.exports = { exerciseTypes };
