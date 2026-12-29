const { test, expect } = require('./support/test')
const { stableBox } = require('./support/geometry')
const { waitForMotion } = require('./support/motion')
const { wardrobePage } = require('./support/wardrobe-page')
const { deviceStatistics } = require('./support/device-statistics')

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
const ok = data => ({ json: { code: 0, message: null, data } })
const failed = message => ({ json: { code: 1, message, data: null } })
const button = (root, name) => root.getByRole('button', { name, exact: true })
const cases = [
  ['设备', 'goods/devices', '/device', '/device/query', '.device-page-active .goods-title'],
  ['衣物', 'goods/wardrobe', '/wardrobe/items', '/wardrobe/items', '.wardrobe-page-active .item-title'],
  ['订阅', 'member/index', '/membership', '/membership/list', '.member-page-active .member-title'],
  ['生活用品', 'goods/household', '/household/items', '/household/items', '.supply-title'],
]

async function setup(page, apiMock, [label, path, resource, query], count = 5) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: String(9007199254740993n + BigInt(i)), name: label + i, isPinned: label !== '生活用品' && i === 0 ? 1 : 0,
    type: i % 2 === 0 ? '81' : '82', categoryId: i % 2 === 0 ? '81' : '82',
    rating: 1, category: 'music', status: label === '订阅' ? 'active' : label === '生活用品' ? 1 : '1',
    spec: '测试规格', brand: '模拟品牌', purchaseDate: '2026-10-01', season: ['秋'], purchasePrice: 12,
    expiryDate: '2027-01-02', remainingDays: String(20 + i), monthlyAmount: 1, price: 1, billingCycle: 'month',
  }))
  const state = { rows, moves: [], pages: [], reject: false, pageFailure: false }
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'order-fixture'))
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '测试用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/menu/all': ok([]),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '81', dictLabel: '手机' }, { id: '82', dictLabel: '电脑' }] }),
    // 新库没有设备状态字典时，接口成功返回 null，列表仍可排序。
    'GET /api/sysDictType/getByDictType': ok(null),
    'GET /api/device/statistics': ok(deviceStatistics(rows)),
    'GET /api/wardrobe/categories': ok([{ id: '81', name: '上衣', children: [] }, { id: '82', name: '下装', children: [] }]),
    'GET /api/membership/stats': ok({ activeCount: count, expiringCount: 0, expiredCount: 0, expiringThisMonthCount: 0, monthlyAmount: count }),
    ['GET /api' + query]: req => {
      if (label === '订阅') return ok(rows)
      if (label === '衣物') return ok(wardrobePage(rows, req))
      const params = new URL(req.url()).searchParams
      const current = Number(params.get('page')), size = Number(params.get('pageSize'))
      state.pages.push(current)
      if (state.pageFailure) { state.pageFailure = false; return failed('模拟续页失败') }
      const matching = rows.filter(row => !params.get('type') || params.get('type') === row.type)
      return ok({ items: matching.slice((current - 1) * size, current * size), total: matching.length })
    },
    ['PUT /api' + resource + '/order']: async req => {
      const move = req.postDataJSON()
      state.moves.push(move)
      if (state.pending) await state.pending
      if (state.reject) { state.reject = false; return failed('模拟排序保存失败') }
      const [item] = rows.splice(rows.findIndex(row => row.id === move.id), 1)
      rows.splice(rows.findIndex(row => row.id === move.targetId) + (move.after ? 1 : 0), 0, item)
      return ok(rows.map(row => row.id))
    },
  })
  await page.goto('/#/pages/' + path)
  await button(page, '调整' + label + '顺序').click()
  const panel = page.getByRole('dialog', { name: '调整' + label + '顺序' })
  await expect(panel).toBeVisible()
  await waitForMotion(page)
  return { state, panel, names: panel.locator('.order-name') }
}

async function drag(page, panel, source, target) {
  const handle = panel.locator('.order-handle')
  const start = await stableBox(handle.nth(source))
  const end = await stableBox(handle.nth(target))
  const session = await page.context().newCDPSession(page)
  const point = y => [{ x: start.x + start.width / 2, y: y + start.height / 2, id: 1 }]
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(start.y) })
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(end.y) })
  await expect(panel.locator('.order-dragging')).toHaveCount(1)
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
}

for (const entry of cases) {
  const [label,,,, list] = entry
  test(label + '触屏排序保留长 ID、固定分组、保存互斥及失败回滚', async ({ page, apiMock }) => {
    if (label === '衣物') await page.setViewportSize({ width: 320, height: 720 })
    if (label === '衣物' || label === '生活用品') await page.emulateMedia({ colorScheme: 'dark' })
    const { state, panel, names } = await setup(page, apiMock, entry)
    if (label !== '生活用品') {
      await expect(button(panel, '上移：' + label + 1)).toBeDisabled()
      await drag(page, panel, 1, 0)
      await expect(panel.locator('.order-dragging')).toHaveCount(0)
      expect(state.moves).toEqual([])
    }
    let release
    state.pending = new Promise(resolve => { release = resolve })
    await drag(page, panel, 1, 3)
    await expect(panel.getByText('保存中', { exact: true })).toBeVisible()
    await expect(names.nth(3)).toHaveText(label + 1)
    await expect(button(panel, '上移：' + label + 1)).toBeDisabled()
    await button(panel, '拖动排序：' + label + 1).press('ArrowUp')
    release()
    await expect(panel.getByText('保存中', { exact: true })).toHaveCount(0)
    expect(state.moves).toEqual([{ id: '9007199254740994', targetId: '9007199254740996', after: true }])
    await expect(names.nth(1)).toHaveText(label + 2)
    await page.screenshot({ path: 'artifacts/item-order/' + label + '.png' })
    state.reject = true
    await button(panel, '上移：' + label + 1).click()
    await expect(page.getByText('模拟排序保存失败')).toBeVisible()
    await expect(names.nth(3)).toHaveText(label + 1)
    await button(panel, '关闭').click()
    await expect(panel).toHaveCount(0)
    await expect(page.locator(list).nth(1)).toHaveText(label + 2)
    await page.reload()
    await expect(page.locator(list).nth(1)).toHaveText(label + 2)
  })
}

test('排序面板触底失败只重试原页，跨页拖拽后停止续页', async ({ page, apiMock }) => {
  const { state, panel, names } = await setup(page, apiMock, cases[3], 21)
  state.pageFailure = true
  const scroll = await stableBox(panel.locator('.order-scroll'))
  await page.mouse.move(scroll.x + scroll.width / 2, scroll.y + scroll.height / 2)
  await page.mouse.wheel(0, 3000)
  await expect(panel.getByText('模拟续页失败')).toBeVisible()
  await button(panel, '重试加载').click()
  await expect(names).toHaveCount(21)
  await page.mouse.wheel(0, 3000)
  await expect(names.nth(20)).toBeInViewport()
  await drag(page, panel, 20, 18)
  await expect(names.nth(18)).toHaveText('生活用品20')
  await expect.poll(() => state.moves).toEqual([{ id: '9007199254741013', targetId: '9007199254741011', after: false }])
  expect(state.pages).toEqual([1, 2, 2])
})

for (const [entry, category] of [[cases[0], '电脑'], [cases[1], '下装']]) {
  const [label,,,, list] = entry
  test(label + '在分类内移动同步到全部，保留筛选外记录相对顺序', async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 768, height: 960 })
    const { panel, state, names } = await setup(page, apiMock, entry)
    await button(panel, '关闭').click()
    await expect(panel).toHaveCount(0)
    await button(page, category).click()
    await expect(page.locator(list)).toHaveText([label + 1, label + 3])
    await button(page, '调整' + label + '顺序').click()
    await expect(names).toHaveCount(2)
    await waitForMotion(page)
    await drag(page, panel, 1, 0)
    await expect(names).toHaveText([label + 3, label + 1])
    await button(panel, '关闭').click()
    await expect(panel).toHaveCount(0)
    await button(page, '全部').click()
    await expect(page.locator(list)).toHaveText([0, 3, 1, 2, 4].map(i => label + i))
    expect(state.moves).toEqual([{ id: '9007199254740996', targetId: '9007199254740994', after: false }])
  })
}
