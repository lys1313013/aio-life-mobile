const { test, expect } = require('./support/test')
const { wardrobePage } = require('./support/wardrobe-page')
const { pullDown } = require('./gestures')
const { dragSheet } = require('./support/filter-drag')
const { stableBox } = require('./support/geometry')
const { waitForMotion } = require('./support/motion')
const { expectPhoneConfirmation } = require('./support/confirmation')
const { expectRowActions } = require('./support/row-action-menu')
const spacing = require('../../src/styles/spacing.json')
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
].map((shape, i) => {
  // 长裤和鞋分别用竖图、横图，图片本身保留直角。
  const w = i === 2 ? 160 : 100
  const h = i === 1 ? 150 : 100
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}">
    <rect width="100%" height="100%" fill="#e7e3db"/>
    <g transform="translate(${(w - 100) / 2} ${(h - 100) / 2})">${shape}</g></svg>`
})
const lookId = '900719925474099375',
  copyId = '900719925474099376'
function describe(body, id, version) {
  return {
    ...body,
    id,
    hasCustomOrder: false,
    version,
    items: body.items.map(({ itemId, ...rest }) => ({
      ...rest,
      item: rows.find((row) => row.id === itemId),
    })),
  }
}

async function setup(page, apiMock, width = 390, height = 844, theme = 'dark', clothes = rows) {
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ colorScheme: theme })
  await page.addInitScript(() =>
    localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-outfit-fixture'),
  )
  const state = {
    looks: [],
    moves: [],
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
      return ok(wardrobePage(clothes, req))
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
          (!p.get('keyword') || row.name?.includes(p.get('keyword')) || row.scene?.some((s) => s.includes(p.get('keyword')))) &&
          (!p.has('season') || p.getAll('season').some((s) => row.season?.includes(s))),
      )
      const filtered = selected.filter((row) => !p.has('scene') || p.getAll('scene').some((s) => row.scene?.includes(s)))
      return ok({
        items: filtered.slice((n - 1) * size, n * size),
        total: filtered.length,
        scenes: n === 1 ? [...new Set(selected.flatMap((row) => row.scene ?? []))] : null,
      })
    },
    'PUT /api/wardrobe/outfits/order': req => {
      const move = req.postDataJSON()
      state.moves.push(move)
      if (state.failure) return fail('调整搭配失败')
      const [source] = state.looks.splice(state.looks.findIndex(row => row.id === move.id), 1)
      const target = state.looks.findIndex(row => row.id === move.targetId)
      state.looks.splice(target + (move.after ? 1 : 0), 0, source)
      state.looks.forEach(row => { row.hasCustomOrder = true })
      return ok(state.looks.map(row => row.id))
    },
    'POST /api/wardrobe/outfits': (req) => {
      const data = req.postDataJSON()
      state.writes.push(data)
      if (state.failure) return fail('保存失败，请重试')
      const row = describe(data, state.looks.length ? copyId : lookId, 1)
      if (!row.scene?.length) row.scene = null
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
      if (!row.scene?.length) row.scene = null
      return ok(row)
    }
    handlers['DELETE ' + path] = (req) => {
      const version = new URL(req.url()).searchParams.get('version')
      if (String(state.looks.find((v) => v.id === id)?.version) !== version) return fail('版本错误')
      state.looks = state.looks.filter((v) => v.id !== id)
      return ok(null)
    }
  }
  state.handlers = handlers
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
  await expect(button(page, '自由平铺')).toHaveAttribute('aria-pressed', 'true')
  await waitForMotion(page)
}
async function pick(page, i) {
  await button(page.locator('.outfit-stock'), rows[i].name).click()
}
async function shoot(page, name) {
  await waitForMotion(page)
  await page.screenshot({ path: out + name + '.png' })
}

function holdResponse(state, key) {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const original = state.handlers[key]
  state.handlers[key] = async req => {
    await pending
    return typeof original === 'function' ? original(req) : original
  }
  return release
}

for (const [width, height, theme] of [[440, 940, 'dark'], [820, 1024, 'light'], [1350, 850, 'dark']]) {
  test(`搭配分阶段加载骨架与衣物重试 ${width} ${theme}`, async ({ page, apiMock }) => {
    const state = await setup(page, apiMock, width, height, theme)
    await expect(page.locator('.wardrobe-page-active .item-title').first()).toBeVisible()
    await button(page, '搭配').click()
    await expect(page.getByText('暂无搭配', { exact: true })).toBeVisible()
    const releaseBoard = holdResponse(state, 'GET /api/wardrobe/categories')
    const stockKey = 'GET /api/wardrobe/items'
    state.handlers[stockKey] = fail('模拟衣物读取失败')
    const releaseStock = holdResponse(state, stockKey)
    // 使用衣橱首屏尚未缓存的附件，分别验证衣物列表和照片的加载状态。
    const fileId = attachmentKey(99)
    const photoKey = 'GET /api/file/preview/' + fileId
    state.handlers[photoKey] = { contentType: 'image/svg+xml', body: images[0] }
    const releasePhoto = holdResponse(state, photoKey)
    let releaseRetry
    try {
      await button(page, '新增').click()
      const board = page.locator('#outfit-board')
      const panel = page.locator('.outfit-stock')
      const placeholder = panel.locator('.choice-skeleton').first()
      await expect(button(page, '自由平铺')).toHaveAttribute('aria-pressed', 'true')
      await expect(board.locator('.skeleton-cover')).toBeVisible()
      await button(page, '穿着排列').click()
      await expect(board.locator('.slot-skeleton')).toHaveCount(3)
      await expect(placeholder).toBeInViewport()
      await expect(page.locator('.outfit-workspace .loading-track')).toHaveCount(0)
      await expect(button(panel, '新增衣物')).toHaveCount(0)
      await shoot(page, 'loading-' + width)
      const boardBox = await stableBox(board)
      const slotBox = await stableBox(board.locator('.slot-skeleton').first())
      const tileBox = await stableBox(placeholder)
      await expect(panel.getByRole('status', { name: '加载衣物' })).toBeVisible()
      releaseBoard()
      await expect(button(board, '选择上衣')).toBeVisible()
      expect(await stableBox(button(board, '选择上衣'))).toEqual(slotBox)
      await expect(placeholder).toBeVisible()
      await expect(panel.locator('.loading-track')).toHaveCount(0)
      releaseStock()
      const retry = button(panel, '重试加载衣物')
      await expect(retry).toBeVisible()
      state.handlers[stockKey] = req => ok(wardrobePage([{ ...rows[0], fileId }, ...rows.slice(1)], req))
      releaseRetry = holdResponse(state, stockKey)
      await retry.click()
      await expect(placeholder).toBeVisible()
      await expect(board.locator('.slot-skeleton')).toHaveCount(0)
      releaseRetry()
      await expect(panel.locator('.choice')).toHaveCount(rows.length)
      await expect(placeholder).toHaveCount(0)
      const first = button(panel, rows[0].name)
      await expect(first.locator('.skeleton-cover')).toBeVisible()
      releasePhoto()
      await expect(first.locator('.outfit-picture')).toBeVisible()
      await expect(first.locator('.skeleton-cover')).toHaveCount(0)
      expect(await stableBox(first)).toEqual(tileBox)
      expect(await stableBox(board)).toEqual(boardBox)
      await shoot(page, 'ready-' + width)
      expect(state.errors).toEqual([])
    } finally {
      releaseBoard()
      releaseStock()
      releaseRetry?.()
      releasePhoto()
    }
  })
}

test('搭配可以留空新增、补填和清空名称，列表和相关搭配隐藏空标题', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 390, 844, 'light')
  await studio(page)
  await pick(page, 0)
  const dialog = page.getByRole('dialog', { name: '保存搭配' })
  const name = dialog.getByRole('textbox', { name: '名称', exact: true })
  const open = button(page, '打开搭配')
  const board = page.locator('#outfit-board')
  await button(page, '保存').click()
  await expect(name).toHaveValue('')
  await button(dialog, '保存搭配').click()
  await expect(open).toBeVisible()
  expect(state.writes[0].name).toBeNull()
  await open.click()
  await expect(board.locator('.piece')).toHaveCount(1)
  await expect(button(page, '修改搭配名称').locator('.name-label')).toHaveCount(0)
  await button(page, '保存').click()
  await name.fill('通勤')
  await button(dialog, '保存搭配').click()
  await button(page, '打开搭配通勤').click()
  await expect(board.locator('.piece')).toHaveCount(1)
  await button(page, '保存').click()
  await expect(name).toHaveValue('通勤')
  await name.fill('')
  await button(dialog, '保存搭配').click()
  await expect(open).toBeVisible()
  expect(state.writes.slice(1)).toEqual([{ version: 1, name: '通勤' }, { version: 2, name: null }])
  await expect(button(page, '编辑搭配')).toHaveText('1 件')
  await expect(page.locator('.look-title')).toHaveCount(0)
  await shoot(page, 'unnamed')
  await button(page, '衣物').click()
  await button(page.locator('.wardrobe-page-active'), '编辑衣物' + rows[0].name).click()
  await button(page, '相关搭配').click()
  const related = page.getByRole('dialog', { name: '相关搭配' })
  await expect(button(related, '打开搭配')).toHaveText('1 件')
  await expect(related.locator('.related-info .title')).toHaveCount(0)
  expect(state.errors).toEqual([])
})

test('搭配从衣橱进入，两种排版、场景、失败重试、编辑和删除', async ({ page, apiMock }) => {
  test.setTimeout(65000)
  const state = await setup(page, apiMock)
  await expect(page.locator('.wardrobe-page-active .item-title').first()).toBeVisible()
  await shoot(page, 'entry')
  await studio(page)
  await expect(button(page, '保存')).toBeDisabled()
  await expect(page.getByText('本地照片')).toHaveCount(0)
  await shoot(page, 'empty')
  await button(page, '穿着排列').click()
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
  const rating = button(dialog, '喜爱度 5 颗红心')
  await expect(rating).toBeInViewport()
  await expect(dialog.getByRole('switch', { name: '固定到首页' })).toHaveCount(0)
  await rating.click()
  await expect(rating).toHaveAttribute('aria-pressed', 'true')
  await button(dialog, '适用季节春').click()
  await button(dialog, '适用季节秋').click()
  await button(dialog, '通勤').click()
  await button(dialog, '其他').click()
  await dialog.getByRole('textbox', { name: '自定义场景' }).fill('夜跑')
  await button(dialog, '添加场景').click()
  await expect(button(dialog, '夜跑')).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('textbox', { name: '自定义场景' }).fill(' 朋友聚会 ')
  await shoot(page, 'save')
  state.failure = true
  await button(dialog, '保存搭配').click()
  await expect(dialog.getByText('保存失败，请重试')).toBeVisible()
  await expect(rating).toHaveAttribute('aria-pressed', 'true')
  state.failure = false
  await button(dialog, '保存搭配').click()
  await expect(button(page, '打开搭配珍珠通勤')).toBeVisible()
  expect(state.writes).toHaveLength(2)
  const saved = state.writes.at(-1)
  expect(saved).toMatchObject({
    name: '珍珠通勤',
    rating: 5,
    scene: ['通勤', '夜跑', '朋友聚会'],
    season: ['春', '秋'],
    displayMode: 'FLAT',
  })
  expect(saved.items.map((i) => i.itemId)).toEqual([2, 0, 1, 3, 4, 5, 6].map((i) => rows[i].id))
  expect(saved.items[1].flatLayout.manual).toBe(true)
  expect(saved.items[1].wearLayout.manual).toBe(false)
  expect(Object.keys(saved.items[1]).sort()).toEqual(['flatLayout', 'itemId', 'wearLayout'])
  const card = button(page, '编辑搭配珍珠通勤')
  await expect(card).toHaveAccessibleDescription('喜爱度 5 颗红心')
  await expect(card.getByRole('img', { name: '喜爱度 5 颗红心' })).toBeVisible()
  await shoot(page, 'shelf')
  await button(page, '朋友聚会').click()
  await expect.poll(() => state.queries.at(-1)?.get('scene')).toBe('朋友聚会')
  const scenes = page.getByRole('group', { name: '场景筛选' })
  await button(scenes, '通勤').click()
  await expect.poll(() => state.queries.at(-1).getAll('scene')).toEqual(['朋友聚会', '通勤'])
  await expect(button(scenes, '朋友聚会')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(scenes, '通勤')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '打开搭配珍珠通勤').click()
  await expect(board.locator('.piece')).toHaveCount(7)
  await button(page, '保存').click()
  await expect(rating).toHaveAttribute('aria-pressed', 'true')
  await rating.click()
  await expect(rating).toHaveAttribute('aria-pressed', 'false')
  for (const label of ['通勤', '夜跑', '朋友聚会']) {
    await expect(button(dialog, label)).toHaveAttribute('aria-pressed', 'true')
    await button(dialog, label).click()
  }
  const listKey = 'GET /api/wardrobe/outfits'
  const readList = state.handlers[listKey]
  state.handlers[listKey] = fail('保存后刷新失败')
  await button(dialog, '保存搭配').click()
  const active = page.locator('.outfit-shelf .category-pager-active')
  const retry = button(active, '重试')
  await expect(retry).toBeVisible()
  await expect(active.locator('.look-title')).toHaveCount(0)
  await expect(button(scenes, '通勤')).toHaveAttribute('aria-pressed', 'true')
  state.handlers[listKey] = readList
  await retry.click()
  await expect(button(page, '打开搭配珍珠通勤')).toBeVisible()
  expect(state.writes.at(-1)).toEqual({ version: 1, scene: [], rating: 0 })
  await expect(card.getByRole('img', { name: /喜爱度/ })).toHaveCount(0)
  await expect(page.getByRole('group', { name: '场景筛选' })).toHaveCount(0)
  await button(page, '珍珠通勤更多操作').click()
  await button(page, '删除').click()
  await button(page, '确定').click()
  await expect(page.getByText('暂无搭配', { exact: true })).toBeVisible()
  expect(state.errors).toEqual([])
})

test.describe('触屏操作', () => {
  test.use({ hasTouch: true })
  test('搭配选中框贴合照片，排除横竖布局的留白', async ({ page, apiMock }) => {
    const state = await setup(page, apiMock, 390, 844, 'light')
    const look = seed()
    look.displayMode = 'FLAT'
    look.items = [
      { x: 26, y: 42, w: 30, h: 65, r: 2 },
      { x: 72, y: 70, w: 48, h: 20, r: -3 },
    ].map((layout, i) => ({
      item: rows[i + 1],
      wearLayout: look.items[0].wearLayout,
      flatLayout: { ...layout, z: i + 1, manual: true, frame: null },
    }))
    state.looks = [look]
    await button(page, '搭配').tap()
    await button(page, '打开搭配周末').tap()
    const board = page.locator('#outfit-board')
    for (const [i, axis] of [[1, 'height'], [2, 'width']]) {
      const piece = button(board, rows[i].name)
      const clip = piece.locator('.outfit-clip')
      await expect.poll(async () => (await piece.boundingBox())?.[axis] - (await clip.boundingBox())?.[axis]).toBeGreaterThan(20)
      const before = await stableBox(clip)
      await piece.tap()
      const highlight = piece.locator('.outfit-highlight')
      await expect(board.locator('.outfit-highlight')).toHaveCount(1)
      await expect(piece).toHaveCSS('border-width', '0px')
      await expect(highlight).toHaveCSS('border-width', spacing.micro + 'px')
      await expect(highlight).toHaveCSS('border-style', 'solid')
      expect(await stableBox(highlight)).toEqual(before)
      await shoot(page, 'selected-' + axis)
      await button(page, '放大').tap()
      await button(page, '旋转').tap()
      const after = await stableBox(clip)
      expect(after).not.toEqual(before)
      expect(await stableBox(highlight)).toEqual(after)
    }
    await button(board, rows[2].name).tap()
    await expect(board.locator('.outfit-highlight')).toHaveCount(0)
    expect(state.errors).toEqual([])
  })

  test('自由平铺按照片比例裁圆角，双指原地旋转可撤销并保存', async ({ page, apiMock }) => {
    const state = await setup(page, apiMock)
    await studio(page)
    for (const i of [0, 1, 2, 6]) await pick(page, i)
    const board = page.locator('#outfit-board')
    for (const [i, ratio] of [[0, 1], [1, 2 / 3], [2, 1.6]]) {
      const clip = button(board, rows[i].name).locator('.outfit-clip')
      await expect(clip).toHaveCSS('overflow', 'hidden')
      await expect(clip).toHaveCSS('border-radius', '8px')
      await expect.poll(() => clip.evaluate(el => el.clientWidth / el.clientHeight)).toBeCloseTo(ratio, 1)
    }
    await shoot(page, 'rounded-photos')
    const piece = button(board, rows[1].name)
    const box = await stableBox(piece)
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    const angle = () => piece.evaluate(el => {
      const m = new DOMMatrix(getComputedStyle(el).transform)
      return Math.atan2(m.b, m.a) * 180 / Math.PI
    })
    const before = await angle()
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
      { x: x - 24, y, id: 0 }, { x: x + 24, y, id: 1 },
    ] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
      { x, y: y - 24, id: 0 }, { x, y: y + 24, id: 1 },
    ] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(angle).toBeCloseTo(before + 90, 1)
    await button(page, '撤销').tap()
    await expect.poll(angle).toBeCloseTo(before, 1)
    await button(page, '重做').tap()
    await expect.poll(angle).toBeCloseTo(before + 90, 1)
    await button(page, '保存').tap()
    const modal = page.getByRole('dialog', { name: '保存搭配' })
    await shoot(page, 'rotated-preview')
    await button(modal, '保存搭配').tap()
    await expect.poll(() => state.writes.length).toBe(1)
    expect(state.writes[0].items.find(row => row.itemId === rows[1].id).flatLayout.r).toBeCloseTo(before + 90, 1)
    expect(state.errors).toEqual([])
  })

  test('衣物长按拖入，替换，双指缩放与中断保护，拖出移除后可撤销', async ({ page, apiMock }) => {
    test.setTimeout(65000)
    const state = await setup(page, apiMock, 390, 844, 'light')
    await studio(page)
    await button(page, '穿着排列').tap()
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
      scene: ['聚会'],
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
async function cancelReset(page, dialog, selected, unchanged) {
  for (const method of ['遮罩', '下滑']) {
    await button(dialog, '重置').click()
    await expect(dialog).toBeVisible()
    for (const name of selected) await expect(button(dialog, name)).toHaveAttribute('aria-pressed', 'false')
    await unchanged()
    await waitForMotion(page)
    if (method === '遮罩') {
      const box = await stableBox(dialog)
      await page.mouse.click(box.x + box.width / 2, box.y / 2)
    } else {
      await dragSheet(dialog)
      for (const name of selected) await expect(button(dialog, name)).toHaveAttribute('aria-pressed', 'false')
      await dragSheet(dialog, { dismiss: true })
    }
    await expect(dialog).toHaveCount(0)
    await button(page, '筛选').click()
    for (const name of selected) await expect(button(dialog, name)).toHaveAttribute('aria-pressed', 'true')
    await unchanged()
  }
}

test('衣物排序用缩略图辨认同名款式，区分固定分组和单行微调', async ({ page, apiMock }, info) => {
  const clothes = [0, 2, 7, 1, 6, 3, 8, 4, 5, 9, 10].map((id, index) => ({
    ...rows[id], isPinned: index < 2 ? 1 : 0, categoryName: directory.find(c => c.id === rows[id].categoryId).name,
    brand: ['Studio North', 'Common Lines', 'Summer', 'Weekday', 'Field'][index],
    size: ['L', '41', 'M', '32', '小号'][index],
    color: ['藏蓝', '棕色', '雾蓝', '卡其', '焦糖色'][index],
  }))
  clothes[1].name = 'Common Lines Derby 经典系带皮鞋'
  const state = await setup(page, apiMock, 440, 870, 'light', clothes)
  await button(page, '调整衣物顺序').click()
  const panel = page.getByRole('dialog', { name: '调整衣物顺序' })
  const covers = panel.locator('.order-photo')
  await expect(covers).toHaveCount(9)
  await expect(panel.locator('.order-section-title')).toHaveText(['已固定', '未固定'])
  await expect(panel.locator('.order-name')).toHaveText(clothes.map(item => item.name))
  await expect(panel.locator('.order-cover .image-placeholder')).toHaveCount(0)
  await waitForMotion(page)
  await page.screenshot({ path: info.outputPath('wardrobe-order.png') })
  const selected = button(panel, '微调顺序：棉麻衬衫')
  await selected.click()
  await expect(button(panel, '固定到首页：棉麻衬衫')).toBeEnabled()
  await expect(button(panel, '下移：棉麻衬衫')).toBeEnabled()
  await expect(panel.locator('.order-steps')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('wardrobe-adjust.png') })
  await page.setViewportSize({ width: 768, height: 960 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(panel).not.toHaveClass(/modal-panel-bottom/)
  await expect(panel).toHaveClass(/modal-panel-dark/)
  await waitForMotion(page)
  await page.screenshot({ path: info.outputPath('wardrobe-tablet.png') })
  await button(panel, '完成').click()
  await expect(panel).toHaveCount(0)
  expect(state.errors).toEqual([])
})

test('搭配排序可拖动和微调，未命名搭配显示选品，失败回退且不影响衣物', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 320, 720, 'dark')
  state.looks = [
    { ...seed(), name: '周末出游' },
    { ...seed(), id: '900719925474099377', name: '通勤', scene: ['公司'] },
    { ...seed(), id: copyId, name: null },
  ]
  state.looks[0].items[0].item = rows[9]
  await button(page, '搭配').click()
  const scenes = page.getByRole('group', { name: '场景筛选' })
  await button(scenes, '聚会').click()
  const adjust = button(page, '调整搭配顺序')
  await adjust.click()
  const panel = page.getByRole('dialog', { name: '调整搭配顺序' })
  const names = panel.locator('.order-name')
  await expect(names).toHaveText(['周末出游', '深蓝外套'])
  await expect(panel.locator('.order-section')).toHaveCount(0)
  await expect(panel.locator('.outfit-preview .outfit-picture')).toHaveCount(1)
  await expect(panel.locator('.outfit-preview .outfit-fallback')).toHaveCount(1)
  await expect(panel.locator('.outfit-preview .outfit-caption')).toHaveCount(0)
  await shoot(page, 'order-phone')
  const from = await stableBox(button(panel, '拖动排序：深蓝外套'))
  const to = await stableBox(button(panel, '拖动排序：周末出游'))
  const release = holdResponse(state, 'PUT /api/wardrobe/outfits/order')
  try {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
    await expect(panel.locator('.order-dragging')).toHaveCount(1)
    await page.mouse.up()
    await expect(names).toHaveText(['深蓝外套', '周末出游'])
    await expect(button(panel, '完成')).toBeDisabled()
  } finally { release() }
  await expect(button(panel, '完成')).toBeEnabled()
  expect(state.moves).toEqual([{ id: copyId, targetId: lookId, after: false }])
  await button(panel, '微调顺序：深蓝外套').click()
  await expect(button(panel, '上移：深蓝外套')).toBeDisabled()
  state.failure = true
  await button(panel, '下移：深蓝外套').click()
  await expect(page.getByText('调整搭配失败')).toBeVisible()
  await expect(names).toHaveText(['深蓝外套', '周末出游'])
  expect(state.moves[1]).toEqual({ id: copyId, targetId: lookId, after: true })
  await button(panel, '完成').click()
  await expect(panel).toHaveCount(0)
  const cards = page.locator('.outfit-shelf .category-pager-active .open')
  await expect(cards.first()).toHaveAttribute('aria-label', '打开搭配')
  expect(state.queries.map(p => p.get('scene'))).toEqual([null, '聚会'])
  await button(scenes, '全部').click()
  await expect(cards).toHaveCount(3)
  await expect(cards.first()).toHaveAttribute('aria-label', '打开搭配')
  await button(page, '筛选').click()
  const filter = page.getByRole('dialog', { name: '筛选' })
  await button(filter, '喜爱度从高到低').click()
  await button(filter, '确定').click()
  await adjust.click()
  await expect(page.getByText('请先在筛选中恢复默认排序')).toBeVisible()
  await expect(panel).toHaveCount(0)
  await button(page, '衣物').click()
  await button(page, '调整衣物顺序').click()
  await expect(page.getByRole('dialog', { name: '调整衣物顺序' }).locator('.order-name').first()).toHaveText(rows[0].name)
  expect(state.errors).toEqual([])
})

test('搭配排序面板触底失败重试原页，跨页调整后再次进入保留顺序', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 768, 960, 'light')
  state.looks = Array.from({ length: 21 }, (_, i) => ({
    ...seed(), id: '9007199254740994' + String(i).padStart(2, '0'), name: '套装' + (i + 1),
  }))
  state.pagingError = true
  await button(page, '搭配').click()
  const panel = page.getByRole('dialog', { name: '调整搭配顺序' })
  await button(page, '调整搭配顺序').click()
  const names = panel.locator('.order-name')
  await expect(names).toHaveCount(20)
  await waitForMotion(page)
  await panel.locator('.order-scroll').hover()
  await page.mouse.wheel(0, 3200)
  await expect(panel.getByText('读取下一页失败')).toBeVisible()
  state.pagingError = false
  await button(panel, '重试加载').click()
  await expect(names).toHaveCount(21)
  await button(panel, '微调顺序：套装21').click()
  await button(panel, '上移：套装21').click()
  await expect(names.nth(19)).toHaveText('套装21')
  await expect(button(panel, '完成')).toBeEnabled()
  await shoot(page, 'order-tablet')
  expect(state.moves).toEqual([{ id: '900719925474099420', targetId: '900719925474099419', after: false }])
  await button(panel, '完成').click()
  await expect(panel).toHaveCount(0)
  await button(page, '调整搭配顺序').click()
  await expect(names.nth(19)).toHaveText('套装21')
  expect(state.queries.map(p => p.get('page'))).toEqual(['1', '2', '2'])
  expect(state.errors).toEqual([])
})

test('切换衣物分类、搭配和搜索时不回填菜单标题，窄屏导航不显示清除筛选', async ({ page, apiMock }, info) => {
  const state = await setup(page, apiMock)
  state.looks = [seed()]
  const header = page.locator('.page-navigation')
  const views = header.getByRole('group', { name: '衣橱视图' })
  async function expectHeader(outfits = false, wrapped = false) {
    await expect(button(views, '衣物')).toHaveAttribute('aria-pressed', String(!outfits))
    await expect(button(views, '搭配')).toHaveAttribute('aria-pressed', String(outfits))
    await expect(button(header, '清除筛选')).toHaveCount(0)
    await expect(header.locator('.navigation-title')).toHaveCount(0)
    await expect(page).not.toHaveTitle('衣橱')
    await expect(button(header, '调整衣物顺序')).toHaveCount(outfits ? 0 : 1)
    await expect(button(header, '调整搭配顺序')).toHaveCount(outfits ? 1 : 0)
    const count = 6
    const first = header.locator('.navigation-row').getByRole('button')
    const second = header.locator('.navigation-actions-row').getByRole('button')
    await expect(first).toHaveCount(wrapped ? 1 : count)
    await expect(second).toHaveCount(wrapped ? count - 1 : 0)
    let bottom = 0
    for (const row of [first, second]) {
      const controls = await row.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
      for (const [index, box] of controls.entries()) {
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(spacing.controlMin)
        expect(box.top).toBeGreaterThanOrEqual(bottom)
        expect(box.left).toBeGreaterThanOrEqual(index ? controls[index - 1].right : spacing.page)
        expect(box.right).toBeLessThanOrEqual(page.viewportSize().width - spacing.page)
      }
      bottom = Math.max(bottom, ...controls.map(box => box.bottom))
    }
  }
  const types = page.getByRole('group', { name: '衣物类型筛选' })
  await expect(button(types, '全部')).toHaveAttribute('aria-pressed', 'true')
  await expectHeader()
  await button(types, '上衣').click()
  await expect(page.locator('.wardrobe-page-active .item-title')).toHaveText(['棉麻衬衫'])
  await expectHeader()
  await waitForMotion(page)
  await page.screenshot({ path: info.outputPath('filtered-dark.png') })
  // 衣物和搭配各有一个排序入口。六个按钮在临界宽度同排，再缩窄时操作区换行。
  await page.setViewportSize({ width: 2 * spacing.page + 6 * spacing.controlMin, height: 720 })
  await waitForMotion(page)
  await expectHeader()
  await page.setViewportSize({ width: 2 * spacing.page + 5 * spacing.controlMin, height: 720 })
  await waitForMotion(page)
  await expectHeader(false, true)
  await button(header, '搭配').click()
  const scenes = page.getByRole('group', { name: '场景筛选' })
  await expect(button(scenes, '聚会')).toBeVisible()
  await expectHeader(true, true)
  await button(scenes, '聚会').click()
  await expect(button(scenes, '聚会')).toHaveAttribute('aria-pressed', 'true')
  await expectHeader(true, true)
  await button(header, '展开搜索').click()
  await expect(page.getByRole('searchbox', { name: '搜索搭配、场景或衣物' })).toBeVisible()
  await expectHeader(true, true)
  await page.setViewportSize({ width: 1024, height: 768 })
  await button(header, '衣物').click()
  await expect(button(types, '上衣')).toHaveAttribute('aria-pressed', 'true')
  // 搜索收起后，浏览器可能自动将聚焦按钮的下缘滚入视口。此时切换栏内不能发生纵向滚动。
  await button(header, '衣物').evaluate(node => node.scrollIntoView({ block: 'end', inline: 'nearest' }))
  expect(await views.evaluate(node => node.scrollTop)).toBe(0)
  await expectHeader()
  await button(types, '全部').click()
  await expect(button(types, '全部')).toHaveAttribute('aria-pressed', 'true')
  await expectHeader()
  expect(state.errors).toEqual([])
})

test('衣物筛选重置可取消、改选、确认，取消分类和季节保留搜索和排序', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 320, 720, 'light')
  const dialog = page.getByRole('dialog', { name: '筛选' })
  const option = name => button(dialog, name)
  const titles = page.locator('.wardrobe-page-active .item-title')
  const clear = button(page, '清除筛选')
  await expect(titles).toHaveCount(rows.length)
  await button(page, '展开搜索').click()
  await page.getByRole('searchbox', { name: '搜索衣物' }).fill('手')
  const matches = ['棕色手提包', '无图手镯', '手工腕表']
  await expect(titles).toHaveText(matches)
  await expect(clear).toHaveCount(0)
  const selected = ['包袋', '筛选春季衣物', '按价格排序']
  await button(page, '筛选').click()
  for (const name of selected) await option(name).click()
  await option('确定').click()
  await expect(titles).toHaveText(['棕色手提包'])
  await expect(clear).toHaveCount(0)
  await expect(button(page, '筛选')).toHaveAccessibleDescription('已启用筛选')
  await shoot(page, 'item-filtered')
  await button(page, '筛选').click()
  await cancelReset(page, dialog, selected, async () => {
    await expect(titles).toHaveText(['棕色手提包'])
    expect(state.wardrobeReads).toBe(3)
  })
  await option('重置').click()
  await option('筛选冬季衣物').click()
  await option('确定').click()
  await expect(page.getByText('没有符合筛选条件的衣物')).toBeVisible()
  await button(page, '筛选').click()
  await expect(option('筛选冬季衣物')).toHaveAttribute('aria-pressed', 'true')
  await expect(option('按价格排序')).toHaveAttribute('aria-pressed', 'false')
  await expect(dialog.getByText('全部分类')).toBeVisible()
  await option('重置').click()
  await option('确定').click()
  await expect(titles).toHaveText(matches)
  await expect(clear).toHaveCount(0)
  await button(page, '筛选').click()
  for (const name of selected) await option(name).click()
  await option('确定').click()
  await expect(titles).toHaveText(['棕色手提包'])
  await button(page, '筛选').click()
  await option('包袋').click()
  await option('筛选春季衣物').click()
  await option('确定').click()
  await expect(titles).toHaveText(matches)
  await expect(clear).toHaveCount(0)
  await button(page, '筛选').click()
  await expect(option('按价格排序')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByText('全部分类')).toBeVisible()
  await expect(option('筛选春季衣物')).toHaveAttribute('aria-pressed', 'false')
  await option('确定').click()
  await expect(dialog).toHaveCount(0)
  expect(state.wardrobeReads).toBe(7)
  expect(state.errors).toEqual([])
})

test('搭配筛选重置可取消、改选、确认，取消季节和场景不影响衣物、搜索和排序', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock)
  state.looks = [
    { ...seed(), name: '周末春装', season: ['春'] },
    { ...seed(), id: copyId, name: '周末夏装', season: ['夏'] },
    { ...seed(), id: '101', name: '工作日', season: ['夏'], scene: ['通勤'] },
  ]
  const dialog = page.getByRole('dialog', { name: '筛选' })
  const option = name => button(dialog, name)
  const titles = page.locator('.outfit-shelf .category-pager-active .look-title')
  const clear = button(page, '清除筛选')
  await button(page, '筛选').click()
  await option('筛选秋季衣物').click()
  await option('确定').click()
  await expect(clear).toHaveCount(0)
  await button(page, '搭配').click()
  await expect(titles).toHaveText(['周末春装', '周末夏装', '工作日'])
  await expect(clear).toHaveCount(0)
  await button(page, '展开搜索').click()
  await page.getByRole('searchbox', { name: '搜索搭配、场景或衣物' }).fill('周末')
  await expect(titles).toHaveText(['周末春装', '周末夏装'])
  const selected = ['春', '喜爱度从高到低']
  await button(page, '筛选').click()
  const seasons = dialog.getByRole('group', { name: '搭配季节筛选' })
  await expect(seasons.getByRole('button')).toHaveText(['春', '夏', '秋', '冬'])
  await expect(seasons.locator('.category-tab-leading')).toHaveCount(4)
  for (const name of selected) await option(name).click()
  await option('确定').click()
  await expect(titles).toHaveText(['周末春装'])
  await expect(clear).toHaveCount(0)
  await expect(button(page, '筛选')).toHaveAccessibleDescription('已启用筛选')
  await shoot(page, 'outfit-filtered')
  await button(page, '筛选').click()
  await cancelReset(page, dialog, selected, async () => {
    await expect(titles).toHaveText(['周末春装'])
    expect(state.queries).toHaveLength(3)
  })
  await option('重置').click()
  await expect(option('默认')).toHaveAttribute('aria-pressed', 'true')
  await shoot(page, 'outfit-reset')
  await option('夏').click()
  await option('确定').click()
  await expect(titles).toHaveText(['周末夏装'])
  await button(page, '筛选').click()
  await option('重置').click()
  await option('确定').click()
  await expect(titles).toHaveText(['周末春装', '周末夏装'])
  await expect(clear).toHaveCount(0)
  await button(page, '聚会').click()
  await expect.poll(() => state.queries.at(-1).get('scene')).toBe('聚会')
  await button(page, '筛选').click()
  for (const name of selected) await option(name).click()
  await option('确定').click()
  await expect(titles).toHaveText(['周末春装'])
  await button(page, '筛选').click()
  await option('春').click()
  await option('确定').click()
  await expect(titles).toHaveText(['周末春装', '周末夏装'])
  const scenes = page.getByRole('group', { name: '场景筛选' })
  await expect(button(scenes, '聚会')).toHaveAttribute('aria-pressed', 'true')
  await button(scenes, '全部').click()
  await expect(button(scenes, '全部')).toHaveAttribute('aria-pressed', 'true')
  await expect(titles).toHaveText(['周末春装', '周末夏装'])
  await expect(clear).toHaveCount(0)
  await button(page, '筛选').click()
  await expect(option('喜爱度从高到低')).toHaveAttribute('aria-pressed', 'true')
  await option('确定').click()
  await expect(dialog).toHaveCount(0)
  await button(page, '衣物').click()
  await expect(clear).toHaveCount(0)
  await button(page, '筛选').click()
  await expect(option('筛选秋季衣物')).toHaveAttribute('aria-pressed', 'true')
  expect(state.queries.map(p => [p.get('keyword'), p.getAll('season'), p.get('sort'), p.getAll('scene')])).toEqual([
    [null, [], null, []],
    ['周末', [], null, []],
    ['周末', ['春'], 'RATING_DESC', []],
    ['周末', ['夏'], null, []],
    ['周末', [], null, []],
    ['周末', [], null, ['聚会']],
    ['周末', ['春'], 'RATING_DESC', ['聚会']],
    ['周末', [], 'RATING_DESC', ['聚会']],
    ['周末', [], 'RATING_DESC', []],
  ])
  expect(state.errors).toEqual([])
})

test('搭配下拉刷新时保留卡片，不叠加转圈，失败后可重试', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock)
  state.looks = [seed(), { ...seed(), id: copyId, name: '工作日' }]
  await button(page, '搭配').click()
  const list = page.locator('.outfit-pages .category-pager-active .page-state')
  const titles = list.locator('.look-title')
  await expect(titles).toHaveText(['周末', '工作日'])
  const key = 'GET /api/wardrobe/outfits'
  const read = state.handlers[key]
  const refresh = Promise.withResolvers()
  state.handlers[key] = async () => {
    await refresh.promise
    return fail('搭配刷新失败')
  }
  try {
    await pullDown(page, '.outfit-pages .category-pager-scroll:has(.category-pager-active)')
    await expect(list).toHaveAttribute('aria-busy', 'true')
    await expect(titles).toHaveText(['周末', '工作日'])
    await expect(list.locator('.loading-spinner, .loading-track, .look-skeleton')).toHaveCount(0)
  } finally {
    refresh.resolve()
  }
  await expect(list.getByRole('alert')).toHaveAccessibleName('更新失败：搭配刷新失败')
  await expect(titles).toHaveText(['周末', '工作日'])
  state.handlers[key] = read
  state.looks[0].name = '周末出行'
  await button(list, '重试').click()
  await expect(titles).toHaveText(['周末出行', '工作日'])
  await expect(list).toHaveAttribute('aria-busy', 'false')
  await expect(list.getByRole('alert')).toHaveCount(0)
  expect(state.errors).toEqual([])
})

test('场景组合显示并集，取消一项和回到全部不复用错误的列表', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, 390, 844, 'light')
  state.looks = [
    { ...seed(), scene: ['聚会', '通勤'] },
    { ...seed(), id: copyId, name: '工作日', scene: ['通勤'] },
    { ...seed(), id: '900719925474099377', name: '未分类', scene: null },
  ]
  await button(page, '搭配').click()
  const scenes = page.getByRole('group', { name: '场景筛选' })
  const active = page.locator('.outfit-shelf .category-pager-active')
  async function select(label, query, titles) {
    await button(scenes, label).click()
    await expect.poll(() => state.queries.at(-1).getAll('scene')).toEqual(query)
    await expect(active.locator('.look-title')).toHaveText(titles)
  }
  await select('聚会', ['聚会'], ['周末'])
  await select('通勤', ['聚会', '通勤'], ['周末', '工作日'])
  await select('通勤', ['聚会'], ['周末'])
  await select('通勤', ['聚会', '通勤'], ['周末', '工作日'])
  await select('全部', [], ['周末', '工作日', '未分类'])
  await expect(button(scenes, '全部')).toHaveAttribute('aria-pressed', 'true')
  expect(state.errors).toEqual([])
})

for (const [width, theme] of [[390, 'light'], [820, 'dark'], [1280, 'light']]) {
  test(`搭配更多操作跟随当前场景的三点，删除可取消和重试 ${width} ${theme}`, async ({page, apiMock}, info) => {
    const state = await setup(page, apiMock, width, 900, theme)
    state.looks = [seed()]
    await button(page, '搭配').click()
    await button(page, '聚会').click()
    await expect.poll(() => state.queries.at(-1)?.get('scene')).toBe('聚会')
    await waitForMotion(page)
    const more = button(page, '周末更多操作')
    const menu = page.getByRole('group', { name: '周末更多操作', exact: true })
    await more.press('Enter')
    await expect(menu).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(more).toBeFocused()
    await more.click()
    const panel = await expectRowActions(menu, ['编辑', '复制为新搭配', '删除'])
    await expect(menu).not.toBeFocused()
    await expect(more).toHaveAttribute('aria-expanded', 'true')
    const anchor = await more.boundingBox()
    expect(panel.x + panel.width / 2).toBeCloseTo(anchor.x + anchor.width / 2, 0)
    expect(panel.y).toBeCloseTo(anchor.y + anchor.height + spacing.detail, 0)
    await page.screenshot({ path: info.outputPath('outfit-menu.png') })
    await button(menu, '删除').click()
    const confirm = page.getByRole('dialog', { name: '删除', exact: true })
    await expect(confirm).toContainText('删除「周末」？衣物会保留。')
    await button(confirm, '取消').click()
    await expect(confirm).toHaveCount(0)
    await expect(menu).toHaveCount(0)
    expect(state.looks).toHaveLength(1)
    await more.click()
    await button(menu, '删除').click()
    const key = 'DELETE /api/wardrobe/outfits/' + lookId
    const remove = state.handlers[key]
    state.handlers[key] = fail('删除搭配失败')
    await button(confirm, '确定').click()
    await expect(confirm.getByRole('alert')).toHaveText('删除搭配失败')
    state.handlers[key] = remove
    await button(confirm, '确定').click()
    await expect(page.getByText('暂无搭配', { exact: true })).toBeVisible()
    expect(state.errors).toEqual([])
  })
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
  state.looks = [{ ...seed(), rating: 3 }]
  await button(page.locator('.wardrobe-page-active'), '编辑衣物' + rows[0].name).click()
  const releaseRelated = holdResponse(state, 'GET /api/wardrobe/outfits')
  try {
    await button(page, '相关搭配').click()
    const loading = page.getByRole('status', { name: '加载相关搭配' })
    await expect(loading.locator('.look-skeleton-row')).toHaveCount(3)
    await shoot(page, 'related-loading')
  } finally { releaseRelated() }
  const related = button(page, '打开搭配周末')
  await expect(related.getByRole('img', { name: '喜爱度 3 颗红心' })).toBeVisible()
  await shoot(page, 'related-rated')
  expect(state.queries.at(-1).get('itemId')).toBe(rows[0].id)
  await button(page.getByRole('dialog', { name: '相关搭配' }), '用它搭配').click()
  await expect(button(page.locator('#outfit-board'), rows[0].name)).toBeVisible()
  await expect(button(page, '自由平铺')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '返回').click()
  const leave = page.getByRole('dialog', { name: '放弃未保存的搭配', exact: true })
  await expectPhoneConfirmation(leave)
  await button(leave, '取消').click()
  await expect(leave).toHaveCount(0)
  await expect(button(page.locator('#outfit-board'), rows[0].name)).toBeVisible()
  await button(page, '返回').click()
  await button(leave, '确定').click()
  await expect(leave).toHaveCount(0)
  await button(page, '取消').click()
  await button(page, '搭配').click()
  await button(page, '周末更多操作').click()
  await button(page, '复制为新搭配').click()
  await expect(page.locator('#outfit-board .piece')).toHaveCount(1)
  await expect(button(page, '穿着排列')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '保存').click()
  await button(page, '保存搭配').click()
  await expect(button(page, '打开搭配周末 副本')).toHaveAccessibleDescription('喜爱度 3 颗红心')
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
    scene: i === 22 ? ['夜跑'] : null,
  }))
  state.pagingError = true
  const shelf = page.locator('.outfit-shelf')
  const releaseShelf = holdResponse(state, 'GET /api/wardrobe/outfits')
  try {
    await button(page, '搭配').click()
    await expect(shelf.locator('.look-skeleton')).toHaveCount(6)
    await shoot(page, 'shelf-loading')
  } finally { releaseShelf() }
  const scroll = page.locator('.outfit-shelf .look-info').first()
  await expect(scroll).toBeVisible()
  await expect(button(page, '夜跑')).toBeVisible()
  await scroll.hover()
  const releaseMore = holdResponse(state, 'GET /api/wardrobe/outfits')
  try {
    await page.mouse.wheel(0, 5700)
    await expect(shelf.locator('.look-skeleton')).toHaveCount(2)
    await expect(shelf.locator('.loading-track')).toHaveCount(0)
  } finally { releaseMore() }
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

test('搭配横滑多场景只保留相邻网格，回滑恢复滚动位置', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock)
  const labels = ['夜跑', '通勤', '远足', '聚会']
  state.looks = Array.from({ length: 80 }, (_, n) => ({
    ...seed(), id: String(n + 1), name: '模拟组合' + n, scene: [labels[n % labels.length]],
  }))
  await button(page, '搭配').click()
  const pager = page.locator('.outfit-pages')
  const titles = pager.locator('.category-pager-active .look-title')
  const scrolls = pager.locator('.category-pager-scroll')
  await expect(titles.first()).toHaveText('模拟组合0')
  await expect(scrolls).toHaveCount(2)
  async function swipe(direction, scene) {
    await pager.hover()
    await page.mouse.wheel(direction * 180, 0)
    await expect.poll(() => state.queries.at(-1).get('scene')).toBe(scene)
    await expect.poll(() => pager.evaluate(el => Math.abs(el.getBoundingClientRect().left -
      el.querySelector('.category-pager-active').getBoundingClientRect().left))).toBeLessThan(1)
    await expect(scrolls).toHaveCount(scene === labels.at(-1) ? 2 : 3)
  }
  await swipe(1, labels[0])
  await page.mouse.wheel(0, 12000)
  await expect(titles.last()).toHaveText('模拟组合76')
  await expect(titles.last()).toBeInViewport()
  const y = (await stableBox(titles.last())).y
  for (const i of [1, 2, 3]) {
    await swipe(1, labels[i])
    await expect(titles.first()).toHaveText('模拟组合' + i)
    await expect(titles.first()).toBeInViewport()
  }
  await expect(pager.getByText('模拟组合76', { exact: true })).toHaveCount(0)
  for (const i of [2, 1, 0]) await swipe(-1, labels[i])
  await expect(titles.last()).toHaveText('模拟组合76')
  await expect(titles.last()).toBeInViewport()
  expect((await stableBox(titles.last())).y).toBeCloseTo(y, 0)
  expect(state.errors).toEqual([])
})

test('切换搭配场景失败只重试当前组合，单选不沿用组合预览，返回已加载场景不闪空', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock)
  state.looks = [
    { ...seed(), scene: ['聚会'] },
    { ...seed(), id: copyId, name: '工作日', scene: ['通勤'] },
    { ...seed(), id: '900719925474099377', name: '运动装', scene: ['夜跑'] },
  ]
  const key = 'GET /api/wardrobe/outfits'
  const read = state.handlers[key]
  const scenes = page.getByRole('group', { name: '场景筛选' })
  const active = page.locator('.outfit-shelf .category-pager-active')
  const titles = active.locator('.look-title')
  const retry = button(active, '重试')
  await button(page, '搭配').click()
  await button(scenes, '聚会').click()
  await expect(titles).toHaveText(['周末'])

  // 阻塞旧组合和目标组合，确认首次失败与重试都不会展示上一次结果。
  let releaseOld, releaseTarget
  const old = new Promise(resolve => { releaseOld = resolve })
  const target = new Promise(resolve => { releaseTarget = resolve })
  state.handlers[key] = async req => {
    const result = read(req)
    const selected = new URL(req.url()).searchParams.getAll('scene')
    if (selected.includes('聚会')) {
      await old
      return result
    }
    await target
    return fail('读取场景失败')
  }
  try {
    for (const label of ['通勤', '夜跑', '聚会']) await button(scenes, label).click()
    await expect.poll(() => state.queries.at(-1).getAll('scene')).toEqual(['通勤', '夜跑'])
    await expect(active.locator('.look-skeleton').first()).toBeVisible()
    await expect(titles).toHaveCount(0)
    releaseTarget()
    await expect(active.getByRole('alert')).toContainText('读取场景失败')
    await expect(titles).toHaveCount(0)
    state.handlers[key] = read
    await retry.click()
    await expect(titles).toHaveText(['工作日', '运动装'])
    expect(state.queries.at(-1).getAll('scene')).toEqual(['通勤', '夜跑'])
    expect(state.queries.at(-1).get('page')).toBe('1')
  } finally {
    releaseOld()
    releaseTarget()
  }
  state.handlers[key] = fail('单选读取失败')
  await button(scenes, '夜跑').click()
  await expect(active.getByRole('alert')).toContainText('单选读取失败')
  await expect(titles).toHaveCount(0)
  state.handlers[key] = read
  await retry.click()
  await expect(titles).toHaveText(['工作日'])
  expect(state.queries.at(-1).getAll('scene')).toEqual(['通勤'])

  state.handlers[key] = fail('更新失败')
  await button(scenes, '全部').click()
  await expect(retry).toBeVisible()
  await expect(titles).toHaveText(['周末', '工作日', '运动装'])
  await expect(active.locator('.look-skeleton')).toHaveCount(0)
  expect(state.errors).toEqual([])
})
