const { test, expect } = require('./support/test')
const { wardrobePage } = require('./support/wardrobe-page')
const { stableBox } = require('./support/geometry')
const { waitForMotion } = require('./support/motion')
const { attachmentKey } = require('./fixtures')
const ok = (data) => ({ json: { code: 0, message: null, data } })
const fail = (message) => ({ json: { code: 1, message, data: null } })
const button = (ctx, name) => ctx.getByRole('button', { name, exact: true })
const out = 'artifacts/wardrobe-outfits/'
const rows = [
  ['深蓝外套', '5'],
  ['卡其长裤', '2'],
  ['皮鞋', '3'],
  ['珍珠项链', '261219040000001201'],
  ['金戒指', '261219040000001206'],
  ['银戒指', '261219040000001206'],
  ['棕色手提包', '261219040000001100'],
  ['棉麻衬衫', '1'],
  ['腕表', '403'],
  ['无图手镯', '261219040000001205'],
  ['手工腕表', '900719925474099399'],
].map(([name, categoryId], i) => ({
  id: '92233720368547757' + String(i).padStart(2, '0'),
  name,
  categoryId,
  fileId: i >= 9 ? null : attachmentKey(i + 72),
  status: '1',
  rating: 0,
  isPinned: 0,
  season: ['春', '秋'],
}))
const directory = [
  ['1', '上衣'],
  ['2', '下装'],
  ['3', '鞋子'],
  ['5', '外套'],
  ['4', '配饰'],
  ['403', '手表', '4'],
  ['261219040000001100', '包袋'],
  ['261219040000001200', '首饰'],
  ['261219040000001201', '项链', '261219040000001200'],
  ['261219040000001206', '戒指', '261219040000001200'],
  ['261219040000001205', '手镯', '261219040000001200'],
  ['900719925474099398', '手作'],
  ['900719925474099399', '手表', '900719925474099398'],
].map(([id, name, parentId]) => ({ id, name, parentId: parentId ?? null, preset: !id.startsWith('9007'), children: [] }))
const categories = directory.filter(row => !row.parentId).map(row => ({
  ...row,
  children: directory.filter(child => child.parentId === row.id),
}))
const images = [
  '<path fill="#253448" d="M33 8 13 18 3 78 17 81 24 45 21 92H79L76 45 83 81 97 78 87 18 67 8Z"/><path d="M33 8 50 31 67 8M50 31V92M57 35H70V49H57Z" stroke="#c2b49a" fill="none"/>',
  '<path fill="#aa9276" d="M23 3H77L82 95 55 97 50 36 45 97 18 95Z"/><path stroke="#dbc4af" fill="none" d="M23 11H77M50 11V29M28 23 40 13M60 13 72 23"/>',
  '<path fill="#4c392e" d="M9 27 25 34 46 28 61 42 Q94 45 94 60 L90 68H8Z"/><path d="M8 68H90" stroke="#201d19" stroke-width="4"/>',
  '<path d="M8 12Q50 162 92 12" fill="none" stroke="#b29954" stroke-width="4"/><circle cx="50" cy="85" r="8" fill="white" stroke="#b29954" />',
  '<circle cx="50" cy="52" r="31" stroke="#bd9247" stroke-width="12" fill="none"/>',
  '<circle cx="50" cy="52" r="30" stroke="#999b9d" stroke-width="10" fill="none"/><circle cx="50" cy="22" r="10" fill="white" />',
  '<rect x="31" y="10" width="38" height="65" rx="17" fill="none" stroke="#78513a" stroke-width="5"/><rect x="8" y="34" width="84" height="56" rx="6" fill="#81553b"/><path d="M10 48H90M48 46V57" stroke="#d8b574" stroke-width="4"/>',
  '<path fill="#9bb0bc" d="M33 8 5 27 14 48 23 42 23 90H77V42L86 48 95 27 67 8Q50 25 33 8Z"/>',
  '<rect x="37" y="2" width="26" height="96" rx="5" fill="#83573c"/><circle cx="50" cy="50" r="26" fill="#fff" stroke="#c3b08a" stroke-width="6"/>',
].map(
  (shape) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200"><rect width="100" height="100" rx="6" fill="#e7e3db"/>' +
    shape +
    '</svg>',
)
const lookId = '900719925474099375',
  copyId = '900719925474099376'
function describe(body, id, version) {
  return {
    ...body,
    id,
    version,
    items: body.items.map(({ itemId, ...rest }) => ({
      ...rest,
      item: rows.find((row) => row.id === itemId),
    })),
  }
}

async function setup(page, apiMock, width = 390, height = 844, theme = 'dark') {
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ colorScheme: theme })
  await page.addInitScript(() =>
    localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-outfit-fixture'),
  )
  const state = {
    looks: [],
    writes: [],
    queries: [],
    failure: false,
    pagingError: false,
    wardrobeReads: 0,
    errors: [],
  }
  page.on('pageerror', (e) => state.errors.push(e.message))
  const menu = { path: '/wardrobe', meta: { menuId: 'wardrobe', title: '衣橱' } }
  const handlers = {
    'GET /api/user/info': ok({ id: '1', nickname: '测试' }),
    'GET /api/menu/visuals': ok({
      menus: [{ menuId: 'wardrobe', path: '/wardrobe', title: '衣橱', icon: 'ant-design:skin-outlined' }],
      cards: {},
      bindingRequiredPaths: [],
    }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/all': ok([menu]),
    'GET /api/wardrobe/categories': ok(categories),
    'GET /api/wardrobe/items': (req) => {
      state.wardrobeReads++
      return ok(wardrobePage(rows, req))
    },
    'GET /api/wardrobe/outfits': (req) => {
      const p = new URL(req.url()).searchParams,
        n = Number(p.get('page')),
        size = Number(p.get('pageSize'))
      state.queries.push(p)
      if (n === 2 && state.pagingError) return fail('读取下一页失败')
      const selected = state.looks.filter(
        (row) =>
          (!p.get('itemId') || row.items.some((i) => i.item.id === p.get('itemId'))) &&
          (!p.get('keyword') || row.name.includes(p.get('keyword'))) &&
          (!p.has('season') || p.getAll('season').some((s) => row.season?.includes(s))),
      )
      const filtered = selected.filter((row) => !p.get('scene') || row.scene === p.get('scene'))
      return ok({
        items: filtered.slice((n - 1) * size, n * size),
        total: filtered.length,
        scenes: n === 1 ? [...new Set(selected.map((row) => row.scene).filter(Boolean))] : null,
      })
    },
    'POST /api/wardrobe/outfits': (req) => {
      const data = req.postDataJSON()
      state.writes.push(data)
      if (state.failure) return fail('保存失败，请重试')
      const row = describe(data, state.looks.length ? copyId : lookId, 1)
      state.looks.unshift(row)
      return ok(row)
    },
  }
  rows.forEach((row, i) => {
    handlers['GET /api/wardrobe/items/' + row.id] = ok(row)
    if (row.fileId)
      handlers['GET /api/file/preview/' + row.fileId] = { contentType: 'image/svg+xml', body: images[i] }
  })
  for (const id of [lookId, copyId]) {
    const path = '/api/wardrobe/outfits/' + id
    handlers['GET ' + path] = () => ok(state.looks.find((row) => row.id === id))
    handlers['PUT ' + path] = (req) => {
      const change = req.postDataJSON()
      state.writes.push(change)
      const row = state.looks.find((v) => v.id === id)
      if (row.version !== change.version || state.failure) return fail('搭配已更新或不存在，请重新打开')
      Object.assign(
        row,
        change.items ? describe(change, id, change.version + 1) : { ...change, version: change.version + 1 },
      )
      return ok(row)
    }
    handlers['DELETE ' + path] = (req) => {
      const version = new URL(req.url()).searchParams.get('version')
      if (String(state.looks.find((v) => v.id === id)?.version) !== version) return fail('版本错误')
      state.looks = state.looks.filter((v) => v.id !== id)
      return ok(null)
    }
  }
  apiMock(handlers)
  await page.goto('/#/pages/goods/wardrobe')
  await expect(button(page, '搭配')).toBeVisible()
  return state
}
async function studio(page) {
  await button(page, '搭配').click()
  await expect(page.getByText('暂无搭配', { exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: '场景筛选' })).toHaveCount(0)
  await button(page, '新增').click()
  await expect(page).toHaveURL(/wardrobe-outfit/)
  await expect(page.locator('.outfit-stock .choice')).toHaveCount(rows.length)
  await waitForMotion(page)
}
async function pick(page, i) {
  await button(page.locator('.outfit-stock'), rows[i].name).click()
}
async function shoot(page, name) {
  await waitForMotion(page)
  await page.screenshot({ path: out + name + '.png' })
}

test('搭配从衣橱进入，两种排版、场景、失败重试、编辑和删除', async ({ page, apiMock }) => {
  test.setTimeout(65000)
  const state = await setup(page, apiMock)
  await expect(page.locator('.wardrobe-page-active .item-title').first()).toBeVisible()
  await shoot(page, 'entry')
  await studio(page)
  await expect(button(page, '保存')).toBeDisabled()
  await expect(page.getByText('本地照片')).toHaveCount(0)
  await shoot(page, 'empty')
  const group = page.getByRole('group', { name: '衣物类型', exact: true })
  await expect(group.getByRole('button')).toHaveText([
    '全部', '上衣', '下装', '鞋子', '外套', '配饰 / 手表', '包袋', '项链', '戒指', '手镯', '手作 / 手表',
  ])
  await button(group, '手作 / 手表').click()
  await expect(page.locator('.outfit-stock .choice-name')).toHaveText(['手工腕表'])
  await button(group, '上衣').click()
  await expect(page.locator('.outfit-stock .choice-name')).toHaveText(['棉麻衬衫'])
  await button(group, '外套').click()
  await expect(page.locator('.outfit-stock .choice-name')).toHaveText(['深蓝外套'])
  await button(page, '选择鞋').click()
  await expect(page.locator('.outfit-stock .choice')).toHaveCount(1)
  await pick(page, 2)
  await button(page, '选择上衣').click()
  await pick(page, 0)
  await button(page, '选择下装').click()
  await pick(page, 1)
  await button(group, '项链').click()
  await pick(page, 3)
  await button(group, '戒指').click()
  for (const i of [4, 5]) await pick(page, i)
  await button(group, '包袋').click()
  await pick(page, 6)
  const board = page.locator('#outfit-board')
  await expect(board.locator('.piece')).toHaveCount(7)
  await shoot(page, 'wear')
  await button(page, '自由平铺').click()
  await shoot(page, 'flat-auto')
  await button(board, rows[0].name).click()
  await button(page, '旋转').click()
  await shoot(page, 'flat')
  await button(page, '取景').click()
  await expect(page.getByRole('dialog', { name: '取景' })).toBeVisible()
  await button(page, '确定').click()
  await button(page, '保存').click()
  const dialog = page.getByRole('dialog', { name: '保存搭配' })
  await dialog.getByRole('textbox', { name: '名称' }).fill('珍珠通勤')
  await button(dialog, '适用季节春').click()
  await button(dialog, '适用季节秋').click()
  await button(dialog, '其他').click()
  await dialog.getByRole('textbox', { name: '自定义场景' }).fill(' 朋友聚会 ')
  await shoot(page, 'save')
  state.failure = true
  await button(dialog, '保存搭配').click()
  await expect(dialog.getByText('保存失败，请重试')).toBeVisible()
  state.failure = false
  await button(dialog, '保存搭配').click()
  await expect(button(page, '打开搭配珍珠通勤')).toBeVisible()
  expect(state.writes).toHaveLength(2)
  const saved = state.writes.at(-1)
  expect(saved).toMatchObject({
    name: '珍珠通勤',
    scene: '朋友聚会',
    season: ['春', '秋'],
    displayMode: 'FLAT',
  })
  expect(saved.items.map((i) => i.itemId)).toEqual([2, 0, 1, 3, 4, 5, 6].map((i) => rows[i].id))
  expect(saved.items[1].flatLayout.manual).toBe(true)
  expect(saved.items[1].wearLayout.manual).toBe(false)
  expect(Object.keys(saved.items[1]).sort()).toEqual(['flatLayout', 'itemId', 'wearLayout'])
  await shoot(page, 'shelf')
  await button(page, '朋友聚会').click()
  await expect.poll(() => state.queries.at(-1)?.get('scene')).toBe('朋友聚会')
  await button(page, '打开搭配珍珠通勤').click()
  await expect(board.locator('.piece')).toHaveCount(7)
  await button(page, '保存').click()
  await button(dialog, '其他').click()
  await button(dialog, '保存搭配').click()
  await expect(button(page, '打开搭配珍珠通勤')).toBeVisible()
  expect(state.writes.at(-1)).toEqual({ version: 1, scene: null })
  await expect(page.getByRole('group', { name: '场景筛选' })).toHaveCount(0)
  await button(page, '珍珠通勤更多操作').click()
  await button(page, '删除').click()
  await button(page, '确定').click()
  await expect(page.getByText('暂无搭配', { exact: true })).toBeVisible()
  expect(state.errors).toEqual([])
})

test.describe('触屏操作', () => {
  test.use({ hasTouch: true })
  test('衣物长按拖入，替换，双指缩放与中断保护，拖出移除后可撤销', async ({ page, apiMock }) => {
    test.setTimeout(65000)
    const state = await setup(page, apiMock, 390, 844, 'light')
    await studio(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, ...points) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
    const board = page.locator('#outfit-board')
    const area = await stableBox(board)
    const x = area.x + area.width / 2,
      y = area.y + area.height * 0.22
    const away = [x, area.y + area.height + 24]
    const item = button(page.locator('.outfit-stock'), rows[0].name)
    const thumb = await stableBox(item)
    await touch('touchStart', [thumb.x + 30, thumb.y + 30])
    await expect(page.locator('.floating-photo')).toBeVisible()
    await touch('touchMove', [x, y])
    await touch('touchEnd')
    await expect(button(board, rows[0].name)).toHaveCount(1)
    await button(board, rows[0].name).tap()
    await expect(button(page, '继续添加')).toBeVisible()
    await button(page.locator('.outfit-stock'), rows[7].name).tap()
    const piece = button(board, rows[7].name)
    await expect(piece).toHaveCount(1)
    await expect(board.locator('.piece')).toHaveCount(1)
    const original = await stableBox(piece)
    await touch('touchStart', [x - 20, y], [x + 20, y])
    await touch('touchMove', [x - 30, y], [x + 30, y])
    await touch('touchEnd')
    await expect.poll(async () => (await piece.boundingBox()).width).toBeGreaterThan(original.width + 20)
    const after = await stableBox(piece)
    const center = [after.x + after.width / 2, after.y + after.height / 2]
    await touch('touchStart', center)
    await touch('touchMove', away)
    await expect(page.locator('.floating-photo')).toBeVisible()
    await touch('touchCancel')
    await expect(piece).toHaveCount(1)
    await touch('touchStart', center)
    await touch('touchMove', away)
    await touch('touchMove', center)
    await touch('touchEnd')
    await expect(piece).toHaveCount(1)
    await touch('touchStart', center)
    await touch('touchMove', away)
    await touch('touchEnd')
    await expect(piece).toHaveCount(0)
    await button(page, '自由平铺').tap()
    await expect(board.locator('.piece')).toHaveCount(0)
    await button(page, '撤销').tap()
    await expect(piece).toHaveCount(1)
    await button(page, '重做').tap()
    await expect(piece).toHaveCount(0)
    expect(state.writes).toEqual([])
    expect(state.errors).toEqual([])
  })
})

const seed = () => {
  const pos = { x: 50, y: 50, w: 48, h: 48, z: 1, r: 0, manual: false, frame: null }
  return describe(
    {
      name: '周末',
      scene: '聚会',
      rating: 0,
      season: null,
      remark: null,
      displayMode: 'WEAR',
      items: [{ itemId: rows[0].id, wearLayout: pos, flatLayout: pos }],
    },
    lookId,
    1,
  )
}
test('三件自由平铺可从已保存的位置恢复错落构图，撤销后可重做', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 390, 844, 'light')
  const row = seed()
  const pos = row.items[0].flatLayout
  row.displayMode = 'FLAT'
  row.items = [2, 7, 1].map((index, i) => ({
    item: rows[index],
    wearLayout: { ...pos, z: i + 1 },
    flatLayout: { ...pos, x: [26, 74, 50][i], y: i === 2 ? 74 : 26, w: 45, h: 45, z: i + 1 },
  }))
  state.looks = [row]
  await button(page, '搭配').click()
  await button(page, '打开搭配周末').click()
  const board = page.locator('#outfit-board')
  const shoe = button(board, rows[2].name)
  const shirt = button(board, rows[7].name)
  const restore = button(page, '恢复排版')
  await expect(restore).toBeVisible()
  await waitForMotion(page)
  const offset = async () => (await stableBox(shirt)).y - (await stableBox(shoe)).y
  expect(Math.abs(await offset())).toBeLessThan(1)
  await restore.click()
  await expect(restore).toHaveCount(0)
  expect(await offset()).toBeGreaterThan((await stableBox(board)).height * 0.15)
  await button(page, '撤销').click()
  await expect(restore).toBeVisible()
  expect(Math.abs(await offset())).toBeLessThan(1)
  await button(page, '重做').click()
  await expect(restore).toHaveCount(0)
  await shoot(page, 'flat-three')
  expect(state.writes).toEqual([])
  expect(state.errors).toEqual([])
})

test('已有衣物进入搭配并反查，复制为新搭配保留排版', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 390, 844, 'light')
  state.looks = [seed()]
  await button(page.locator('.wardrobe-page-active'), '编辑衣物' + rows[0].name).click()
  await button(page, '相关搭配').click()
  await expect(button(page, '打开搭配周末')).toBeVisible()
  expect(state.queries.at(-1).get('itemId')).toBe(rows[0].id)
  await button(page.getByRole('dialog', { name: '相关搭配' }), '用它搭配').click()
  await expect(button(page.locator('#outfit-board'), rows[0].name)).toBeVisible()
  await button(page, '返回').click()
  await button(page, '放弃').click()
  await button(page, '取消').click()
  await button(page, '搭配').click()
  await button(page, '周末更多操作').click()
  await button(page, '复制为新搭配').click()
  await expect(page.locator('#outfit-board .piece')).toHaveCount(1)
  await button(page, '保存').click()
  await button(page, '保存搭配').click()
  await expect(button(page, '打开搭配周末 副本')).toBeVisible()
  expect(state.writes).toHaveLength(1)
  expect(state.writes[0].items[0]).toMatchObject({
    itemId: rows[0].id,
    wearLayout: { w: 48 },
    flatLayout: { w: 48 },
  })
  expect(state.writes[0].version).toBeUndefined()
  expect(state.errors).toEqual([])
})
test('搭配触底加载失败重试同页，最后一页停止，筛选不展示空场景', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 390, 844, 'dark')
  state.looks = Array.from({ length: 23 }, (_, i) => ({
    ...seed(),
    id: String(i + 1),
    name: '搭配' + i,
    scene: i === 22 ? '夜跑' : null,
  }))
  state.pagingError = true
  await button(page, '搭配').click()
  const scroll = page.locator('.outfit-shelf .look-info').first()
  await expect(scroll).toBeVisible()
  await expect(button(page, '夜跑')).toBeVisible()
  await scroll.hover()
  await page.mouse.wheel(0, 5700)
  await expect(button(page, '重试加载')).toBeVisible()
  state.pagingError = false
  await button(page, '重试加载').click()
  await expect(button(page, '打开搭配搭配22').first()).toBeVisible()
  await page.mouse.wheel(0, 4400)
  await waitForMotion(page)
  expect(state.queries.map((p) => p.get('page'))).toEqual(['1', '2', '2'])
  await button(page, '夜跑').click()
  await expect.poll(() => state.queries.at(-1).get('scene')).toBe('夜跑')
  await button(page, '筛选').click()
  const dialog = page.getByRole('dialog', { name: '筛选' })
  await button(dialog, '夏').click()
  await button(dialog, '确定').click()
  await expect(page.getByRole('group', { name: '场景筛选' })).toHaveCount(0)
  await expect(page.getByText('暂无搭配', { exact: true })).toBeVisible()
  expect(state.queries.at(-1).getAll('season')).toEqual(['夏'])
  expect(state.errors).toEqual([])
})

for (const [width, height, mode] of [
  [320, 568, 'light'],
  [820, 1024, 'dark'],
  [844, 390, 'light'],
  [1350, 850, 'light'],
]) {
  test('搭配工作区 ' + width + '×' + height + ' ' + mode, async ({ page, apiMock }) => {
    const state = await setup(page, apiMock, width, height, mode)
    await studio(page)
    for (const i of [0, 1, 2, 3, 4, 5, 6, 8]) await pick(page, i)
    const board = await stableBox(page.locator('#outfit-board'))
    expect(Math.abs(board.width - board.height)).toBeLessThan(2)
    const stock = await stableBox(page.locator('.outfit-stock'))
    await expect(button(page, '重做')).toBeInViewport({ ratio: 0.95 })
    expect(stock.y + stock.height).toBeLessThanOrEqual(height + 1)
    expect(stock.x + stock.width).toBeLessThanOrEqual(width + 1)
    await shoot(page, 'studio-' + width)
    await button(page, '保存').click()
    const modal = page.getByRole('dialog', { name: '保存搭配' })
    if (height >= 568) await expect(button(modal, '其他')).toBeInViewport({ ratio: 0.95 })
    await expect(button(modal, '保存搭配')).toBeInViewport()
    await shoot(page, 'dialog-' + width)
    expect(state.errors).toEqual([])
  })
}
