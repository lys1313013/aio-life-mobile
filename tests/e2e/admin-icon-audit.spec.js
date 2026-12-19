const { test, expect } = require('./support/test')
const { waitForMotion } = require('./support/motion')
const ok = data => ({ json: { code: 0, message: null, data } })
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const expense = [
  ['餐饮美食', 'mdi:food'], ['交通出行', 'mdi:bus'], ['住房物业', 'mdi:home'], ['充值缴费', 'mdi:phone'],
  ['购物', 'mdi:cart'], ['工作', 'lucide:briefcase-business'], ['教育培训', 'mdi:school'], ['生活服务', 'mdi:tools'],
  ['服饰装扮', 'lucide:shirt'], ['日用百货', 'lucide:shopping-basket'], ['人情往来', 'lucide:gift'], ['医疗健康', 'mdi:medical-bag'],
  ['文化休闲', 'lucide:clapperboard'], ['数码电器', 'lucide:monitor-smartphone'], ['运动户外', 'lucide:dumbbell'], ['酒店旅游', 'mdi:airplane'],
  ['其他往来', 'lucide:arrow-left-right'], ['其他', 'lucide:ellipsis'],
].map(([dictLabel, icon], i) => ({ id: String(i + 1), dictType: 'exp_type', dictLabel, icon }))
const pay = { id: '19', dictType: 'pay_type', dictLabel: '模拟支付', icon: 'ant-design:ellipsis-outlined' }
const shared = 'fixture:shared'
async function setup(page, apiMock, admin = true) {
  const state = { pages: [], menus: 0, extra: [], icon: shared, totalKnown: false }
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'icon-audit-fixture'))
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟账号', roles: admin ? ['admin'] : ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/menu/admin/role-options': ok(['admin']),
    'GET /api/menu/admin/tree': () => {
      state.menus++
      return ok([{ id: '1', name: 'Root', path: '/system', meta: { title: '系统管理' }, children: [
        { id: '2', parentId: '1', name: 'Child', path: '/system/child', visibleClients: 1,
          meta: { icon: state.icon, title: '模拟菜单' } },
      ] }])
    },
    'GET /api/userDictData/admin/query': async req => {
      const query = new URL(req.url()).searchParams
      const n = Number(query.get('page'))
      expect(Object.fromEntries(query)).toEqual({ page: String(n), pageSize: '200' })
      state.pages.push(n)
      if (n === 2 && state.fail) return { json: { code: 1, message: '字典查询失败', data: null } }
      if (n === 1) await state.hold
      const items = [expense, [pay, ...state.extra], []][n - 1]
      return ok({ items, total: state.totalKnown ? 19 + state.extra.length : null })
    },
    'GET /api/userDictType/getByDictType': req => ok({ dictDetailList:
      new URL(req.url()).searchParams.get('dictType') === 'exp_type' ? expense : [pay] }),
    'GET /api/bill-import/wechat-rules': ok([]),
  })
  await page.goto('/#/pages/admin/index?kind=menus')
  if (admin) await expect(button(page, '全部展开')).toBeEnabled()
  return state
}

test('图标检查仅管理员可用', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, false)
  await expect(page.getByText('当前账号没有管理员权限')).toBeVisible()
  await expect(button(page, '检查图标')).toHaveCount(0)
  expect(state.menus).toBe(0)
  expect(state.pages).toEqual([])
})

test('关闭后不再加载旧查询的下一页', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock)
  let release
  state.hold = new Promise(resolve => { release = resolve })
  await button(page, '检查图标').click()
  const modal = page.getByRole('dialog', { name: '移动端图标检查' })
  await expect.poll(() => state.pages).toEqual([1])
  await expect(modal.getByLabel('正在检查图标')).toBeVisible()
  await button(modal, '关闭').click()
  await expect(modal).toHaveCount(0)
  const finished = page.waitForResponse(response => response.url().includes('/userDictData/admin/query'))
  release()
  await finished
  state.icon = pay.icon
  await button(page, '检查图标').click()
  await expect(modal.getByText('当前版本未发现缺失图标')).toBeVisible()
  expect(state.pages).toEqual([1, 1, 2, 3])
})

test('字典后页失败不误报，重试、复制和重新检查使用最新数据', async ({ page, apiMock, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const state = await setup(page, apiMock)
  state.fail = true
  state.extra = [{ ...pay, id: '20', icon: shared, isEnabled: 0, parentId: pay.id }]
  await button(page, '检查图标').click()
  const modal = page.getByRole('dialog', { name: '移动端图标检查' })
  await expect(modal.getByText('字典查询失败')).toBeVisible()
  await expect(modal.getByText(/当前版本/)).toHaveCount(0)
  state.fail = false
  await button(modal, '重试').click()
  await expect(modal.getByText('当前版本缺少 1 个图标')).toBeVisible()
  await expect(modal.getByText('菜单 · 模拟菜单 · /system/child')).toBeVisible()
  await expect(modal.getByText('字典 · 模拟支付 · pay_type')).toBeVisible()
  await button(modal, '复制编号').click()
  await expect(button(modal, '已复制')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shared)
  state.fail = true
  await button(modal, '重新检查').click()
  await expect(modal.getByRole('alert')).toContainText('字典查询失败')
  await expect(modal.getByText(shared)).toBeVisible()
  state.fail = false
  state.totalKnown = true
  state.icon = pay.icon
  state.extra = []
  await button(modal, '重试').click()
  await expect(modal.getByText('当前版本未发现缺失图标')).toBeVisible()
  await expect(modal.getByText('2 个菜单 · 19 项公共字典 · 19 个不同图标')).toBeVisible()
  await expect(modal.getByText('1 项未配置图标，不计入缺失')).toBeVisible()
  await expect(button(modal, '复制编号')).toHaveCount(0)
  expect(state.pages).toEqual([1, 2, 1, 2, 3, 1, 2, 1, 2])
  expect(state.menus).toBe(5)
  await button(modal, '关闭').click()
  await expect(modal).toHaveCount(0)
})

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`图标检查长列表与支出类型图形 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ colorScheme: theme })
    const state = await setup(page, apiMock)
    state.extra = Array.from({ length: 16 }, (_, i) => ({ ...pay, id: String(100 + i),
      dictLabel: '模拟支付方式' + i, icon: 'fixture:payment-method-' + i }))
    const shot = async name => {
      await waitForMotion(page)
      await page.screenshot({ path: info.outputPath(name + '.png') })
    }
    await shot('menu')
    await button(page, '检查图标').click()
    const modal = page.getByRole('dialog', { name: '移动端图标检查' })
    await expect(modal.getByText('当前版本缺少 17 个图标')).toBeVisible()
    await shot('missing')
    const last = modal.getByText('字典 · 模拟支付方式15 · pay_type')
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
    await expect(button(modal, '重新检查')).toBeInViewport()
    await button(modal, '重新检查').click()
    await expect.poll(() => state.pages.length).toBe(6)
    await page.goto('/#/pages/finance/import')
    await button(page, '默认类型').click()
    const picker = page.getByRole('dialog', { name: '选择默认类型' })
    await expect(picker).toBeVisible()
    const images = page.locator('[aria-label="选择默认类型"] .category-option .category-icon-image img')
    await expect(images).toHaveCount(expense.length)
    await expect.poll(() => images.evaluateAll(list => list.every(image => image.complete && image.naturalWidth > 0))).toBe(true)
    await expect(picker.locator('.category-icon-dot')).toHaveCount(0)
    await shot('expense')
    await button(picker, '工作').click()
    await expect(button(page, '默认类型')).toHaveText('工作')
  })
}
