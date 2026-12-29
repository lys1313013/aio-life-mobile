const { summaries, history } = require('./fixtures-messages');
const { expectSingleRefundPreview, selectBillFile } = require('./support/finance-import');
const { chooseCategory } = require('./support/category-field');
const { baseURL } = require('../support/base-url.cjs');
const {test,expect}=require('./support/test');
const {dashboardFixture}=require('./fixtures.js');
async function setup(page){const state={fail:false,calls:[],messages:[{id:'99',type:1,senderId:'2',receiverId:'1',createTime:'2026-12-01 10:00:00',title:'模拟通知',content:'模拟内容',isRead:false}],person:{id:'11',name:'模拟人物',category:'社会',notes:'保留备注',socialLinks:'fixture-link',relationships:[]},cards:[{id:'88',bankId:'9',bankName:'模拟银行',cardName:'模拟卡',cardType:'credit',cardNoLast4:'1234',status:'normal',sortOrder:1,tags:[],coverFileIds:[],creditLimit:10000}],bindings:[{platform:'github',platformUsername:'fixture'},{platform:'csdn',platformUsername:'fixture'},{platform:'leetcode',platformUsername:'fixture'}]};await page.addInitScript(()=>localStorage.setItem('aio-life-mobile.access-token.v1','domain-fixture'));await page.route((baseURL + '/api/**'),async route=>{const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();let data=dashboardFixture(path);if(path==='/api/user/info')data={id:'1',accountUsername:'fixture',nickname:'模拟用户',roles:['admin']};if(path==='/api/userbinds/list')data=state.bindings;if(path==='/api/userDictType/getByDictType')data={dictDetailList:[{id:'81',dictLabel:'餐饮',dictValue:'1'},{id:'82',dictLabel:'支付宝',dictValue:'1'}]};if(path.endsWith('/query'))data={items:[],total:0};if(path.includes('statisticsBy'))data=[{year:2026,month:9,detail:[{typeId:'81',typeName:'餐饮',bookkeepingAmount: path.includes('/expense/')?70:120, grossAmount: path.includes('/expense/')?70:120}]},{year:2026,month:10,detail:[{typeId:'81',typeName:'餐饮',bookkeepingAmount: path.includes('/expense/')?140:100, grossAmount: path.includes('/expense/')?140:100}]}];if(path==='/api/bank-cards')data=state.cards;if(path==='/api/bank-cards/banks')data=[{id:'9',name:'模拟银行'}];if(path==='/api/bank-cards/tags')data=[];if(path==='/api/bank-cards/88'&&method==='PUT'){state.calls.push({path,body:route.request().postDataJSON()});if(state.fail)return route.fulfill({json:{code:1,message:'模拟保存失败'}});data={...state.cards[0],...route.request().postDataJSON()};state.cards=[data]}if(path==='/api/bank-cards/88/number')data='622200001234';if(path==='/api/user/2/basic')data={id:'2',nickname:'模拟好友',avatarUrl:null};if(path==='/api/message/conversations')data=summaries(state.messages);if(path==='/api/message/conversations/2/messages')data=history(state.messages,'2');if(path==='/api/message/admin/list')data={items:state.messages,total:state.messages.length};if(path==='/api/message/conversations/2/read'&&method==='PUT'){for(const message of state.messages)if(message.senderId==='2'&&message.receiverId==='1')message.isRead=true;data=null}if(path==='/api/mcp/tools')data=[{name:'fixture_tool',description:'模拟工具',inputSchema:{properties:{name:{type:'string',description:'名称'},count:{type:'integer'}},required:['name']}}];if(path==='/api/mcp/tools/call'){state.calls.push({path,body:route.request().postDataJSON()});if(state.fail)return route.fulfill({json:{code:1,message:'模拟工具失败'}});data={content:[{type:'text',text:'模拟执行成功'}],isError:false}}if(path==='/api/relationships/graph')data={nodes:[{id:'11',name:'模拟人物',category:'社会'},{id:'12',name:'模拟朋友与很长姓名的关系节点',category:'社会'}],edges:[{source:'11',target:'12',relationType:'朋友',direction:'双向'}]};if(path==='/api/relationships/persons/11'&&method==='GET')data=state.person;if(path==='/api/relationships/persons/11'&&method==='PUT'){state.calls.push({path,body:route.request().postDataJSON()});if(state.fail)return route.fulfill({json:{code:1,message:'模拟保存失败'}});state.person={...state.person,...route.request().postDataJSON()};data=true}if(path==='/api/expense/saveBatch'){state.calls.push({path,body:route.request().postDataJSON()});if(state.fail)return route.fulfill({json:{code:1,message:'交易号已存在: fixture1'}});data=null}if(path==='/api/csdn/stats')data={viewCount:100,originalCount:8,rank:10,fansCount:2,likeCount:3};if(path==='/api/csdn/articles')data=[{id:'1',title:'模拟文章',url:'https://example.com/fixture',postTime:'2026-10-01',viewCount:10,commentCount:0}];if(path==='/api/github/recent-commits')data=[];if(data===undefined)data=[];await route.fulfill({json:{code:0,data}})});await page.route(/\/api\/github\/(?:calendar|repos|repository\/[^?]+)(?:\?|$)/,async route=>{const url=route.request().url();let data=[];if(url.endsWith('/github/calendar'))data={data:{user:{contributionsCollection:{contributionCalendar:{totalContributions:1,weeks:[{contributionDays:[{date:'2026-10-01',contributionCount:1}]}]}}}}};await route.fulfill({json:{code:0,data}})});await page.route('**/api/leetcode/data/**',route=>route.fulfill({json:{code:0,data:{userProfilePublicProfile:{siteRanking:5},userProfileUserQuestionProgress:{numAcceptedQuestions:[{difficulty:'EASY',count:2}],numFailedQuestions:[],numUntouchedQuestions:[]},userContestRanking:{rating:1500},userCalendar:{submissionCalendar:'{}',streak:1,totalActiveDays:1},todayRecord:[],recentACSubmissions:[]}}}));return state}
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`领域页面模拟加载 ${width} ${theme}`,async({page})=>{await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page);for(const route of ['finance/index','finance/expense','finance/import','finance/cards','coding/github','coding/leetcode','coding/csdn','messages/index','relationship/index','mcp/index']){await page.goto('/#/pages/'+route);await expect(page.locator(route==='relationship/index'?'.preview-nav':'.page-navigation').last()).toBeVisible();await expect(page.locator('.mobile-button-busy')).toHaveCount(0,{timeout:10000});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);if(route==='finance/index'||route==='relationship/index'){await page.screenshot({path:require('node:path').resolve(__dirname,`../../test-results/domains-${route.split('/')[0]}-${width}-${theme}.png`),fullPage:true})}}expect(errors).toEqual([])});
test('MCP实际参数表单失败保留并重试',async({page})=>{const state=await setup(page);await page.goto('/#/pages/mcp/index');await page.getByRole('button',{name:'输入参数并调用 fixture_tool',exact:true}).click();await page.locator('[aria-label="name"] input').fill('fixture');await page.locator('[aria-label="count"] input').fill('2');state.fail=true;await page.getByRole('button',{name:'执行工具',exact:true}).click();await expect(page.getByText('模拟工具失败',{exact:true})).toBeVisible();state.fail=false;await page.getByRole('button',{name:'执行工具',exact:true}).click();await expect(page.getByText('模拟执行成功',{exact:true})).toBeVisible();expect(state.calls.at(-1).body.arguments).toEqual({name:'fixture',count:2})});
test('人物编辑失败保留社交与备注字段', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/#/pages/relationship/index');
  const button = name => page.getByRole('button', { name, exact: true });
  await button('模拟人物').click();
  await button('查看模拟人物的资料').click();
  await button('编辑人物').click();
  const name = page.getByRole('textbox', { name: '姓名', exact: true });
  await name.fill('模拟新姓名');
  state.fail = true;
  await button('保存').click();
  await expect(page.getByText('模拟保存失败', { exact: true })).toBeVisible();
  await expect(name).toHaveValue('模拟新姓名');
  expect(state.person.name).toBe('模拟人物');
  state.fail = false;
  await button('保存').click();
  await expect(button('编辑人物')).toContainText('模拟新姓名');
  const writes = state.calls.filter(call => call.path === '/api/relationships/persons/11');
  expect(writes).toHaveLength(2);
  expect(writes[1].body).toEqual(writes[0].body);
  expect(writes[1].body).not.toHaveProperty('socialLinks');
  expect(writes[1].body).toMatchObject({ name: '模拟新姓名', notes: '保留备注' });
  expect(state.person).toMatchObject({ name: '模拟新姓名', socialLinks: 'fixture-link', notes: '保留备注' });
});
test('银行卡编辑留空卡号保留封面并失败恢复',async({page})=>{await page.addInitScript(()=>localStorage.setItem('bank-card-view-mode','grid'));const state=await setup(page);await page.goto('/#/pages/finance/cards');await page.getByRole('button', { name: '银行卡更多操作', exact: true }).first().click();await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();await page.locator('[aria-label="别名"] input').fill('模拟新别名');state.fail=true;await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.getByText('模拟保存失败',{exact:true})).toBeVisible();state.fail=false;await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.getByText('模拟新别名',{exact:true})).toBeVisible();expect(state.calls.at(-1).body.cardNo).toBeUndefined();expect(state.calls.at(-1).body.coverFileIds).toEqual([])});
test('账单CSV预览和后端重复失败保留',async({page})=>{const state=await setup(page);await page.goto('/#/pages/finance/import');await selectBillFile(page);await expectSingleRefundPreview(page);
  const filter = page.getByRole('button', { name: '筛选排序', exact: true });
  await filter.click();
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  await chooseCategory(page, '原交易分类', '餐饮');
  await sheet.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('餐饮 · 1 笔', { exact: true })).toBeVisible();
  await expect(filter).toHaveAccessibleDescription('已启用筛选');
  state.fail=true;await page.getByRole('button',{name:'确认导入',exact:true}).click();await expect(page.getByRole('alert',{name:'导入失败：交易号已存在: fixture1',exact:true})).toBeVisible();await expectSingleRefundPreview(page);state.fail=false;await expect(page.getByRole('button',{name:'确认导入',exact:true})).toHaveAttribute('aria-busy','false');await page.getByRole('button',{name:'确认导入',exact:true}).click();await expect(page.getByRole('button',{name:'确认导入',exact:true})).toHaveCount(0);expect(state.calls.at(-1).body[0].bookkeepingAmount).toBe(26.4)});
test('银行卡封面失败可见且可独立重试',async({page,waitForGetFailure})=>{const state=await setup(page);state.cards[0].coverFileIds=['b3863ef5-d24e-4120-964e-000000000140'];let count=0;await page.route((baseURL + '/api/file/preview/b3863ef5-d24e-4120-964e-000000000140'),route=>{count++;return count<=6?route.fulfill({status:500,body:'fixture failure'}):route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8XsAAAAASUVORK5CYII=','base64')})});await page.goto('/#/pages/finance/cards');await waitForGetFailure(page.getByText('附件加载失败，请重试',{exact:true}));expect(count).toBe(6);await page.getByRole('button',{name:'重试封面',exact:true}).click();await expect(page.locator('.card .cover')).toBeVisible();await expect(page.getByRole('button',{name:'重试封面',exact:true})).toHaveCount(0);expect(count).toBe(7)});
for (const theme of ['light', 'dark']) test(`消息会话双向气泡与发送失败恢复 ${theme}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ colorScheme: theme });
  const state = await setup(page);
  state.messages = [
    { id: '1', senderId: '2', receiverId: '1', type: 1, title: 'Chat Message', content: '模拟来信', createTime: '2026-10-04 09:30:00', isRead: false },
    { id: '2', senderId: '1', receiverId: '2', type: 1, title: 'Chat Message', content: '模拟回复', createTime: '2026-10-04 09:31:00', isRead: true },
  ];
  let fail = true;
  await page.route((baseURL + '/api/message'), async route => {
    if (fail) return route.fulfill({ json: { code: 1, message: '模拟发送失败' } });
    await route.fulfill({ json: { code: 0, data: { ...route.request().postDataJSON(), id: '3', senderId: '1', isRead: true, createTime: '2026-10-04 09:32:00' } } });
  });
  await page.goto('/#/pages/messages/index');
  await expect(page.locator('.messages-page-active .conversation')).toHaveCount(1);
  await expect(page.locator('.messages-page-active .conversation-preview')).toHaveText('模拟回复');
  await page.locator('.messages-page-active .conversation').click();
  await expect(page.locator('.bubble')).toHaveCount(2);
  await expect(page.locator('.bubble-own')).toContainText('模拟回复');
  await expect(page.getByRole('tab', { name: 'AI', exact: true })).toHaveCount(0);
  const input = page.locator('.chat-input textarea');
  await input.fill('模拟新回复');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('模拟发送失败');
  await expect(input).toHaveValue('模拟新回复');
  await expect(page.locator('.bubble')).toHaveCount(2);
  fail = false;
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(input).toHaveValue('');
  await expect(page.locator('.bubble')).toHaveCount(3);
  await expect(page.locator('.bubble-own').last()).toContainText('模拟新回复');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page.locator('.messages-page-active .conversation-preview')).toHaveText('模拟新回复');
});
