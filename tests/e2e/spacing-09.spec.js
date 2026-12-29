const { expectSingleRefundPreview, selectBillFile } = require('./support/finance-import');
const { waitForMotion } = require('./support/motion');
const {test,expect}=require('./support/test');
const {start,close}=require('./qa-domains-ui');
const fs=require('node:fs');const dir='artifacts/spacing-audit/09';fs.mkdirSync(dir,{recursive:true});
for(const route of ['index','income','expense','import','cards'])for(const [width,theme]of [[390,'light'],[390,'dark'],...(['expense','cards'].includes(route)?[[768,'light'],[1440,'dark']]:[])])test(`finance ${route} ${width} ${theme}`,async({page})=>{
 test.setTimeout(60000);await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));const state=await start(page,'finance/'+route);
 state.cards=[...Array(3)].map((_,i)=>({...state.cards[0],id:String(88+i),alias:i?'家庭备用卡 '+i:'日常消费信用卡',remark:'日常消费与家庭账户管理',tags:[{id:'tag-big-9223372036854775807',name:'模拟标签'}]}));
 if(['income','expense'].includes(route))await page.route('**/api/'+route+'/query**',r=>r.fulfill({json:{code:0,data:{items:[...Array(3)].map((_,i)=>({id:String(92250+i),bookkeepingAmount: 100+i*15, grossAmount: 100+i*15,incomeTypeId:'81',expenseTypeId:'81',payTypeId:'82',incomeDate:'2026-10-01',expenseDate: '2026-10-01', expenseTime: '12:00:00',remark:'模拟家庭日常收支记录 '+i,transactionAmount:99,transactionNo:'fixture-'+i})),total:3,totalAmount:'345.00'}}}));
 if(['cards','income','expense'].includes(route)){await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:({cards:'银行卡',income:'收入',expense:'支出'})[route],exact:true}).last().click();await page.waitForLoadState('networkidle');}
 const ledger = route === 'income' || route === 'expense';
 const filter = page.getByRole('dialog', { name: '筛选', exact: true });
 if (ledger) {
   const title = route === 'income' ? '收入' : '支出';
   await page.getByRole('button', { name: '筛选' + title, exact: true }).click();
   await expect(filter.locator('.ui-field-row').first().locator(':scope > *')).toHaveCount(2);
   await waitForMotion(page);
 }
 const prefix=`${dir}/${route}-${width}-${theme}`,evidence=[];
 async function shot(label){const file=prefix+'-'+label+'.png';await page.screenshot({path:file,fullPage:true});evidence.push(file);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 async function inspectEditor(action) {
   if (action === '编辑银行卡') {
     await page.getByRole('button', { name: '银行卡更多操作', exact: true }).first().click();
     await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();
   } else if (action === '编辑' && ledger) {
     await page.locator('.ledger-body').first().click();
   } else await page.getByRole('button', { name: action, exact: true }).first().click();
   const editingPage = route === 'expense' || route === 'cards';
   const editor = editingPage ? page.locator('.record-edit-page')
     : page.getByRole('dialog', { name: route === 'income' ? '编辑收入' : '导入记录', exact: true });
   await expect(editor).toBeVisible();
   await waitForMotion(page);
   await shot(action + '-top');
   // evaluateAll 在页面环境重查角色，会把没有 type 的 uni-input 当作原生 INPUT。
   const scrollCount = await editor.evaluate(root => {
     const nodes = root.querySelectorAll('.uni-scroll-view');
     nodes.forEach(node => { node.scrollTop = node.scrollHeight; });
     return nodes.length;
   });
   expect(scrollCount).toBeGreaterThan(0);
   await shot(action + '-bottom');
   if (editingPage) await editor.getByRole('button', { name: '取消', exact: true }).click();
   else await close(page);
   await expect(editor).toBeHidden();
   await waitForMotion(page);
 }
 if(route==='import'){await selectBillFile(page);await expectSingleRefundPreview(page);}
 await shot('page');const geometry=await page.evaluate(()=>{const css=n=>n?{rect:n.getBoundingClientRect().toJSON(),padding:getComputedStyle(n).padding,gap:getComputedStyle(n).gap,marginBottom:getComputedStyle(n).marginBottom}:null;const root=document.querySelector('.ui-page-body'),filter=document.querySelector('[role="dialog"][aria-label="筛选"] .ui-field-row') || document.querySelector('.ui-field-row');return{root:css(root),card:css(document.querySelector('.record.ui-card,.card.ui-card')),toolbar:css(document.querySelector('.ui-toolbar')),filter:css(filter),fields:filter?[...filter.children].slice(0,2).map(css):[],chart:[...document.querySelectorAll('.mini-chart')].map(css)}});
 if (route === 'cards' && width === 1440) {
   await expect(page.locator('.card-grid-three > .card')).toHaveCount(3);
   expect(geometry.root.rect.x).toBe(12);
   expect(geometry.root.rect.width).toBe(width - 24);
 } else {
   expect(geometry.root.rect.x).toBe(width === 1440 ? 252 : 12);
 }
 if(geometry.card)expect(geometry.card.padding).toBe('12px');if(geometry.toolbar)expect(geometry.toolbar.gap).toBe('8px');if(geometry.fields.length===2)expect(Math.abs(geometry.fields[0].rect.width-geometry.fields[1].rect.width)).toBeLessThan(1);
 if (ledger) {
   await filter.getByRole('button', { name: '关闭筛选', exact: true }).click();
   await expect(filter).toBeHidden();
   await waitForMotion(page);
 }
 if (ledger || route === 'cards') {
   await inspectEditor(ledger ? '新增' : '新增银行卡');
   await inspectEditor(ledger ? '编辑' : '编辑银行卡');
   if (ledger) await page.locator('.ledger-body').first().click();
   else await page.getByRole('button', { name: '银行卡更多操作' }).first().click();
   const name = { cards: '删除银行卡', income: '删除收入', expense: '删除支出' }[route];
   await page.getByRole(ledger ? 'button' : 'menuitem', { name, exact: true }).first().click();
   const confirm = page.getByRole('dialog').last();
   await expect(confirm).toBeVisible();
   await shot('delete-confirm');
   await confirm.getByRole('button', { name: '取消', exact: true }).click();
   if (route === 'expense') await page.getByRole('region', { name: '编辑支出', exact: true }).getByRole('button', { name: '取消', exact: true }).click();
   else if (route === 'income') await close(page);
   await waitForMotion(page);
 }
 if (route === 'import') await inspectEditor('编辑');
 await page.locator('.mobile-page-scroll:visible .uni-scroll-view').last().evaluate(async n=>{n.scrollTop=0});const height=await page.locator('.mobile-page-content:visible').last().evaluate(n=>n.scrollHeight);for(let y=0;y<height;y+=800){await page.locator('.mobile-page-scroll:visible .uni-scroll-view').last().evaluate((n,y)=>n.scrollTop=y,y);await page.waitForTimeout(120);await shot('scroll-'+y)}expect(errors).toEqual([]);expect(state.calls).toEqual([]);fs.writeFileSync(prefix+'.json',JSON.stringify({route,width,theme,geometry,evidence,errors,scope:'H5 mocked login and life menu navigation; no writes'},null,2));
});
