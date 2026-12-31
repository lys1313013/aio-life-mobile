const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures.js');
async function setup(page) {
 const state={writes:[],fail:false,unlock:false,security:[],wechat:{enabled:false,bound:false,bizType:'HOME_CARD_REMINDER',templateId:null}};
 await page.route(/^https?:\/\/[^/]+\/api\//, async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();
  let data=dashboardFixture(path);
  if(path==='/api/auth/login')data={accessToken:'preferences-fixture'};
  if(path==='/api/user/info')data={id:'9007199254740993',nickname:'设置测试',hasPassword:true,wechatBound:true};
  if(path==='/api/menu/all')data=[{name:'记录',meta:{menuId:'root',title:'记录'},children:[{name:'笔记',meta:{menuId:'9223372036854775807',title:'笔记'}}]}];
  if(path==='/api/auth/secondary-lock/menus'){data=[];if(method==='PUT'){state.security.push(route.request().postDataJSON());data=true;}}
  if(path==='/api/auth/secondary-password/status')data={hasPassword:true};
  if(path==='/api/notification/channels/wechat-mini')data=state.wechat;
  if(path==='/api/notification/home-cards')data=[];
  if(path==='/api/notification/preferences')data=[{bizType:'fixture-visible',visible:true,description:'通知事件',channels:[{channel:'EMAIL',isEnabled:1}]},{bizType:'fixture-hidden',visible:false,description:'隐藏事件',channels:[{channel:'STATION',isEnabled:1}]}];
  if(path==='/api/anniversaryRecords'){
   if(!state.unlock)return route.fulfill({json:{code:2001,message:'需要二级密码验证',data:{menuPath:'/record/anniversary'}}});
   data=[];
  }
  if(path==='/api/auth/secondary-verify') {state.unlock=true;data={menuPath:'/record/anniversary'};}
  if(path==='/api/menu/preferences')data={menus:[{id:'root',title:'记录',children:[{id:'9223372036854775807',title:'笔记',children:[]}]}],hiddenMenuIds:[]};
  if(path==='/api/auth/change-password'){
   state.writes.push({path,body:route.request().postDataJSON()});
   if(state.fail)return route.fulfill({json:{code:1,message:'保存失败，请重试'}});
   data=null;
  }
  if(path==='/api/menu/preferences'&&method==='PUT')state.writes.push({path,body:route.request().postDataJSON()});
  return route.fulfill({json:{code:0,data:data??[]}});
 });
 await page.goto('/');
 await page.locator('[aria-label="账号"] input').fill('fixture');
 await page.locator('[aria-label="密码"] input').fill('fixture-password');
 await page.getByRole('button',{name:'登录',exact:true}).click();
 await expect(page.locator('.dashboard-scroll')).toBeVisible();
 return state;
}
test('账号与安全直接进入修改密码表单，校验、失败保留和重试',async({page})=>{
 const state=await setup(page);
 await page.goto('/#/pages/profile-settings/account-security');
 await page.getByRole('button',{name:'修改密码',exact:true}).click();
 const dialog=page.getByRole('form',{name:'修改密码',exact:true});
 await expect(dialog).toBeVisible();
 await expect(page.getByRole('button',{name:'修改密码',exact:true})).toHaveCount(0);
 await dialog.locator('[aria-label="旧密码"] input').fill('old-fixture');
 await dialog.locator('[aria-label="新密码"] input').fill('new-fixture');
 await dialog.locator('[aria-label="确认密码"] input').fill('bad');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog.getByRole('alert')).toContainText('两次输入');
 expect(state.writes).toHaveLength(0);
 await dialog.locator('[aria-label="确认密码"] input').fill('new-fixture');state.fail=true;
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog.getByRole('alert')).toContainText('保存失败');
 await expect(dialog.locator('[aria-label="新密码"] input')).toHaveValue('new-fixture');state.fail=false;
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog.locator('[aria-label="新密码"] input')).toHaveValue('');
 await expect(dialog.locator('[aria-label="旧密码"] input')).toHaveValue('');
 await expect(dialog.locator('[aria-label="确认密码"] input')).toHaveValue('');
 expect(state.writes.at(-1).body).toEqual({oldPassword:'old-fixture',newPassword:'new-fixture'});
 await dialog.getByRole('button',{name:'取消',exact:true}).click();
 await expect(page).toHaveURL(/\/pages\/profile-settings\/account-security$/);
});
test('H5 无密码账号引导微信验证，不提交普通改密', async ({ page, apiMock }) => {
 const ok = data => ({ json: { code: 0, message: null, data } });
 apiMock({
  'GET /api/user/info': ok({ id: '9007199254740993', accountUsername: 'u_fixture', hasPassword: false, wechatBound: true }),
  'GET /api/auth/secondary-lock/menus': ok([]),
  'GET /api/menu/all': ok([]),
  'GET /api/menu/visuals': ok({ menus: [], cards: [], bindingRequiredPaths: [] }),
 });
 await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture'));
 await page.goto('/#/pages/profile-settings/account-security');
 await page.getByRole('button', { name: '绑定邮箱', exact: true }).click();
 const binding = page.getByRole('dialog', { name: '绑定邮箱', exact: true });
 await expect(binding.getByText(/请在微信小程序或网页版验证微信身份/)).toBeVisible();
 await binding.getByRole('button', { name: '关闭', exact: true }).click();
 await expect(binding).toHaveCount(0);
 await page.getByRole('button', { name: '设置密码', exact: true }).click();
 await expect(page.getByText(/请在微信小程序的/)).toBeVisible();
 await expect(page.locator('input[type="password"]')).toHaveCount(0);
});
test('修改登录账号保留失败输入，次数用完展示下一年恢复日期', async ({ page, apiMock }) => {
 const ok = data => ({ json: { code: 0, message: null, data } });
 const state = { year: 2026, remainingChanges: 1, accountUsername: 'u_fixture' };
 const writes = [];
 apiMock({
  'GET /api/user/info': ok({ id: '9007199254740993', nickname: '原昵称', accountUsername: 'u_fixture', hasPassword: false, wechatBound: true }),
  'GET /api/auth/secondary-lock/menus': ok([]),
  'GET /api/menu/all': ok([]),
  'GET /api/menu/visuals': ok({ menus: [], cards: [], bindingRequiredPaths: [] }),
  'GET /api/auth/username': () => ok(state),
  'PUT /api/auth/username': request => {
   const body = request.postDataJSON();
   writes.push(body);
   if (body.newUsername === 'taken') return { json: { code: 1, message: '该登录账号已被使用' } };
   state.accountUsername = body.newUsername;
   state.remainingChanges--;
   return ok(state);
  },
 });
 await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture'));
 await page.goto('/#/pages/profile-settings/account-security');
 const edit = page.getByRole('button', { name: '修改登录账号', exact: true });
 await edit.click();
 const modal = page.getByRole('dialog', { name: '修改登录账号' });
 await expect(modal.getByText(/今年还可修改 1 次/)).toBeVisible();
 const input = modal.locator('[aria-label="新账号"] input');
 const save = modal.getByRole('button', { name: '确认修改' });
 await input.fill('U_FIXTURE');
 await save.click();
 await expect(modal.getByText('新账号不能与当前账号相同')).toBeVisible();
 expect(writes).toEqual([]);
 await input.fill('taken');
 await save.click();
 await expect(modal.getByText('该登录账号已被使用')).toBeVisible();
 await expect(input).toHaveValue('taken');
 await input.fill(' updated_fixture ');
 await save.click();
 await expect(page.getByText('updated_fixture', { exact: true })).toBeVisible();
 await expect(modal).toHaveCount(0);
 await edit.click();
 await expect(modal.getByText(/2027 年 1 月 1 日/)).toBeVisible();
 await expect(save).toHaveCount(0);
 await modal.getByRole('button', { name: '知道了' }).click();
 expect(writes).toEqual([{ currentUsername: 'u_fixture', newUsername: 'taken' }, { currentUsername: 'u_fixture', newUsername: 'updated_fixture' }]);
});
for (const entry of ['account-security', 'settings']) {
 test(`已有密码从 ${entry} 验证身份后首次绑定邮箱，错误验证码可重试`, async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const email = 'fixture@example.test';
  const writes = [];
  apiMock({
   'GET /api/user/info': ok({ id: '9007199254740993', accountUsername: 'u_fixture', hasPassword: true, wechatBound: true }),
   'GET /api/auth/secondary-lock/menus': ok([]),
   'GET /api/menu/all': ok([]),
   'GET /api/menu/visuals': ok({ menus: [], cards: [], bindingRequiredPaths: [] }),
   'POST /api/auth/email-binding/code': request => {
    writes.push(request.postDataJSON());
    return ok(180);
   },
   'POST /api/auth/email-binding': request => {
    writes.push(request.postDataJSON());
    return request.postDataJSON().code === '001234' ? ok(null) : { json: { code: 1, message: '验证码错误' } };
   },
  });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture'));
  await page.goto('/#/pages/profile-settings/' + entry);
  const bind = page.getByRole('button', { name: '绑定邮箱', exact: true });
  await bind.click();
  const modal = page.getByRole('dialog', { name: '绑定邮箱', exact: true });
  await modal.locator('[aria-label="邮箱"] input').fill(email);
  await modal.locator('[aria-label="登录密码"] input').fill(' fixture ');
  await modal.getByRole('button', { name: '发送验证码' }).click();
  const code = modal.locator('[aria-label="邮箱验证码"] input');
  await modal.getByRole('button', { name: '修改邮箱' }).click();
  await modal.getByRole('button', { name: '返回验证码输入' }).click();
  await code.fill('111111');
  await modal.getByRole('button', { name: '确认绑定' }).click();
  await expect(modal.getByText('验证码错误')).toBeVisible();
  await code.fill('001234');
  await modal.getByRole('button', { name: '确认绑定' }).click();
  await expect(page.getByText('fi***@example.test', { exact: true })).toBeVisible();
  await expect(bind).toHaveCount(0);
  expect(writes).toEqual([{ email, password: ' fixture ' }, { email, code: '111111' }, { email, code: '001234' }]);
 });
}
for (const entry of ['account-security', 'settings']) {
 test(`${entry} 先验证原邮箱再换绑，输错不改原邮箱，无微信可前往反馈`, async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const original = 'existing@example.test', email = 'next@example.test';
  const verificationTicket = 'b'.repeat(32);
  const writes = [];
  apiMock({
   'GET /api/user/info': ok({ id: '9007199254740993', nickname: '测试', accountUsername: 'u_fixture', email: original, hasPassword: true, wechatBound: false }),
   'GET /api/auth/secondary-lock/menus': ok([]),
   'GET /api/menu/all': ok([]),
   'GET /api/menu/visuals': ok({ menus: [], cards: [], bindingRequiredPaths: [] }),
   'POST /api/auth/email-binding/current-code': () => ok(180),
   'POST /api/auth/email-binding/verify': request => {
    writes.push(request.postDataJSON());
    return request.postDataJSON().currentCode === '001234' ? ok(verificationTicket) : { json: { code: 1, message: '原验证码错误' } };
   },
   'POST /api/auth/email-binding/code': request => { writes.push(request.postDataJSON()); return ok(180); },
   'POST /api/auth/email-binding': request => {
    writes.push(request.postDataJSON());
    return request.postDataJSON().code === '005678' ? ok(null) : { json: { code: 1, message: '新验证码错误' } };
   },
  });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture'));
  await page.goto('/#/pages/profile-settings/' + entry);
  await expect(page.getByText('ex***@example.test', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '修改邮箱', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '修改邮箱', exact: true });
  const button = name => modal.getByRole('button', { name, exact: true });
  await button('原邮箱无法使用').click();
  await expect(button('前往反馈')).toBeVisible();
  await expect(modal.locator('input[type=password]')).toHaveCount(0);
  await button('返回原邮箱验证').click();
  await button('发送验证码').click();
  const current = modal.locator('[aria-label="原邮箱验证码"] input');
  await current.fill('111111');
  await button('下一步').click();
  await expect(modal.getByText('原验证码错误')).toBeVisible();
  await current.fill('001234');
  await button('下一步').click();
  const next = modal.locator('[aria-label="新邮箱"] input');
  await next.fill(original.toUpperCase());
  await button('发送验证码').click();
  await expect(modal.getByText('新邮箱不能与原邮箱相同')).toBeVisible();
  await next.fill(email);
  await button('发送验证码').click();
  const code = modal.locator('[aria-label="邮箱验证码"] input');
  await code.fill('111111');
  await button('确认换绑').click();
  await expect(modal.getByText('新验证码错误')).toBeVisible();
  await expect(page.getByText('ex***@example.test', { exact: true })).toHaveCount(1);
  await code.fill('005678');
  await button('确认换绑').click();
  await expect(page.getByText('ne***@example.test', { exact: true })).toBeVisible();
  expect(writes).toEqual([{ currentCode: '111111' }, { currentCode: '001234' }, { email, verificationTicket },
   { email, verificationTicket, code: '111111' }, { email, verificationTicket, code: '005678' }]);
 });
}
test('接口菜单锁解锁后重试一次，隐藏菜单保留长ID',async({page})=>{
 const state=await setup(page);
 await page.goto('/#/pages/records/anniversary');
 await expect(page).toHaveURL(/#\/pages\/records\/anniversary$/);
 const dialog=page.getByRole('dialog',{name:'解锁菜单',exact:true});
 await expect(dialog).toBeVisible();
 await dialog.locator('[aria-label="二级密码"] input').fill('001234');
 await dialog.getByRole('button',{name:'确认密码',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('button',{name:'新增纪念日',exact:true})).toBeEnabled();
 expect(state.unlock).toBe(true);
 await page.goto('/#/pages/profile-settings/preferences?section=menus');
 await page.reload();
 await page.locator('[aria-label="显示记录 / 笔记"]').click();
 await page.getByRole('button',{name:'保存',exact:true}).click();
 await expect.poll(()=>state.writes.length).toBe(1);
 expect(state.writes[0].body).toEqual({menuIds:['9223372036854775807']});
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`设置布局 ${width} ${theme}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);
 await page.goto('/#/pages/profile-settings/preferences?section=password');
 await page.reload();
 const panel=page.getByRole('form',{name:'修改密码',exact:true});await expect(panel).toBeVisible();
 const box=await panel.boundingBox();expect(box.width).toBeLessThanOrEqual(width-24);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(901);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`test-results/preferences-${width}-${theme}.png`,fullPage:true});
});

test('菜单锁使用完整字符串ID与二级密码',async({page})=>{
 const state=await setup(page);
 await page.goto('/#/pages/profile-settings/security');
 await page.getByRole('button',{name:'展开记录',exact:true}).click();
 await page.locator('[aria-label="锁定记录 / 笔记"]').click();
 await page.getByRole('button',{name:'保存菜单锁',exact:true}).click();
 const lock=page.getByRole('dialog',{name:'确认菜单锁',exact:true});
 await lock.locator('[aria-label="二级密码"] input').fill('001234');
 await lock.getByRole('button',{name:'确认密码',exact:true}).click();
 await expect(lock).toHaveCount(0);
 expect(state.security[0]).toEqual({menuIds:['9223372036854775807','root'],secondaryPassword:'001234'});
});

test('离开锁定页面取消等待，返回不保留二级密码',async({page})=>{
 await setup(page);
 await page.goto('/#/pages/records/anniversary');
 await expect(page).toHaveURL(/#\/pages\/records\/anniversary$/);
 const dialog=page.getByRole('dialog',{name:'解锁菜单',exact:true});
 await expect(dialog).toBeVisible();
 await dialog.locator('[aria-label="二级密码"] input').fill('001234');
 await page.goto('/#/pages/profile-settings/security');
 await expect(dialog).toHaveCount(0);
 await page.goBack();
 await expect(dialog).toBeVisible();
 await expect(dialog.locator('[aria-label="二级密码"] input')).toHaveValue('');
 await waitForMotion(page);
 await page.mouse.click(4,4);
 await expect(dialog).toHaveCount(0);
});

test('H5显示微信渠道状态并引导到小程序，不调起原生订阅',async({page})=>{
 const state=await setup(page);
 await page.goto('/#/pages/profile-settings/notifications');
 await expect(page.getByText('暂未开通订阅消息',{exact:true})).toBeVisible();
 await expect(page.getByRole('switch',{name:'通知事件邮件',exact:true})).toBeChecked();
 await expect(page.getByText('隐藏事件',{exact:true})).toHaveCount(0);
 await expect(page.getByText('提醒卡片',{exact:true})).toHaveCount(0);
 state.wechat={enabled:true,bound:false,bizType:'HOME_CARD_REMINDER',templateId:'fixture-template'};
 await page.reload();
 await expect(page.getByText('请先通过微信登录绑定当前账号',{exact:true})).toBeVisible();
 state.wechat.bound=true;
 await page.reload();
 await expect(page.getByText('请在微信小程序内订阅',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'订阅一次',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'发送测试',exact:true})).toHaveCount(0);
});

test('首页概览提醒默认不选，跨卡保存、失败回退与重试互不影响', async ({ page, apiMock }) => {
 const ok = data => ({ json: { code: 0, message: null, data } });
 const cards = ['今日阅读', '今日运动', '扇贝单词', '多邻国', 'GitHub', '每日一题'].map((title, index) => ({
  title, cardKey: 'overview.' + ['read','exercise','shanbay','duolingo','github','leetcode'][index], isEnabled: 0,
 }));
 const calls = [];
 let release;
 const gate = new Promise(resolve => { release = resolve; });
 const write = index => async request => {
  const body = request.postDataJSON();
  calls.push([index, body]);
  if (calls.length === 1) {
   await gate;
   return { json: { code: 1, message: '提醒保存失败' } };
  }
  cards[index].isEnabled = body.isEnabled;
  return ok(cards[index]);
 };
 apiMock({
  'GET /api/user/info': ok({ id: '9007199254740993', accountUsername: 'u_fixture' }),
  'GET /api/auth/secondary-lock/menus': ok([]),
  'GET /api/menu/all': ok([]),
  'GET /api/menu/visuals': ok({ menus: [], bindingRequiredPaths: [], cards: {
    'overview.read': { icon:'svg:weread' },
    'overview.exercise': { icon:'mdi:run', iconColor:'#31B277' },
    'overview.shanbay': { icon:'svg:shanbay' },
    'overview.duolingo': { icon:'svg:duolingo' },
    'overview.github': { icon:'simple-icons:github' },
    'overview.leetcode': { icon:'platform:leetcode' },
  } }),
  'GET /api/notification/channels/wechat-mini': ok({ enabled:false, bound:false, bizType:'HOME_CARD_REMINDER' }),
  'GET /api/notification/preferences': ok(['首页卡片提醒', '新反馈通知', '反馈回复通知'].map((description, index) => ({
    description, bizType:['HOME_CARD_REMINDER','FEEDBACK_ADMIN','FEEDBACK_REPLY'][index], visible:true,
    channels:['STATION','EMAIL',...(index ? [] : ['WECHAT_MINI'])].map(channel => ({channel,isEnabled:channel==='WECHAT_MINI'?0:1})),
  }))),
  'GET /api/notification/home-cards': () => ok(cards),
  'PUT /api/notification/home-cards/overview.read': write(0),
  'PUT /api/notification/home-cards/overview.exercise': write(1),
 });
 await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture'));
 await page.goto('/#/pages/profile-settings/notifications');
 const read = page.getByRole('switch',{ name:'今日阅读未完成提醒' });
 const exercise = page.getByRole('switch',{ name:'今日运动未完成提醒' });
 await expect(page.getByRole('switch',{name:'首页卡片提醒微信',exact:true})).toBeDisabled();
 await expect(page.getByRole('switch',{name:'新反馈通知微信',exact:true})).toHaveCount(0);
 await expect(page.locator('.providers .provider')).toHaveCount(1);
 await expect(page.locator('.heading .channel-label')).toHaveText(['站内','邮件','微信']);
 const enabledReminders = page.getByRole('switch',{ name:/未完成提醒$/, checked:true });
 await expect(page.getByRole('switch',{ name:/未完成提醒$/ })).toHaveCount(6);
 await expect(page.locator('.reminder-heading')).not.toContainText('已选');
 await expect(enabledReminders).toHaveCount(0);
 await expect(read).not.toBeChecked();
 await read.click();
 await expect(read).toBeChecked();
 await expect.poll(() => calls.length).toBe(1);
 await read.click();
 await exercise.click();
 await expect(exercise).toBeChecked();
 await expect(enabledReminders).toHaveCount(2);
 await expect.poll(() => calls.length).toBe(2);
 release();
 await expect(read).not.toBeChecked();
 await expect(exercise).toBeChecked();
 await expect(enabledReminders).toHaveCount(1);
 await read.click();
 await expect.poll(() => cards[0].isEnabled).toBe(1);
 expect(calls).toEqual([[0,{isEnabled:1}],[1,{isEnabled:1}],[0,{isEnabled:1}]]);
 for (const width of [320,390,820,1440]) for (const mode of ['light','dark']) {
  await page.setViewportSize({width,height:1280});
  await page.evaluate(value => localStorage.setItem('aio-life-mobile.theme.v1',value), mode);
  await page.reload();
  await expect(read).toBeChecked();
  await expect(exercise).toBeChecked();
  await expect(page.getByText('反馈回复通知',{exact:true})).toBeVisible();
  if (width === 320) {
   const channels = page.locator('.preferences-panel').filter({ hasText: '通知方式' });
   const reminders = page.locator('.preferences-panel').filter({ hasText: '提醒卡片' });
   const first = await channels.boundingBox();
   const second = await reminders.boundingBox();
   expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
   await expect(channels.getByText('首页卡片提醒', { exact: true })).toBeInViewport({ ratio: 1 });
   await expect(channels.getByRole('switch', { name: '首页卡片提醒微信', exact: true })).toBeInViewport({ ratio: 1 });
   await expect(read).toBeInViewport({ ratio: 1 });
  }
  const column = await page.getByText('邮件',{exact:true}).boundingBox();
  for (const description of ['首页卡片提醒','新反馈通知','反馈回复通知']) {
   const control = await page.getByRole('switch',{name:description+'邮件',exact:true}).boundingBox();
   expect(control.x + control.width / 2).toBeCloseTo(column.x + column.width / 2, 0);
  }
  await page.screenshot({path:`artifacts/home-card-reminders/${width}-${mode}.png`,animations:'disabled'});
 }
});
