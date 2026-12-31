const { test, expect } = require('./support/test')
const { swipeCategory } = require('./support/category-field')
const { stableBox } = require('./support/geometry')
const { waitForMotion } = require('./support/motion')
const { pullDown } = require('./gestures')
const { selectCalendarDate } = require('./calendar')
const root = '900719925474099399'
const id = '900719925474099401'
const ok = data => ({ json: { code: 0, message: null, data } })
const failed = message => ({ json: { code: 1, message, data: null } })
const dict = [{id: root, dictLabel: '口腔护理'}, {id, parentId:root, dictLabel:'牙膏',icon:'lucide:heart',color:'#266ADB'}]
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
    'GET /api/menu/visuals':ok({menus:[{menuId:'1704',path:'/household',icon:'svg:household',iconColor:'#687BD1'}],cards:{},bindingRequiredPaths:[]}),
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
  await page.getByRole('textbox',{name:'规格'}).fill('120g')
  await page.getByRole('spinbutton',{name:'数量',exact:true}).fill('2')
  await button(page,'购买日期').click()
  const calendar=page.getByRole('dialog',{name:'购买日期日历'})
  await expect(calendar.locator('.calendar-day')).toHaveCount(42)
  const day=calendar.locator('.calendar-day').nth(14)
  const purchaseDate=await day.getAttribute('aria-label')
  await day.click()
  await expect(button(page,'购买日期')).toHaveText(purchaseDate)
  await button(page,'保存').click()
  await expect(button(page,'编辑薄荷牙膏')).toHaveCount(2)
  expect(writes[0]).toMatchObject({quantity:2,spec:'120g',purchaseDate,fileId:null})
  await button(page,'编辑薄荷牙膏').first().click()
  await page.getByRole('textbox',{name:'用品名称'}).fill('新牙膏')
  await button(page,'保存').click()
  await button(page,'编辑新牙膏').click()
  expect(writes[1].typeId).toBe(id)
  expect(writes[1].purchasePrice).toBe('0')
  await button(page,'删除生活用品').click()
  await button(page,'确定').click()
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
  const lastCard=page.locator('.supply').filter({has:button(page,'编辑末条')})
  await expect(button(page,'编辑末条')).toBeVisible()
  // 重试按钮随加载完成消失。等新一行排好后，从列表内继续滚动。
  await stableBox(lastCard)
  await page.mouse.move(180,460)
  await page.mouse.wheel(0,4000)
  await expect(lastCard).toBeInViewport({ratio:1})
  await expect(button(page,'编辑末条')).toBeInViewport()
  await button(page,'编辑末条').click()
  await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue('末条')
  await button(page,'返回').click()
  await expect(button(page,'编辑末条')).toBeInViewport()
  expect(reads).toEqual(['1','2','2'])
})
test('生活用品封面失败可独立重试，点照片预览、点文字编辑并再次预览',async({page,apiMock})=>{
  const fileId='b3863ef5-d24e-4120-964e-9cc49f01c880'
  const image=require('node:fs').readFileSync(require.resolve('../../src/static/book.png'))
  let reads=0
  await setup(page,apiMock,{
    'GET /api/household/items':ok({items:[{...item,fileId}],total:1}),
    ['GET /api/file/preview/'+fileId]:()=>++reads===1?{status:400}:{contentType:'image/png',body:image},
  })
  await page.goto('/#/pages/goods/household')
  await button(page,'重试图片').click()
  await expect(page.locator('.cover.goods-media-loaded')).toBeVisible()
  expect(reads).toBe(2)
  await expect(page).toHaveURL(/goods\/household$/)
  await button(page,'预览薄荷牙膏照片').click()
  const dialog=page.getByRole('dialog',{name:'薄荷牙膏照片',exact:true})
  await expect(dialog.locator('.viewer-tint')).toHaveCSS('opacity','1')
  await expect(page).toHaveURL(/goods\/household$/)
  expect(reads).toBe(2)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await button(page,'编辑薄荷牙膏').click()
  await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue(item.name)
  await button(page,'预览附件').click()
  await expect(dialog.locator('.viewer-tint')).toHaveCSS('opacity','1')
  await dialog.locator('.viewer-stage').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue(item.name)
})

for(const width of [390,820,1440])for(const theme of ['light','dark']){
  test('生活用品单张保持列宽，刷新期间保留卡片 '+width+' '+theme,async({page,apiMock})=>{
    await page.setViewportSize({width,height:850})
    await page.emulateMedia({colorScheme:theme})
    let release
    const gate=new Promise(resolve=>{release=resolve})
    let reads=0
    const brush={id,name:'111',typeId:'3',typeName:'口腔护理 / 牙刷',status:1}
    await setup(page,apiMock,{'GET /api/household/items':async()=>{
      if(++reads===2){await gate;return failed('模拟刷新失败')}
      return ok({items:[brush],total:1})
    }})
    await page.goto('/#/pages/goods/household')
    const card=page.locator('.supply').filter({has:button(page,'编辑111')})
    await expect(card).toBeVisible()
    await waitForMotion(page)
    const box=await stableBox(card)
    const grid=await page.locator('.supply-grid').boundingBox()
    expect(box.x).toBe(grid.x)
    expect(box.width).toBeLessThan(grid.width/2)
    await page.screenshot({path:'artifacts/household/'+width+'-'+theme+'-single.png'})
    try {
      await pullDown(page,'.mobile-page-scroll')
      await expect(page.locator('.page-state')).toHaveAttribute('aria-busy','true')
      expect((await card.boundingBox()).height).toBe(box.height)
    } finally {release()}
    await button(page,'重试').click()
    await expect.poll(()=>reads).toBe(3)
    await expect(page.locator('.page-state')).toHaveAttribute('aria-busy','false')
    expect(await stableBox(card)).toEqual(box)
  })

  test('生活用品新增骨架与图片更换 '+width+' '+theme,async({page,apiMock})=>{
    await page.setViewportSize({width,height:850})
    await page.emulateMedia({colorScheme:theme})
    const image=require('node:fs').readFileSync(require.resolve('../../src/static/book.png'))
    const fileId='b3863ef5-d24e-4120-964e-9cc49f01c880'
    let release
    const gate=new Promise(resolve=>{release=resolve})
    await setup(page,apiMock,{
      'GET /api/userDictType/getByDictType':async()=>{await gate;return ok({dictDetailList:categories})},
      'POST /api/file/upload':req=>{
        expect(req.postDataBuffer().includes(Buffer.from('household_item_cover'))).toBe(true)
        return ok({id:fileId,fileName:'用品.png',fileType:'image/png'})
      },
      ['GET /api/file/preview/'+fileId]:{contentType:'image/png',body:image},
    })
    const path='artifacts/household/'+width+'-'+theme
    try {
      await page.goto('/#/pages/goods/household-edit')
      const placeholder=await stableBox(page.locator('.form-skeleton-upload'))
      release()
      const tile=page.locator('.attachment-tile')
      expect(await stableBox(tile)).toEqual(placeholder)
      await expect(button(page,'结束使用')).toHaveText('未结束')
      await expect(page.getByRole('spinbutton',{name:'数量',exact:true})).toHaveValue('1')
      await expect(page.getByRole('textbox',{name:'颜色 / 色号'})).toHaveCount(0)
      await page.screenshot({path:path+'-new.png'})
      const chooser=page.waitForEvent('filechooser')
      await button(page,'更换图片').click()
      await (await chooser).setFiles({name:'fixture.png',mimeType:'image/png',buffer:image})
      await expect(button(page,'预览附件')).toBeEnabled()
      const uploaded=await stableBox(tile)
      expect(uploaded).toMatchObject({width:placeholder.width,height:placeholder.height})
      await button(page,'移除附件').click()
      await expect(page.locator('.attachment-fallback')).toBeVisible()
      expect(await stableBox(tile)).toEqual(uploaded)
    } finally {release()}
  })

  test('生活用品长名称与独立编辑页 '+width+' '+theme,async({page,apiMock})=>{
    await page.setViewportSize({width,height:850})
    await page.emulateMedia({colorScheme:theme})
    let release
    const gate=new Promise(resolve=>{release=resolve})
    const path='artifacts/household/'+width+'-'+theme
    const columns=width===390?2:width===820?3:4
    const items=[
      item,
      {...item,id:'881',name:'便携旅行装薄荷牙膏'.repeat(6),status:0},
      {id:'882',name:'软毛牙刷',typeId:'3',typeName:'口腔护理 / 牙刷',status:1,replacementDate:'2027-02-01'},
      {id:'883',name:'口红',typeId:lipstick,typeName:'美妆彩妆 / 口红',status:2,purchasePrice:89},
      {...item,id:'884',name:'儿童牙膏',status:3},
      {id:'885',name:'旅行收纳袋',status:0},
    ]
    await setup(page,apiMock,{'GET /api/household/items':async()=>{
      await gate
      return ok({items,total:items.length})
    }})
    await page.goto('/#/pages/goods/household')
    const skeletons=page.locator('.supply.skeleton')
    await expect(skeletons).toHaveCount(6)
    const placeholder=await stableBox(skeletons.first())
    await page.screenshot({path:path+'-loading.png'})
    release()
    const first=button(page,'编辑薄荷牙膏')
    await expect(first).toBeVisible()
    await waitForMotion(page)
    const cards=page.locator('.supply')
    const firstBox=await stableBox(cards.first())
    expect(firstBox.width).toBe(placeholder.width)
    expect(firstBox.x).toBe(placeholder.x)
    expect((await cards.nth(columns-1).boundingBox()).y).toBe(firstBox.y)
    const nextRow=await cards.nth(columns).boundingBox()
    expect(nextRow.x).toBe(firstBox.x)
    expect(nextRow.y).toBeGreaterThan(firstBox.y+firstBox.height)
    await expect(first).toContainText('¥0')
    await expect(first).toContainText('到期 2027-06-21')
    await expect(first).not.toContainText('口腔护理 /')
    await expect(button(page,'编辑软毛牙刷').getByText('牙刷',{exact:true})).toBeVisible()
    await expect(button(page,'编辑软毛牙刷')).toContainText('建议更换 2027-02-01')
    await expect(cards.first().locator('.category-icon-image img')).toHaveAttribute('src',/^data:image\/svg/)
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
    expect((await stableBox(sheet)).height).toBe(560)
    await expect(button(page,'确定')).toBeInViewport({ratio:1})
    await page.screenshot({path:path+'-filter.png'})
    await button(page,'关闭筛选').click()
    await expect(button(page,'清除分类筛选')).toHaveCount(0)
    await button(page,'编辑薄荷牙膏').click()
    await expect(page).toHaveURL(new RegExp('household-edit[?]id=' + id + '$'))
    await expect(page.getByRole('region',{name:'编辑',exact:true})).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue('薄荷牙膏')
    await expect(page.getByRole('textbox',{name:'规格',exact:true})).toHaveValue(item.spec)
    await expect(page.getByRole('textbox',{name:'颜色 / 色号'})).toHaveCount(0)
    await expect(page.getByRole('spinbutton',{name:'数量'})).toHaveCount(0)
    await waitForMotion(page)
    await expect(button(page,'保存')).toBeInViewport()
    for(const [left,right] of [['购买日期','到期日期'],['开始使用 / 开封','结束使用']]){
      const a=await button(page,left).boundingBox()
      const b=await button(page,right).boundingBox()
      expect(a.y).toBe(b.y)
      expect(a.width).toBe(b.width)
      expect(a.x+a.width).toBeLessThan(b.x)
    }
    await page.screenshot({path:path+'-form.png'})
    const cover=page.locator('.attachment-fallback .category-icon-image img')
    await expect(cover).toHaveAttribute('src',/^data:image\/svg/)
    const previousIcon=await cover.getAttribute('src')
    await button(page,'选择分类').click()
    await expect(button(page,'口腔护理 / 牙膏')).toHaveAttribute('aria-pressed','true')
    await button(page,'美妆彩妆').click()
    await waitForMotion(page)
    await expect(button(page,'美妆彩妆 / 口红')).toBeInViewport()
    await expect(button(page,'口腔护理 / 牙膏')).toHaveCount(0)
    await page.screenshot({path:path+'-picker.png'})
    await button(page,'美妆彩妆 / 口红').click()
    await expect(button(page,'选择分类').locator('.choice-value')).toHaveText('口红')
    await expect(page.getByRole('textbox',{name:'用品名称'})).toHaveValue('薄荷牙膏')
    await expect(cover).not.toHaveAttribute('src',previousIcon)
    await button(page,'更换图片').scrollIntoViewIfNeeded()
    await waitForMotion(page)
    await expect(button(page,'更换图片')).toBeInViewport({ratio:1})
    await page.screenshot({path:path+'-cover.png'})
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
    await page.goto(admin?'/#/pages/admin/index?kind=user-dict&dictType=household_type':'/#/pages/records/categories?dictType=household_type')
    await waitForMotion(page)
    await expect(page.locator(admin ? '.admin-dict-heading' : '.navigation-title')).toHaveText('生活用品分类')
    await button(page,admin?'管理口腔护理子分类':'查看分类口腔护理').click()
    await expect(page.getByText('牙膏',{exact:true})).toBeVisible()
    await page.screenshot({path:'artifacts/household/'+(admin?'admin':'user')+'.png'})
    await button(page,admin?'新增':'为口腔护理新增子分类').click()
    await page.getByRole('dialog').getByRole('textbox',{name:admin?'字典名称':'名称',exact:true}).fill('牙刷')
    await button(page,'保存').click()
    await expect.poll(()=>writes.length).toBe(1)
    expect(writes[0]).toMatchObject({dictType:'household_type',dictLabel:'牙刷',parentId:root})
    if (!admin) expect(writes[0].sortOrder).toBe(20)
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
  await expect(button(page,'选择分类').locator('.choice-value')).toHaveText('口红')
  await button(page,'选择分类').click()
  await button(page,'口腔护理').click()
  await button(page,'关闭分类选择').click()
  await expect(button(page,'选择分类').locator('.choice-value')).toHaveText('口红')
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
  await expect(button(page,'清除分类筛选').locator('.chip-text')).toHaveText('口红')
  await button(page,'新增').click()
  await expect(button(page,'选择分类').locator('.choice-value')).toHaveText('口红')
  await button(page,'取消').click()
  await expect(button(page,'清除分类筛选').locator('.chip-text')).toHaveText('口红')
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
  const finished={...item,status:2,endDate:'2026-06-20',color:'薄荷绿'}
  await setup(page,apiMock,{
    'GET /api/household/items':req=>{reads.push(req.url());return ok({items:[finished],total:1})},
    ['PUT /api/household/items/'+id]:req=>{
      const data=req.postDataJSON()
      writes.push(data)
      return writes.length===1 ? failed('模拟保存失败') : ok({...finished,...data})
    },
  })
  await page.setViewportSize({width:390,height:760})
  await page.goto('/#/pages/goods/household')
  await button(page,'筛选').click()
  await button(page,'已用完').click()
  await button(page,'确定').click()
  await expect.poll(()=>reads.length).toBe(2)
  await expect(button(page,'编辑薄荷牙膏')).not.toContainText(finished.color)
  await button(page,'编辑薄荷牙膏').click()
  const name=page.getByRole('textbox',{name:'用品名称'})
  await name.fill('新牙膏')
  const end=button(page,'结束使用')
  await expect(end).toHaveText(finished.endDate)
  await selectCalendarDate(page,end,'2026-06-21')
  await expect(end).toHaveText('2026-06-21')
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
  await expect(button(page,'清除状态筛选')).toContainText('已用完')
  expect(reads).toHaveLength(2)
  expect(writes[1]).toMatchObject({name:'新牙膏',remark:'保留草稿',endDate:'2026-06-21',color:finished.color})
})

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`生活用品分类卡片原地展开和编辑 ${width} ${theme}`, async ({page, apiMock}, info) => {
    const reads = [], writes = []
    const data = [
      ['口腔护理', '牙膏', '牙刷', '牙线', '漱口水', '刷头'],
      ['洗发护发', '洗发水', '护发素', '发膜', '护发精油'],
      ['身体护理', '沐浴露', '香皂', '洗手液', '磨砂膏', '身体乳'],
      ['面部护肤', '洗面奶', '爽肤水', '精华', '乳液', '面霜', '面膜'],
      ['美妆彩妆', '口红', '粉底', '眼影', '眉笔', '腮红', '卸妆用品'],
      ['个人护理', '剃须刀', '刀片', '护手霜', '润唇膏', '指甲剪'],
      ['香氛用品', '香水', '香薰', '香薰蜡烛'],
      ['纸品卫生', '抽纸', '卷纸', '湿巾', '卫生巾', '棉签'],
      ['旅行与户外便携清洁用品', '可重复使用的旅行分装喷雾瓶和硅胶收纳套装'],
      ['其他用品'],
    ].flatMap((labels, i) => labels.map((dictLabel, j) => ({
      id: String(100 * (i + 1) + j), dictLabel, dictType: 'household_type', parentId: j ? String(100 * (i + 1)) : undefined,
      isEnabled: 1, preset: true, sortOrder: j * 10,
    })))
    data.push({id:'106', parentId:'100', dictType:'household_type', dictLabel:'牙粉', isEnabled:0, sortOrder:60})
    await page.setViewportSize({width, height:900})
    await page.emulateMedia({colorScheme:theme, reducedMotion:'reduce'})
    await setup(page, apiMock, {
      'GET /api/userDictType/dictTypeEnum':ok([{label:'生活用品类型',value:'household_type',maxLevel:2}]),
      'GET /api/userDictType/getByDictType':ok({dictDetailList:data.filter(row=>row.isEnabled)}),
      'GET /api/userDictData/query':req=>{
        const parentId = new URL(req.url()).searchParams.get('parentId')
        reads.push(parentId)
        const items = data.filter(row => (row.parentId || null) === parentId)
        return ok({items,total:items.length})
      },
      'PUT /api/userDictData':req=>{
        const patch = req.postDataJSON()
        writes.push(patch)
        Object.assign(data.find(row=>row.id===patch.id), patch)
        return ok(true)
      },
    })
    await page.goto('/#/pages/records/categories?dictType=household_type')
    const group = page.getByRole('group',{name:'口腔护理',exact:true})
    const heading = button(group,'查看分类口腔护理')
    await expect(heading).toHaveAttribute('aria-expanded','false')
    await expect(button(group,'查看分类牙膏')).toBeVisible()
    await expect(group.getByText('牙粉')).toHaveCount(0)
    await waitForMotion(page)
    expect(reads).toEqual([null])
    const nextGroup = page.getByRole('group',{name:'洗发护发',exact:true})
    const before = await nextGroup.boundingBox()
    expect(before.y === (await group.boundingBox()).y).toBe(width >= 700)
    await page.screenshot({path:info.outputPath('preview.png')})
    await heading.click()
    const disabled = group.getByRole('switch',{name:'启用分类：牙粉'})
    await expect(disabled).toBeVisible()
    await expect(disabled).not.toBeChecked()
    if (width >= 700) expect(await nextGroup.boundingBox()).toEqual(before)
    else expect((await nextGroup.boundingBox()).y).toBeGreaterThan(before.y)
    await expect(button(page,'查看分类洗发护发')).toBeVisible()
    await expect(heading).toHaveAttribute('aria-expanded','true')
    await page.screenshot({path:info.outputPath('expanded.png')})
    await swipeCategory(page,'牙膏')
    await expect(group.getByRole('button',{name:/^(停用|删除)分类/})).toHaveCount(0)
    await swipeCategory(page,'牙粉')
    await button(group,'删除分类：牙粉').click()
    const confirmation = page.getByRole('dialog',{name:'删除牙粉'})
    await expect(confirmation).toContainText('删除「牙粉」？无法撤销。')
    await button(confirmation,'取消').click()
    await expect(confirmation).toBeHidden()
    await expect(heading).toHaveAttribute('aria-expanded','true')
    await disabled.click()
    await expect(disabled).toBeChecked()
    await expect(disabled).toHaveAttribute('aria-readonly','false')
    await heading.click()
    await expect(button(group,'查看分类牙粉')).toBeVisible()
    await button(group,'查看分类牙膏').click()
    const editor = page.getByRole('dialog',{name:'编辑分类'})
    await editor.getByRole('textbox',{name:'名称',exact:true}).fill('薄荷牙膏')
    await button(editor,'保存').click()
    await expect(button(group,'查看分类薄荷牙膏')).toBeVisible()
    expect(writes).toEqual([{id:'106',isEnabled:1},{id:'101',dictLabel:'薄荷牙膏'}])
    expect(reads).toEqual([null,'100','100'])
  })
}

test('生活用品分类预览编辑保持收起，子项重试保留已加载页，独立筛选停用项', async ({page, apiMock}) => {
  const reads = []
  const roots = [dict[0], {id:makeup,dictLabel:'美妆彩妆'}]
  const first = {...dict[1],isEnabled:1,sortOrder:10}
  const second = {id:'3',parentId:root,dictLabel:'牙刷',isEnabled:0,sortOrder:20}
  const other = {id:lipstick,parentId:makeup,dictLabel:'口红',isEnabled:1,sortOrder:10}
  await page.setViewportSize({width:390,height:844})
  await setup(page,apiMock,{
    'GET /api/userDictType/dictTypeEnum':ok([{label:'生活用品类型',value:'household_type',maxLevel:2}]),
    'GET /api/userDictType/getByDictType':ok({dictDetailList:[...roots,first,other]}),
    'GET /api/userDictData/query':req=>{
      const params = new URL(req.url()).searchParams
      const parent = params.get('parentId')
      if (!parent) return ok({items:roots.map(row=>({...row,isEnabled:1})),total:2})
      if (parent === makeup) return ok({items:[other],total:1})
      const n = params.get('page')
      reads.push(n)
      if (n === '2' && reads.length === 2) return failed('子项读取失败')
      return ok({items:n === '1' ? [first] : [second],total:2})
    },
  })
  await page.goto('/#/pages/records/categories?dictType=household_type')
  await button(page,'查看分类口红').click()
  const editor = page.getByRole('dialog',{name:'编辑分类'})
  await expect(editor.getByRole('textbox',{name:'名称',exact:true})).toHaveValue('口红')
  await button(editor,'取消').click()
  await expect(editor).toBeHidden()
  await expect(button(page,'查看分类美妆彩妆')).toHaveAttribute('aria-expanded','false')
  await button(page,'查看分类口腔护理').click()
  const group = page.getByRole('group',{name:'口腔护理',exact:true})
  await expect(group.getByRole('alert')).toContainText('子项读取失败')
  await expect(group.getByRole('switch',{name:'启用分类：牙膏'})).toBeChecked()
  await button(group,'重试加载').click()
  await expect(group.getByRole('switch',{name:'启用分类：牙刷'})).not.toBeChecked()
  await button(page,'筛选生活用品分类').click()
  const sheet = page.getByRole('dialog',{name:'筛选'})
  await button(sheet.getByRole('group',{name:'子分类状态',exact:true}),'已禁用').click()
  await button(sheet,'确定').click()
  await expect(sheet).toBeHidden()
  await expect(group.getByText('牙膏',{exact:true})).toHaveCount(0)
  await expect(group.getByRole('switch',{name:'启用分类：牙刷'})).not.toBeChecked()
  expect(reads).toEqual(['1','2','2'])
})

test('自建生活用品分类只删除所选子项，末项删除后父级才可左滑', async ({page, apiMock}) => {
  const parent = {...dict[0], preset:false, isEnabled:1, dictType:'household_type'}
  const child = {...dict[1], preset:false, isEnabled:1, dictType:'household_type'}
  const reads = [], writes = []
  await page.setViewportSize({width:320, height:640})
  await setup(page,apiMock,{
    'GET /api/userDictType/dictTypeEnum':ok([{label:'生活用品类型',value:'household_type',maxLevel:2}]),
    'GET /api/userDictType/getByDictType':ok({dictDetailList:[parent,child]}),
    'GET /api/userDictData/query':req=>{
      const parentId = new URL(req.url()).searchParams.get('parentId')
      reads.push(parentId)
      return ok({items:[parentId === root ? child : parent],total:1})
    },
    ['DELETE /api/userDictData/' + id]:()=>{writes.push(id);return ok(true)},
  })
  await page.goto('/#/pages/records/categories?dictType=household_type')
  const group = page.getByRole('group',{name:'口腔护理',exact:true})
  const heading = button(group,'查看分类口腔护理')
  await expect(heading).toBeVisible()
  await waitForMotion(page)
  await swipeCategory(page,'口腔护理')
  await expect(button(group,'删除分类：口腔护理')).toHaveCount(0)
  await button(group,'编辑分类').click()
  const editor = page.getByRole('dialog',{name:'编辑分类',exact:true})
  await expect(button(editor,'删除')).toBeDisabled()
  await expect(editor).toContainText('有子分类时无法删除此项')
  await button(editor,'取消').click()
  await heading.click()
  await expect(group.getByRole('switch',{name:'启用分类：牙膏'})).toBeChecked()
  await button(group,'查看分类牙膏').click()
  await expect(button(editor,'删除')).toBeEnabled()
  await button(editor,'取消').click()
  await waitForMotion(page)
  await swipeCategory(page,'牙膏')
  await button(group,'删除分类：牙膏').click()
  const confirm = page.getByRole('dialog',{name:'删除牙膏',exact:true})
  await expect(confirm).toContainText('删除「牙膏」？无法撤销。')
  expect(writes).toEqual([])
  await button(confirm,'确定').click()
  await expect(button(group,'查看分类牙膏')).toHaveCount(0)
  await expect(heading).toHaveAttribute('aria-expanded','true')
  await heading.click()
  await expect(button(group,'查看分类牙膏')).toHaveCount(0)
  await swipeCategory(page,'口腔护理')
  await expect(button(group,'删除分类：口腔护理')).toBeEnabled()
  expect(writes).toEqual([id])
  expect(reads).toEqual([null,root])
})
