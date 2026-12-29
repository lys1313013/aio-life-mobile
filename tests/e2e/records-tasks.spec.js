const { test, expect } = require('./support/test')
const { expectCalendarWithoutTitle } = require('./calendar')
const { waitForMotion } = require('./support/motion')
const { dashboardFixture } = require('./fixtures.js')
const id = '9223372036854775807'
async function setup(page) {
  const state = { goals: [{ id, title: '模拟月目标', type: 3, status: 'in_progress', currentValue: 2, targetValue: 10, description: '模拟描述', content: '每日记录', parentId: '9223372036854775806', tags: ['阅读'] }], writes: [], failSave: false }
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method()
    let data = dashboardFixture(path)
    if (path === '/api/auth/login') data = { accessToken: 'records-fixture' }
    if (path === '/api/user/info') data = { id: '6', nickname: '模拟用户', accountUsername: 'fixture' }
    if (path === '/api/goals' && method === 'GET') data = state.goals
    if (method !== 'GET' && path !== '/api/auth/login') {
      const body = request.postData() ? request.postDataJSON() : null
      state.writes.push({ path, method, body })
      if (state.failSave) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } })
      if (path === '/api/goals') data = Object.assign(state.goals.find(g => g.id === body.id), body)
      else data = true
    }
    await route.fulfill({ json: { code: 0, data: data === undefined ? [] : data } })
  })
  await page.goto('/')
  await page.locator('[aria-label="账号"] input').fill('fixture')
  await page.locator('[aria-label="密码"] input').fill('fixture-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.locator('.dashboard-scroll')).toBeVisible()
  return state
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`目标布局与保存恢复 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme })
    const state = await setup(page)
    await page.goto('/#/pages/tasks/goals')
    await expect(page.getByText('模拟月目标', { exact: true })).toBeVisible()
    await page.locator('[aria-label^="编辑目标："]').click()
    await expect(page.getByRole('region', { name: '编辑目标', exact: true })).toBeVisible()
    await page.locator('[aria-label="标题"] input').fill('模拟目标更新')
    state.failSave = true
    await page.locator('[aria-label="保存"]').click()
    await expect(page.getByText('模拟保存失败', { exact: true })).toBeVisible()
    await expect(page.locator('[aria-label="标题"] input')).toHaveValue('模拟目标更新')
    Object.assign(state.goals[0], { currentValue: 5, tags: ['同步修改'] })
    state.failSave = false
    await page.locator('[aria-label="保存"]').click()
    await expect(page.getByRole('region', { name: '编辑目标', exact: true })).toHaveCount(0)
    const write = state.writes.filter(w => w.path === '/api/goals').at(-1)
    expect(write.body).toEqual({ id, title: '模拟目标更新' })
    expect(state.goals[0]).toMatchObject({ currentValue: 5, tags: ['同步修改'], parentId: '9223372036854775806', content: '每日记录' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}
const { task, project } = require('./task-fixture')
const ok = data => ({ json: { code: 0, message: null, data } })
const fail = message => ({ json: { code: 1, message, data: null } })
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const input = (scope, name) => scope.getByRole('textbox', { name, exact: true })
const active = page => page.locator('.todo-page-active')
async function board(page, mock, tasks, handlers = {}, route = '') {
  await page.setViewportSize({ width: 390, height: 900 })
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'tasks-fixture'))
  mock({
    'GET /api/user/info': ok({ id: '6', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/tasks/projects': ok({ items: [project()], total: 1 }),
    'GET /api/tasks': ok({ items: tasks, total: tasks.length }),
    ...handlers,
  })
  await page.goto('/#/pages/tasks/todo' + route)
}
test('所属项目含“不加入项目”共 10 项时不显示搜索，直接点选即可回填', async ({ page, apiMock }) => {
  const projects = Array.from({ length: 9 }, (_, i) => project({ id: String(i + 1), name: '模拟项目' + (i + 1) }))
  await board(page, apiMock, [task({ projectName: '模拟项目8' })], {
    'GET /api/tasks/projects': ok({ items: projects, total: projects.length }),
  }, '?taskId=' + id)
  const field = button(page.getByRole('region', { name: '编辑任务' }), '所属项目')
  await field.click()
  const picker = page.getByRole('dialog', { name: '选择所属项目', exact: true })
  await expect(button(picker, '不加入项目')).toBeVisible()
  await expect(picker.getByRole('button', { name: /^模拟项目/ })).toHaveCount(9)
  await expect(picker.getByRole('textbox')).toHaveCount(0)
  await button(picker, '模拟项目1').click()
  await expect(picker).toHaveCount(0)
  await expect(field).toContainText('模拟项目1')
})
test('所属项目可搜索重名项目，关闭保留草稿，清空再选按 ID 保存', async ({ page, apiMock }, info) => {
  // 10 个项目加上“不加入项目”正好达到显示搜索框的 11 项。
  const projects = [
    project(), project({ id: '9', name: '同名项目' }), project({ id: '10', name: '同名项目' }),
    ...Array.from({ length: 7 }, (_, i) => project({ id: String(i + 1), name: '其他计划' + (i + 1) })),
  ]
  const writes = []
  await board(page, apiMock, [task()], {
    'GET /api/tasks/projects': ok({ items: projects, total: projects.length }),
    ['PUT /api/tasks/' + id]: req => {
      writes.push(req.postDataJSON())
      return ok(task({ ...writes[0], version: 2 }))
    },
  }, '?taskId=' + id)
  const editor = page.getByRole('region', { name: '编辑任务' })
  const field = button(editor, '所属项目')
  const picker = page.getByRole('dialog', { name: '选择所属项目', exact: true })
  await input(editor, '任务名称').fill('测试草稿')
  await field.click()
  await expect(button(picker, '模拟计划')).toHaveAttribute('aria-pressed', 'true')
  await button(picker, '关闭').click()
  await expect(field).toContainText('模拟计划')
  await field.click()
  await button(picker, '不加入项目').click()
  await expect(field).toContainText('不加入项目')
  await field.click()
  await input(picker, '搜索所属项目').fill('同名')
  await expect(input(picker, '搜索所属项目')).toHaveValue('同名')
  await expect(button(picker, '模拟计划')).toHaveCount(0)
  await expect(button(picker, '同名项目 · 1')).toBeVisible()
  await waitForMotion(page)
  await page.screenshot({ path: info.outputPath('project-options.png') })
  await button(picker, '同名项目 · 2').click()
  await expect(field).toContainText('同名项目 · 2')
  await button(editor, '保存').click()
  await expect(editor).toHaveCount(0)
  expect(writes[0]).toMatchObject({ title: '测试草稿', projectId: '9' })
})
test('任务状态按行乐观更新，阻止重复点击，失败只回退本行', { tag: '@core' }, async ({ page, apiMock }) => {
  let release
  const delay = new Promise(resolve => { release = resolve })
  const first = task(), second = task({ id: '9', title: '其他任务' })
  const writes = []
  await board(page, apiMock, [first, second], {
    ['PUT /api/tasks/' + id + '/state']: async req => {
      writes.push(req.postDataJSON())
      await delay
      return fail('模拟关注失败')
    },
    'PUT /api/tasks/9/state': req => {
      writes.push(req.postDataJSON())
      return ok({ ...second, status: 2, version: 2 })
    },
  })
  const cards = active(page).locator('.task-card')
  const starred = cards.filter({ hasText: first.title })
  try {
    await button(starred, '关注').dblclick()
    await expect(button(starred, '取消关注')).toBeVisible()
    await button(cards.filter({ hasText: second.title }), '完成任务').click()
    await expect(cards).toHaveCount(1)
    await expect(button(page, '添加任务')).toBeEnabled()
    await expect.poll(() => writes).toEqual([{ version: 1, isStarred: 1 }, { version: 1, status: 2 }])
  } finally { release() }
  await expect(button(starred, '关注')).toBeVisible()
  await expect(cards).toHaveCount(1)
  await button(page, '已完成').click()
  await expect(active(page)).toContainText(second.title)
})
test('任务分页短页继续，失败页重试，搜索步骤与隐藏完成筛选一致', async ({ page, apiMock }) => {
  const reads = []
  const rows = [task(), task({ id: '9', title: '完成项', status: 2, steps: [{ id: '1', title: '归档记录', isCompleted: 1, sortOrder: 1 }] })]
  await board(page, apiMock, [], {
    'GET /api/tasks': req => {
      const params = new URL(req.url()).searchParams
      expect(params.get('pageSize')).toBe('200')
      const page = Number(params.get('page'))
      reads.push(page)
      if (reads.length === 2) return fail('读取第二页失败')
      return ok({ items: rows.slice(page - 1, page), total: null })
    },
  })
  await expect(active(page)).toContainText('读取第二页失败')
  await expect(active(page)).toContainText('模拟待办')
  await button(active(page), '重试').click()
  await expect(active(page)).toContainText('模拟待办')
  await expect.poll(() => reads).toEqual([1, 2, 2, 3])
  await expect(active(page).getByText('正在加载其余任务')).toHaveCount(0)
  await button(page, '展开搜索').click()
  await page.getByRole('searchbox', { name: '搜索任务' }).fill('归档记录')
  await expect(active(page)).toContainText('完成项')
  await button(page, '筛选与排序').click()
  await button(page, '隐藏已完成').click()
  await button(page, '查看 0 项').click()
  await expect(button(page, '已完成')).toHaveCount(0)
  await expect(active(page)).toContainText('当前阶段没有匹配的任务')
  await button(page, '添加任务').click()
  await expect(page.getByRole('region', { name: '添加任务' })).toContainText('待开始')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, '返回').click()
  await expect(active(page)).toContainText('当前阶段没有匹配的任务')
  await expect(button(page, '已完成')).toHaveCount(0)
})
test('任务计划日期和截止日期的日历不重复显示字段标题，分别清除互不影响', async ({ page, apiMock }) => {
  const row = task({ plannedDate: '2026-10-20', dueDate: '2026-10-22' })
  await board(page, apiMock, [row], {}, '?taskId=' + id)
  const editor = page.getByRole('region', { name: '编辑任务', exact: true })
  for (const [label, value, placeholder] of [['计划日期', row.plannedDate, '未排期'], ['截止日期', row.dueDate, '不限']]) {
    const trigger = button(editor, label)
    await expect(trigger).toHaveText(value)
    await trigger.click()
    const calendar = page.getByRole('dialog', { name: label + '日历', exact: true })
    await expectCalendarWithoutTitle(calendar)
    await expect(calendar.getByText(label, { exact: true })).toHaveCount(0)
    await expect(button(calendar, value)).toHaveAttribute('aria-pressed', 'true')
    await button(calendar, '清除').click()
    await expect(calendar).toHaveCount(0)
    await expect(trigger).toHaveText(placeholder)
  }
  await expect(button(editor, '计划日期')).toHaveText('未排期')
})
test('任务深链打开编辑器，失败保留草稿，步骤稳定 ID 和时间秒数原样保存', async ({ page, apiMock }) => {
  const t = task({ plannedDate: '2026-10-22', startTime: '2026-10-22 09:30:45', endTime: '2026-10-22 10:30:45', dueDate: '2026-10-20' })
  const writes = []
  await board(page, apiMock, [t], {
    ['PUT /api/tasks/' + id]: req => {
      writes.push(req.postDataJSON())
      if (writes.length === 1) return fail('模拟保存失败')
      return ok(task({ ...writes[1], version: 2 }))
    },
  }, '?taskId=' + id)
  const editor = page.getByRole('region', { name: '编辑任务' })
  await expect(input(editor, '任务名称')).toHaveValue('模拟待办')
  await expect(editor).toContainText('计划日期晚于截止日期')
  await input(editor, '任务名称').fill('草稿')
  await button(editor, '添加步骤').click()
  await input(editor, '步骤2').fill('新增')
  await button(editor, '上移步骤2').click()
  await button(editor, '保存').click()
  await expect(editor).toContainText('模拟保存失败')
  await expect(input(editor, '任务名称')).toHaveValue('草稿')
  await button(editor, '保存').click()
  await expect(editor).toHaveCount(0)
  await expect(button(active(page), '编辑任务：草稿')).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[1]).toEqual({ title: '草稿', projectId: '8', version: 1, status: 0, priority: 0, isStarred: 0,
    remark: null, coverKey: null, startTime: t.startTime, endTime: t.endTime, plannedDate: t.plannedDate, dueDate: t.dueDate,
    steps: [{ title: '新增', isCompleted: 0 }, { id: '7', title: '模拟步骤', isCompleted: 0 }] })
})
test('独立任务加入新项目，编辑项目后删除保留任务和步骤，继续提交新版本', async ({ page, apiMock }) => {
  let row = task({ projectId: null, projectName: null })
  const writes = []
  function write(req, result) { writes.push(req.postDataJSON()); return ok(result) }
  await board(page, apiMock, [row], {
    'POST /api/tasks/projects': req => write(req, project({ ...req.postDataJSON(), id: '10' })),
    'PUT /api/tasks/projects/10': req => write(req, project({ ...req.postDataJSON(), id: '10', version: 2 })),
    'POST /api/tasks/projects/10/delete': req => write(req, null),
    ['PUT /api/tasks/' + id]: req => write(req, { ...row, projectId: '10', projectName: '新项目', version: 2 }),
    ['PUT /api/tasks/' + id + '/state']: req => write(req, { ...row, version: 4, steps: [{ ...row.steps[0], isCompleted: 1 }] }),
  })
  await button(page, '新建项目').click()
  await input(page, '项目名称').fill('新项目')
  await button(page, '图标工作').click()
  await button(page, '运动健康').click()
  await button(page, '骑行').click()
  await button(page, '保存').click()
  await expect(page.getByText('项目进度', { exact: true })).toBeVisible()
  await button(page, '返回').click()
  await button(active(page), '加入项目').click()
  await button(page.getByRole('dialog'), '新项目').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(active(page), '打开新项目').click()
  await expect(page.getByText('0 / 1 项已完成')).toBeVisible()
  await button(page, '编辑项目').click()
  await input(page, '项目名称').fill('新名字')
  await button(page, '保存').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, '删除项目').click()
  await expect(page.getByRole('dialog')).toContainText('保留全部 1 项任务')
  await button(page.getByRole('dialog'), '确定').click()
  await button(page, '查看独立任务').click()
  await button(active(page), '查看步骤').click()
  await button(active(page), '模拟步骤').click()
  await expect.poll(() => writes.length).toBe(5)
  expect(writes[0]).toMatchObject({ name: '新项目', icon: 'panels-top-left', coverKey: 'cycling' })
  expect(writes[1]).toMatchObject({ projectId: '10', version: 1 })
  expect(writes.slice(2)).toEqual([{ ...writes[0], name: '新名字', version: 1 }, { version: 2 }, { version: 3, stepId: '7', isCompleted: 1 }])
})
test('没有项目时隐藏重复入口，仍可新建第一个项目', async ({ page, apiMock }) => {
  await board(page, apiMock, [task({ projectId: null, projectName: null, coverKey: 'code', steps: [] })], {
    'GET /api/tasks/projects': ok({ items: [], total: 0 }),
  })
  await expect(active(page).locator('.card-art')).toBeVisible()
  await expect(page.locator('.projects')).toHaveCount(0)
  await expect(button(page, '查看独立任务')).toHaveCount(0)
  await expect(button(active(page), '加入项目')).toHaveCount(0)
  await expect(button(page, '添加任务')).toBeInViewport()
  await button(page, '新建项目').click()
  await expect(input(page, '项目名称')).toBeVisible()
})
test('首页新增默认独立待开始，项目列新增继承项目与阶段，删除携带版本', async ({ page, apiMock }) => {
  const writes = []
  await board(page, apiMock, [], {
    'POST /api/tasks': req => {
      const body = req.postDataJSON()
      writes.push(body)
      return ok(task({ ...body, id: String(writes.length), projectName: body.projectId ? '模拟计划' : null }))
    },
    'POST /api/tasks/2/delete': req => { writes.push(req.postDataJSON()); return ok(null) },
  })
  await button(page, '已完成').click()
  await button(page, '添加任务').click()
  await expect(page).toHaveURL(/tasks\/task-edit$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await input(page, '任务名称').fill('独立')
  await button(page, '保存').click()
  await expect(active(page)).toContainText('独立')
  await button(page, '进入模拟计划').click()
  await button(page, '进行中').click()
  await button(active(page), '添加到进行中').click()
  await input(page, '任务名称').fill('项目内')
  await button(page, '保存').click()
  await button(active(page), '编辑任务：项目内').click()
  await button(page, '删除任务').click()
  await button(page, '确定').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/tasks\/todo$/)
  await expect(active(page).locator('.task-card')).toHaveCount(0)
  await expect(page.getByText('项目进度', { exact: true })).toBeVisible()
  expect(writes[0]).toMatchObject({ projectId: null, status: 0, priority: 0 })
  expect(writes[1]).toMatchObject({ projectId: '8', status: 1 })
  expect(writes[2]).toEqual({ version: 1 })
})
test('任务项目跨页加载并按阶段触底展示，末页停止，移动任务仅提交目标状态', async ({ page, apiMock }) => {
  const pages = []
  const writes = []
  const rows = Array.from({ length: 25 }, (_, i) => task({ id: String(i + 1), title: '任务 ' + (i + 1), steps: [] }))
  await board(page, apiMock, rows, {
    'GET /api/tasks/projects': req => {
      const params = new URL(req.url()).searchParams
      expect(params.get('pageSize')).toBe('200')
      const page = Number(params.get('page'))
      pages.push(page)
      const result = page === 1 ? Array.from({ length: 200 }, (_, i) => project({ id: String(i + 1), name: '项目 ' + (i + 1) })) : [project({ id: '201', name: '项目 201' })]
      return ok({ items: result, total: 201 })
    },
    'PUT /api/tasks/1/state': req => {
      writes.push(req.postDataJSON())
      return ok({ ...rows[0], status: 1, version: 2 })
    },
  })
  const cards = active(page).locator('.task-card')
  await expect(cards).toHaveCount(24)
  expect(pages).toEqual([1, 2])
  await waitForMotion(page)
  await button(page, '管理项目').click()
  await expect(page.getByText('我的项目 201', { exact: true })).toBeVisible()
  await button(page.getByRole('dialog'), '关闭').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await waitForMotion(page)
  await page.locator('.category-pager').hover()
  await page.mouse.wheel(0, 8000)
  await expect(cards).toHaveCount(25)
  await page.mouse.wheel(0, 8000)
  const addToStage = button(active(page), '添加到待开始')
  await expect(addToStage).toBeInViewport({ ratio: 1 })
  const fab = await button(page, '添加任务').boundingBox()
  await expect.poll(async () => {
    const last = await addToStage.boundingBox()
    return last.y + last.height
  }).toBeLessThanOrEqual(fab.y)
  await button(cards.last(), '移动任务').click()
  await button(page, '移至进行中').click()
  await expect(active(page).locator('.task-card')).toHaveCount(1)
  await expect(active(page)).toContainText('任务 1')
  expect(writes).toEqual([{ version: 1, status: 1 }])
  expect(pages).toEqual([1, 2])
})

test('任务分页刷新晚到时不覆盖已保存的关注和筛选', { tag: '@core' }, async ({ page, apiMock }) => {
  let release
  const delay = new Promise(resolve => { release = resolve })
  const row = task()
  let reads = 0, saved = false
  await board(page, apiMock, [], {
    'GET /api/tasks': async () => {
      if (++reads === 2) await delay
      return ok({ items: [row], total: 1 })
    },
    ['PUT /api/tasks/' + id + '/state']: req => {
      expect(req.postDataJSON()).toEqual({ version: 1, isStarred: 1 })
      saved = true
      return ok({ ...row, version: 2, isStarred: 1 })
    },
  })
  const cards = active(page).locator('.task-card')
  await expect(cards).toHaveCount(1)
  const touch = await page.context().newCDPSession(page)
  await expect(page.locator('.category-pager-active')).toBeInViewport()
  await expect(button(cards, '关注')).toBeInViewport()
  await waitForMotion(page)
  const bounds = await page.locator('.category-pager').boundingBox()
  const x = bounds.x + bounds.width * .8, y = bounds.y + 40
  let response
  try {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 18 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => reads).toBe(2)
    response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/tasks')
    await button(cards, '关注').click()
    await expect.poll(() => saved).toBe(true)
    await button(page, '筛选与排序').click()
    await button(page, '只看关注').click()
    await button(page, '查看 1 项').click()
  } finally {
    release()
    await touch.detach()
  }
  await (await response).finished()
  await expect(page.getByText('命中 1 / 1 项', { exact: true })).toBeVisible()
  await expect(button(cards, '取消关注')).toBeVisible()
  expect(reads).toBe(2)
})
test('封面分类、随机切换、清除与渐变保存回填', async ({ page, apiMock }) => {
  const writes = []
  await board(page, apiMock, [task({ coverKey: 'coffee' })], {
    ['PUT /api/tasks/' + id]: req => {
      writes.push(req.postDataJSON())
      return ok(task({ ...writes.at(-1), version: writes.length + 1 }))
    },
  }, '?taskId=' + id)
  const editor = page.getByRole('region', { name: '编辑任务' })
  const pick = name => button(editor, name)
  await expect(pick('咖啡')).toHaveAttribute('aria-pressed', 'true')
  await pick('随机封面').click()
  await expect(pick('定位封面咖啡')).toHaveCount(0)
  await pick('纯色').click()
  await pick('藤紫').click()
  await expect(pick('定位封面藤紫')).toBeVisible()
  await pick('渐变').click()
  await pick('极光').click()
  await expect(pick('极光')).toHaveAttribute('aria-pressed', 'true')
  await waitForMotion(page)
  await expect(pick('渐变')).toBeInViewport({ ratio: 1 })
  await expect(editor.getByRole('group', { name: '封面分类' }).locator('.category-glass-lens')).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: 'artifacts/tasks-responsive-cards/covers.png' })
  await pick('保存').click()
  await expect(editor).toHaveCount(0)
  expect(writes[0].coverKey).toBe('gradient-polar')
  await button(active(page), '编辑任务：模拟待办').click()
  await expect(pick('极光')).toHaveAttribute('aria-pressed', 'true')
  await pick('无封面').click()
  await pick('保存').click()
  await expect(editor).toHaveCount(0)
  expect(writes[1].coverKey).toBeNull()
})

test('任务编辑页独立加载，详情失败禁止保存，重试只读当前任务', { tag: '@core' }, async ({ page, apiMock }) => {
  let options = 0, details = 0, release
  const delay = new Promise(resolve => { release = resolve })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'tasks-fixture'))
  apiMock({
    'GET /api/user/info': ok({ id: '6', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/tasks/projects': () => { options++; return ok({ items: [project()], total: 1 }) },
    ['GET /api/tasks/' + id]: async () => {
      if (++details === 1) { await delay; return fail('模拟详情读取失败') }
      return ok(task())
    },
  })
  const editor = page.getByRole('region', { name: '编辑任务' })
  try {
    await page.goto('/#/pages/tasks/task-edit?id=' + id)
    await expect(editor.getByRole('status', { name: '正在加载任务' })).toBeVisible()
    await expect(button(editor, '保存')).toHaveCount(0)
  } finally { release() }
  await expect(editor).toContainText('模拟详情读取失败')
  await expect(button(editor, '保存')).toHaveCount(0)
  await button(editor, '重试').click()
  await expect(input(editor, '任务名称')).toHaveValue('模拟待办')
  await expect(editor).toContainText('模拟计划')
  await expect(button(editor, '保存')).toBeEnabled()
  expect([options, details]).toEqual([1, 2])
})

test('任务编辑取消保留项目、筛选和滚动位置，步骤草稿不写回看板', async ({ page, apiMock }) => {
  const rows = Array.from({ length: 15 }, (_, index) => task({ id: String(100 + index), title: '清单 ' + index, isStarred: 1 }))
  let reads = 0
  await board(page, apiMock, [], {
    'GET /api/tasks': () => { reads++; return ok({ items: rows, total: rows.length }) },
  })
  await button(page, '进入模拟计划').click()
  await button(page, '筛选与排序').click()
  await button(page, '只看关注').click()
  await button(page, '查看 15 项').click()
  const row = button(active(page), '编辑任务：清单 0')
  await waitForMotion(page)
  await page.locator('.category-pager').hover()
  await page.mouse.wheel(0, 6000)
  await expect(button(active(page), '添加到待开始')).toBeInViewport()
  await expect(row).toBeInViewport()
  const before = await row.boundingBox()
  await row.click()
  const editor = page.getByRole('region', { name: '编辑任务' })
  await input(editor, '步骤1').fill('仅修改草稿')
  await button(editor, '取消').click()
  await expect(editor).toHaveCount(0)
  await expect(page.getByText('命中 15 / 15 项', { exact: true })).toBeVisible()
  await expect(page.getByText('项目进度', { exact: true })).toBeVisible()
  await expect.poll(async () => (await row.boundingBox()).y).toBeCloseTo(before.y, 0)
  await row.click()
  await expect(input(editor, '步骤1')).toHaveValue('模拟步骤')
  expect(reads).toBe(1)
})

test('组合筛选先预览，关闭和取消重置都保留原搜索、阶段及筛选', async ({ page, apiMock }) => {
  await board(page, apiMock, [
    task({ title: '团队待办' }),
    task({ id: '9', title: '团队归档', isStarred: 1, status: 2 }),
    task({ id: '10', title: '个人待办', isStarred: 1 }),
  ])
  await expect(active(page)).toContainText('团队待办')
  await button(page, '展开搜索').click()
  await page.getByRole('searchbox', { name: '搜索任务' }).fill('团队')
  await button(page, '已完成').click()
  const trigger = button(page, '筛选与排序')
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true })
  await expect(active(page)).toContainText('团队归档')
  await trigger.click()
  await button(sheet, '隐藏已完成').click()
  await expect(button(sheet, '查看 1 项')).toBeVisible()
  await expect(active(page)).toContainText('团队归档')
  await button(sheet, '关闭筛选').click()
  await expect(sheet).toHaveCount(0)
  await expect(active(page)).toContainText('团队归档')
  await expect(page.getByText('命中 2 / 3 项', { exact: true })).toBeVisible()
  await trigger.click()
  await expect(button(sheet, '隐藏已完成')).toHaveAttribute('aria-pressed', 'false')
  await button(sheet, '只看关注').click()
  await button(sheet, '查看 1 项').click()
  await expect(page.getByText('命中 1 / 3 项', { exact: true })).toBeVisible()
  await trigger.click()
  await button(sheet, '重置').click()
  await expect(button(sheet, '查看 3 项')).toBeVisible()
  await button(sheet, '关闭筛选').click()
  await expect(sheet).toHaveCount(0)
  await expect(active(page)).toContainText('团队归档')
  await expect(page.getByText('命中 1 / 3 项', { exact: true })).toBeVisible()
  await trigger.click()
  await expect(button(sheet, '只看关注')).toHaveAttribute('aria-pressed', 'true')
  await button(sheet, '重置').click()
  await button(sheet, '查看 3 项').click()
  await expect(trigger).not.toHaveAttribute('aria-description')
  await expect(page.getByText(/^命中 /)).toHaveCount(0)
})

test('项目与任务并行，后页慢时首批可操作，迟到的重复项不覆盖关注', async ({ page, apiMock }) => {
  const rows = [task(), task({ id: '9007199254741001', title: '第二页任务' })]
  const reads = []
  let releaseProjects, releaseRemaining
  const projectsPending = new Promise(resolve => { releaseProjects = resolve })
  const remainingPending = new Promise(resolve => { releaseRemaining = resolve })
  let writes = 0
  try {
    await board(page, apiMock, [], {
      'GET /api/tasks/projects': async () => {
        await projectsPending
        return ok({ items: [project({ totalCount: 2 })], total: 1 })
      },
      'GET /api/tasks': async req => {
        const number = Number(new URL(req.url()).searchParams.get('page'))
        reads.push(number)
        if (number === 1) return ok({ items: [rows[0]], total: 2 })
        await remainingPending
        return ok({ items: rows, total: 2 })
      },
      ['PUT /api/tasks/' + id + '/state']: req => {
        writes++
        expect(req.postDataJSON()).toEqual({ version: 1, isStarred: 1 })
        return ok({ ...rows[0], isStarred: 1, version: 2 })
      },
    })
    await expect.poll(() => reads).toEqual([1])
    releaseProjects()
    const list = active(page)
    await expect(list).toContainText('正在加载其余任务')
    await expect(list).toContainText('模拟待办')
    await button(list, '关注').click()
    await expect(button(list, '取消关注')).toBeEnabled()
    const firstCard = list.locator('.task-card').first()
    const top = await firstCard.evaluate(card => card.getBoundingClientRect().top)
    releaseRemaining()
    await expect(list).toContainText('第二页任务')
    await expect(list.locator('.task-card')).toHaveCount(2)
    await expect(button(list, '取消关注')).toBeEnabled()
    await expect(list.getByText('正在加载其余任务')).toHaveCount(0)
    expect(Math.abs(await firstCard.evaluate(card => card.getBoundingClientRect().top) - top)).toBeLessThan(1)
    expect({ reads, writes }).toEqual({ reads: [1, 2], writes: 1 })
  } finally { releaseProjects(); releaseRemaining() }
})
