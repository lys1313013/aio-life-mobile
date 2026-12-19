const { test, expect } = require('./support/test')
const { waitForMotion } = require('./support/motion')
const root = '900719925474099399'
const id = '900719925474099401'
const ok = data => ({ json: { code: 0, message: null, data } })
const failed = message => ({ json: { code: 1, message, data: null } })
const dict = [{id: root, dictLabel: '口腔护理'}, {id, parentId:root, dictLabel:'牙膏'}]
const makeup = '900719925474099415'
const lipstick = '900719925474099416'
const categories = [
  ...dict, {id:'3',parentId:root,dictLabel:'牙刷'},
  ...['洗发护发','身体护理','面部护肤','美妆彩妆','个人护理','香氛用品','纸品卫生','家居清洁','厨房用品','床上用品','卫浴用品','收纳用品','其他用品'].flatMap((name,i)=>{
    const parentId = i === 3 ? makeup : '7'+i
    const labels = i === 3 ? ['口红','粉底液','眼影','眉笔','腮红'] : Array.from({length:5},(_,j)=> name + (j+1))
    return [{id:parentId,dictLabel:name},...labels.map((label,j)=>({id:label === '口红' ? lipstick : parentId+'0'+j,parentId,dictLabel:label}))]
  }),
]
const item = {id, name:'薄荷牙膏',status:1,typeId:id,typeName:'口腔护理 / 牙膏',purchasePrice:0,brand:'模拟品牌',spec:'120g',location:'浴室',effectiveExpiryDate:'2027-06-21'}
const button = (page,name) => page.getByRole('button',{name, exact:true})
async function setup(page,apiMock,handlers) {
  await page.addInitScript(()=>localStorage.setItem('aio-life-mobile.access-token.v1','household-fixture'))
  apiMock({
    'GET /api/user/info':ok({id:'1',nickname:'模拟用户',roles:['admin']}),
    'GET /api/auth/secondary-lock/menus':ok([]),
    'GET /api/menu/visuals':ok({menus:[],cards:{},bindingRequiredPaths:[]}),
    'GET /api/menu/all':ok([{path:'/household',meta:{title:'生活用品',menuId:'1704'}}]),
    'GET /api/userDictType/getByDictType':ok({dictDetailList:categories}),
    ...handlers,
  })
}
test('生活用品失败重试、多件新增、编辑零元和删除',async({page,apiMock})=>{
  let fail=true
  const writes=[]
  await setup(page,apiMock,{
    'GET /api/household/items':()=>fail?failed('模拟加载失败'):ok({items:[],total:0}),
    'POST /api/household/items':req=>{writes.push(req.postDataJSON());return ok([item,{...item,id:root}])},
    ['PUT /api/household/items/'+id]:req=>{writes.push(req.postDataJSON());return ok({...item,name:'新牙膏'})},
    ['DELETE /api/household/items/'+id]:()=>{writes.push('delete');return ok(true)},
  })
  await page.goto('/#/pages/goods/household')
  await expect(page.getByText('模拟加载失败')).toBeVisible()
  fail=false
  await button(page,'重试').click()
  await expect(page.getByText('暂无生活用品')).toBeVisible()
  await button(page,'新增').click()
  await expect(page).toHaveURL(/goods\/household-edit$/)
  await expect(page.getByRole('region',{name:'新增',exact:true})).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('textbox',{name:'用品名称'}).fill('薄荷牙膏')
  await page.getByRole('spinbutton',{name:'数量（按件建档）'}).fill('2')
  await button(page,'保存').click()
  await expect(button(page,'编辑薄荷牙膏')).toHaveCount(2)
  expect(writes[0].quantity).toBe(2)
  await button(page,'编辑薄荷牙膏').first().click()
  await page.getByRole('textbox',{name:'用品名称'}).fill('新牙膏')
  await button(page,'保存').click()
  await button(page,'编辑新牙膏').click()
  expect(writes[1].typeId).toBe(id)
  expect(writes[1].purchasePrice).toBe('0')
  await button(page,'删除生活用品').click()
  await button(page,'确认').click()
  await expect(button(page,'编辑薄荷牙膏')).toHaveCount(1)
  await expect(button(page,'编辑新牙膏')).toHaveCount(0)
  expect(writes[2]).toBe('delete')
})
test('生活用品触底失败重试原页且末页停止',async({page,apiMock})=>{
  const reads=[]
  await page.setViewportSize({width:390,height:800})
  await setup(page,apiMock,{
    'GET /api/household/items':req=>{
      const n=new URL(req.url()).searchParams.get('page')
      reads.push(n)
      if(n==='2' && reads.length===2)return failed('分页失败')
      return ok({total:21,items:n==='1'?Array.from({length:20},(_,i)=>({...item,id:'8'+i})):[{...item,name:'末条'}]})
    }
  })
  await page.goto('/#/pages/goods/household')
  await expect(button(page,'编辑薄荷牙膏')).toHaveCount(20)
  await waitForMotion(page)
  await page.mouse.move(180,460)
  await page.mouse.wheel(0,4000)
  await button(page,'重试加载').click()
  await expect(button(page,'编辑末条')).toBeVisible()
  await page.mouse.wheel(0,4000)
  await expect(button(page,'编辑末条')).toBeInViewport()
  await button(page,'编辑末条').click()
  await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue('末条')
  await button(page,'返回').click()
  await expect(button(page,'编辑末条')).toBeInViewport()
  expect(reads).toEqual(['1','2','2'])
})
for(const width of [390,820,1440])for(const theme of ['light','dark']){
  test('生活用品长名称与独立编辑页 '+width+' '+theme,async({page,apiMock})=>{
    await page.setViewportSize({width,height:850})
    await page.emulateMedia({colorScheme:theme})
    let release
    const gate=new Promise(resolve=>{release=resolve})
    await setup(page,apiMock,{'GET /api/household/items':async()=>{
      await gate
      const items=[item,...Array.from({length:5},(_,i)=>({...item,id:'88'+i,name:i?'口红':'便携旅行装薄荷牙膏'.repeat(6),status:i%4}))]
      return ok({items,total:items.length})
    }})
    await page.goto('/#/pages/goods/household')
    await expect(page.locator('.supply.skeleton')).toHaveCount(6)
    release()
    await expect(button(page,'编辑薄荷牙膏')).toBeVisible()
    await waitForMotion(page)
    const path='artifacts/household/'+width+'-'+theme
    await page.screenshot({path:path+'.png'})
    const filter = button(page,'筛选')
    expect((await filter.boundingBox()).x).toBeGreaterThan((await button(page,'展开搜索').boundingBox()).x)
    await filter.click()
    const sheet = page.getByRole('dialog',{name:'筛选',exact:true})
    await expect(sheet.getByText('筛选',{exact:true})).toBeVisible()
    await button(page,'使用中').click()
    await button(page,'美妆彩妆').click()
    await button(page,'美妆彩妆 / 口红').click()
    await waitForMotion(page)
    await expect(button(page,'确定')).toBeInViewport()
    await page.screenshot({path:path+'-filter.png'})
    await button(page,'关闭筛选').click()
    await expect(button(page,'清除分类筛选')).toHaveCount(0)
    await button(page,'编辑薄荷牙膏').click()
    await expect(page).toHaveURL(new RegExp('household-edit[?]id=' + id + '$'))
    await expect(page.getByRole('region',{name:'编辑',exact:true})).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue('薄荷牙膏')
    await waitForMotion(page)
    await expect(button(page,'保存')).toBeInViewport()
    await page.screenshot({path:path+'-form.png'})
    await button(page,'选择分类').click()
    await expect(button(page,'口腔护理 / 牙膏')).toHaveAttribute('aria-pressed','true')
    await button(page,'美妆彩妆').click()
    await waitForMotion(page)
    await expect(button(page,'美妆彩妆 / 口红')).toBeInViewport()
    await expect(button(page,'口腔护理 / 牙膏')).toHaveCount(0)
    await page.screenshot({path:path+'-picker.png'})
    await button(page,'美妆彩妆 / 口红').click()
    await expect(button(page,'选择分类')).toContainText('美妆彩妆 / 口红')
    await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue('薄荷牙膏')
  })
}

for (const admin of [false, true]) {
  test((admin ? '公共' : '个人') + '生活用品分类按父级分页并新增子项', async ({page, apiMock}) => {
    const path = '/api/userDictData' + (admin ? '/admin' : '')
    const writes = []
    const options = [{label:'运动类型',value:'exercise_type',maxLevel:1},{label:'生活用品类型',value:'household_type',maxLevel:2}]
    await setup(page,apiMock,{
      'GET /api/userDictType/dictTypeEnum':ok(options),
      ['GET ' + path + '/query']:req=>{
        const params=new URL(req.url()).searchParams
        if(params.get('dictType')!=='household_type')return ok({items:[],total:0})
        const child=params.get('parentId')===root
        return ok({items:[{...dict[child ? 1 : 0],dictType:'household_type',isEnabled:1,preset:true,sortOrder:10}],total:1})
      },
      ['POST ' + path]:req=>{writes.push(req.postDataJSON());return ok(true)},
    })
    await page.setViewportSize({width:390,height:844})
    await page.goto(admin?'/#/pages/admin/index?kind=user-dict':'/#/pages/records/categories')
    if (admin) await expect(page.getByText('暂无字典')).toBeVisible()
    await waitForMotion(page)
    if (admin) await page.getByLabel('生活用品类型',{exact:true}).click()
    else await page.getByText('生活用品类型',{exact:true}).click()
    await button(page,admin?'管理口腔护理子分类':'子分类').click()
    await expect(page.getByText('牙膏',{exact:true})).toBeVisible()
    await page.screenshot({path:'artifacts/household/'+(admin?'admin':'user')+'.png'})
    await button(page,admin?'新增':'新增分类').click()
    await page.getByRole('dialog').getByRole('textbox',{name:admin?'字典名称':'名称',exact:true}).fill('牙刷')
    await button(page,'保存').click()
    await expect.poll(()=>writes.length).toBe(1)
    expect(writes[0]).toMatchObject({dictType:'household_type',dictLabel:'牙刷',parentId:root})
  })
}

test('分类搜索跨组直达、取消保留草稿、按 ID 保存和筛选整类',async({page,apiMock})=>{
  const reads=[], writes=[]
  await page.setViewportSize({width:390,height:844})
  await setup(page,apiMock,{
    'GET /api/household/items':req=>{
      reads.push(Object.fromEntries(new URL(req.url()).searchParams))
      return ok({items:[],total:0})
    },
    'POST /api/household/items':req=>{writes.push(req.postDataJSON());return ok([item])},
  })
  await page.goto('/#/pages/goods/household')
  await button(page,'新增').click()
  await page.getByRole('textbox',{name:'用品名称'}).fill('润泽口红')
  await button(page,'选择分类').click()
  const search=page.getByRole('textbox',{name:'搜索分类'})
  await search.fill('不存在')
  await expect(page.getByText('没有匹配的分类')).toBeVisible()
  await search.fill('口红')
  await button(page,'美妆彩妆 / 口红').click()
  await expect(button(page,'选择分类')).toContainText('美妆彩妆 / 口红')
  await button(page,'选择分类').click()
  await button(page,'口腔护理').click()
  await button(page,'关闭分类选择').click()
  await expect(button(page,'选择分类')).toContainText('美妆彩妆 / 口红')
  await button(page,'保存').click()
  await expect.poll(()=>writes.length).toBe(1)
  expect(writes[0]).toMatchObject({typeId:lipstick,name:'润泽口红'})
  const filter = button(page,'筛选')
  await filter.click()
  await button(page,'美妆彩妆').click()
  await button(page,'未使用').click()
  expect(reads).toHaveLength(1)
  await button(page,'确定').click()
  await expect.poll(()=>reads.at(-1)).toMatchObject({typeId:makeup, status:'0',page:'1'})
  await filter.click()
  await button(page,'美妆彩妆 / 口红').click()
  await button(page,'确定').click()
  await expect.poll(()=>reads.at(-1)).toMatchObject({typeId:lipstick,status:'0'})
  await expect(button(page,'清除分类筛选')).toContainText('美妆彩妆 / 口红')
  await button(page,'新增').click()
  await expect(button(page,'选择分类')).toContainText('美妆彩妆 / 口红')
  await button(page,'取消').click()
  await expect(button(page,'清除分类筛选')).toContainText('美妆彩妆 / 口红')
  await expect(button(page,'清除状态筛选')).toContainText('未使用')
  await button(page,'清除分类筛选').click()
  await expect.poll(()=>reads.at(-1)).toEqual({status:'0',page:'1',pageSize:'20'})
  await filter.click()
  await button(page,'重置').click()
  await button(page,'关闭筛选').click()
  await expect(button(page,'清除状态筛选')).toContainText('未使用')
  await filter.click()
  await button(page,'重置').click()
  await button(page,'确定').click()
  await expect.poll(()=>reads.at(-1)).toEqual({page:'1',pageSize:'20'})
  await expect(button(page,'清除状态筛选')).toHaveCount(0)
})

test('长表单滚动后仍可保存，失败保留草稿，重试后返回原筛选',async({page,apiMock})=>{
  const reads=[], writes=[]
  await setup(page,apiMock,{
    'GET /api/household/items':req=>{reads.push(req.url());return ok({items:[item],total:1})},
    ['PUT /api/household/items/'+id]:req=>{
      const data=req.postDataJSON()
      writes.push(data)
      return writes.length===1 ? failed('模拟保存失败') : ok({...item,...data})
    },
  })
  await page.setViewportSize({width:390,height:760})
  await page.goto('/#/pages/goods/household')
  await button(page,'筛选').click()
  await button(page,'使用中').click()
  await button(page,'确定').click()
  await expect.poll(()=>reads.length).toBe(2)
  await button(page,'编辑薄荷牙膏').click()
  const name=page.getByRole('textbox',{name:'用品名称'})
  await name.fill('新牙膏')
  await waitForMotion(page)
  const save=button(page,'保存')
  const before=await save.boundingBox()
  await page.mouse.move(180,390)
  await page.mouse.wheel(0,3000)
  const remark=page.getByRole('textbox',{name:'备注'})
  await expect(remark).toBeInViewport()
  await expect(name).not.toBeInViewport()
  await expect(save).toBeInViewport({ratio:1})
  expect((await save.boundingBox()).y).toBe(before.y)
  await remark.fill('保留草稿')
  await save.click()
  await expect(page.getByRole('alert')).toHaveText('模拟保存失败')
  await expect(remark).toHaveValue('保留草稿')
  await save.click()
  await expect(button(page,'编辑新牙膏')).toBeVisible()
  await expect(button(page,'清除状态筛选')).toContainText('使用中')
  expect(reads).toHaveLength(2)
  expect(writes[1]).toMatchObject({name:'新牙膏',remark:'保留草稿'})
})
