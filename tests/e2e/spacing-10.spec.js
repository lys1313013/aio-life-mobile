const { waitForAuditContent } = require('./support/audit');
const {test,expect}=require('./support/test');
const { expectPageAlignment } = require('./support/geometry');
const {start,close,picker,entries}=require('./qa-domains-ui');
const fs=require('node:fs');const dir='artifacts/spacing-audit/10';fs.mkdirSync(dir,{recursive:true});
const routes=['coding/github','coding/leetcode','coding/csdn','relationship/index','messages/index','mcp/index','vault/index'];
for(const route of routes)for(const [width,theme]of [[390,'light'],[390,'dark'],...(['messages/index','relationship/index','vault/index'].includes(route)?[[768,'light'],[1440,'dark']]:[])])test(`${route} ${width} ${theme}`,async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));const state=await start(page,route,{existingVault:route==='vault/index'});
 state.messages=[...Array(3)].map((_,i)=>({id:String(99+i),senderId:'2',receiverId:'1',title:'模拟通知 '+i,content:'工作与日常安排的模拟消息内容，检查多行文本和操作栏间距。',isRead:false}));
 if(route==='coding/github'){await page.route(/\/api\/github\/(?:calendar|repos|repository\/[^?]+)(?:\?|$)/,async r=>{const u=r.request().url();if(u.endsWith('/github/calendar'))return r.fulfill({json:{code:0,data:{data:{user:{contributionsCollection:{contributionCalendar:{totalContributions:740,weeks:Array.from({length:52},(_,w)=>({contributionDays:Array.from({length:7},(_,d)=>({date:new Date(Date.UTC(2025,9,3+w*7+d)).toISOString().slice(0,10),contributionCount:(w+d)%5}))}))}}}}}}});if(u.includes('/repos?'))return r.fulfill({json:{code:0,data:[0,1,2].map(i=>({id:String(10+i),name:'life-fixture-'+i,full_name:'fixture/life-'+i,description:'模拟生活数据项目，覆盖多行仓库描述和统计信息。',language:'TypeScript',stargazers_count:16,forks_count:3,pushed_at:'2026-10-01',html_url:'https://example.test/repo',fork:false}))}});return r.fallback()});await page.route('**/api/github/recent-commits**',r=>r.fulfill({json:{code:0,data:[0,1,2].map(i=>({id:String(i),repo:'fixture/life',message:'模拟提交记录与多行说明 '+i,date:'2026-10-01',actor:'fixture'}))}}));await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:entries.find(e=>e[0]===route)[2],exact:true}).click();await expect(page).toHaveURL(new RegExp('pages/' + route));}
 if(route==='coding/leetcode'){await page.route('**/api/leetcode/data/**',r=>r.fulfill({json:{code:0,data:{userProfilePublicProfile:{siteRanking:5},userProfileUserQuestionProgress:{numAcceptedQuestions:[{difficulty:'EASY',count:2}],numFailedQuestions:[],numUntouchedQuestions:[]},userContestRanking:{rating:1500},userCalendar:{submissionCalendar:'{}',streak:1,totalActiveDays:1},todayRecord:[0,1,2].map(i=>({date:'2026-10-01',userStatus:'AC',question:{translatedTitle:'模拟每日题目 '+i,titleSlug:'fixture'}})),recentACSubmissions:[0,1,2].map(i=>({submissionId:String(i),submitTime:'1790812800',question:{questionFrontendId:String(i),translatedTitle:'模拟近期通过题目 '+i,titleSlug:'fixture'}}))}}}));await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:entries.find(e=>e[0]===route)[2],exact:true}).click();await expect(page).toHaveURL(new RegExp('pages/' + route));}
 const prefix=dir+'/'+route.replace('/','-')+'-'+width+'-'+theme,evidence=[],geometries=[];
 async function shot(label){await waitForAuditContent(page);const path=prefix+'-'+label+'.png';await page.screenshot({path,fullPage:true});evidence.push(path);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);geometries.push({label,...await page.evaluate(()=>{const css=n=>({class:n.className,rect:n.getBoundingClientRect().toJSON(),padding:getComputedStyle(n).padding,gap:getComputedStyle(n).gap,marginBottom:getComputedStyle(n).marginBottom});return {toolbarButtons:[...document.querySelectorAll('.ui-toolbar [role=button]')].map(css),roots:[...document.querySelectorAll('.ui-page-body,.ui-page-inset')].map(css),cards:[...document.querySelectorAll('.ui-card')].map(css),rows:[...document.querySelectorAll('.ui-row,.ui-toolbar')].map(css)}})});}
 async function modal(action){await page.getByRole('button',{name:action,exact:true}).first().click();const dialog=page.locator('[role=dialog]:visible').last();await expect(dialog).toBeVisible();await shot(action+'-top');await dialog.locator('.uni-scroll-view').evaluateAll(ns=>ns.forEach(n=>n.scrollTop=n.scrollHeight));await shot(action+'-bottom');await close(page);}
 await shot('page');
 if (route === 'relationship/index') {
   const personForm = async (label, editing) => {
     await page.getByRole('button', { name: label, exact: true }).click();
     await expect(page).toHaveURL(editing ? /relationship\/person-edit\?id=11$/ : /relationship\/person-edit$/);
     const form = page.getByRole('region', { name: label, exact: true });
     await expect(form.getByRole('textbox', { name: '姓名', exact: true })).toBeInViewport();
     const save = form.getByRole('button', { name: '保存', exact: true });
     await expectPageAlignment(form, form.locator('.ui-field-row').first(), save);
     await shot(label + '-top');
     await form.getByRole('textbox', { name: '备注', exact: true }).scrollIntoViewIfNeeded();
     await expect(save).toBeInViewport();
     await shot(label + '-bottom');
     await form.getByRole('button', { name: '取消', exact: true }).click();
     await expect(page).toHaveURL(editing ? /relationship\/person\?id=11$/ : /relationship\/index$/);
   };
   await personForm('新增人物', false);
   await page.getByRole('button', { name: '模拟人物', exact: true }).click();
   await page.getByRole('button', { name: '查看模拟人物的资料', exact: true }).click();
   await expect(page).toHaveURL(/relationship\/person\?id=11$/);
   await expect(page.getByRole('button', { name: '编辑人物', exact: true })).toBeVisible();
   await shot('人物详情');
   await personForm('编辑人物', true);
   await modal('新增关系');
   await modal('编辑关系：模拟朋友');
   await page.getByRole('button', { name: '返回', exact: true }).click();
   await expect(page).toHaveURL(/relationship\/index$/);
 }
 if(route==='messages/index'){await modal('发送消息');await page.locator('.conversation').first().click();await shot('对话');await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'管理消息',exact:true}).click();await shot('管理');await modal('发送通知');await expect(page.getByRole('tab',{name:'AI',exact:true})).toHaveCount(0);}
 if(route==='mcp/index')await modal('输入参数并调用 fixture_tool');
 if(route==='vault/index'){await page.getByRole('button',{name:'解锁',exact:true}).click();await shot('unlock');const dialog=page.locator('[role=dialog]:visible');await dialog.locator('[aria-label="主密码"] input').fill('qa-master');await dialog.getByRole('button',{name:'解锁',exact:true}).click();const card=page.getByRole('button',{name:'编辑密码：模拟密码',exact:true});await expect(card).toBeVisible();await expect(card).not.toContainText('fixture-user');await shot('unlocked');await modal('新增密码');await modal('编辑密码：模拟密码');}
 expect(errors).toEqual([]);expect(state.calls).toEqual([]);fs.writeFileSync(prefix+'.json',JSON.stringify({route,width,theme,evidence,geometries,errors,scope:route === 'mcp/index' ? 'Mock API, login and profile AI entry' : 'Mock API, real login and life menu navigation; no writes'},null,2));
});
