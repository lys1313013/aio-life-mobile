const { inspectWardrobeCategoryActions } = require('./support/category-field');
const { task: mockTask } = require('./task-fixture');
const { inspectNoteEditor } = require('./support/note-editor');
const { dismissModal } = require('./modal');
const { test, expect } = require('./support/test');
const { setup, id, openWardrobeCategories } = require('./qa-records-fixtures.js');
const { waitForAuditContent, auditEvidence } = require('./support/audit');
const { backup, writeEvidence } = auditEvidence('records');
const fs = require('node:fs');

// 页面已挂载时导航动画可能刚开始。列表、编辑页和弹窗的每张证据图都等它实际落位。
async function capture(page, file) {
  await waitForAuditContent(page);
  await page.screenshot({ path: file });
  backup(file);
}

const cases=[['todo','/task/todo','待办','tasks/todo'],['goals','/task/goal','目标','tasks/goals'],['think','/record/think','闪念','records/notes?kind=think'],['memo','/record/memo','笔记','records/notes?kind=memo'],['anniversary','/record/anniversary','纪念日','records/anniversary'],['milestones','/record/milestone','里程碑','records/milestones'],['honor','/record/honor','荣誉','records/honor'],['feedback','/record/feedback','反馈','records/feedback'],['movie','/record/movie','观影','records/library?kind=movie'],['read','/record/read','阅读','records/library?kind=read'],['exercise','/record/exercise','运动','records/exercise'],['categories','/record/exercise','运动','records/categories'],['activity','/record/event-records','活动','records/activity'],['video','/record/videoWatch','视频','records/video'],['weread','/record/weread','微信读书','records/weread'],['devices','/record/device','设备','goods/devices'],['wardrobe','/wardrobe','衣柜','goods/wardrobe'],['member','/membership','会员','member/index']];
const entries=cases.filter(x=>x[0]!=='categories').map(x=>({menuId:x[0],path:x[1],title:x[2]}));
async function openCase(page,key,title){
 if(key==='categories'){
  await page.locator('uni-tabbar').getByText('我',{exact:true}).click();
  await page.locator('[role=button][aria-label="分类管理"]').click();await page.getByRole('button',{name:'运动分类',exact:true}).click();
 }else{
  await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();
  await page.getByRole('button',{name:title,exact:true}).click();
 }
}
async function inspectReadingEditor(page, shot, editing = false) {
  await expect(page).toHaveURL(editing ? /records\/read-edit\?id=/ : /records\/read-edit$/);
  const form = page.getByRole('region', { name: editing ? '编辑阅读记录' : '新增阅读记录', exact: true });
  await expect(form.getByRole('textbox', { name: '书名', exact: true })).toBeInViewport();
  await shot('阅读编辑页顶部');
  const progress = form.getByRole('button', { name: '阅读进度', exact: true });
  if (await progress.getAttribute('aria-expanded') === 'false') await progress.click();
  await expect(progress).toHaveAttribute('aria-expanded', 'true');
  await form.getByRole('button', { name: '开始日期', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '开始日期日历', exact: true })).toBeVisible();
  await shot('阅读开始日期选择器');
  await dismissModal(page);
  const save = page.getByRole('button', { name: '保存', exact: true });
  await expect(save).toBeInViewport();
  await shot('阅读编辑页底部');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page).toHaveURL(/records\/library\?kind=read$/);
}
for(const [key,path,title,destination] of cases)for(const [width,theme] of [[390,'light'],[768,'dark']])test(`点击验收 ${key} ${width} ${theme}`,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));const state=await setup(page);
 await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:entries.map(e=>({id:e.menuId,title:e.title,children:[]})),hiddenMenuIds:[]}}}));
 await openCase(page,key,title);
 await expect(page).toHaveURL(new RegExp(destination.split('?')[0]));
 const evidence=[];const dir='test-results/page-audit/records';fs.mkdirSync(dir,{recursive:true});async function shot(layer){const filename=`${dir}/${key}-${width}-${theme}-${evidence.length}-${layer.replace(/[^\w\u4e00-\u9fff]/g,'_')}.png`;await capture(page, filename);evidence.push({layer,file:filename});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}
 await shot('页面');
 if(key==='weread'){
  await expect(page.getByRole('button',{name:'设置',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'我的书架',exact:true}).click();
  await expect(page.locator('[aria-label="微信读书 Key"] input')).toHaveCount(0);await expect(page.getByRole('button',{name:/^书籍详情：/}).first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await shot('我的书架');expect(errors).toEqual([]);
  writeEvidence(`${dir}/${key}-${width}-${theme}.json`,JSON.stringify({route:destination,test:info.title,evidence,checks:['生活入口点击','已绑定隐藏设置与绑定表单','横向溢出','pageerror'],status:'passed'},null,2));
  return;
 }
 if (key === 'read') {
  await page.getByRole('button', { name: '豆瓣导入', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '豆瓣阅读导入', exact: true });
  await expect(dialog.getByRole('button', { name: '选择 Excel', exact: true })).toBeVisible();
  await shot('豆瓣阅读导入');
  await dialog.getByRole('button', { name: '关闭导入', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/records\/library\?kind=read$/);

  await page.getByRole('button', { name: '新增阅读记录', exact: true }).click();
  await inspectReadingEditor(page, shot);
  await page.getByRole('button', { name: '编辑《' + state.movies[0].title + '》', exact: true }).click();
  await inspectReadingEditor(page, shot, true);
  expect(errors).toEqual([]);
  writeEvidence(`${dir}/${key}-${width}-${theme}.json`, JSON.stringify({
    route: destination, test: info.title, evidence,
    checks: ['生活入口点击', '豆瓣阅读导入弹窗打开关闭', '阅读新增及编辑页打开关闭', '选择器展开取消', '横向溢出', 'pageerror'],
    status: 'passed',
  }, null, 2));
  return;
 }
 const anniversaryMenu = page.getByRole('group', { name: /^更多操作：/ });
 if (key === 'anniversary') {
   await page.getByRole('button', { name: /^更多操作：/ }).click();
   await expect(anniversaryMenu).toBeVisible();
   await shot('更多操作菜单');
 }
 const labels=await page.locator('[role=button][aria-label]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')).filter(x=>x&&/^(新增|添加任务|编辑|删除|撤销|提交反馈|反馈详情|任务详情|豆瓣.*导入)/.test(x)));
 for(const label of [...new Set(labels)]){
   if (key === 'anniversary' && label === '新增纪念日' && await anniversaryMenu.isVisible()) {
     await anniversaryMenu.getByRole('button', { name: '编辑', exact: true }).press('Escape');
     await expect(anniversaryMenu).toHaveCount(0);
   }
   if (key === 'anniversary' && ['编辑', '删除'].includes(label) && !await anniversaryMenu.isVisible()) {
     await page.getByRole('button', { name: /^更多操作：/ }).click();
   }
   const button=page.locator('[role=button][aria-label='+JSON.stringify(label)+']').first();if(!await button.isVisible()||await button.isDisabled())continue;await button.click();if(key==='memo'){await inspectNoteEditor(page,shot);continue;}
 const editingPage=(key==='todo' && /^(添加任务|编辑任务：)/.test(label)) || ['goals','honor','movie','activity','video','devices','wardrobe','member'].includes(key) && /^(新增|编辑)/.test(label);
 const dialog=editingPage?page.locator('.record-edit-page'):page.getByRole('dialog').last();await expect(dialog).toBeVisible();await shot(label);
 const pickers = dialog.locator('uni-picker');
 const count = await pickers.count();
 for (let i = 0; i < count; i++) {
   const picker = pickers.nth(i);
   await picker.scrollIntoViewIfNeeded();
   await picker.click();
   const popup = page.locator('.uni-picker-content:visible, .uni-picker-select:visible');
   await expect(popup).toBeVisible();
   await shot(label + '选择器' + i);
   const cancel = page.locator('.uni-picker-action-cancel:visible');
   const options = page.locator('.uni-picker-select:visible .uni-picker-item');
   if (key === 'todo' && label === '添加任务' && await picker.getAttribute('aria-label') === '开始时间') {
     // 新建任务未选开始时间前，结束时间不可操作。确认开始时间后再实际打开下一列。
     const end = dialog.locator('uni-picker[aria-label="结束时间"]');
     await expect(end).toHaveAttribute('aria-disabled', 'true');
     await page.locator('.uni-picker-action-confirm:visible').click();
     await expect(picker).toHaveText(/\d{2}:\d{2}/);
     await expect(end).toHaveAttribute('aria-disabled', 'false');
   } else if (await cancel.count()) await cancel.click();
   else if (await options.count()) await options.first().click();
   else await page.keyboard.press('Escape');
   await expect(popup).toHaveCount(0);
 }
 const footer=editingPage?dialog.locator('.form-actions-primary'):dialog.locator('[role=button]').last();await footer.scrollIntoViewIfNeeded();await shot(label+'底部');
 if(editingPage)await dialog.getByRole('button',{name:'取消',exact:true}).click();else await dismissModal(page);await expect(dialog).toHaveCount(0);await waitForAuditContent(page);
 }
 expect(evidence.length).toBeGreaterThan(1);expect(errors).toEqual([]);writeEvidence(`${dir}/${key}-${width}-${theme}.json`,JSON.stringify({route:destination,test:info.title,evidence,checks:['生活入口点击','主要弹窗打开关闭','选择器展开取消','横向溢出','pageerror'],status:'passed'},null,2));
});
for(const [width,theme]of [[390,'light'],[768,'dark']])test(`二级弹窗逐按钮 ${width} ${theme}`,async({page})=>{test.setTimeout(90000);await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:entries.map(e=>({id:e.menuId,title:e.title,children:[]})),hiddenMenuIds:[]}}}));const evidence=[];async function shot(label){const file=`test-results/page-audit/records/nested-${width}-${theme}-${label}.png`;await capture(page, file);evidence.push({layer:label,file})}async function enter(title){await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await page.getByRole('button',{name:title,exact:true}).click()}async function back(){await page.locator('[aria-label="返回"]').click()}await enter('待办');await expect(page.locator('.category-pager-active').getByText('模拟待办',{exact:true})).toBeVisible();await shot('任务看板');
await page.locator('.category-pager-active').getByRole('button',{name:/^编辑任务：/}).click();await expect(page.getByRole('region',{name:'编辑任务'})).toBeVisible();await shot('编辑任务');await page.getByRole('region',{name:'编辑任务'}).getByRole('button',{name:'取消',exact:true}).click();
await page.locator('.category-pager-active').getByRole('button',{name:/^编辑任务：/}).click();await page.getByRole('button',{name:'添加步骤'}).click();await shot('编辑步骤');await page.getByRole('button',{name:'删除任务',exact:true}).click();await shot('删除任务');await page.getByRole('dialog').last().getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('region',{name:'编辑任务'}).getByRole('button',{name:'取消',exact:true}).click();await back();await openWardrobeCategories(page);await inspectWardrobeCategoryActions(page,shot);await back();await back();await enter('微信读书');await page.getByRole('button',{name:'我的书架',exact:true}).click();await page.getByRole('button',{name:/^书籍详情：/}).click();await expect(page.getByRole('dialog')).toBeVisible();await shot('书籍详情');await page.locator('[aria-label="查看笔记"]').click();await expect(page.getByText('模拟划线',{exact:true})).toBeVisible();await shot('书籍笔记');writeEvidence(`test-results/page-audit/records/nested-${width}-${theme}.json`,JSON.stringify({evidence,status:'passed'},null,2))});
test('UI编辑保存失败恢复与字符串关联', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await setup(page);
  await page.route('**/api/quick-nav/candidates?client=mobile', r => r.fulfill({ json: { code: 0, message: null, data: entries } }));
  await page.route('**/api/menu/preferences?client=mobile', r => r.fulfill({
    json: { code: 0, message: null, data: { menus: entries.map(e => ({ id: e.menuId, title: e.title, children: [] })), hiddenMenuIds: [] } },
  }));
  // 局部更新在合并后的记录中核对保留字段，全量提交则直接检查请求体。
  const configs = [
    ['目标','编辑目标','标题','/api/goals','parentId','9223372036854775806', 'goals'],
    ['闪念','编辑闪念','内容','/api/thought/'+id,'remark','模拟闪念备注'],
    ['笔记','编辑笔记','标题','/api/memo/'+id,'hiddenContent',false, 'memos'],
    ['纪念日','编辑','标题','/api/anniversaryRecords','remark','模拟备注'],
    ['里程碑','编辑里程碑','标题','/api/milestones','endDate','2026-10-02'],
    ['荣誉','编辑荣誉','标题','/api/honorRecords','issuer','模拟机构', 'honors'],
    ['观影','编辑记录','片名','/api/movie','doubanSubjectId','123', 'movies'],
    ['阅读','编辑《','书名','/api/read-record','doubanSubjectId','123', 'movies'],
    ['运动','编辑运动','运动数量','/api/exerciseRecord/'+id,'timeRecordId','9223372036854775806', 'exercise'],
    ['活动','编辑活动','活动名称','/api/event-records','orderNumber','模拟订单', 'activity'],
    ['视频','编辑视频','标题','/api/b-video/'+id,'pagesInfo','[{"page":1,"durationSeconds":50},{"page":2,"durationSeconds":50}]', 'video'],
    ['设备','编辑设备','名称','/api/device/'+id,'spec','模拟配置', 'devices'],
    ['会员','编辑订阅','名称','/api/membership','autoRenew',1, 'members'],
  ];
  const checks = [];
  for (const [title, edit, field, path, key, value, collection] of configs) {
    await test.step(title, async () => {
      await page.locator('uni-tabbar').getByText('全部', { exact: true }).click();
      await page.getByRole('button', { name: title, exact: true }).click();
      if (title === '纪念日') await page.locator('[aria-label^="更多操作："]').click();
      const name = title === '阅读' ? '编辑《' + state.movies[0].title + '》' : new RegExp('^' + edit + '(?:：|$)');
      await page.getByRole('button', { name }).first().click();
      const input = page.locator('[aria-label="' + field + '"] input,[aria-label="' + field + '"] textarea');
      const change = field === '运动数量' ? '21' : '模拟修改';
      await input.fill(change);
      state.fail = true;
      const save = page.getByRole('button', { name: '保存', exact: true });
      await save.click();
      await expect(page.getByText('模拟保存失败', { exact: true })).toBeVisible();
      await expect(input).toHaveValue(change);
      state.fail = false;
      await save.click();
      if (title === '笔记') await expect(page.getByText('已保存', { exact: true })).toBeVisible();
      else if (title === '阅读') await expect(page).toHaveURL(/library\?kind=read$/);
      else if (['目标','荣誉','观影','活动','视频','设备','会员'].includes(title)) await expect(page.locator('.record-edit-page')).toHaveCount(0);
      else await expect(page.getByRole('dialog')).toHaveCount(0);

      const writes = state.writes.filter(w => w.path === path);
      expect(writes).toHaveLength(2);
      const { body } = writes[1];
      const pathId = path.endsWith('/' + id);
      if (pathId) expect(body).not.toHaveProperty('id');
      else expect(body.id).toBe(id);
      if (collection) {
        expect(body).not.toHaveProperty(key);
        expect(state[collection][0][key]).toEqual(value);
        if (['goals', 'honors', 'activity', 'video', 'devices', 'members'].includes(collection)) {
          const changedField = field === '名称' ? 'name' : 'title';
          const patch = { ...(pathId ? {} : { id }), [changedField]: change };
          expect(writes.map(w => w.body)).toEqual([patch, patch]);
        }
      } else {
        expect(body[key]).toEqual(value);
      }
      checks.push({ title, path, key, message: 'passed' });
      await page.locator('[aria-label="返回"]').click();
      if (title === '笔记') await page.locator('[aria-label="返回"]').click();
    });
  }
  writeEvidence('test-results/page-audit/records/save-recovery.json', JSON.stringify({ checks, status: 'passed' }, null, 2));
});
for(const width of [390,768])test(`异步详情重新测高 ${width}`,async({page})=>{await page.setViewportSize({width,height:900});await setup(page);await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:entries.map(e=>({id:e.menuId,title:e.title,children:[]})),hiddenMenuIds:[]}}}));await page.route('**/api/tasks?*',async r=>{await page.getByRole('status',{name:'正在加载待办清单'}).first().waitFor();await r.fulfill({json:{code:0,data:{items:[mockTask({id,title:'延迟模拟任务'})],total:1}}})});await page.route('**/api/feedback/my/'+id,async r=>{await new Promise(resolve=>setTimeout(resolve,800));await r.fulfill({json:{code:0,data:{id,title:'延迟模拟反馈',content:'模拟反馈正文',status:'PENDING',comments:[],files:[]}}})});const results=[];for(const [title,button,text]of [['待办','任务详情','延迟模拟任务'],['反馈','反馈详情','延迟模拟反馈']]){await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await page.getByRole('button',{name:title,exact:true}).click();if(title==='反馈')await page.getByRole('button',{name:button,exact:true}).click();await expect((title==='待办'?page.locator('.category-pager-active'):page).getByText(text,{exact:true})).toBeVisible();if(title==='待办')await page.locator('.category-pager-active').getByRole('button',{name:/^编辑任务：/}).click();const surface=title==='待办'?page.getByRole('region',{name:'编辑任务'}):page.getByRole('dialog');await expect(surface).toBeVisible();const box=await surface.boundingBox();expect(box.height).toBeGreaterThan(350);const file=`test-results/page-audit/records/async-${title}-${width}.png`;await capture(page, file);results.push({title,height:box.height,file});if(title==='待办'){await surface.getByRole('button',{name:'取消',exact:true}).click();await expect(surface).toHaveCount(0)}else await dismissModal(page);await page.getByRole('button',{name:'返回',exact:true}).click()}writeEvidence(`test-results/page-audit/records/async-${width}.json`,JSON.stringify({checks:results,status:'passed'},null,2))});
for(const [key,path,title,destination]of cases)for(const [width,theme]of [[390,'dark'],[768,'light'],[1440,'light'],[1440,'dark']])test(`交叉布局 ${key} ${width} ${theme}`,async({page},info)=>{await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});await setup(page);await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:entries.map(e=>({id:e.menuId,title:e.title,children:[]})),hiddenMenuIds:[]}}}));await openCase(page,key,title);await expect(page).toHaveURL(new RegExp(destination.split('?')[0]));const evidence=[];async function shot(layer){const file=`test-results/page-audit/records/cross-${key}-${width}-${theme}-${layer}.png`;await capture(page, file);evidence.push({layer,file});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}await shot('页面');if(key==='weread'){await expect(page.getByRole('button',{name:'设置',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'我的书架',exact:true}).click();await expect(page.locator('[aria-label="微信读书 Key"] input')).toHaveCount(0);await expect(page.getByRole('button',{name:/^书籍详情：/}).first()).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);await shot('我的书架');writeEvidence(`test-results/page-audit/records/cross-${key}-${width}-${theme}.json`,JSON.stringify({route:destination,test:info.title,evidence,status:'passed',checks:['生活入口点击','已绑定隐藏设置与绑定表单','横向溢出']},null,2));return;}const labels=await page.locator('[role=button][aria-label]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')).filter(x=>x&&/^(新增|添加任务|提交反馈)/.test(x)));await page.locator('[role=button][aria-label='+JSON.stringify(labels[0])+']').click();if(key==='memo'){await inspectNoteEditor(page,shot);writeEvidence(`test-results/page-audit/records/cross-${key}-${width}-${theme}.json`,JSON.stringify({route:destination,test:info.title,evidence,status:'passed',checks:['生活入口点击','笔记整页编辑','更多操作','关闭返回','横向溢出']},null,2));return;}
 if (key === 'read') {
   await inspectReadingEditor(page, shot);
   writeEvidence(`test-results/page-audit/records/cross-${key}-${width}-${theme}.json`, JSON.stringify({
     route: destination, test: info.title, evidence, status: 'passed',
     checks: ['生活入口点击', '阅读编辑页顶部底部', '日历打开取消', '关闭返回', '横向溢出'],
   }, null, 2));
   return;
 }
 const editingPage=['todo','goals','honor','movie','activity','video','devices','wardrobe','member'].includes(key);
 const dialog=editingPage?page.locator('.record-edit-page'):page.getByRole('dialog');await expect(dialog).toBeVisible();await shot('编辑入口顶部');await (editingPage?dialog.locator('.form-actions-primary'):dialog.locator('[role=button]').last()).scrollIntoViewIfNeeded();await shot('编辑入口底部');const cancel=dialog.locator('[aria-label="取消"]');if(await cancel.count())await cancel.click();else await dismissModal(page);await expect(dialog).toHaveCount(0);writeEvidence(`test-results/page-audit/records/cross-${key}-${width}-${theme}.json`,JSON.stringify({route:destination,test:info.title,evidence,status:'passed',checks:['生活入口点击','主弹窗顶部底部','关闭取消','横向溢出']},null,2))});
for (const [key, path, title, destination] of cases) {
  test(`首页筛选弹层 ${key} 390`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await setup(page);
    await page.route('**/api/quick-nav/candidates?client=mobile', r => r.fulfill({ json: { code: 0, data: entries } }));
    await page.route('**/api/menu/preferences?client=mobile', r => r.fulfill({ json: { code: 0, data: { menus: entries.map(e => ({ id: e.menuId, title: e.title, children: [] })), hiddenMenuIds: [] } } }));
    await openCase(page, key, title);
    await expect(page).toHaveURL(new RegExp(destination.split('?')[0]));
    const evidence = [];
    const dir = 'test-results/page-audit/records';
    fs.mkdirSync(dir, { recursive: true });
    const tabs = key === 'weread' ? ['阅读看板', '我的书架', '阅读笔记'] : [null];
    let pickerCount = 0;
    for (const tab of tabs) {
      if (tab) {
        const button = page.getByRole('button', { name: tab, exact: true });
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
      }
      const scope = tab ? page.locator('.category-pager-active') : page;
      const pickers = scope.locator('uni-picker');
      const count = await pickers.count();
      pickerCount += count;
      for (let i = 0; i < count; i++) {
        const picker = pickers.nth(i);
        const label = await picker.getAttribute('aria-label');
        const before = await picker.innerText();
        await picker.scrollIntoViewIfNeeded();
        await picker.click();
        const popup = page.locator('.uni-picker-content:visible, .uni-picker-select:visible');
        await expect(popup).toBeVisible();
        const file = `${dir}/filter-${key}-${tab || 'page'}-${i}.png`;
        await capture(page, file);
        evidence.push({ layer: label || 'picker' + i, tab, file });
        const cancel = page.locator('.uni-picker-action-cancel:visible');
        if (await cancel.count()) await cancel.click();
        else await page.keyboard.press('Escape');
        await expect(popup).toHaveCount(0);
        expect(await picker.innerText()).toBe(before);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    }
    writeEvidence(`${dir}/filter-${key}.json`, JSON.stringify({ route: destination, test: info.title, evidence, pickerCount, status: 'passed', checks: ['生活入口点击', '各页签筛选picker打开', '取消保持原值', '无横向溢出'] }, null, 2));
  });
}
test('新SVG设备代表性复核 390 light',async({page},info)=>{await page.setViewportSize({width:390,height:900});await page.emulateMedia({colorScheme:'light'});await setup(page);await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:[{id:"devices",title:"设备",children:[]}],hiddenMenuIds:[]}}}));await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await page.getByRole('button',{name:'设备',exact:true}).click();const evidence=[],checks=[];fs.mkdirSync('test-results/page-audit/records',{recursive:true});async function shot(layer){const file=`test-results/page-audit/records/svg-devices-${layer}.png`;await capture(page, file);evidence.push({layer,file})}for(const label of ['新增设备','删除设备']){if(label==='删除设备'){await page.getByRole('button',{name:'编辑设备',exact:true}).click();await page.getByRole('region',{name:'编辑设备',exact:true}).evaluate(async element=>{await Promise.all(element.getAnimations().map(animation=>animation.finished));});}const button=page.locator(`[role=button][aria-label="${label}"]`);const svg=button.locator('uni-image');await expect(svg).toBeVisible();const b=await button.boundingBox(),s=await svg.boundingBox();expect(Math.abs((b.x+b.width/2)-(s.x+s.width/2))).toBeLessThan(2);expect(Math.abs((b.y+b.height/2)-(s.y+s.height/2))).toBeLessThan(2);checks.push({label,button:b,svg:s});await button.click();
if (label === '删除设备') await expect(page.getByRole('dialog', { name: label, exact: true })).toBeVisible();
else await expect(page.locator('.record-edit-page')).toBeVisible();
await shot(label);const dialog=page.locator('.record-edit-page');if(label==='删除设备'){await page.getByRole('dialog',{name:'删除设备',exact:true}).getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('region',{name:'编辑设备',exact:true}).getByRole('button',{name:'取消',exact:true}).click();}else{await expect(dialog.getByRole('button',{name:'关闭',exact:true})).toHaveCount(0);await dialog.getByRole('button',{name:'取消',exact:true}).click()}await expect(dialog).toHaveCount(0);await waitForAuditContent(page)}await page.getByRole('button',{name:'编辑设备',exact:true}).click();await expect(page.getByRole('region',{name:'编辑设备',exact:true})).toBeVisible();await shot('点击设备标题编辑');await page.locator('.record-edit-page').getByRole('button',{name:'取消',exact:true}).click();await expect(page.locator('.record-edit-page')).toHaveCount(0);await shot('关闭返回');writeEvidence('test-results/page-audit/records/svg-devices.json',JSON.stringify({test:info.title,status:'passed',evidence,checks,scope:'图标替换后仅设备390light代表性检查'},null,2))});
