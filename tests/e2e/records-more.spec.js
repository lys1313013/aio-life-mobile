const { exerciseTypes: exerciseDirectory } = require('./support/exercise-types');
const { deviceStatistics } = require('./support/device-statistics');
const {test,expect}=require('./support/test')
const { stableBox } = require('./support/geometry');
const coverImage = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../src/static/book.png'));
const {dashboardFixture}=require('./fixtures.js')
const id='9223372036854775807'
async function setup(page){const state={writes:[],fail:false,exercise:[{id,exerciseTypeId:'81',exerciseDate:'2026-10-01',exerciseCount:20,description:'模拟运动',timeRecordId:'9223372036854775806'}],devices:[{id,name:'模拟设备',spec:'模拟配置',type:'81',status:'1',purchaseDate:'2026-09-01',purchasePrice:100,purchasePlace:'模拟商店',remark:'模拟说明'}],movies:[{id,title:'模拟电影',type:1,status:'in_progress',director:'模拟导演',currentProgress:1,totalProgress:3,remark:'模拟影评',doubanSubjectId:'123'}],activity:[{id,title:'模拟活动',participants:'模拟参与人',venue:'模拟场地',eventType:'1',eventDate:'2026-10-01',ticketPrice:50,orderNumber:'模拟订单',files:[]}],video:[{id,title:'模拟视频',url:'https://www.bilibili.com/video/BV1234567890',durationSeconds:100,watchedDurationSeconds:20,episodes:2,currentEpisode:1,status:'in_progress',notes:'模拟笔记',pagesInfo:'[{"page":1,"durationSeconds":50},{"page":2,"durationSeconds":50}]',bvid:'BV1234567890',ownerName:'模拟UP'}],thoughts:[{id,content:'模拟闪念',isPinned:0,hiddenContent:false,remark:'模拟闪念备注'}],memos:[{id,title:'模拟笔记',content:'模拟正文',hiddenContent:false,favorite:false}],anniversaries:[{id,title:'模拟纪念日',targetDate:'2026-10-01',remark:'模拟备注',icon:'🎉',color:'from-pink-400 to-rose-500'}],milestones:[{id,title:'模拟里程碑',date:'2026-10-01',endDate:'2026-10-02',type:'life',tags:['模拟标签']}],honors:[{id,title:'模拟荣誉',honorDate:'2026-10-01',issuer:'模拟机构',level:'other',category:'other',tags:['模拟标签'],isTop:0,files:[]}],members:[{id,name:'模拟会员',provider:'模拟平台',category:'video',startDate:'2026-10-01',expiryDate:'2026-11-01',price:20,monthlyAmount:20,billingCycle:'month',status:'active',remainingDays:'31',autoRenew:1}]}
await page.route(`${test.info().project.use.baseURL}/api/**`,async route=>{const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();let data=dashboardFixture(path);if(path==='/api/auth/login')data={accessToken:'records-fixture'};if(path==='/api/user/info')data={id:'6',nickname:'模拟用户',accountUsername:'fixture'};
if (path === '/api/exerciseRecord/types') data = exerciseDirectory([{ id: '81', dictLabel: '模拟类型', isEnabled: 1 }]);
if(path==='/api/thought/query')data={items:state.thoughts,total:1};if(path==='/api/memo/'+id&&method==='GET')data=state.memos[0];if(path==='/api/memo/query')data={items:state.memos,total:1};if(path==='/api/anniversaryRecords'&&method==='GET')data=state.anniversaries;if(path==='/api/milestones'&&method==='GET')data=state.milestones;if(path==='/api/honorRecords'&&method==='GET')data=state.honors;if(path==='/api/honorCategories')data=[];if(path==='/api/membership/list')data=state.members;if(path==='/api/membership/stats')data={activeCount:1,expiringCount:0,renewingCount:0,expiredCount:0,expiringThisMonthCount:0,renewingThisMonthCount:0,monthlyAmount:20};if(path.endsWith('/getByDictType'))data={dictDetailList:url.searchParams.get('dictType')==='device_status'?[{id:'82',value:'1',label:'使用中'}]:[{id:'81',value:'1',dictLabel:'模拟类型',label:'模拟类型'}]};if(path==='/api/exerciseRecord/query')data={items:state.exercise,total:state.exercise.length};if(path==='/api/exerciseRecord/statistics/summary')data=state.exercise.map(item=>({...item,recordCount:1}));if(path==='/api/device/query')data={items:state.devices,total:1};
if (path === '/api/device/statistics') data = deviceStatistics(state.devices);if(path==='/api/movie/page'){const status=url.searchParams.get('statuses');const items=state.movies.filter(movie=>!status||movie.status===status);const size=Number(url.searchParams.get('pageSize')||30),offset=(Number(url.searchParams.get('page')||1)-1)*size;data={items:items.slice(offset,offset+size),total:items.length}};if(path==='/api/read-record/page'){const status=url.searchParams.get('statuses');const items=state.movies.filter(book=>!status||book.status===status);data={items,total:items.length}};if(path==='/api/movie/'+id||path==='/api/read-record/'+id)data=state.movies[0];if(path==='/api/event-records'&&method==='GET')data={items:state.activity,total:1};if(path==='/api/b-video/query')data={items:state.video,total:1};if(path==='/api/b-video/getStatusCount')data={in_progress:1};if(path==='/api/b-video/statistics')data={studiedSeconds:20,totalSeconds:100,unstudiedSeconds:80};
if(path==='/api/weread/connection')data={connected:true};if(path==='/api/weread/sync')data={shelf:{books:[{bookId:'book-1',title:'模拟微信读书',author:'模拟作者',finishReading:0}]},notebooks:{books:[{bookId:'book-1',book:{title:'模拟微信读书'},noteCount:1}]},stats:{readDays:2,totalReadTime:3600,readTimes:{'1790784000':3600}},lastSyncTime:'模拟同步时间'};if(path==='/api/weread/progress')data={book:{progress:25,readingTime:3600}};if(path==='/api/weread/notes')data={marks:{chapters:[{chapterUid:1,title:'模拟第一章'}],updated:[{bookmarkId:'note-1',chapterUid:1,markText:'模拟划线',range:'1-2'}]},reviews:[{review:{reviewId:'review-1',chapterUid:1,range:'1-2',type:1,content:'模拟关联想法'}}]};
if(method!=='GET'&&path!=='/api/auth/login'&&path!=='/api/weread/sync'){const body=req.postData()?req.postDataJSON():null;state.writes.push({path,method,body});if(state.fail)return route.fulfill({json:{code:1,message:'模拟保存失败'}});if(path==='/api/thought/'+id){Object.assign(state.thoughts[0],body);data=true}else if(path==='/api/memo/'+id){Object.assign(state.memos[0],body);data=true}else if(path==='/api/anniversaryRecords'){Object.assign(state.anniversaries[0],body);data=state.anniversaries[0]}else if(path==='/api/milestones'){Object.assign(state.milestones[0],body);data=state.milestones[0]}else if(path==='/api/honorRecords'){Object.assign(state.honors[0],body);data=state.honors[0]}else if(path==='/api/membership'){Object.assign(state.members[0],body);data=state.members[0]}else if(path==='/api/exerciseRecord/'+id){Object.assign(state.exercise[0],body);data=true}else if(path==='/api/device/'+id){Object.assign(state.devices[0],body);data=true}else if(path==='/api/movie'||path==='/api/read-record'){Object.assign(state.movies[0],body);data=null}else if(path==='/api/event-records'){Object.assign(state.activity[0],body);data=state.activity[0]}else if(path==='/api/b-video/'+id){Object.assign(state.video[0],body);data=true}else data=true}
await route.fulfill({json:{code:0,data:data===undefined?[]:data}})})
await page.goto('/');await page.locator('[aria-label="账号"] input').fill('fixture');await page.locator('[aria-label="密码"] input').fill('fixture-password');await page.getByRole('button',{name:'登录',exact:true}).click();await expect(page.locator('.dashboard-scroll')).toBeVisible();return state}
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`运动保存/关联/图表 ${width} ${theme}`,async({page})=>{await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const state=await setup(page);await page.goto('/#/pages/records/exercise');await expect(page.getByText('模拟运动',{exact:true})).toBeVisible();await page.locator('[aria-label^="编辑运动："]').click();await page.locator('[aria-label="运动数量"] input').fill('21');state.fail=true;await page.locator('[aria-label="保存"]').click();await expect(page.getByText('模拟保存失败',{exact:true})).toBeVisible();await expect(page.locator('[aria-label="运动数量"] input')).toHaveValue('21');state.fail=false;await page.locator('[aria-label="保存"]').click();await expect(page.getByRole('dialog')).toHaveCount(0);expect(state.writes.at(-1).path).toBe('/api/exerciseRecord/'+id);expect(state.writes.at(-1).body).toEqual({exerciseCount:21});expect(state.exercise[0].timeRecordId).toBe('9223372036854775806');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)})
test('设备、电影、活动、视频编辑保留非表单关联字段',async({page})=>{const state=await setup(page);for(const [route,edit,label,value,path,extra,expected]of[['goods/devices','编辑设备','名称','模拟设备修改','/api/device/'+id,'spec','模拟配置'],['records/library?kind=movie','编辑记录','片名','模拟电影修改','/api/movie','doubanSubjectId','123'],['records/activity','编辑活动','活动名称','模拟活动修改','/api/event-records','orderNumber','模拟订单'],['records/video','编辑视频','标题','模拟视频修改','/api/b-video/'+id,'pagesInfo','[{"page":1,"durationSeconds":50},{"page":2,"durationSeconds":50}]']]){await page.goto('/#/pages/'+route);await page.reload();if(route==='records/anniversary')await page.getByRole('button',{name:/更多操作：/}).first().click();await (route === 'goods/devices' ? page.locator('.device-page-active') : page).locator('[aria-label'+(['编辑视频','编辑活动','编辑荣誉','编辑订阅','编辑笔记','编辑里程碑'].includes(edit)?'^':'')+'="'+edit+(['编辑视频','编辑活动','编辑荣誉','编辑订阅','编辑笔记','编辑里程碑'].includes(edit)?'：':'')+'"]').click();const editor=page.locator('.record-edit-page');await expect(editor).toBeVisible();await page.locator('[aria-label="'+label+'"] input').fill(value);await page.locator('[aria-label="保存"]').click();if(route.includes('kind=memo'))await expect(page.getByText('已保存',{exact:true})).toBeVisible();else await expect(editor).toHaveCount(0);const write=state.writes.filter(w=>w.path===path).at(-1);if(path.endsWith('/'+id))expect(write.body).not.toHaveProperty('id');else expect(write.body.id).toBe(id);if(extra==='spec'){expect(write.body).toEqual({name:value});expect(state.devices[0].spec).toBe(expected)}else if(['doubanSubjectId','orderNumber','pagesInfo'].includes(extra)){expect(write.body).not.toHaveProperty(extra);const record=extra==='doubanSubjectId'?state.movies[0]:extra==='orderNumber'?state.activity[0]:state.video[0];expect(record[extra]).toBe(expected)}else expect(write.body[extra]).toBe(expected)}})
test('微信读书书架详情与划线关联想法',async({page})=>{await setup(page);await page.goto('/#/pages/records/weread');await expect(page.locator('.dashboard-metric').first()).toContainText('1小时');await page.getByRole('button',{name:'我的书架',exact:true}).click();const book=page.getByRole('button',{name:'书籍详情：模拟微信读书',exact:true});await expect(book).toBeVisible();await book.click();await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByText('25',{exact:true})).toBeVisible();await page.locator('[aria-label="查看笔记"]').click();await expect(page.getByText('模拟划线',{exact:true})).toBeVisible();await expect(page.getByText('模拟关联想法',{exact:true})).toBeVisible()})
test('闪念笔记纪念日里程碑荣誉会员编辑恢复及附属字段保留',async({page})=>{const state=await setup(page);for(const [route,edit,label,value,path,key,expected]of [['records/notes?kind=think','编辑闪念','内容','模拟闪念修改','/api/thought/'+id,'remark','模拟闪念备注'],['records/notes?kind=memo','编辑笔记','标题','模拟笔记修改','/api/memo/'+id,'hiddenContent',false],['records/anniversary','编辑','标题','模拟纪念日修改','/api/anniversaryRecords','remark','模拟备注'],['records/milestones','编辑里程碑','标题','模拟里程碑修改','/api/milestones','endDate','2026-10-02'],['records/honor','编辑荣誉','标题','模拟荣誉修改','/api/honorRecords','issuer','模拟机构'],['member/index','编辑订阅','名称','模拟会员修改','/api/membership','autoRenew',1]]){await page.goto('/#/pages/'+route);await page.reload();if(route==='records/anniversary')await page.getByRole('button',{name:/更多操作：/}).first().click();await (route==='member/index'?page.locator('.member-page-active'):page).locator('[aria-label'+(['编辑视频','编辑活动','编辑荣誉','编辑订阅','编辑笔记','编辑里程碑'].includes(edit)?'^':'')+'="'+edit+(['编辑视频','编辑活动','编辑荣誉','编辑订阅','编辑笔记','编辑里程碑'].includes(edit)?'：':'')+'"]').click();const editor=['records/honor','member/index'].includes(route)?page.locator('.record-edit-page'):page.getByRole('dialog');if(route.includes('kind=memo'))await expect(page).toHaveURL(/records\/note-edit/);else await expect(editor).toBeVisible();await page.locator('[aria-label="'+label+'"] input,[aria-label="'+label+'"] textarea').fill(value);state.fail=true;await page.locator('[aria-label="保存"]').click();await expect(page.getByText('模拟保存失败',{exact:true})).toBeVisible();state.fail=false;await page.locator('[aria-label="保存"]').click();if(route.includes('kind=memo'))await expect(page.getByText('已保存',{exact:true})).toBeVisible();else await expect(editor).toHaveCount(0);const write=state.writes.filter(w=>w.path===path).at(-1);if(path.endsWith('/'+id))expect(write.body).not.toHaveProperty('id');else expect(write.body.id).toBe(id);if(key==='autoRenew'){expect(write.body).toEqual({id,name:value});expect(state.members[0][key]).toEqual(expected)}else if(key==='hiddenContent'||key==='issuer'){expect(write.body).not.toHaveProperty(key);expect((key==='issuer'?state.honors:state.memos)[0][key]).toBe(expected)}else expect(write.body[key]).toEqual(expected);if(route==='records/milestones'){await page.getByRole('button',{name:'编辑里程碑：'+value,exact:true}).click();await page.getByRole('button',{name:'清空结束日期',exact:true}).click();await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);const cleared=state.writes.filter(w=>w.path===path).at(-1);expect(cleared.body.endDate).toBeNull();expect(cleared.body).not.toHaveProperty('end_date');await page.reload();await expect(page.getByRole('button',{name:'编辑里程碑：'+value,exact:true})).toBeVisible();expect(state.milestones[0].endDate).toBeNull();await expect(page.locator('.event-secondary')).not.toContainText('2026-10-02')}}})

test('微信读书下拉同步与失败重试保留数据', async ({ page }) => {
  const { pullDown } = require('./gestures');
  await setup(page);
  let calls = 0;
  let fail = false;
  await page.route('**/api/weread/sync?**', async route => {
    calls++;
    await route.fulfill({ json: fail
      ? { code: 1, message: '模拟同步失败' }
      : { code: 0, data: { stats: { totalReadTime: calls * 3600 }, lastSyncTime: '模拟同步时间' } }
    });
  });
  await page.goto('/#/pages/records/weread');
  const metric = page.locator('.dashboard-metric').first();
  await expect(metric).toContainText('1小时');
  await expect(page.getByRole('button', { name: '同步微信读书', exact: true })).toHaveCount(0);
  await expect(page.getByText('模拟同步时间', { exact: true })).toHaveCount(0);
  await pullDown(page, '.category-pager-scroll:has(.category-pager-active)');
  await expect(metric).toContainText('2小时');
  await expect(page.locator('.uni-scroll-view-refresher')).not.toBeVisible();
  fail = true;
  await pullDown(page, '.category-pager-scroll:has(.category-pager-active)');
  await expect(page.getByRole('alert')).toHaveAccessibleName('更新失败：模拟同步失败');
  await expect(metric).toContainText('2小时');
  await expect(page.locator('.uni-scroll-view-refresher')).not.toBeVisible();
  fail = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(metric).toContainText('4小时');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

const oldCoverKey = '57e6baad-a51b-432e-8159-021691627a6e';
const uploadedCoverKey = 'c16e7891-5044-4608-8be0-283fcf16c374';
for (const kind of ['movie', 'read']) {
  for (const customCover of [true, false]) test(`${kind} 豆瓣解析${customCover ? '保留个人附件' : '使用共享封面'}且不提交预览 URL`, async ({ page }) => {
    const state = await setup(page);
    await page.route('**/api/file/preview/*', route => route.fulfill({ contentType: 'image/png', body: coverImage }));
    const base = kind === 'movie' ? '/movie' : '/read-record';
    const doubanUrl = `https://${kind === 'movie' ? 'movie' : 'book'}.douban.com/subject/123/`;
    state.movies[0].fileId = customCover ? oldCoverKey : '';
    await page.route('**/api/creative-works/123/cover', route => route.fulfill({ contentType: 'image/png', body: coverImage }));
    await page.route(`**/api${base}/parse-douban?**`, route => route.fulfill({
      json: { code: 0, data: { title: '新豆瓣条目', url: doubanUrl, fileId: null, coverImgUrl: '/creative-works/123/cover' } },
    }));
    await page.goto(`/#/pages/records/library?kind=${kind}`);
    await page.getByRole('button', { name: kind === 'movie' ? '编辑记录' : '编辑《' + state.movies[0].title + '》', exact: true }).click();
    // Vapor H5 的 input 外层标签没有原生 type 属性，避免 Playwright 全局角色推断异常。
    const editor = page.locator('.record-edit-page');
    await expect(editor.locator('[aria-label="封面链接"]')).toHaveCount(0);
    await expect(editor.locator('[role="button"][aria-label="添加文件"]')).toHaveCount(0);
    const readCover = editor.locator('.read-cover');
    const beforeCover = kind === 'read' && !customCover ? await stableBox(readCover) : null;
    if (kind === 'movie') await editor.getByRole('button', { name: '豆瓣导入', exact: true }).click();
    await editor.locator('[aria-label="豆瓣链接"] input').fill(doubanUrl);
    await editor.getByRole('button', { name: kind === 'movie' ? '导入' : '解析豆瓣链接', exact: true }).click();
    const cover = customCover
      ? editor.locator('.attachment-image[aria-label="新豆瓣条目 封面"] img')
      : editor.locator('.library-external-cover .library-cover-image img');
    await expect(cover).toHaveJSProperty('naturalWidth', 72);
    await expect(editor.locator('.attachment-tile')).toHaveCount(customCover ? 1 : 0);
    await editor.getByRole('button', { name: customCover ? '预览附件' : '预览新豆瓣条目封面', exact: true }).click();
    const photo = page.getByRole('dialog', { name: '新豆瓣条目封面', exact: true });
    await expect(photo.locator('.viewer-tint')).toHaveCSS('opacity', '1');
    await page.keyboard.press('Escape');
    await expect(photo).toHaveCount(0);
    if (kind === 'read' && !customCover) {
      await expect(editor.getByRole('button', { name: '更换封面', exact: true })).toBeVisible();
      expect((await stableBox(readCover)).height).toBeCloseTo(beforeCover.height, 0);
    }
    await editor.locator('[role="button"][aria-label="保存"]').click();
    await expect(editor).toHaveCount(0);
    const body = state.writes.filter(write => write.path === `/api${base}`).at(-1).body;
    expect(body).not.toHaveProperty('fileId');
    expect(state.movies[0].fileId).toBe(customCover ? oldCoverKey : '');
    expect(body.title).toBe('新豆瓣条目');
    expect(body.url).toBe(doubanUrl);
    expect(body).not.toHaveProperty('coverImgUrl');
  });

  test(`${kind} 自定义封面上传保存 fileId，移除后不重新抓取URL`, async ({ page }) => {
    const state = await setup(page);
    await page.route('**/api/file/preview/*', route => route.fulfill({ contentType: 'image/png', body: coverImage }));
    const base = kind === 'movie' ? '/movie' : '/read-record';
    state.movies[0].fileId = oldCoverKey;
    state.movies[0].coverImgUrl = 'https://img1.doubanio.com/old-cover.jpg';
    let uploaded = false;
    await page.route('**/api/file/upload', async route => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataBuffer().toString()).toContain(kind === 'movie' ? 'movie' : 'read');
      uploaded = true;
      await route.fulfill({ json: { code: 0, data: { id: uploadedCoverKey, fileName: 'custom-cover.png' } } });
    });
    await page.goto(`/#/pages/records/library?kind=${kind}`);
    await page.getByRole('button', { name: kind === 'movie' ? '编辑记录' : '编辑《' + state.movies[0].title + '》', exact: true }).click();
    // Vapor H5 的 input 外层标签没有原生 type 属性，避免 Playwright 全局角色推断异常。
    const editor = page.locator('.record-edit-page');
    await editor.locator('[role="button"][aria-label="移除附件"]').click();
    const chooser = page.waitForEvent('filechooser');
    await editor.getByRole('button', { name: '添加封面', exact: true }).click();
    await (await chooser).setFiles({
      name: 'custom-cover.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'),
    });
    await expect(editor.locator('.attachment-image[aria-label="custom-cover.png"] img')).toHaveJSProperty('naturalWidth', 72);
    await expect(editor.getByRole('button', { name: '添加封面', exact: true })).toHaveCount(0);
    await editor.locator('[role="button"][aria-label="保存"]').click();
    await expect(editor).toHaveCount(0);
    expect(uploaded).toBe(true);
    let body = state.writes.filter(write => write.path === `/api${base}`).at(-1).body;
    expect(body.fileId).toBe(uploadedCoverKey);
    expect(body).not.toHaveProperty('coverImgUrl');
    await page.getByRole('button', { name: kind === 'movie' ? '编辑记录' : '编辑《' + state.movies[0].title + '》', exact: true }).click();
    await editor.locator('[role="button"][aria-label="移除附件"]').click();
    await editor.locator('[role="button"][aria-label="保存"]').click();
    await expect(editor).toHaveCount(0);
    body = state.writes.filter(write => write.path === `/api${base}`).at(-1).body;
    expect(body.fileId).toBeNull();
    expect(body).not.toHaveProperty('coverImgUrl');
  });
}

test('荣誉独立编辑页置顶并在删除失败后保留编辑内容', async ({ page, apiMock }) => {
  const record = { id, title: '模拟待置顶荣誉', honorDate: '2026-10-01', issuer: '模拟机构', isTop: 0, tags: [], files: [] };
  const previous = { ...record, id: '82', title: '模拟较新荣誉', honorDate: '2026-11-01' };
  let rows = [previous, record], deleteAttempts = 0;
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '6', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/honorRecords': () => ok(rows),
    'GET /api/honorCategories': ok([]),
    ['POST /api/honorRecords/toggleTop/' + id]: () => { record.isTop = 1; return ok(true); },
    'POST /api/honorRecords/batchDelete': request => {
      expect(request.postDataJSON()).toEqual({ idList: [id] });
      if (++deleteAttempts === 1) return { json: { code: 1, message: '模拟删除失败', data: null } };
      rows = rows.filter(row => row.id !== id);
      return ok(true);
    },
  });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'honor-editor-fixture'));
  await page.goto('/#/pages/records/honor');
  const opening = page.getByRole('button', { name: '编辑荣誉：' + record.title, exact: true });
  await opening.click();
  const editor = page.getByRole('region', { name: '编辑荣誉', exact: true });
  await expect(page).toHaveURL(/records\/honor-edit\?id=9223372036854775807$/);
  await editor.getByRole('button', { name: '置顶荣誉', exact: true }).click();
  await expect(editor.getByRole('button', { name: '取消置顶', exact: true })).toBeVisible();
  await editor.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('button', { name: /^编辑荣誉：/ }).first()).toHaveAccessibleName('编辑荣誉：' + record.title);

  await opening.click();
  await editor.getByRole('textbox', { name: '颁发机构', exact: true }).fill('留在表单中的草稿');
  await editor.getByRole('button', { name: '删除荣誉', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: '删除荣誉', exact: true });
  await expect(confirmation).toContainText(record.title);
  await confirmation.getByRole('button', { name: '确定', exact: true }).click();
  await expect(confirmation.getByRole('alert')).toHaveText('模拟删除失败');
  await expect(editor.getByRole('textbox', { name: '颁发机构', exact: true })).toHaveValue('留在表单中的草稿');
  await confirmation.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page).toHaveURL(/records\/honor$/);
  await expect(opening).toHaveCount(0);
  await expect(page.getByRole('button', { name: '编辑荣誉：' + previous.title, exact: true })).toBeVisible();
});
