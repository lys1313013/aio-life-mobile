const { selectOption } = require('./support/select-option');
const { expectSingleRefundPreview, selectBillFile } = require('./support/finance-import');
const { dismissModal } = require('./modal');
const {test,expect}=require('./support/test');const fs=require('node:fs');const path=require('node:path');
const {start,shot,panel,close,entries,inspectPickers}=require('./qa-domains-ui');
const reports=[];test.afterAll(()=>{const file=path.resolve('test-results/page-audit/domains-coverage.json');fs.mkdirSync(path.dirname(file),{recursive:true});const saved=fs.existsSync(file)?file:'/tmp/qa-domains-evidence/domains-coverage.json';const old=fs.existsSync(saved)?JSON.parse(fs.readFileSync(saved,'utf8')).pages:[];const keys=new Set(reports.map(r=>r.route+'|'+r.variants.join(',')));fs.writeFileSync(file,JSON.stringify({pages:[...old.filter(r=>!keys.has(r.route+'|'+r.variants.join(','))),...reports]},null,2));fs.copyFileSync(file,'/tmp/qa-domains-evidence/domains-coverage.json')});
async function refreshScroller(page) {
  return await page.locator('.category-pager').count() ? '.category-pager-scroll:has(.category-pager-active)' : '.mobile-page-scroll';
}
for(const [route] of entries)for(const [width,theme] of [[390,'light'],[390,'dark'],[768,'light'],[768,'dark'],[1440,'light'],[1440,'dark']])test(`逐页真实点击 ${route} ${width} ${theme}`,async({page})=>{
 test.setTimeout(60000);await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const variant=width+'-'+theme,evidence=[],checks=[route === 'mcp/index' ? '登录→我→AI 接入' : route === 'messages/index' ? '登录→我→消息中心' : '登录→生活目录入口点击','横向溢出','浏览器异常'],issues=[];const errors=[];page.on('pageerror',e=>errors.push(e.message));const state=await start(page,route);evidence.push(await shot(page,route,variant,'page'));
 try{
 await inspectPickers(page,page.locator('.mobile-page').last(),route,variant,evidence);checks.push('页面选择器逐一打开取消');
 if(route==='finance/index'){await expect(page.getByText('总收入',{exact:true})).toBeVisible();await selectOption(page, page, '年份', '2026');await expect(page.getByRole('figure',{name:'月度收支趋势',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'月度明细',exact:true})).toBeVisible();checks.push('财务统计年份切换与月度明细');evidence.push(await shot(page,route,variant,'year'));}
 if(['finance/income','finance/expense'].includes(route)){
 const kind=route.endsWith('income')?'收入':'支出';
 for (const action of ['新增', '编辑']) {
   const label = action === '新增' ? '新增' : new RegExp('^编辑' + kind + '：');
   await page.getByRole('button', { name: label, exact: true }).click();
   if (kind === '支出') {
     const editor = page.getByRole('region', { name: action + kind, exact: true });
     await expect(editor).toBeVisible();
     evidence.push(await shot(page, route, variant, action + kind));
     await editor.getByRole('button', { name: '更多', exact: true }).click();
     await editor.getByRole('spinbutton', { name: '退款金额', exact: true }).scrollIntoViewIfNeeded();
     evidence.push(await shot(page, route, variant, action + kind + '-bottom'));
     await inspectPickers(page, editor, route, variant + '-' + action, evidence);
   } else await panel(page, route, variant, '编辑收入', evidence);
   if (action === '编辑') {
     await page.getByRole('button', { name: '删除' + kind, exact: true }).click();
     evidence.push(await shot(page, route, variant, 'delete-confirm'));
     await page.getByRole('dialog', { name: '删除' + kind, exact: true }).getByRole('button', { name: '取消', exact: true }).click();
   }
   if (kind === '支出') await page.getByRole('region', { name: action + kind }).getByRole('button', { name: '取消', exact: true }).click();
   else await close(page);
 }
 await expect(page.getByRole('button',{name:'统计',exact:true})).toHaveCount(0);await expect(page.locator('.statistics-panel')).toBeVisible();await expect(page.locator('.summary-total')).toContainText('总'+kind);evidence.push(await shot(page,route,variant,'statistics'));checks.push(kind === '支出' ? '新增/编辑页顶部底部/取消返回' : '新增/编辑弹窗顶部底部/遮罩取消','编辑内删除确认/取消','统计常驻展示');
 }
 if(route==='finance/import'){
 await selectBillFile(page);await expectSingleRefundPreview(page);await page.locator('[role=button][aria-label="编辑"]').click();await panel(page,route,variant,'导入记录',evidence);await page.locator('[role=dialog]').locator('[role=button][aria-label="保存预览"]').click();state.fail=true;await page.locator('[role=button][aria-label="确认导入"]').click();await expect(page.getByRole('alert',{name:'导入失败：交易号已存在: fixture1',exact:true})).toBeVisible();await expect(page.getByText('待处理 · 1 笔',{exact:true})).toBeVisible();evidence.push(await shot(page,route,variant,'import-error'));checks.push('CSV解析/退款26.40','预览编辑保存','导入失败保留');
 }
 if(route==='finance/cards'){
 for(const action of ['新增银行卡','编辑']){if(action==='编辑'){await page.getByRole('button', { name: '银行卡更多操作', exact: true }).first().click();await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();}else await page.locator('[role=button][aria-label="'+action+'"]').first().click();await expect(page).toHaveURL(/finance\/card-edit/);evidence.push(await shot(page,route,variant,action));await page.locator('.record-edit-page').getByRole('button',{name:'取消',exact:true}).click();}
 await expect(page.getByRole('button',{name:'编辑标签',exact:true})).toHaveCount(0);
 for(const action of ['管理标签','编辑标签']){if(action==='编辑标签')await page.getByRole('button',{name:'管理标签',exact:true}).click();await page.locator('[role=button][aria-label="'+action+'"]').first().click();await panel(page,route,variant,'标签',evidence);await page.locator('.modal-mask').last().click({position:{x:2,y:2}});}
 for(const action of ['删除银行卡','删除标签']){if(action==='删除银行卡'){await page.getByRole('button',{name:'银行卡更多操作'}).first().click();await page.getByRole('menuitem',{name:action,exact:true}).click();}else {await page.getByRole('button',{name:'管理标签',exact:true}).click();await page.getByRole('button',{name:action,exact:true}).click();}evidence.push(await shot(page,route,variant,action));await page.getByRole('dialog',{name:action,exact:true}).getByRole('button',{name:'取消',exact:true}).click();if(action==='删除标签')await dismissModal(page,'标签');}
 await page.getByRole('button',{name:'银行卡更多操作'}).first().click();await page.getByRole('menuitem',{name:'查看卡号',exact:true}).click();await expect(page.getByText('6222 0000 1234',{exact:true})).toBeVisible();await page.getByRole('dialog',{name:'银行卡卡号',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();checks.push('银行卡新增编辑独立页','标签新增编辑弹窗','卡与标签删除确认取消','完整卡号显示');}
 if(route.startsWith('coding/')){await page.locator('[role=button][aria-label="账号绑定"]').click();await expect(page).toHaveURL(/profile-settings\/bindings/);checks.push('账号绑定入口点击');evidence.push(await shot(page,route,variant,'bindings-destination'));}
 if(route==='relationship/index'){
 for (const action of ['适应画布', '重置布局']) {
   await page.getByRole('button', { name: '图谱工具', exact: true }).click();
   await page.getByRole('dialog', { name: '图谱工具' }).getByRole('button', { name: action, exact: true }).click();
 }
 const inspectPersonForm = async (label) => {
   const form = page.getByRole('region', { name: label, exact: true });
   await expect(form.getByRole('textbox', { name: '姓名', exact: true })).toBeInViewport();
   const box = await form.boundingBox();
   expect(box.x).toBeGreaterThanOrEqual(0);
   expect(box.x + box.width).toBeLessThanOrEqual(width);
   evidence.push(await shot(page, route, variant, label));
   await inspectPickers(page, form, route, variant + '-' + label, evidence);
   const save = form.getByRole('button', { name: '保存', exact: true });
   await form.getByRole('textbox', { name: '备注', exact: true }).scrollIntoViewIfNeeded();
   await expect(save).toBeInViewport();
   evidence.push(await shot(page, route, variant, label + '-bottom'));
   return form;
 };
 await page.getByRole('button', { name: '新增人物', exact: true }).click();
 await expect(page).toHaveURL(/relationship\/person-edit$/);
 const newPerson = await inspectPersonForm('新增人物');
 await newPerson.getByRole('button', { name: '取消', exact: true }).click();
 await expect(page).toHaveURL(/relationship\/index$/);
 await page.getByRole('button',{name:'模拟人物',exact:true}).click();
 await page.getByRole('button', { name: '查看模拟人物的资料', exact: true }).click();await expect(page).toHaveURL(/relationship\/person\?id=/);
 const info=page.getByRole('button',{name:'编辑人物',exact:true});await expect(info).toBeVisible();evidence.push(await shot(page,route,variant,'人物详情'));
 await info.click();
 await expect(page).toHaveURL(/relationship\/person-edit\?id=11$/);
 const personEditor = await inspectPersonForm('编辑人物');
 await personEditor.getByRole('button', { name: '删除人物和关联关系', exact: true }).click();
 const confirmation = page.getByRole('dialog', { name: '删除人物和关联关系', exact: true });
 await expect(confirmation).toBeVisible();
 evidence.push(await shot(page, route, variant, 'delete-confirm'));
 await confirmation.getByRole('button', { name: '取消', exact: true }).click();
 await expect(confirmation).toHaveCount(0);
 await personEditor.getByRole('button', { name: '取消', exact: true }).click();
 await expect(page).toHaveURL(/relationship\/person\?id=11$/);
 await page.getByRole('button',{name:'新增关系',exact:true}).click();await panel(page,route,variant,'关系',evidence);await close(page);
 await page.getByRole('button',{name:'编辑关系：模拟朋友',exact:true}).click();const relationEditor=await panel(page,route,variant,'关系',evidence);
 await relationEditor.getByRole('button',{name:'删除关系',exact:true}).click();evidence.push(await shot(page,route,variant,'delete-relation'));await close(page);await close(page);
 await page.getByRole('button',{name:'返回',exact:true}).click();await expect(page).toHaveURL(/relationship\/index$/);
 checks.push('图谱复位','独立人物详情及编辑','关系新增及编辑','删除确认取消');}
 if(route==='messages/index'){
 await page.getByRole('button',{name:'全部已读',exact:true}).click();evidence.push(await shot(page,route,variant,'read-all-confirm'));await page.getByRole('button',{name:'取消',exact:true}).click();
 await page.getByRole('button',{name:'发送消息',exact:true}).click();await panel(page,route,variant,'发送消息',evidence);await close(page);
 await page.locator('.conversation').first().click();await expect(page.locator('.chat-input')).toBeVisible();evidence.push(await shot(page,route,variant,'chat'));
 await page.getByRole('button',{name:/^消息操作：/}).first().click();
 await page.getByRole('dialog',{name:'消息操作',exact:true}).getByRole('button',{name:'删除',exact:true}).click();
 const deleteMessageDialog = page.getByRole('dialog',{name:'删除消息',exact:true});
 evidence.push(await shot(page,route,variant,'delete-confirm'));
 await deleteMessageDialog.getByRole('button',{name:'取消',exact:true}).click();
 await expect(deleteMessageDialog).toHaveCount(0);
 await page.getByRole('button',{name:'删除当前会话',exact:true}).click();
 const deleteConversationDialog = page.getByRole('dialog',{name:'删除当前会话',exact:true});
 evidence.push(await shot(page,route,variant,'conversation-delete-confirm'));
 await deleteConversationDialog.getByRole('button',{name:'取消',exact:true}).click();
 await expect(deleteConversationDialog).toHaveCount(0);
 await page.getByRole('button',{name:'返回',exact:true}).click();
 await page.getByRole('button',{name:'管理消息',exact:true}).click();await page.getByRole('button',{name:'发送通知',exact:true}).click();await panel(page,route,variant,'发送通知',evidence);await close(page);await page.getByRole('button',{name:'管理员删除',exact:true}).click();evidence.push(await shot(page,route,variant,'admin-delete-confirm'));await page.getByRole('button',{name:'取消',exact:true}).click();
 await expect(page.getByRole('tab',{name:'AI',exact:true})).toHaveCount(0);checks.push('会话列表和聊天气泡','新消息/管理发送弹窗','消息与会话删除确认取消','AI入口已移除');}

 if(route==='mcp/index'){await page.locator('.mcp-page-active').getByRole('button',{name:'输入参数并调用 fixture_tool',exact:true}).click();await panel(page,route,variant,'fixture_tool',evidence);await page.locator('[aria-label="name"] input').fill('fixture');state.fail=true;await page.locator('[role=button][aria-label="执行工具"]').click();await expect(page.getByText('模拟工具失败',{exact:true})).toBeVisible();state.fail=false;await page.locator('[role=button][aria-label="执行工具"]').click();await expect(page.getByText('模拟执行成功',{exact:true})).toBeVisible();evidence.push(await shot(page,route,variant,'result'));await close(page);checks.push('工具弹窗/执行失败保留/重试成功');}
 if(route==='vault/index'){await page.locator('[role=button][aria-label="解锁"]').click();const unlock=await panel(page,route,variant,'解锁密码库',evidence);await unlock.locator('[aria-label="主密码"] input').fill('qa-master-new');await unlock.locator('[aria-label="确认主密码"] input').fill('qa-master-new');await unlock.locator('[role=button][aria-label="解锁"]').click();await expect(unlock).toHaveCount(0);await page.locator('[role=button][aria-label="新增密码"]').click();await panel(page,route,variant,'密码记录',evidence);await page.locator('[role=button][aria-label="密码生成器"]').click();await page.locator('[role=button][aria-label="生成密码"]').click();await expect(page.locator('[role=dialog]').locator('[aria-label="密码"] input')).not.toHaveValue('');evidence.push(await shot(page,route,variant,'generator'));await close(page);await page.locator('[role=button][aria-label="锁定"]').click();checks.push('首次解锁/确认主密码','新增密码長弹窗/生成器','锁定');}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
 }catch(e){issues.push(e.message);throw e;}finally{reports.push({route,variants:[variant],checks,evidence,status:issues.length?'failed':'passed',issues})}
});

for (const width of [390, 768]) for (const theme of ['light', 'dark']) {
  test(`密码库已有记录逐弹窗与失败保留 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await start(page, 'vault/index', { existingVault: true });
    const evidence = [], variant = width + '-' + theme + '-existing';
    await page.getByRole('button', { name: '解锁', exact: true }).click();
    const unlock = await panel(page, 'vault/index', variant, '解锁密码库', evidence);
    await unlock.locator('[aria-label="主密码"] input').fill('qa-master');
    await unlock.getByRole('button', { name: '解锁', exact: true }).click();
    await expect(unlock).toHaveCount(0);
    const card = page.getByRole('button', { name: '编辑密码：模拟密码', exact: true });
    await expect(card).toBeVisible();
    await expect(card).not.toContainText('fixture-user');
    await expect(card).not.toContainText('fixture-secret');
    await card.click();
    const form = await panel(page, 'vault/index', variant, '密码记录', evidence);
    await expect(form.locator('[aria-label="账号"] input')).toHaveValue('fixture-user');
    await expect(form.locator('[aria-label="密码"] input')).toHaveValue('fixture-secret');
    await form.locator('[aria-label="密码"] input').fill('changed-fixture');
    state.fail = true;
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(form.getByRole('alert')).toContainText('模拟保存失败');
    await expect(form.locator('[aria-label="密码"] input')).toHaveValue('changed-fixture');
    evidence.push(await shot(page, 'vault/index', variant, 'save-error'));
    state.fail = false;
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(form).toHaveCount(0);
    expect(JSON.stringify(state.calls.at(-1))).not.toContain('changed-fixture');
    await card.click();
    await expect(form.locator('[aria-label="密码"] input')).toHaveValue('changed-fixture');
    await form.getByRole('button', { name: '删除密码', exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: '删除密码', exact: true });
    await expect(confirmation).toBeVisible();
    evidence.push(await shot(page, 'vault/index', variant, 'delete-confirm'));
    await confirmation.getByRole('button', { name: '取消', exact: true }).click();
    await close(page);
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await page.getByRole('button', { name: '密码库', exact: true }).last().click();
    await expect(page.getByRole('button', { name: '解锁', exact: true })).toBeVisible();
    await expect(page.getByText('fixture-user', { exact: true })).toHaveCount(0);
    reports.push({ route: 'vault/index', variants: [variant], checks: ['已有记录解锁、列表隐藏敏感字段、编辑时解密', '编辑弹窗内部滚动/失败保留/账号明文与密码密文保存', '编辑内删除确认取消', '返回目录再进入自动锁定敏感数据清理'], evidence, status: 'passed', issues: [] });
  });
}
for(const file of ['alipay.csv','alipay.zip','wechat.xlsx'])test(`账单完整本地文件选择 ${file}`,async({page})=>{await page.setViewportSize({width:390,height:900});await start(page,'finance/import');const chooser=page.waitForEvent('filechooser');await page.locator('[role=button][aria-label="选择文件"]').click();await(await chooser).setFiles(path.resolve('tests/e2e/qa-domains-fixtures',file));await expectSingleRefundPreview(page);const evidence=[await shot(page,'finance/import','390-light-file',file+'-preview')];await page.locator('[aria-label="编辑"][role=button]').click();const modal=await panel(page,'finance/import','390-light-file-'+file,'导入记录',evidence);await expect(modal.locator('[aria-label="记账金额"] input')).toHaveValue('26.4');await expect(modal.locator('[aria-label="交易金额"] input')).toHaveValue('99');await close(page);reports.push({route:'finance/import',variants:['390-light-file-'+file],checks:['实际文件选择器导入完整本地fixture','支付宝CSV/ZIP或微信xlsx解析退款26.40','预览编辑交易原金额99与记账金额26.4保留'],evidence,status:'passed',issues:[]})});
test('消息离页清理新消息草稿',async({page})=>{await page.setViewportSize({width:390,height:900});await start(page,'messages/index');await page.getByRole('button',{name:'发送消息',exact:true}).click();await page.locator('[role=dialog] [aria-label="内容"] textarea').fill('mock-sensitive-content');await close(page);await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'消息中心',exact:true}).click();await page.getByRole('button',{name:'发送消息',exact:true}).click();await expect(page.locator('[role=dialog] [aria-label="内容"] textarea')).toHaveValue('');await expect(page.getByRole('tab',{name:'AI',exact:true})).toHaveCount(0);});

for (const [route] of entries) test(`逐页下拉失败重试和空态 ${route}`, async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 900 });
  const consoleErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  const state = await start(page, route), evidence = [];
  if (route === 'relationship/index') {
    // 图谱画布的触摸用于拖动和缩放，人物详情页提供下拉刷新。
    await page.route('**/api/relationships/persons/11', request => request.fulfill({
      json: state.readFail ? { code: 1, message: 'QA 模拟加载失败', data: null } : {
        code: 0, message: null, data: { ...state.person, relationships: state.empty ? [] : state.person.relationships },
      },
    }));
    await page.getByRole('button', { name: '模拟人物', exact: true }).click();
    await page.getByRole('button', { name: '查看模拟人物的资料', exact: true }).click();
    await expect(page.getByRole('button', { name: '编辑关系：模拟朋友', exact: true })).toBeVisible();
  }
  const pull = async () => require('./gestures').pullDown(page, await refreshScroller(page));
  const error = page.getByRole('alert', { name: /QA 模拟加载失败/ })
    .or(page.getByRole('alert').filter({ hasText: 'QA 模拟加载失败' }));
  state.readFail = true;
  await pull();
  await expect(error.first()).toBeVisible();
  evidence.push(await shot(page, route, '390-light-recovery', 'read-error'));
  state.readFail = false;
  await page.getByRole('button', { name: '重试', exact: true }).last().click();
  await expect(error).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  evidence.push(await shot(page, route, '390-light-recovery', 'retried'));
  state.empty = true;
  await pull();
  if (route === 'relationship/index') await expect(page.getByText('暂无关系', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  evidence.push(await shot(page, route, '390-light-recovery', 'empty'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(consoleErrors).toEqual([]);
  reports.push({ route, variants: ['390-light-recovery'], checks: ['真实下拉触摸事件加载失败可见', 'UI重试成功', '模拟空结果显示/未绑定语义（编程页）'], evidence, status: 'passed', issues: [] });
});

test('桌面选择器快速取消关闭与立即重开无生命周期异常', async ({ page }) => {
  const errors = [], evidence = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 768, height: 900 });
  await start(page, 'finance/income');
  // 排序仍走原生选择器，保留遮罩取消和立即重开的回归。
  const filter = page.getByRole('button', { name: '筛选收入', exact: true });
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  const sort = sheet.locator('uni-picker[aria-label="排序"]');
  const option = page.locator('.uni-picker-select .uni-picker-item:visible').first();
  async function cancelSort() {
    await sort.click();
    await expect(option).toBeVisible();
    await page.locator('.uni-picker-mask:visible').last().click({ position: { x: 5, y: 5 } });
  }
  await filter.click();
  await cancelSort();
  await dismissModal(page);
  await filter.click();
  await cancelSort();
  await sort.click();
  await expect(option).toBeVisible();
  evidence.push(await shot(page, 'finance/income', '768-light-rapid', 'reopened-selector'));
  await expect(option).toBeVisible();
  expect(errors).toEqual([]);
  reports.push({ route: 'finance/income', variants: ['768-light-rapid'],
    checks: ['取消排序后立即关闭筛选无生命周期错误', '取消后立即重开选择器不被旧回调移走'],
    evidence, status: 'passed', issues: [] });
});
