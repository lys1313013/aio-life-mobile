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

async function setup(page, apiMock, [label, path, resource, query], count = 5, pinnedCount = 1) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: String(9007199254740993n + BigInt(i)), name: label + i, isPinned: label !== '生活用品' && i < pinnedCount ? 1 : 0,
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
    'GET /api/membership/stats': ok({ activeCount: count, expiringCount: 0, renewingCount: 0, expiredCount: 0, expiringThisMonthCount: 0, renewingThisMonthCount: 0, monthlyAmount: count }),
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
      if (move.isPinned != null) item.isPinned = move.isPinned
      const boundary = rows.filter(row => row.isPinned === 1).length
      const slot = move.targetId == null ? boundary : rows.findIndex(row => row.id === move.targetId) + (move.after ? 1 : 0)
      rows.splice(slot, 0, item)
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

async function drag(page, panel, source, target, hint) {
  const handle = panel.locator('.order-handle')
  const start = await stableBox(handle.nth(source))
  const end = await stableBox(typeof target === 'number' ? handle.nth(target) : target)
  const session = await page.context().newCDPSession(page)
  const point = box => [{ x: start.x + start.width / 2, y: box.y + box.height / 2, id: 1 }]
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(start) })
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(end) })
  await expect(panel.locator('.order-dragging')).toHaveCount(1)
  if (hint) await expect(panel.locator('.order-hint')).toHaveText(hint)
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
}

for (const entry of cases) {
  const [label,,,, list] = entry
  test(label + '触屏排序保留长 ID、固定分组、保存互斥及失败回滚', async ({ page, apiMock }) => {
    if (label === '衣物') await page.setViewportSize({ width: 320, height: 720 })
    if (label === '衣物' || label === '生活用品') await page.emulateMedia({ colorScheme: 'dark' })
    const { state, panel, names } = await setup(page, apiMock, entry)
    const select = button(panel, '微调顺序：' + label + 1)
    await expect(panel.getByRole('button', { name: /^上移：|^下移：/ })).toHaveCount(0)
    if (label !== '生活用品') {
      await expect(panel.locator('.order-section-title')).toHaveText(['已固定', '未固定'])
      await select.click()
      await expect(button(panel, '固定到首页：' + label + 1)).toBeEnabled()
      await select.click()
      const pinned = panel.locator('.order-group').first().locator('.order-name')
      await drag(page, panel, 1, 0, '松开即可固定到首页')
      await expect(pinned).toHaveText([label + 1, label + 0])
      await expect(panel.locator('.order-hint')).not.toHaveText('保存中')
      await drag(page, panel, 0, panel.locator('.order-section').last(), '松开即可取消固定')
      await expect(pinned).toHaveText([label + 0])
      await expect(names.nth(1)).toHaveText(label + 1)
      await expect(panel.locator('.order-hint')).not.toHaveText('保存中')
      expect(state.moves).toEqual([
        { id: '9007199254740994', targetId: '9007199254740993', after: false, isPinned: 1 },
        { id: '9007199254740994', targetId: '9007199254740995', after: false, isPinned: 0 },
      ])
    } else {
      await expect(panel.locator('.order-section')).toHaveCount(0)
    }
    let release
    state.pending = new Promise(resolve => { release = resolve })
    await drag(page, panel, 1, 3)
    await expect(panel.getByText('保存中', { exact: true })).toBeVisible()
    await expect(names.nth(3)).toHaveText(label + 1)
    await expect(button(panel, '拖动排序：' + label + 1)).toBeDisabled()
    await button(panel, '拖动排序：' + label + 1).press('ArrowUp')
    release()
    await expect(panel.getByText('保存中', { exact: true })).toHaveCount(0)
    const pin = label === '生活用品' ? {} : { isPinned: 0 }
    expect(state.moves.at(-1)).toEqual({ id: '9007199254740994', targetId: '9007199254740996', after: true, ...pin })
    expect(state.moves).toHaveLength(label === '生活用品' ? 1 : 3)
    await expect(names.nth(1)).toHaveText(label + 2)
    await page.screenshot({ path: 'artifacts/item-order/' + label + '.png' })
    state.reject = true
    await select.click()
    await expect(panel.getByRole('button', { name: /^上移：|^下移：/ })).toHaveCount(2)
    state.pending = new Promise(resolve => { release = resolve })
    await button(panel, '上移：' + label + 1).click()
    await expect(button(panel, '上移：' + label + 1)).toBeDisabled()
    await expect(names.nth(2)).toHaveText(label + 1)
    release()
    await expect(page.getByText('模拟排序保存失败')).toBeVisible()
    await expect(names.nth(3)).toHaveText(label + 1)
    await button(panel, '完成').click()
    await expect(panel).toHaveCount(0)
    await expect(page.locator(list).nth(1)).toHaveText(label + 2)
    await page.reload()
    await expect(page.locator(list).nth(1)).toHaveText(label + 2)
  })
}

test('三条固定订阅可互换，跨组失败恢复原组，鼠标拖出后刷新保留顺序和固定状态', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 440, height: 870 })
  const { state, panel, names } = await setup(page, apiMock, cases[2], 6, 3)
  const pinned = panel.locator('.order-group').first().locator('.order-name')
  const normal = panel.locator('.order-group').last().locator('.order-name')
  await drag(page, panel, 2, 0)
  await expect(pinned).toHaveText(['订阅2', '订阅0', '订阅1'])
  await drag(page, panel, 1, 2)
  await expect(pinned).toHaveText(['订阅2', '订阅1', '订阅0'])
  state.reject = true
  await drag(page, panel, 3, 1, '松开即可固定到首页')
  await expect(page.getByText('模拟排序保存失败')).toBeVisible()
  await expect(pinned).toHaveText(['订阅2', '订阅1', '订阅0'])
  await expect(normal).toHaveText(['订阅3', '订阅4', '订阅5'])
  const start = await stableBox(button(panel, '拖动排序：订阅0'))
  const end = await stableBox(button(panel, '拖动排序：订阅4'))
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(end.x + end.width / 2, end.y + end.height * 0.75, { steps: 8 })
  await expect(panel.locator('.order-drop')).toBeVisible()
  await page.mouse.up()
  await expect(normal).toHaveText(['订阅3', '订阅4', '订阅0', '订阅5'])
  await expect(names).toHaveCount(6)
  await button(panel, '完成').click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator('.member-page-active [aria-label="已固定到首页"]')).toHaveCount(2)
  await page.reload()
  await button(page, '调整订阅顺序').click()
  await expect(pinned).toHaveText(['订阅2', '订阅1'])
  await expect(normal).toHaveText(['订阅3', '订阅4', '订阅0', '订阅5'])
  expect(state.moves.map(move => move.isPinned)).toEqual([1, 1, 1, 0])
})

test('仅一条订阅也能在空分组之间来回拖动，点按微调支持同位置换组', async ({ page, apiMock }, info) => {
  const { state, panel } = await setup(page, apiMock, cases[2], 1, 0)
  const empty = panel.locator('.order-empty')
  await expect(empty).toHaveText('拖到这里固定到首页')
  await page.screenshot({ path: info.outputPath('empty-pinned.png') })
  await drag(page, panel, 0, empty, '松开即可固定到首页')
  await expect(empty).toHaveText('拖到这里取消固定')
  await drag(page, panel, 0, empty, '松开即可取消固定')
  await expect(empty).toHaveText('拖到这里固定到首页')
  await button(panel, '微调顺序：订阅0').click()
  await button(panel, '固定到首页：订阅0').click()
  await expect(empty).toHaveText('拖到这里取消固定')
  await button(panel, '取消固定：订阅0').click()
  await expect(empty).toHaveText('拖到这里固定到首页')
  const pin = { id: '9007199254740993', after: true, isPinned: 1 }
  const unpin = { id: '9007199254740993', after: false, isPinned: 0 }
  await expect.poll(() => state.moves).toEqual([pin, unpin, pin, unpin])
})

test('固定项占满设备首屏时，按住手柄滚到空组，补齐分界后不漏项', async ({ page, apiMock }, info) => {
  const { state, panel, names } = await setup(page, apiMock, cases[0], 33, 32)
  await expect(names).toHaveCount(30)
  const scroll = await stableBox(panel.locator('.order-scroll'))
  const start = await stableBox(button(panel, '拖动排序：设备0'))
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2, scroll.y + scroll.height - 12, { steps: 10 })
  await expect(panel.locator('.order-over')).toBeInViewport({ timeout: 16000 })
  await page.screenshot({ path: info.outputPath('drag-to-empty.png') })
  expect(state.pages).toEqual([1])
  await page.mouse.up()
  await expect(names).toHaveCount(33)
  await expect(panel.locator('.order-group').last().locator('.order-name')).toHaveText(['设备0', '设备32'])
  await expect(names.nth(30)).toHaveText('设备31')
  await expect.poll(() => state.moves).toEqual([
    { id: '9007199254740993', isPinned: 0, after: false, targetId: '9007199254741025' },
  ])
  expect(state.pages).toEqual([1, 2])
})

test('跨组时触摸被取消，不提交且能立即重新拖动', async ({ page, apiMock }, info) => {
  const { state, panel, names } = await setup(page, apiMock, cases[2], 5, 3)
  const start = await stableBox(button(panel, '拖动排序：订阅4'))
  const end = await stableBox(button(panel, '拖动排序：订阅1'))
  const cdp = await page.context().newCDPSession(page)
  const point = box => [{ id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(start) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(end) })
  await expect(panel.locator('.order-hint')).toHaveText('松开即可固定到首页')
  await page.screenshot({ path: info.outputPath('drop-pin.png') })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await cdp.detach()
  await expect(panel.locator('.order-dragging')).toHaveCount(0)
  await expect(names).toHaveText(['订阅0', '订阅1', '订阅2', '订阅3', '订阅4'])
  expect(state.moves).toEqual([])
  await drag(page, panel, 2, 1)
  await expect(names.nth(1)).toHaveText('订阅2')
  await expect.poll(() => state.moves.length).toBe(1)
})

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
    await button(panel, '完成').click()
    await expect(panel).toHaveCount(0)
    await button(page, category).click()
    await expect(page.locator(list)).toHaveText([label + 1, label + 3])
    await button(page, '调整' + label + '顺序').click()
    await expect(names).toHaveCount(2)
    await waitForMotion(page)
    await drag(page, panel, 1, 0)
    await expect(names).toHaveText([label + 3, label + 1])
    await button(panel, '完成').click()
    await expect(panel).toHaveCount(0)
    await button(page, '全部').click()
    await expect(page.locator(list)).toHaveText([0, 3, 1, 2, 4].map(i => label + i))
    expect(state.moves).toEqual([{ id: '9007199254740996', targetId: '9007199254740994', after: false, isPinned: 0 }])
    // 本分类没有已固定记录，其他分类已经固定的仍留在前面。
    await button(page, category).click()
    await button(page, '调整' + label + '顺序').click()
    await expect(names).toHaveCount(2)
    await waitForMotion(page)
    await drag(page, panel, 1, panel.locator('.order-empty'), '松开即可固定到首页')
    await expect(panel.locator('.order-group').first().locator('.order-name')).toHaveText([label + 1])
    await button(panel, '完成').click()
    await expect(panel).toHaveCount(0)
    await button(page, '全部').click()
    await expect(page.locator(list)).toHaveText([0, 1, 3, 2, 4].map(i => label + i))
    await button(page, '调整' + label + '顺序').click()
    await expect(panel.locator('.order-group').first().locator('.order-name')).toHaveText([label + 0, label + 1])
    expect(state.moves.at(-1)).toEqual({ id: '9007199254740994', after: true, isPinned: 1 })
  })
}

test('衣物排序封面可重试，缺图按分类展示，微调长名称时手柄和文字不相挤', async ({ page, apiMock }, info) => {
  const fileId = 'b3863ef5-d24e-4120-964e-9cc49f01c880'
  const entries = [
    ['运动鞋', 'shoe', '复古低帮运动鞋', '雾蓝', '41'],
    ['夹克', 'jacket', '休闲工装夹克', '浅橄榄绿', 'L'],
    ['连衣裙', 'lucide-lab:dress', '法式收腰连衣裙', '玫瑰粉', 'M'],
    ['衬衫', 'shirt', '牛津纺长袖衬衫', '天蓝', 'L'],
    ['薄针织衫', 'lucide-lab:sweater', '圆领羊绒针织衫', '杏黄', 'S'],
    ['牛仔裤', 'pants', '高腰直筒牛仔裤', '水洗蓝', '28'],
    ['手提包', 'lucide-lab:bag-hand', '通勤手提包', '莓红', '大号'],
    ['卫衣', 'shirt', '宽松连帽卫衣', '浅紫', 'M'],
    ['风衣', 'icon-park-outline:women-coat', '双排扣长款风衣', '米白', 'L'],
  ]
  const categories = entries.map(([name, icon], i) => ({ id: String(i + 1), name, icon, preset: true, children: [] }))
  const rows = entries.map(([, , name, color, size], i) => ({
    name, color, size, categoryId: categories[i].id, id: String(9007199254740993n + BigInt(i)), isPinned: i < 2 ? 1 : 0,
    purchasePrice: 299, rating: 0, status: '1', season: ['春', '秋'],
  }))
  const longName = '同款不同配色的轻量运动鞋'.repeat(3)
  rows.push({ ...rows[0], name: longName, id: '9007199254741099', isPinned: 0, fileId })
  let available = false
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'order-cover-fixture'))
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '测试用户', roles: [] }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/wardrobe/categories': ok(categories),
    'GET /api/wardrobe/items': req => ok(wardrobePage(rows, req)),
    ['GET /api/file/preview/' + fileId]: () => available
      ? { contentType: 'image/png', body: require('node:fs').readFileSync(require.resolve('../../src/static/book.png')) }
      : { status: 400 },
  })
  await page.setViewportSize({ width: 440, height: 870 })
  await page.goto('/#/pages/goods/wardrobe')
  await button(page, '调整衣物顺序').click()
  const panel = page.getByRole('dialog', { name: '调整衣物顺序' })
  await expect(panel.locator('.order-art')).toHaveCount(entries.length)
  await waitForMotion(page)
  await page.screenshot({ path: info.outputPath('order-presets.png') })
  await page.setViewportSize({ width: 320, height: 720 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(panel).toHaveClass(/modal-panel-dark/)
  const retry = button(panel, '重试加载' + longName + '照片')
  await expect(retry).toBeVisible()
  const last = panel.locator('.order-row').filter({ hasText: longName })
  const height = (await stableBox(last)).height
  available = true
  await retry.click()
  const target = button(panel, '微调顺序：' + longName)
  await expect(panel.locator('.order-photo')).toBeVisible()
  await expect(panel.locator('.image-placeholder')).toHaveCount(0)
  await expect(target).toHaveAttribute('aria-expanded', 'false')
  await target.click()
  const controls = panel.locator('.order-steps')
  const box = await stableBox(last)
  expect(box.height).toBe(height)
  const title = await stableBox(last.locator('.order-name'))
  const detail = await stableBox(last.locator('.order-detail'))
  expect(title.x + title.width).toBeLessThanOrEqual((await stableBox(controls)).x)
  expect(title.y).toBeGreaterThanOrEqual(box.y)
  expect(detail.y + detail.height).toBeLessThanOrEqual(box.y + box.height)
  await page.screenshot({ path: info.outputPath('order-narrow.png') })
})
