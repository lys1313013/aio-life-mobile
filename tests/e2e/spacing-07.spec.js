const { waitForAuditContent } = require('./support/audit');
const { inspectNoteEditor } = require('./support/note-editor');
const { dismissModal } = require('./modal');
const {test,expect}=require('./support/test');const {setup}=require('./qa-records-fixtures');const fs=require('fs');const dir='artifacts/spacing-audit/07';fs.mkdirSync(dir,{recursive:true});
const cases=[['think','/record/think','闪念','notes'],['memo','/record/memo','笔记','notes'],['anniversary','/record/anniversary','纪念日','anniversary'],['milestones','/record/milestone','里程碑','milestones'],['honor','/record/honor','荣誉','honor'],['feedback','/record/feedback','反馈','feedback'],['movie','/record/movie','观影','library'],['read','/record/read','阅读','library'],['exercise','/record/exercise','运动','exercise'],['categories','/record/exercise','运动','categories'],['activity','/record/event-records','活动','activity'],['video','/record/videoWatch','视频','video'],['weread','/record/weread','微信读书','weread']];const entries=cases.filter(x=>x[0]!=='categories').map(x=>({menuId:x[0],path:x[1],title:x[2]}));
async function openCase(page,key,title){if(key==='categories'){await page.locator('uni-tabbar').getByText('我',{exact:true}).click();await page.locator('[role=button][aria-label="分类管理"]').click();await page.getByRole('button',{name:'运动分类',exact:true}).click()}else{await page.locator('uni-tabbar').getByText('全部',{exact:true}).click();await page.getByRole('button',{name:title,exact:true}).click()}}
for(const [i,c]of cases.entries())for(const width of (['read','movie','anniversary'].includes(c[0])?[390,768,1440]:[390]))test(`${c[0]} ${width}`,async({page})=>{test.setTimeout(60000);const theme=i%2?'dark':'light';await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:theme});const state=await setup(page);for(const k of ['thoughts','memos','anniversaries','milestones','honors','movies','exercise','activity','video'])if(state[k])state[k]=[state[k][0],{...state[k][0],id:'9223372036854775805'}, {...state[k][0],id:'9223372036854775804'}];await page.route('**/api/quick-nav/candidates?client=mobile',r=>r.fulfill({json:{code:0,data:entries}}));await page.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:entries.map(x=>({id:x.menuId,title:x.title,children:[]})),hiddenMenuIds:[]}}}));await openCase(page,c[0],c[2]);await expect(page).toHaveURL(new RegExp('records/'+c[3]));
 await waitForAuditContent(page);
 const prefix=`${dir}/${c[0]}-${width}-${theme}`;await page.screenshot({path:prefix+'-page.png'});const metrics=await page.evaluate(()=>{const sels=['.mobile-page-content','.ui-page-body','.ui-card','.library-card','.event-card','.ui-toolbar','.ui-field-row','.ui-pad-card','.ui-pad-modal','.form-field'];return sels.flatMap(s=>Array.from(document.querySelectorAll(s)).slice(0,4).map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {selector:s,x:r.x,width:r.width,padding:c.padding,margin:c.margin,gap:c.gap}}))});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);if(c[0]==='weread'){await expect(page.getByRole('button',{name:'设置',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'我的书架',exact:true}).click();await expect(page.locator('[aria-label="微信读书 Key"] input')).toHaveCount(0);await expect(page.getByRole('button',{name:/^书籍详情：/}).first()).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);await page.screenshot({path:prefix+'-shelf.png'});fs.writeFileSync(prefix+'.json',JSON.stringify({route:c[3],width,theme,metrics,status:'passed',writes:state.writes},null,2));return;}const labels=await page.locator('[role=button][aria-label]').evaluateAll(es=>es.map(e=>e.getAttribute('aria-label')).filter(x=>/^(新增|提交反馈)/.test(x)));await page.locator('[role=button][aria-label='+JSON.stringify(labels[0])+']').first().click();if(c[0]==='memo'){await inspectNoteEditor(page, layer=>page.screenshot({path:prefix+'-'+layer+'.png'}));fs.writeFileSync(prefix+'.json',JSON.stringify({route:c[3],width,theme,metrics,status:'passed',writes:state.writes},null,2));return;}
 if (c[0] === 'read') {
   await expect(page).toHaveURL(/records\/read-edit$/);
   const form = page.getByRole('region', { name: '新增阅读记录', exact: true });
   await expect(form.getByRole('textbox', { name: '书名', exact: true })).toBeInViewport();
   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
   await page.screenshot({ path: prefix + '-editor-top.png' });
   await form.getByRole('button', { name: '阅读进度', exact: true }).click();
   const review = form.getByRole('textbox', { name: '书评', exact: true });
   await review.scrollIntoViewIfNeeded();
   await expect(review).toBeInViewport();
   await expect(page.getByRole('button', { name: '保存', exact: true })).toBeInViewport();
   await page.screenshot({ path: prefix + '-editor-bottom.png' });
   await page.getByRole('button', { name: '取消', exact: true }).click();
   await expect(page).toHaveURL(/records\/library\?kind=read$/);
   fs.writeFileSync(prefix + '.json', JSON.stringify({ route: c[3], width, theme, metrics, status: 'passed', writes: state.writes }, null, 2));
   return;
 }
 const editors = {
   activity: { title: '新增活动', route: /records\/activity-edit$/, list: /records\/activity$/ },
   honor: { title: '新增荣誉', route: /records\/honor-edit$/, list: /records\/honor$/ },
   movie: { title: '新增观影', route: /records\/movie-edit$/, list: /records\/library\?kind=movie$/ },
   video: { title: '新增学习视频', route: /records\/video-edit$/, list: /records\/video$/ },
 };
 const entry = editors[c[0]];
 if (entry) {
   await expect(page).toHaveURL(entry.route);
   const form = page.getByRole('region', { name: entry.title, exact: true });
   const save = form.getByRole('button', { name: c[0] === 'movie' ? '加入想看' : '保存', exact: true });
   await expect(save).toBeInViewport({ ratio: 1 });
   expect(await form.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
   await page.screenshot({ path: prefix + '-editor-top.png' });
   if (c[0] === 'activity') await form.getByRole('button', { name: '更多信息', exact: true }).click();
   const lastField = form.locator('.form-field:visible').last();
   await lastField.scrollIntoViewIfNeeded();
   await expect(lastField).toBeInViewport();
   await expect(save).toBeInViewport({ ratio: 1 });
   await page.screenshot({ path: prefix + '-editor-bottom.png' });
   await form.getByRole('button', { name: '取消', exact: true }).click();
   await expect(page).toHaveURL(entry.list);
   expect(state.writes).toEqual([]);
   fs.writeFileSync(prefix + '.json', JSON.stringify({ route: c[3], width, theme, metrics, status: 'passed', writes: state.writes }, null, 2));
   return;
 }
 const d=page.getByRole('dialog').last();await expect(d).toBeVisible();
 await waitForAuditContent(page);
 await page.screenshot({path:prefix+'-dialog-top.png'});await d.locator('[role=button]').last().scrollIntoViewIfNeeded();await page.screenshot({path:prefix+'-dialog-bottom.png'});const cancel=d.getByRole('button',{name:'取消',exact:true});if(await cancel.count())await cancel.last().click();else await dismissModal(page);await expect(page.getByRole('dialog')).toHaveCount(0);fs.writeFileSync(prefix+'.json',JSON.stringify({route:c[3],width,theme,metrics,status:'passed',writes:state.writes},null,2));});
