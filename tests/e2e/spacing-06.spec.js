const { expectContentBounds, waitForAuditContent } = require('./support/audit');
const spacing = require('../../src/styles/spacing.json');
const { task } = require('./task-fixture');
const { dismissModal } = require('./modal');
const {test,expect}=require('./support/test');const {setup,id}=require('./qa-records-fixtures');const fs=require('fs');const dir='artifacts/spacing-audit/06';fs.mkdirSync(dir,{recursive:true});
const entries=[{menuId:'goals',path:'/task/goal',title:'目标'},{menuId:'todo',path:'/task/todo',title:'待办'}];
for(const title of ['目标','待办'])for(const [width,theme] of [[390,'light'],[390,'dark'],[768,'light'],[1440,'light']])test(`${title} ${width} ${theme}`,async({page})=>{test.setTimeout(90000);await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const state=await setup(page);await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:entries.map(e=>({id:e.menuId,title:e.title,children:[]})),hiddenMenuIds:[]}}}));await page.route('**/api/goals?*',r=>r.fulfill({json:{code:0,data:[{id,title:'完成年度阅读计划并整理可持续复用的读书笔记与知识索引',type:3,status:'in_progress',targetValue:24,currentValue:8,startDate:'2026-01-01 00:00:00',endDate:'2026-12-31 23:59:00',description:'每月阅读两本书，记录实践与复盘结果。',content:'利用周末完成章节整理，分享学习心得。',tags:['阅读','复盘']},{id:'9223372036854775806',title:'完成秋季半程马拉松训练',type:3,status:'completed',targetValue:60,currentValue:60,startDate:'2026-07-01 00:00:00',endDate:'2026-09-30 23:59:00',description:'保持训练节奏，逐步提升耐力。'}]}}));await page.route('**/api/tasks?*',r=>r.fulfill({json:{code:0,data:{items:[task({id,title:'整理季度工作复盘材料并准备团队分享与下一季度行动计划',dueDate:'2026-10-15'}),task({id:'9223372036854775806',title:'预约年度体检',dueDate:'2026-10-20'})],total:2}}}));await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await page.getByRole('button',{name:title,exact:true}).click();
await expect(page.locator('.records-page .record-card, .todo-page .task-card').first()).toBeVisible();
await waitForAuditContent(page);
const records=[];async function shot(label){const file=`${dir}/${title}-${width}-${theme}-${label}.png`;await page.screenshot({path:file});records.push({label,file});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}await shot('page');
const metrics = await page.evaluate(() => {
  const root = document.querySelector('.records-page,.todo-page');
  const card = root.querySelector('.record-card,.task-card');
  const nav = root.closest('.mobile-page').querySelector('.navigation-row');
  const navButtons = [...nav.querySelectorAll('[role="button"]')];
  const toolbarButtons = [...root.querySelectorAll('.todo-page .ui-toolbar [role="button"]')];
  const filters = root.querySelector('.filters');
  const c = card.getBoundingClientRect(), s = getComputedStyle(card);
  const buttons = controls => controls.map(n => {
    const rect = n.getBoundingClientRect();
    return { label: n.getAttribute('aria-label'), width: rect.width, height: rect.height, bottom: rect.bottom };
  });
  return {
    card: { x: c.x, width: c.width, right: innerWidth-c.right, paddingLeft: s.paddingLeft, paddingRight: s.paddingRight, gap: s.gap, marginTop: s.marginTop },
    root: root.getBoundingClientRect().toJSON(),
    filters: filters ? [...filters.children].map(n => n.getBoundingClientRect().width) : [],
    navigation: buttons(navButtons),
    toolbar: buttons(toolbarButtons),
  };
});
expectContentBounds(metrics.root, width);
expect(metrics.card.x).toBeGreaterThanOrEqual(metrics.root.x);
expect(metrics.card.x+metrics.card.width).toBeLessThanOrEqual(metrics.root.right+1);
expect(metrics.navigation.length).toBeGreaterThanOrEqual(2);
for (const group of [metrics.navigation, metrics.toolbar]) {
  for (const button of group) {
    expect(button.width).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(button.height).toBeGreaterThanOrEqual(spacing.controlMin);
  }
  if (group.length) {
    const bottoms = group.map(button => button.bottom);
    expect(Math.max(...bottoms)-Math.min(...bottoms)).toBeLessThan(2);
  }
}
if (metrics.filters.length) expect(Math.abs(metrics.filters[0]-metrics.filters[1])).toBeLessThan(1);
async function openClose(label,close='取消'){await page.getByRole('button',{name:label==='编辑目标'?/^编辑目标：/:label,exact:true}).first().click();const d=label.endsWith('目标')||label==='添加任务'?page.locator('.record-edit-page'):page.getByRole('dialog').last();await expect(d).toBeVisible();await shot(label+'-top');if(close!=='关闭')await d.getByRole('button',{name:close,exact:true}).scrollIntoViewIfNeeded();await shot(label+'-bottom');if(close==='关闭')await dismissModal(page);else await d.getByRole('button',{name:close,exact:true}).click();await expect(d).toHaveCount(0)}
if(title==='目标'){await openClose('新增目标');await openClose('编辑目标');await page.getByRole('button',{name:/^编辑目标：/}).first().click();await page.getByRole('button',{name:'删除目标',exact:true}).click();await shot('删除目标');await page.getByRole('dialog',{name:'删除目标',exact:true}).getByRole('button',{name:'取消',exact:true}).click();await page.locator('.record-edit-page').getByRole('button',{name:'取消',exact:true}).click();}else{
await openClose('添加任务');
await openClose('新建项目');
await page.getByRole('button',{name:'管理项目',exact:true}).click();
await openClose('编辑项目');
await page.getByRole('button',{name:'管理项目',exact:true}).click();
await page.getByRole('button',{name:'删除项目',exact:true}).click();await shot('删除项目');
await page.getByRole('dialog').last().getByRole('button',{name:'取消',exact:true}).click();
await dismissModal(page);
await page.getByRole('button',{name:/^编辑任务：/}).first().click();await shot('任务编辑');
await page.getByRole('button',{name:'添加步骤',exact:true}).click();await shot('步骤编辑');
await page.getByRole('button',{name:'删除任务',exact:true}).click();await shot('删除任务');
await page.getByRole('dialog').last().getByRole('button',{name:'取消',exact:true}).click();
await page.getByRole('region',{name:'编辑任务'}).getByRole('button',{name:'取消',exact:true}).click();
}expect(state.writes).toEqual([]);fs.writeFileSync(`${dir}/${title}-${width}-${theme}.json`,JSON.stringify({metrics,records,checks:['login-life-real-click','add-edit-close-confirm-cancel','no-write','no-overflow','content-bounds','toolbar-align','button-min-size']},null,2));});
