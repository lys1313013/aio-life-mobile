const { test, expect } = require('./support/test')
const { waitForMotion } = require('./support/motion')
const { pullDown } = require('./gestures')
const XLSX = require('xlsx')
const path = '/system/wechat-bill-rules'
const id = '900719925474099401'
const typeId = '900719925474099399'
const types = [{ id: '81', dictLabel: '餐饮美食' }, { id: typeId, dictLabel: '交通出行', icon: 'mdi:bus', color: '#447de2' }]
const ok = data => ({ json: { code: 0, message: null, data } })
const failed = message => ({ json: { code: 1, message, data: null } })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const textbox = (page, name) => page.getByRole('textbox', { name, exact: true })
const shot = (page, name) => page.screenshot({ path: 'artifacts/wechat-bill-rules/' + name + '.png' })
function gate() {
  let release
  const promise = new Promise(resolve => { release = resolve })
  return { promise, release }
}
async function setup(page, apiMock, admin = true) {
  const state = { reads: 0, writes: [], rows: ['模拟城市轨道交通乘车服务有限公司', '滴滴出行', '模拟咖啡', '早餐铺', '便利店', '公交车']
    .map((keyword, i) => ({ keyword, goodsKeyword: i === 1 ? '打车' : '', transactionTypeKeyword: i === 1 ? '商户消费' : '', id: String(i + 1), expenseTypeId: i % 2 ? typeId : '81' })) }
  function save(request) {
    const body = request.postDataJSON()
    state.writes.push(body)
    return state.duplicate ? failed('该关键词已有规则') : ok({ id, ...body })
  }
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: admin ? ['admin'] : ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/menu/all': ok(admin ? [{ path, meta: { menuId: '1914', title: '微信账单分类' } }] : []),
    ['GET /api' + path + '/expense-types']: ok([...types, { id: '42', dictLabel: '模拟停用', isEnabled: 0 }]),
    ['GET /api' + path]: async () => {
      state.reads++
      const data = structuredClone(state.rows)
      if (state.hold) await state.hold.promise
      return state.fail ? failed('模拟加载失败') : ok(data)
    },
    ['POST /api' + path]: save,
    ['PUT /api' + path + '/' + id]: save,
    ['DELETE /api' + path + '/' + id]: () => { state.writes.push('delete'); return ok(null) },
    'GET /api/userDictType/getByDictType': req => ok({ dictDetailList:
      new URL(req.url()).searchParams.get('dictType') === 'exp_type' ? types : [{ id: '98', dictLabel: '微信', dictValue: '2' }] }),
    'GET /api/bill-import/wechat-rules': () => state.fail ? failed('读取规则失败') : ok([
      { id: '1', keyword: '滴滴出行科技', goodsKeyword: '打车', transactionTypeKeyword: '商户消费', expenseTypeId: 'hidden' },
      { id: '2', keyword: '滴滴出行', goodsKeyword: '打车', transactionTypeKeyword: '商户消费', expenseTypeId: typeId },
      { id: '3', keyword: '滴滴', goodsKeyword: '', transactionTypeKeyword: '', expenseTypeId: '81' },
    ]),
    'POST /api/expense/saveBatch': req => { state.writes.push(req.postDataJSON()); return ok(true) },
  })
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'bill-rule-fixture'))
  return state
}
test('普通账号不可管理分类规则', async ({page, apiMock}) => {
  const state = await setup(page, apiMock, false)
  await page.goto('/#/pages/admin/wechat-bill-rules')
  await expect(page.getByText('仅管理员可管理微信账单分类')).toBeVisible()
  expect(state.reads).toBe(0)
  await expect(button(page, '新增规则')).toHaveCount(0)
})
test('管理员从菜单维护规则，重复失败保留草稿，刷新慢响应不覆盖新增', async ({page, apiMock}) => {
  const state = await setup(page, apiMock)
  state.fail = true
  await page.goto('/#/pages/admin/directory')
  await button(page, '微信账单分类').click()
  await expect(page.getByText('模拟加载失败')).toBeVisible()
  state.fail = false
  await button(page, '重试').click()
  await expect(button(page, '编辑滴滴出行 · 商品说明「打车」 · 交易类型「商户消费」')).toBeVisible()
  await waitForMotion(page)
  state.hold = gate()
  await pullDown(page, '.mobile-page-scroll')
  await expect.poll(() => state.reads).toBe(3)
  await button(page, '新增规则').click()
  const name = textbox(page, '交易对方关键词')
  await button(page,'保存').click()
  await expect(page.getByText(/请至少填写一个匹配条件/)).toBeVisible()
  await name.fill(' 模拟打车 ')
  await textbox(page, '商品说明关键词').fill(' 快车 ')
  await textbox(page, '交易类型关键词').fill('消费')
  await button(page, '公共支出类型').click()
  await expect(button(page, '模拟停用')).toHaveCount(0)
  await expect(textbox(page, '搜索公共支出类型')).toHaveCount(0)
  await button(page, '交通出行').click()
  await expect(button(page, '公共支出类型').locator(':scope > .category-icon .category-icon-image')).toBeVisible()
  state.duplicate = true
  await button(page, '保存').click()
  await expect(page.getByText('该关键词已有规则')).toBeVisible()
  await expect(name).toHaveValue(' 模拟打车 ')
  state.duplicate = false
  await button(page, '保存').click()
  await expect(button(page, '编辑模拟打车 · 商品说明「快车」 · 交易类型「消费」')).toBeVisible()
  const response = page.waitForResponse(r => r.request().method() === 'GET' && r.url().endsWith(path))
  state.hold.release()
  await response
  await textbox(page, '搜索规则').fill('快车')
  await expect(button(page, '编辑滴滴出行 · 商品说明「打车」 · 交易类型「商户消费」')).toHaveCount(0)
  await button(page, '编辑模拟打车 · 商品说明「快车」 · 交易类型「消费」').click()
  await textbox(page, '商品说明关键词').clear()
  await textbox(page, '交易类型关键词').clear()
  await name.fill('模拟出租车')
  await button(page, '保存').click()
  await textbox(page, '搜索规则').clear()
  await button(page, '模拟出租车更多操作').click()
  await button(page.getByRole('dialog', { name: '规则操作', exact: true }), '删除').click()
  await expect(page.getByText(/删除「模拟出租车」/)).toBeVisible()
  await expect(page.getByText(/所有用户下次导入/)).toBeVisible()
  await waitForMotion(page)
  await shot(page, 'confirm')
  await button(page, '确定').click()
  await expect(button(page, '编辑模拟出租车')).toHaveCount(0)
  const create = { keyword: '模拟打车', goodsKeyword: '快车', transactionTypeKeyword: '消费', expenseTypeId: typeId }
  expect(state.writes).toEqual([create, create, { ...create, keyword: '模拟出租车', goodsKeyword: '', transactionTypeKeyword: '' }, 'delete'])
})
test('微信文件规则失败可重选，命中可见类型，保留原分类和退款', async ({page, apiMock}) => {
  const state = await setup(page, apiMock, false)
  await page.goto('/#/pages/finance/import')
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['交易时间','交易类型','交易对方','商品','收/支','金额','支付方式','当前状态','交易单号'],
    ['2026-10-01 01:02:03','商户消费','滴滴出行科技','打车','支出','￥99.00','零钱','已退款(￥72.60)','fixture-1'],
    ['2026-10-01 01:01:03','商户消费','模拟商店','滴滴出行','支出','￥12.00','零钱','支付成功','fixture-2'],
  ]), '模拟')
  async function choose() {
    const [file] = await Promise.all([page.waitForEvent('filechooser'), button(page,'选择文件').click()])
    await file.setFiles({ name: '微信支付账单.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, {type:'buffer', bookType:'xlsx'}) })
  }
  state.fail = true
  await choose()
  await expect(page.getByText('读取规则失败')).toBeVisible()
  state.fail = false
  await choose()
  await expect(button(page,'编辑').filter({hasText:'滴滴出行科技'})).toContainText('交通出行')
  await expect(page.getByText('读取规则失败')).toBeHidden()
  await shot(page,'preview')
  await button(page,'编辑').filter({hasText:'滴滴出行科技'}).click()
  const editor = page.getByRole('dialog', { name: '导入记录' })
  await expect(editor).toContainText('商户消费')
  await expect(editor).toContainText('交通出行')
  await button(editor,'保存预览').click()
  await expect(editor).toHaveCount(0)
  await button(page,'确认导入').click()
  await expect.poll(() => state.writes.length).toBe(1)
  expect(state.writes[0][0]).not.toHaveProperty('transactionType')
  expect(state.writes[0]).toMatchObject([
    { expenseTypeId: typeId, bookkeepingAmount: 26.4, transactionId: 'fixture-1', payTypeId: '98' },
    { expenseTypeId: '81' },
  ])
})
for (const width of [390,820,1440]) for (const theme of ['light','dark']) {
  test('规则列表和编辑 ' + width + ' ' + theme, async ({page, apiMock}) => {
    await page.setViewportSize({width,height:900})
    await page.emulateMedia({colorScheme:theme})
    const state = await setup(page, apiMock)
    state.hold = gate()
    await page.goto('/#/pages/admin/wechat-bill-rules')
    await expect(page.locator('.placeholder')).toHaveCount(12)
    const height = async () => (await page.locator('.page-state').last().boundingBox()).height
    const before = await height()
    state.hold.release()
    await expect(button(page, '编辑滴滴出行 · 商品说明「打车」 · 交易类型「商户消费」')).toBeVisible()
    await waitForMotion(page)
    expect(Math.abs(await height() - before)).toBeLessThan(before * 0.3)
    await shot(page, width + '-' + theme + '-list')
    await button(page, '编辑滴滴出行 · 商品说明「打车」 · 交易类型「商户消费」').click()
    await expect(button(page, '公共支出类型')).toContainText('交通出行')
    await waitForMotion(page)
    await shot(page, width + '-' + theme + '-edit')
    await button(page,'取消').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await textbox(page,'搜索规则').fill('滴滴')
    await expect(page.locator('.keyword')).toHaveCount(1)
    await textbox(page,'搜索规则').fill('无此规则')
    await expect(page.getByText('未找到匹配的规则')).toBeVisible()
  })
}
