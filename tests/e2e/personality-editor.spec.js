const { test, expect } = require('./support/test')
const { dismissModal } = require('./modal')
const { waitForMotion } = require('./support/motion')

const id = '9223372036854775807'
const row = {
  id, code: 'QA', name: '模拟探索家', motto: '保持好奇', color: '#427bea', isSpecial: false,
  strengths: ['善于归纳', '擅长探索'], weaknesses: ['容易分心'], vector: Array(15).fill(1),
  description: '用模拟数据检查内容排版和独立编辑流程', techStack: '模拟工具', spirit: '探索精神',
}
const questions = {
  questions: [{ id: 1, text: '模拟问题', options: [{ label: '模拟选项', value: 1 }] }],
  hiddenQuestions: [{ id: 1, text: '饮品' }, { id: 2, text: '偏好' }],
  dimensionDefs: Array.from({ length: 15 }, (_, i) => ({
    code: 'D' + i, name: '维度' + (i + 1), modelName: '模拟模型', levels: { L: '低', M: '中', H: '高' },
  })),
}
const ok = data => ({ json: { code: 0, message: null, data } })
const fail = message => ({ json: { code: 1, message, data: null } })
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const field = (scope, name) => scope.getByRole('textbox', { name, exact: true })
const admin = page => page.getByRole('dialog', { name: 'CBTI 人格管理', exact: true })
const editor = (page, name = '编辑人格') => page.getByRole('region', { name, exact: true })
async function open(page, apiMock, path, handlers, roles = ['admin']) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'personality-fixture'))
  apiMock({
    'GET /api/user/info': ok({ id: '6', nickname: '模拟用户', roles }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    ...handlers,
  })
  await page.goto('/#/pages/personality/' + path)
}

test('CBTI 编辑保留管理搜索、向量及失败草稿，成功只更新当前记录', async ({ page, apiMock }) => {
  const writes = [], reads = []
  const list = [row, { ...row, id: '92', name: '模拟设计师', code: 'UX' }]
  await open(page, apiMock, 'cbti', {
    'GET /api/cbti/questions': () => { reads.push('questions'); return ok(questions) },
    'GET /api/cbti/personalities': () => { reads.push('list'); return ok(list) },
    'GET /api/cbti/results': () => { reads.push('history'); return ok([]) },
    'GET /api/cbti/admin/personalities': () => { reads.push('admin'); return ok(list) },
    ['PUT /api/cbti/admin/personalities/' + id]: request => {
      const body = request.postDataJSON()
      writes.push(body)
      return writes.length === 1 ? fail('模拟保存失败') : ok({ ...body, id })
    },
    'POST /api/cbti/admin/personalities': request => ok({ id: '93', ...request.postDataJSON() }),
  })
  await button(page, '人格管理').click()
  const dialog = admin(page)
  await field(dialog, '搜索人格').fill('QA')
  await button(dialog, '编辑人格').click()
  const form = editor(page)
  await expect(field(form, '名称')).toHaveValue(row.name)
  await expect(field(form, '优势（每行一项）')).toHaveValue(row.strengths.join('\n'))
  const save = button(form, '保存')
  await waitForMotion(page)
  const top = (await save.boundingBox()).y
  await field(form, '名称').fill('模拟观察者')
  const toggle = form.getByRole('switch', { name: 'JSON 编辑向量' })
  await toggle.click()
  const json = field(form, '15 项向量（0低/1中/2高）')
  await json.fill('[1]')
  await toggle.click()
  await expect(form.getByRole('alert')).toContainText('向量需要15项')
  await expect(json).toHaveValue('[1]')
  const vector = [2, ...Array(13).fill(1), 0]
  await json.fill(JSON.stringify(vector))
  await toggle.click()
  await expect(json).toHaveCount(0)
  await expect(form.getByText('模拟模型 · 维度15', { exact: true })).toBeVisible()
  await toggle.click()
  await expect(json).toHaveValue(JSON.stringify(vector))
  await waitForMotion(page)
  expect((await save.boundingBox()).y).toBeCloseTo(top, 0)
  await save.click()
  await expect(form.getByRole('alert')).toContainText('模拟保存失败')
  await expect(field(form, '名称')).toHaveValue('模拟观察者')
  await expect(json).toHaveValue(JSON.stringify(vector))
  await save.click()
  await expect(dialog).toContainText('QA · 模拟观察者')
  await expect(field(dialog, '搜索人格')).toHaveValue('QA')
  await expect(dialog).not.toContainText('模拟设计师')
  expect(writes).toHaveLength(2)
  expect(writes[1]).toMatchObject({ code: 'QA', name: '模拟观察者', vector, strengths: row.strengths })
  expect(writes[1]).not.toHaveProperty('id')
  await button(dialog, '编辑人格').click()
  await field(form, '名称').fill('取消后不生效')
  await button(form, '取消').click()
  await expect(dialog).toContainText('QA · 模拟观察者')
  await field(dialog, '搜索人格').fill('')
  await button(dialog, '新增人格').click()
  const create = editor(page, '新增人格')
  await field(create, '人格代码').fill('DEV')
  await field(create, '名称').fill('模拟开发者')
  await button(create, '保存').click()
  await expect(dialog).toContainText('DEV · 模拟开发者')
  await expect(dialog).toContainText('UX · 模拟设计师')
  await dismissModal(page)
  await expect(button(page, 'DEV · 模拟开发者')).toBeVisible()
  await expect(button(page, 'QA · 模拟观察者')).toBeVisible()
  expect(reads.sort()).toEqual(['admin', 'history', 'list', 'questions'])
})

test('CBTI 独立入口找不到原记录时不展示空表单，手动重试按字符串 ID 找回', async ({ page, apiMock }) => {
  let reads = 0
  await open(page, apiMock, 'cbti-edit?id=' + id, {
    'GET /api/cbti/questions': ok(questions),
    'GET /api/cbti/admin/personalities': () => ok(++reads === 1 ? [{ ...row, id: '42' }] : [row]),
  })
  const form = editor(page)
  await expect(form.getByRole('alert')).toContainText('人格不存在或已删除')
  await expect(button(form, '保存')).toHaveCount(0)
  await button(form, '重试').click()
  await expect(field(form, '人格代码')).toHaveValue('QA')
  expect(reads).toBe(2)
})

test('CBTI 普通用户直接访问编辑页不查询管理数据', async ({ page, apiMock }) => {
  await open(page, apiMock, 'cbti-edit?id=' + id, {}, ['user'])
  await expect(editor(page).getByRole('alert')).toContainText('仅管理员可编辑人格')
  await expect(button(editor(page), '保存')).toHaveCount(0)
})

test('MBTI 问卷收到错误事件后重建同一地址，不重复创建测试', async ({ page, apiMock }) => {
  let visits = 0, created = 0
  const testUrl = 'https://mock.invalid/questionnaire?part=1&mode=quick'
  await page.route('https://mock.invalid/**', route => {
    visits++
    return route.fulfill({ contentType: 'text/html', body: '<main>Questionnaire fixture</main>' })
  })
  await open(page, apiMock, 'mbti', {
    'GET /api/mbti/results': ok([]),
    'POST /api/mbti/test': () => { created++; return ok({ success: true, testId: 'mock-test', testUrl }) },
    'GET /api/mbti/test/mock-test': ok({ success: false }),
  })
  await button(page, '开始测试').click()
  const frame = page.locator('iframe')
  await expect(frame).toHaveAttribute('src', testUrl)
  await expect(page.frameLocator('iframe').getByText('Questionnaire fixture')).toBeVisible()
  // H5 的跨域 iframe 无法可靠地报告上游网络失败，在 web-view 组件边界模拟平台错误事件。
  await page.locator('uni-web-view').dispatchEvent('error')
  await expect(page.getByRole('alert')).toContainText('外部测试无法打开')
  await expect(frame).toHaveCount(0)
  await button(page, '重试').click()
  await expect(frame).toHaveAttribute('src', testUrl)
  await expect(page.frameLocator('iframe').getByText('Questionnaire fixture')).toBeVisible()
  expect({ visits, created }).toEqual({ visits: 2, created: 1 })
  await button(page, '返回').click()
  await expect(button(page, '继续答题')).toBeVisible()
})

test('MBTI 待测归属失效后清除进度并可以重新开始', async ({ page, apiMock }) => {
  const testUrl = 'https://mock.invalid/questionnaire'
  await page.route(testUrl, route => route.fulfill({ contentType: 'text/html', body: '<main>问卷</main>' }))
  await open(page, apiMock, 'mbti', {
    'GET /api/mbti/results': ok([]),
    'POST /api/mbti/test': ok({ success: true, testId: 'expired', testUrl }),
    'GET /api/mbti/test/expired': { status: 403, json: { code: 100400, message: '测试已失效或无权访问，请重新测试', data: null } },
  })
  await button(page, '开始测试').click()
  await expect(page.locator('iframe')).toHaveAttribute('src', testUrl)
  await button(page, '返回').click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(button(page, '开始测试')).toBeVisible()
  await expect(button(page, '继续答题')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('aio-life-mobile.mbti.pending.6'))).toBeNull()
})

test('MBTI 无效地址只提供返回，不展示无效重试', async ({ page, apiMock }) => {
  await open(page, apiMock, 'external?url=invalid', { 'GET /api/mbti/results': ok([]) })
  await expect(page.getByText('外部地址无效，请返回重新选择')).toBeVisible()
  await expect(button(page, '重试')).toHaveCount(0)
  await button(page, '返回').click()
  await expect(button(page, '开始测试')).toBeVisible()
})

test('MBTI 历史详情可关闭及重试，上一条晚到的失败不覆盖本次内容', async ({ page, apiMock }) => {
  let release, reads = 0
  const gate = new Promise(resolve => { release = resolve })
  const a = { id: '20', mbtiType: 'ISTP' }, b = { id: '21', mbtiType: 'INTJ' }
  await open(page, apiMock, 'mbti', {
    'GET /api/mbti/results': ok([a, b]),
    'GET /api/mbti/result/20': async () => { await gate; return fail('旧记录失败') },
    'GET /api/mbti/result/21': () => ++reads === 1 ? fail('详情暂不可用') : ok({ ...b, predictions: { INTJ: 86 } }),
  })
  const detail = page.getByRole('dialog', { name: 'MBTI 详情' })
  const inspect = row => button(page.locator('.mbti-card').filter({ hasText: row.mbtiType }), '历史详情').click()
  const lateResponse = page.waitForResponse(response => response.url().endsWith('/mbti/result/20'))
  try {
    await inspect(a)
    await expect(detail.getByRole('status', { name: '正在加载测试详情' })).toBeVisible()
    await dismissModal(page)
    await inspect(b)
    await expect(detail.getByRole('alert')).toContainText('详情暂不可用')
    await button(detail, '重试').click()
    await expect(detail).toContainText('86')
  } finally { release() }
  await lateResponse
  await waitForMotion(page)
  await expect(detail.getByRole('alert')).toHaveCount(0)
  await expect(detail).toContainText('86')
  expect(reads).toBe(2)
})

test('CBTI 人格详情和管理按钮都能看图，关闭只退出预览', async ({ page, apiMock }) => {
  const list = [{ ...row, imageUrl: '/static/book.png' }]
  await open(page, apiMock, 'cbti', {
    'GET /api/cbti/questions': ok(questions),
    'GET /api/cbti/personalities': ok(list),
    'GET /api/cbti/results': ok([]),
    'GET /api/cbti/admin/personalities': ok(list),
  })
  const photo = page.getByRole('dialog', { name: row.name + '人格图片', exact: true })
  await button(page, row.code + ' · ' + row.name).click()
  const detail = page.getByRole('dialog', { name: '人格详情', exact: true })
  await button(detail, '预览' + row.name + '人格图片').click()
  await expect(photo.locator('.viewer-tint')).toHaveCSS('opacity', '1')
  await page.keyboard.press('Escape')
  await expect(photo).toHaveCount(0)
  await expect(detail).toBeVisible()
  await dismissModal(page)
  await button(page, '人格管理').click()
  await button(admin(page), '预览人格图片').click()
  await expect(photo.locator('.viewer-tint')).toHaveCSS('opacity', '1')
  await photo.locator('.viewer-stage').click()
  await expect(photo).toHaveCount(0)
  await expect(admin(page)).toBeVisible()
})
