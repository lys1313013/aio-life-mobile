const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { dismissModal } = require('./modal');
const {test,expect}=require('./support/test');const fs=require('node:fs');const {setup,admin,clickUserRowAction}=require('./qa-platform-fixtures');
// 整页巡检包含多次导航与截图，按实际工作量声明超时，避免 CI 略慢时撞上默认 30s。
test.describe.configure({ timeout: 120000 });
const out='test-results/page-audit/platform';fs.mkdirSync(out,{recursive:true});fs.mkdirSync('/tmp/qa-platform-evidence',{recursive:true});
async function shot(page,name){await page.waitForTimeout(300);fs.mkdirSync(out,{recursive:true});await page.screenshot({path:`${out}/${name}.png`,fullPage:true});fs.copyFileSync(`${out}/${name}.png`,`/tmp/qa-platform-evidence/${name}.png`);const geom=await page.locator('.navigation-button,.icon-button,.dashboard-action,.life-action,.task-check,.delete-button,.category-option').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBoundingClientRect(),child=n.querySelector('svg,img,.category-icon,.navigation-back-surface,.action-content,.delete-icon');const c=child?.getBoundingClientRect();return{class:n.className,label:n.getAttribute('aria-label'),width:b.width,height:b.height,display:getComputedStyle(n).display,dx:c?c.x+c.width/2-b.x-b.width/2:null,dy:c?c.y+c.height/2-b.y-b.height/2:null}}));fs.writeFileSync(`${out}/${name}-geometry.json`,JSON.stringify(geom,null,2));fs.writeFileSync(`/tmp/qa-platform-evidence/${name}-geometry.json`,JSON.stringify(geom,null,2));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);const modal=page.getByRole('dialog').last();if(await modal.count()){const b=await modal.boundingBox();if(b&&b.height>650){await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.wheel(0,1800);await page.waitForTimeout(100);await page.screenshot({path:`${out}/${name}-bottom.png`,fullPage:true});fs.copyFileSync(`${out}/${name}-bottom.png`,`/tmp/qa-platform-evidence/${name}-bottom.png`);}}}
async function click(page,name){
 // 独立字典页仍用于检查完整类型切换，按分类直达另由 category-menu-navigation 覆盖。
 if (name === '用户字典管理' && page.url().endsWith('/pages/admin/directory')) return page.goto('/#/pages/admin/index?kind=user-dict');
 if ((name === 'API Key' || settingsProfileEntries.includes(name)) && page.url().includes('/pages/profile/index')) return openProfileEntry(page, name);
 if (page.url().includes('/pages/mcp/api-keys')) {
  name = ({ '新增': '创建 API Key', '删除': '删除 API Key', '保存': '创建' })[name] || name;
  if (name === '删除 API Key') await page.getByRole('button', { name: /^更多操作：/ }).last().click();
 }
 if (page.url().includes('/pages/admin/index?kind=users') && ['编辑', '删除'].includes(name)) {
  return clickUserRowAction(page, name);
 }
 if (['dict-data','dict-types'].some(kind => (page.url().includes('kind=' + kind) || page.url().includes('/pages/admin/' + kind))) && ['编辑','删除'].includes(name) && await page.getByRole('dialog').count() === 0) {
  await page.getByRole('button',{name:/更多操作$/}).first().click();
 }
 if (page.url().includes('/pages/profile/index') && ['修改密码','菜单锁'].includes(name)) {
  await page.getByRole('button',{name:'账号与安全',exact:true}).click();
 }
 const directory = page.url().includes('/pages/admin/directory');
 const previous = page.url();
 await page.getByRole('button',{name:name,exact:true}).last().click();
 if (directory && admin.some(([, , title]) => title === name)) {
  await expect(page).not.toHaveURL(previous);
  await waitForMotion(page);
 }
}
const { retainedProfilePages, createProfileNavigation, settingsProfileEntries } = require('./profile-navigation');
const { openProfileEntry, back } = createProfileNavigation(click);
async function profileEntries(page,width,theme,entries){
for(const [entry,action] of entries){
await openProfileEntry(page,entry);await page.waitForTimeout(250);await shot(page,`${width}-${theme}-${entry}-page`);if(action){await click(page,action);await page.waitForTimeout(150);await shot(page,`${width}-${theme}-${entry}-dialog`);const panel=page.getByRole('dialog');if(await panel.count()){const box=await panel.last().boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(901);await dismissModal(page);}else if(await page.getByRole('button',{name:'取消',exact:true}).count())await click(page,'取消');}
await back(page);
}
}

for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`我的菜单隐藏与设置页面弹窗 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page);await shot(page,`${width}-${theme}-home`);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await shot(page,`${width}-${theme}-profile`);
await expect(page.locator('.profile-menu').first()).toBeVisible();
for (const name of Object.keys(retainedProfilePages)) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
await profileEntries(page,width,theme,[['基本设置',null],['账号绑定','新增绑定'],['修改密码',null],['菜单显示','恢复默认菜单'],['菜单锁','修改二级密码']]);
await click(page,'退出登录');await shot(page,`${width}-${theme}-logout-confirm`);await click(page,'取消');expect(errors).toEqual([]);
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`我的其余入口弹窗 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
await profileEntries(page,width,theme,[['API Key','新增'],['消息通知','配置飞书'],['系统设置','清除缓存'],['MBTI 测试',null],['CBTI 测试','开始测试'],['关于',null]]);
expect(errors).toEqual([]);
});
async function adminKindClicks(page,width,theme,kinds){
for(const [kind,path,title] of admin.filter(([kind])=>kinds.includes(kind))){await click(page,title);await page.waitForTimeout(200);await shot(page,`${width}-${theme}-admin-${kind}`);if(!['config','feedback','operation','access'].includes(kind)){await click(page,'新增');await shot(page,`${width}-${theme}-admin-${kind}-new`);const modal=page.getByRole('dialog');await expect(modal).toBeVisible();await modal.getByRole('button',{name:'保存',exact:true}).click();await expect(modal.getByRole('alert')).toBeVisible();await dismissModal(page);}await back(page);}
}
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`真实管理目录逐kind点击 用户与字典 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await openProfileEntry(page,'管理与配置');await shot(page,`${width}-${theme}-admin-directory`);
await adminKindClicks(page,width,theme,['users','menus','user-dict','dict-types','dict-data']);
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`真实管理目录逐kind点击 反馈配置与日志 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await openProfileEntry(page,'管理与配置');
await adminKindClicks(page,width,theme,['feedback','config','operation','access']);
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`生活分类与时迹入口弹窗 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);
await click(page,'新增时迹');await page.getByRole('dialog').waitFor();await shot(page,`${width}-${theme}-home-time-new`);await dismissModal(page);
await page.locator('uni-tabbar').getByText('时迹',{exact:true}).click();await shot(page,`${width}-${theme}-time-page`);await click(page,'筛选分类');await shot(page,`${width}-${theme}-time-filter`);await dismissModal(page);await click(page,'新增时迹');await shot(page,`${width}-${theme}-time-new`);await dismissModal(page);
await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await shot(page,`${width}-${theme}-life`);await page.locator('uni-tabbar').getByText('首页',{exact:true}).click();await click(page,'管理快捷导航');await shot(page,`${width}-${theme}-life-edit`);await click(page,'取消编辑');
await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();
for(const entry of ['个人分类','时间看板']){if(entry==='个人分类'){await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await click(page,'分类管理');await click(page,'时迹分类');}else{await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await click(page,entry);}await page.waitForTimeout(200);await shot(page,`${width}-${theme}-${entry}`);if(entry!=='时间看板'){await click(page,'编辑分类：学习');await shot(page,`${width}-${theme}-${entry}-edit`);await dismissModal(page);}await back(page);}
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`登录真实点击注册与重置密码页面 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await click(page,'退出登录');await page.getByRole('alertdialog').getByRole('button', { name: '确定', exact: true }).click();await shot(page,`${width}-${theme}-login`);
for(const entry of ['注册账号','忘记密码']){await click(page,entry);await shot(page,`${width}-${theme}-auth-${entry}`);await page.getByRole('textbox',{name:'邮箱',exact:true}).fill('fixture@example.test');await click(page,'发送验证码');await shot(page,`${width}-${theme}-auth-${entry}-sent`);await back(page);}
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`人格测试真实点击外部问卷和管理 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await openProfileEntry(page,'MBTI 测试');await click(page,'开始测试');await expect(page).toHaveURL(/personality\/external/);
const frame = page.locator('iframe');
await expect.poll(async () => {
  const box = await frame.boundingBox();
  return box && Math.abs(box.x) <= 1 && Math.abs(box.width - width) <= 1 &&
    Math.abs(box.y + box.height - page.viewportSize().height) <= 1;
}).toBe(true);
await shot(page,`${width}-${theme}-mbti-external`);await back(page);await shot(page,`${width}-${theme}-mbti-pending`);await back(page);await openProfileEntry(page,'CBTI 测试');await click(page,'人格管理');await shot(page,`${width}-${theme}-cbti-admin`);
const editor = page.getByRole('region', { name: '新增人格', exact: true });
await click(page, '新增人格');
await expect(editor.getByRole('textbox', { name: '人格代码' })).toBeEditable();
await waitForMotion(page);
await shot(page, `${width}-${theme}-cbti-admin-new`);
await editor.getByRole('button', { name: '保存', exact: true }).click();
await expect(editor.getByRole('alert')).toContainText('请输入人格代码和名称');
await shot(page, `${width}-${theme}-cbti-admin-invalid`);
await editor.getByRole('button', { name: '取消', exact: true }).click();
await expect(page.getByRole('dialog', { name: 'CBTI 人格管理' })).toBeVisible();
await dismissModal(page);
});
// 每个业务使用独立上下文和原有测试时限，避免累计导航与截图时间挤占后续业务验证。
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  for (const [entry, edit, del] of [
    ['账号绑定', '编辑GitHub绑定', '解除GitHub绑定'],
    ['API Key', null, '删除'],
    ['MBTI 测试', '历史详情', '删除测试记录'],
  ]) test(`现有记录编辑删除详情 ${entry} ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, true);
    await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
    await openProfileEntry(page, entry);
    if (edit) {
      await click(page, edit);
      await shot(page, `${width}-${theme}-${entry}-row-edit`);
      await dismissModal(page);
    }
    if (entry === '账号绑定') {
      const card = page.locator('.binding-card').filter({ has: page.getByRole('button', { name: del, exact: true }) });
      const before = await stableBox(card);
      await card.getByRole('button', { name: del, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: '解除账号绑定', exact: true });
      await expect(dialog).toBeVisible();
      await waitForMotion(page);
      const after = await stableBox(card);
      expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
      await shot(page, `${width}-${theme}-${entry}-row-delete`);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await expect(dialog).toBeHidden();
    } else {
      await click(page, del);
      await shot(page, `${width}-${theme}-${entry}-row-delete`);
      await click(page, '取消');
    }
    await back(page);
  });

  for (const [kind, , title] of admin) test(`管理现有记录编辑删除详情 ${title} ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page, true);
    await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
    await openProfileEntry(page, '管理与配置');
    await click(page, title);
    if (['users', 'menus', 'user-dict', 'dict-types', 'dict-data'].includes(kind)) {
      await click(page, kind === 'menus' ? '编辑模拟菜单' : kind === 'user-dict' ? '编辑模拟字典值，排序 0，启用' : '编辑');
      await shot(page, `${width}-${theme}-admin-${kind}-edit`);
      await dismissModal(page);
      if (kind === 'menus') await click(page, '模拟菜单更多操作');
      if (kind === 'user-dict') await page.locator('.user-dict-front').first().press('Delete');
      await click(page, kind === 'menus' ? '删除菜单' : kind === 'user-dict' ? '删除模拟字典值' : '删除');
      await shot(page, `${width}-${theme}-admin-${kind}-delete`);
      await click(page, '取消');
      if (['menus', 'dict-data', 'dict-types'].includes(kind)) await dismissModal(page);
    } else if (kind === 'feedback') {
      await click(page, '详情');
      await shot(page, `${width}-${theme}-admin-feedback-detail`);
      await dismissModal(page);
    } else if (kind === 'config') {
      await page.locator('[aria-label="配置值"] textarea').fill('{invalid');
      await click(page, '保存配置');
      await shot(page, `${width}-${theme}-admin-config-invalid`);
    } else {
      await shot(page, `${width}-${theme}-admin-${kind}-row`);
    }
    await back(page);
  });
}
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`补充选择器菜单锁海报和独立编辑 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
await click(page,'账号绑定');await click(page,'新增绑定');await click(page,'平台');
const platforms = page.getByRole('dialog', { name: '选择平台', exact: true });
await expect(platforms.locator('[aria-pressed]')).toHaveText(['GitHub', 'LeetCode', 'CSDN', '扇贝单词', '多邻国', '豆瓣', '微信读书']);
await expect(platforms.getByRole('button', { name: 'GitHub', exact: true })).toHaveAttribute('aria-pressed', 'true');
await expect(platforms.getByRole('textbox')).toHaveCount(0);
await shot(page,`${width}-${theme}-bindings-platform-picker`);
await platforms.getByRole('button', { name: 'GitHub', exact: true }).click();
await expect(platforms).toHaveCount(0);
await expect(page.getByRole('button', { name: '平台', exact: true })).toContainText('GitHub');
await shot(page,`${width}-${theme}-bindings-picker-confirm`);await click(page,'取消');await back(page);
await click(page,'菜单锁');for(const action of ['保存菜单锁','忘记密码']){await click(page,action);await shot(page,`${width}-${theme}-security-${action}`);await dismissModal(page);}await back(page);
await openProfileEntry(page,'CBTI 测试');await click(page,'开始测试');await click(page,'模拟选项');await click(page,'完成问卷');await shot(page,`${width}-${theme}-cbti-hidden`);await click(page,'茶');await expect(page.getByRole('button',{name:'生成海报',exact:true})).toBeVisible();await shot(page,`${width}-${theme}-cbti-result`);await click(page,'生成海报');await expect(page.getByRole('button',{name:'保存海报',exact:true})).toBeVisible();await shot(page,`${width}-${theme}-cbti-poster`);await back(page);
await openProfileEntry(page,'分类管理（管理员）');await click(page,'时迹分类');await shot(page,`${width}-${theme}-category-admin`);await click(page,'编辑分类：模拟管理分类');await page.getByRole('button',{name:'选择分类图标',exact:true}).click();const icons=page.getByRole('dialog',{name:'选择分类图标',exact:true});await expect(icons).toBeVisible();await expect(icons.getByRole('button',{name:/^选择图标 /}).first()).toBeVisible();await shot(page,`${width}-${theme}-category-icon-picker`);await icons.getByRole('button',{name:'关闭',exact:true}).click();await expect(icons).toHaveCount(0);await dismissModal(page);await back(page);
await click(page,'退出登录');await page.getByRole('alertdialog').getByRole('button', { name: '确定', exact: true }).click();
await page.locator('[aria-label="账号"] input').fill('fixture');await page.locator('[aria-label="密码"] input').fill('fixture-password');await click(page,'登录');await page.locator('.dashboard-scroll').waitFor();await page.goto('/#/pages/time/edit?id=9223372036854775807&date=2026-10-01');await page.getByRole('dialog').waitFor();await shot(page,`${width}-${theme}-time-edit-compat`);await click(page,'选择分类');await shot(page,`${width}-${theme}-time-category-select`);await page.getByRole('dialog',{name:'选择分类',exact:true}).getByRole('button',{name:'学习',exact:true}).click();await click(page,'删除记录');await shot(page,`${width}-${theme}-time-delete-confirm`);await page.getByRole('dialog', { name: '删除记录', exact: true }).getByRole('button',{name:'取消',exact:true}).click();await dismissModal(page);await expect(page.locator('.dashboard-scroll')).toBeVisible();
});
test('真实点击错误重试401403与生成API Key',async({page})=>{
await page.setViewportSize({width:390,height:900});const state=await setup(page,true);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
await click(page,'API Key');await click(page,'新增');await page.locator('[aria-label="备注"] input').fill('模拟生成Key');await click(page,'保存');await expect(page.getByRole('dialog',{name:'API Key 已创建',exact:true})).toBeVisible();await shot(page,'390-light-key-generated');await dismissModal(page);await back(page);
await openProfileEntry(page,'管理与配置');state.failPath='/api/user-center/list';await click(page,'用户中心');await expect(page.getByRole('alert')).toContainText('模拟加载失败');await shot(page,'390-light-admin-failed');state.failPath='';await click(page,'重试');
// 重试期间有三张骨架卡；列表断言等待它们被唯一的真实用户替换。
await expect(page.locator('.user-username')).toHaveText(['@fixture-row']);
state.failPath = '/api/user-center/list';
async function searchUsers(status) {
  state.status = status;
  await page.getByRole('button', { name: '展开搜索', exact: true }).click();
  await page.getByRole('searchbox', { name: '搜索用户名或昵称', exact: true }).fill('模拟记录');
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === state.failPath && res.request().method() === 'GET'),
    page.getByRole('button', { name: '提交搜索', exact: true }).click(),
  ]);
  expect(response.status()).toBe(status);
}
await searchUsers(403);
await expect(page.getByRole('alert')).toBeVisible();
expect(await page.evaluate(() => localStorage.getItem('aio-life-mobile.access-token.v1'))).toBe('platform-fixture');
await shot(page, '390-light-admin-403');
await searchUsers(401);
await expect(page).toHaveURL(/login\/index/);
expect(await page.evaluate(() => localStorage.getItem('aio-life-mobile.access-token.v1'))).toBeFalsy();
await shot(page, '390-light-admin-401');
});
for(const width of [390,768,1440])for(const theme of ['light','dark'])test(`CBTI类型详情历史编辑删除逐层 ${width} ${theme}`,async({page})=>{
await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const state=await setup(page,true);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await openProfileEntry(page,'CBTI 测试');await click(page,'QA · 模拟人格');await shot(page,`${width}-${theme}-cbti-type-detail`);await dismissModal(page);await click(page,'删除测试记录');await shot(page,`${width}-${theme}-cbti-history-delete`);await click(page,'取消');await click(page,'查看历史');await shot(page,`${width}-${theme}-cbti-history-result`);await click(page,'返回');await click(page,'人格管理');
const editor = page.getByRole('region', { name: '编辑人格', exact: true });
await click(page, '编辑人格');
await expect(editor.getByRole('textbox', { name: '名称', exact: true })).toHaveValue('模拟人格');
await waitForMotion(page);
await shot(page, `${width}-${theme}-cbti-admin-edit`);
state.fail = true;
await editor.getByRole('button', { name: '保存', exact: true }).click();
await expect(editor.getByRole('alert')).toContainText('模拟保存失败');
await shot(page, `${width}-${theme}-cbti-admin-fail`);
state.fail = false;
await editor.getByRole('button', { name: '取消', exact: true }).click();
await expect(page.getByRole('dialog', { name: 'CBTI 人格管理' })).toBeVisible();
await click(page,'删除人格');await shot(page,`${width}-${theme}-cbti-admin-delete`);await click(page,'取消');await dismissModal(page);
});
async function nativePicker(page, locator, name) {
  if (await locator.evaluate(node => node.classList.contains('form-field-dialog'))) {
    const label = await locator.getAttribute('aria-label');
    await locator.click();
    const sheet = page.getByRole('dialog', { name: '选择' + label, exact: true });
    const options = sheet.locator('.category-option');
    await expect(options.first()).toBeVisible();
    await expect(sheet.getByRole('textbox', { name: '搜索' + label, exact: true })).toHaveCount((await options.count()) > 10 ? 1 : 0);
    await shot(page, `390-light-deep-${name}-picker`);
    await sheet.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    return;
  }
  const isSwitch = await locator.getAttribute('role') === 'switch';
  const previousChecked = isSwitch ? await locator.getAttribute('aria-checked') : null;
  await locator.click();
  await shot(page, `390-light-deep-${name}-picker`);
  if (isSwitch) {
    await expect(locator).not.toHaveAttribute('aria-checked', previousChecked);
    await locator.click();
    await expect(locator).toHaveAttribute('aria-checked', previousChecked);
    return;
  }
  const calendar = page.getByRole('dialog', { name: /日历$/ });
  if (await calendar.count()) { await dismissModal(page); return; }
  const nativeDate = locator.locator('input[type="date"]');
  const endPicker = page.getByRole('dialog', { name: /^选择(?:开始|结束)时间$/ });
  if (await nativeDate.count()) {
    await nativeDate.press('Escape');
    await nativeDate.press('Tab');
  } else if (await endPicker.count()) {
    await page.locator('.time-end-mask').click({ position: { x: 1, y: 1 } });
    await expect(endPicker).toHaveCount(0);
  } else {
    await page.locator('.uni-picker-action-cancel:visible').click();
  }
}

test('390补漏：通知删除测试接收人与反馈状态回复控件',async({page})=>{
await page.setViewportSize({width:390,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));const state=await setup(page,true);await page.route('**/api/notification/channels/feishu/recipients',route=>route.fulfill({json:{code:0,data:{items:[{name:'模拟接收人',openId:'fixture-recipient'}]}}}));await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await click(page,'消息通知');await click(page,'删除飞书配置');await shot(page,'390-light-deep-notification-delete');
const confirmation = page.getByRole('dialog', { name: '删除飞书配置', exact: true });
await confirmation.getByRole('button', { name: '取消', exact: true }).click();
await expect(confirmation).toHaveCount(0);
await expect(page).toHaveURL(/profile-settings\/notifications$/);
await click(page,'测试通知');await expect(page.getByText('测试已发送',{exact:true})).toBeVisible();await shot(page,'390-light-deep-notification-test-toast');await click(page,'配置飞书');await click(page,'选择接收人');await expect(page.getByRole('button',{name:'模拟接收人',exact:true})).toBeVisible();await shot(page,'390-light-deep-notification-recipients');await click(page,'模拟接收人');await expect(page.locator('[aria-label="接收人 Open ID"] input')).toHaveValue('fixture-recipient');await dismissModal(page);await back(page);
await openProfileEntry(page,'管理与配置');await click(page,'反馈管理');await click(page,'详情');const detail=page.getByRole('dialog',{name:'反馈详情',exact:true});await nativePicker(page,detail.locator('[aria-label="状态"]'),'feedback-status');await detail.locator('[aria-label="回复"] textarea').fill('仅模拟回复');state.fail=true;await detail.getByRole('button',{name:'回复',exact:true}).click();await expect(detail.getByRole('alert')).toContainText('模拟保存失败');await shot(page,'390-light-deep-feedback-reply-fail');await expect(detail.locator('[aria-label="回复"] textarea')).toHaveValue('仅模拟回复');state.fail=false;await detail.getByRole('button',{name:'回复',exact:true}).click();await expect(detail.locator('[aria-label="回复"] textarea')).toHaveValue('');await shot(page,'390-light-deep-feedback-reply-success');await detail.getByRole('button',{name:'更新状态',exact:true}).click();await shot(page,'390-light-deep-feedback-status-update');await dismissModal(page);await page.waitForTimeout(400);expect(errors).toEqual([]);
});
test('390补漏：资料与设置深层picker逐个开关',async({page})=>{
await page.setViewportSize({width:390,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page,true);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
await openProfileEntry(page, 'API Key');
await click(page, '新增');
await nativePicker(page, page.locator('[aria-label="有效期"]'), 'key-expiry');
await dismissModal(page);
await back(page);
await openProfileEntry(page, '系统设置');
await expect(page.getByRole('button', { name: '清除缓存' })).toBeVisible();
await expect(page.getByText('深色模式', { exact: true })).toHaveCount(0);
await back(page);
await click(page, '切换到深色模式');
await expect(page.getByRole('button', { name: '切换到浅色模式' })).toBeEnabled();
await shot(page, '390-dark-deep-theme');
await click(page, '切换到浅色模式');
await expect(page.getByRole('button', { name: '切换到深色模式' })).toBeEnabled();
expect(errors).toEqual([]);
});
test('390补漏：管理深层picker逐个开关',async({page})=>{
await page.setViewportSize({width:390,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page,true);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
await openProfileEntry(page,'管理与配置');for(const [kind,title,fields] of [['users','用户中心',['角色']],['menus','菜单管理',['父菜单']],['dict-data','字典数据',['字典类型']],['user-dict','用户字典管理',['字典类型','状态','只读']]]){await click(page,title);await click(page,kind==='menus'?'编辑模拟菜单':kind==='user-dict'?'编辑模拟字典值，排序 0，启用':'编辑');for(const field of fields)await nativePicker(page,page.getByRole('dialog').locator(`[aria-label="${field}"]`),`admin-${kind}-${field}`);await dismissModal(page);await back(page);}
expect(errors).toEqual([]);
});
test('390补漏：筛选深层picker逐个开关',async({page})=>{
await page.setViewportSize({width:390,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page,true);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
await openProfileEntry(page,'管理与配置');
for (const [title, fields] of [['字典数据', ['字典类型筛选', '排序']], ['用户字典管理', ['状态筛选']], ['反馈管理', ['类型', '状态']]]) {
  await click(page, title);
  if (title === '用户字典管理') {
    const tabs = page.getByRole('group', { name: '字典分类', exact: true });
    await expect(tabs.getByRole('button', { name: '模拟字典', exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  if (title === '反馈管理') await click(page, '筛选反馈管理');
  for (const field of fields) {
    if (title === '字典数据' && field === '排序') await click(page, '排序设置');
    const fieldNode = page.locator(`[aria-label="${field}"]`);
    await expect(fieldNode).toBeVisible();
    await nativePicker(page, fieldNode, `${title}-${field}`);
  }
  if (title === '反馈管理') await click(page, '关闭筛选');
  await back(page);
}
await waitForMotion(page);expect(errors).toEqual([]);
});
test('390最终补齐：绑定说明与时迹周期视图日期时间picker',async({page})=>{
await page.setViewportSize({width:390,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page,true);await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await click(page,'账号绑定');await click(page,'新增绑定');await click(page,'填写说明');await expect(page.locator('.binding-hint')).toBeVisible();await shot(page,'390-light-final-binding-help-open');await click(page,'填写说明');await expect(page.locator('.binding-hint')).toHaveCount(0);await shot(page,'390-light-final-binding-help-closed');await click(page,'取消');await back(page);
await page.locator('uni-tabbar').getByText('时迹',{exact:true}).click();for(const mode of ['日','周','月']){await click(page,mode+'视图');await expect(page.getByRole('button',{name:mode+'视图',exact:true})).toHaveAttribute('aria-pressed','true');await shot(page,'390-light-final-time-'+mode);}
await click(page,'卡片视图');await expect(page.getByRole('button',{name:'卡片视图',exact:true})).toHaveAttribute('aria-pressed','true');await shot(page,'390-light-final-time-card');await expect(page.locator('.time-statistics')).toBeVisible();await shot(page,'390-light-final-time-statistics');await click(page,'时间轴视图');await nativePicker(page,page.locator('.date-switch .calendar-trigger'),'final-time-date');
await click(page,'新增时迹');await nativePicker(page,page.getByRole('dialog').locator('.calendar-trigger[aria-label="记录日期"]'),'final-editor-date');for(const [label,name] of [['开始时间','start'],['结束时间','end']])await nativePicker(page,page.getByRole('dialog').getByRole('button',{name:label,exact:true}),'final-editor-'+name);await dismissModal(page);await expect(page.getByRole('button',{name:'新增时迹',exact:true})).toBeVisible();await page.waitForTimeout(400);expect(errors).toEqual([]);
});
