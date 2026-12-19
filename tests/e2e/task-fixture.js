function project(overrides = {}) {
  return { id: '8', name: '模拟计划', icon: 'tent-tree', color: '#2c9274', coverKey: 'camping',
    version: 1, createTime: '2026-10-01 06:00:00', totalCount: 1, completedCount: 0, ...overrides }
}
function task(overrides = {}) {
  return {
    id: '9223372036854775807', version: 1, createTime: '2026-10-01 06:00:00', title: '模拟待办',
    projectId: '8', projectName: '模拟计划', status: 0, priority: 0, isStarred: 0, remark: null, completedAt: null,
    plannedDate: null, startTime: null, endTime: null, dueDate: null, coverKey: null,
    steps: [{ id: '7', title: '模拟步骤', isCompleted: 0, sortOrder: 1 }], ...overrides,
  }
}
module.exports = { task, project }
