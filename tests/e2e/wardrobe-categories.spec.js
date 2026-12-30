const { test, expect } = require('./support/test')
const { waitForMotion } = require('./support/motion')
const { chooseCategory } = require('./support/category-field')
const { pullDown } = require('./gestures')
const root = '900719925474099399'
const id = '900719925474099401'
const path = '/system/wardrobe-categories'
const ok = data => ({ json: { code: 0, message: null, data } })
const failed = message => ({ json: { code: 1, message, data: null } })
function gate() {
  let release
  const promise = new Promise(resolve => { release = resolve })
  return { promise, release }
}
async function setup(page, apiMock, admin = true) {
  const state = { rows: ['上衣','衬衫','卫衣','鞋子','运动鞋','配饰','适合春秋换季的长名称公共分类'.repeat(3),'外套','风衣','夹克','短袖','长袖'].map((name,i) => ({
    id: i ? String(i) : root, name, parentId: [1,2,10,11].includes(i) ? root : null, icon: i === 0 ? 'mdi:tshirt-crew' : null, sortOrder: i,
  })), writes: [], reads: 0 }
  function write(request) {
    const data = request.postDataJSON()
    state.writes.push(data)
    return state.saveFail ? failed('同级公共分类名称已存在') : ok({ ...data, id })
  }
  apiMock({
    'GET /api/user/info': ok({ id: '1', accountUsername: 'fixture', nickname: '模拟管理员', roles: admin ? ['admin'] : ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: admin ? [
      { menuId: '1913', path, title: '衣橱分类', icon: 'ant-design:skin-outlined', iconColor: null },
    ] : [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/menu/all': ok(admin ? [{ id: '1913', path, meta: { menuId: '1913', title: '衣橱分类', hideInMenu: true } }] : []),
    ['GET /api' + path]: async () => {
      state.reads++
      const data = structuredClone(state.rows)
      if (state.hold) await state.hold.promise
      return state.fail ? failed('模拟加载失败') : ok(data)
    },
    ['POST /api' + path]: write,
    ['PUT /api' + path + '/' + id]: write,
    ['DELETE /api' + path + '/' + id]: () => { state.writes.push('delete'); return ok(null) },
  })
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'))
  return state
}
const button = (page, name) => page.getByRole('button',{ name, exact: true })
test('普通用户不能访问公共分类管理', async ({page,apiMock}) => {
  const state = await setup(page,apiMock,false)
  await page.goto('/#/pages/admin/wardrobe-categories')
  await expect(page.getByText('仅管理员可管理衣橱公共分类')).toBeVisible()
  await expect(button(page,'新增公共分类')).toHaveCount(0)
  expect(state.reads).toBe(0)
})
test('公共分类已有子项时锁定父级，新建时允许选中名为「无」的真实分类', async ({page,apiMock}) => {
  const state = await setup(page,apiMock)
  const actualId = '900719925474099402'
  state.rows.push({ id: actualId, name: '无', parentId: null, icon: null, sortOrder: 15 })
  await page.goto('/#/pages/admin/wardrobe-categories')
  await expect(page.locator('.navigation-title')).toHaveText('衣橱分类')
  await button(page,'编辑上衣').click()
  await expect(button(page,'父分类')).toBeDisabled()
  await button(page,'取消').click()
  await button(page,'新增公共分类').click()
  await page.getByRole('textbox',{ name: '分类名称' }).fill('模拟配件')
  await expect(button(page,'父分类')).toHaveText('无父分类')
  await chooseCategory(page,'父分类','无')
  await button(page,'保存').click()
  await expect(button(page,'编辑模拟配件')).toBeVisible()
  expect(state.writes).toEqual([{ name:'模拟配件', parentId:actualId, icon:null, sortOrder:0 }])
})
test('从管理员分类目录维护公共子分类，失败保留输入，慢刷新不覆盖新增', async ({page,apiMock}) => {
  const state = await setup(page, apiMock)
  state.fail = true
  await page.goto('/#/pages/categories/directory?admin=1')
  await button(page,'衣橱分类').click()
  await expect(page).toHaveURL('/#/pages/admin/wardrobe-categories')
  await expect(page.getByText('模拟加载失败')).toBeVisible()
  state.fail = false
  await button(page,'重试').click()
  const add = button(page,'上衣更多操作')
  await expect(add).toBeVisible()
  await waitForMotion(page)
  state.hold = gate()
  await pullDown(page,'.mobile-page-scroll')
  await expect.poll(() => state.reads).toBe(3)
  await add.click()
  await button(page.getByRole('dialog', { name: '分类操作', exact: true }), '新增子分类').click()
  const name = page.getByRole('textbox',{ name: '分类名称' })
  await name.fill('针织衫')
  state.saveFail = true
  await button(page,'保存').click()
  await expect(page.getByText('同级公共分类名称已存在')).toBeVisible()
  await expect(name).toHaveValue('针织衫')
  state.saveFail = false
  await button(page,'保存').click()
  await expect(button(page,'编辑针织衫')).toBeVisible()
  expect(state.writes.at(-1)).toEqual({name:'针织衫',parentId:root,icon:null,sortOrder:0})
  const response = page.waitForResponse(r => r.request().method()==='GET' && r.url().endsWith(path))
  state.hold.release()
  await response
  await button(page,'编辑针织衫').click()
  await name.fill('开衫')
  await button(page,'保存').click()
  await button(page,'开衫更多操作').click()
  await button(page.getByRole('dialog', { name: '分类操作', exact: true }), '删除').click()
  await expect(page.getByText(/删除公共分类「开衫」/)).toBeVisible()
  await expect(page.getByText(/所有用户将无法再选择/)).toBeVisible()
  await waitForMotion(page)
  await page.screenshot({ path: 'artifacts/wardrobe-admin/confirm.png' })
  await button(page,'确定').click()
  await expect(button(page,'编辑开衫')).toHaveCount(0)
  expect(state.writes.at(-1)).toBe('delete')
  expect(state.reads).toBe(3)
})
for(const width of [390,820,1440]) for(const theme of ['light','dark']) {
  test('公共分类布局与局部刷新 '+width+' '+theme, async ({page,apiMock}) => {
    await page.setViewportSize({width,height:900})
    await page.emulateMedia({colorScheme:theme})
    const state = await setup(page,apiMock)
    state.hold = gate()
    await page.goto('/#/pages/admin/wardrobe-categories')
    await expect(page.locator('.placeholder')).toHaveCount(12)
    const height = async () => (await page.locator('.page-state').last().boundingBox()).height
    const before = await height()
    state.hold.release()
    await expect(button(page,'编辑上衣')).toBeVisible()
    await waitForMotion(page)
    const actual = await height()
    expect(Math.abs(actual - before)).toBeLessThan(actual * 0.3)
    const shot = kind => page.screenshot({path:'artifacts/wardrobe-admin/'+width+'-'+theme+'-'+kind+'.png'})
    await shot('list')
    await button(page,'编辑上衣').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await waitForMotion(page)
    await shot('editor')
    const box = await page.locator('.modal-panel').boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1)
    await button(page,'取消').click()
    await waitForMotion(page)
    for(const next of [state.rows.slice(0,1), []]){
      state.rows = next
      const oldHeight = await height()
      state.hold = gate()
      const reads = state.reads
      await pullDown(page,'.mobile-page-scroll')
      await expect.poll(() => state.reads).toBe(reads+1)
      expect(await height()).toBeCloseTo(oldHeight,0)
      state.hold.release()
      await expect(page.locator('.preset-name')).toHaveCount(next.length)
      await waitForMotion(page)
    }
    await expect(page.getByText('暂无公共分类')).toBeVisible()
  })
}
