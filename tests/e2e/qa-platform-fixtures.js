const {dashboardFixture}=require('./fixtures');
const {test}=require('@playwright/test');
const admin=[['users','/system/user','用户中心'],['menus','/system/menu','菜单管理'],['user-dict','/system','设备分类'],['feedback','/system/feedback','反馈管理'],['config','/system/config','系统配置'],['operation','/system/operation-log','操作日志'],['access','/system/access-log','访问日志'],['dict-types','/config-management/sysDictType','字典类型'],['dict-data','/config-management/sysDictData','字典数据']];
const legalFixture = require('./support/legal-fixture');
async function setup(page, populated=false){
const state={writes:[],fail:false,failPath:'',status:200};
// 同源资源继续交给上下文的插画 fixture，避免直连 Java 源站。
await page.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;if(u.origin!==new URL(test.info().project.use.baseURL).origin)return route.fulfill({body:'<!doctype html><html><body>模拟第三方测试页</body></html>',contentType:'text/html; charset=utf-8'});if(!p.startsWith('/api/'))return route.fallback();if(state.failPath===p)return route.fulfill({status:state.status,json:{code:1,message:'模拟加载失败'}});let data=dashboardFixture(p);if(req.method()!=='GET')state.writes.push({path:p,body:req.postData()});
if(p==='/api/auth/login')data={accessToken:'platform-fixture'};
if(p==='/api/auth/legal')data=legalFixture;
if(p==='/api/user/info')data={id:'9223372036854775807',username:'fixture',nickname:'页面检查用户',hasPassword:true,wechatBound:false,email:'fixture@example.test',roles:['admin']};
if(p==='/api/menu/visuals')data={menus:[{menuId:'categoryadmin',path:'/time/category-admin',title:'时迹分类'},{menuId:'1900',path:'/system',title:'系统管理'}],cards:{}};
if(p==='/api/menu/all')data=[...admin.filter(([id])=>id!=='user-dict').map(([id,path,title])=>({id,path,name:id,meta:{title}})),{id:'1900',path:'/system',name:'System',meta:{menuId:'1900',title:'系统管理'}},{id:'categoryadmin',path:'/time/category-admin',name:'categoryadmin',meta:{title:'时迹分类',hideInMenu:true}},{id:'category',path:'/time/my-categories',name:'category',meta:{title:'时迹分类'}},{id:'common-category',path:'/my-hub/exercise/category-config',name:'common-category',meta:{title:'通用分类'}}];
if(p==='/api/menu/search-keywords')data={version:'1',items:['category','dashboard'].map(menuId=>({menuId,searchKeywords:[]}))};
if(p==='/api/quick-nav/candidates')data=[['category','/time/my-categories','个人分类'],['dashboard','/time/dashboard','时间看板']].map(([menuId,path,title])=>({menuId,path,title}));
if(p==='/api/quick-nav/my')data=[];
if(p==='/api/timeRecord/recommendNext')data={recommend:{categoryId:'1',startMinute:600,endMinute:629},records:[]};
if(p==='/api/timeRecord/relateTypes')data=[];
if(p==='/api/userDictType/getByDictType')data={dictDetailList:[]};
if(p==='/api/api-key/generate')data={apiKey:'synthetic-generated-fixture'};
if(p==='/api/timeRecord/9223372036854775807')data={id:'9223372036854775807',categoryId:'1',date:'2026-10-01',startMinute:540,endMinute:599};
if(p==='/api/menu/preferences')data={menus:[{id:'9223372036854775807',title:'模拟菜单',children:[]},...['category','dashboard'].map((id,i)=>({id,title:['个人分类','时间看板'][i],children:[]}))],hiddenMenuIds:[]};
if(p==='/api/auth/secondary-password/status')data={hasPassword:true};
if(p==='/api/auth/secondary-lock/menus')data=[];
if(p==='/api/userbinds/list'||p==='/api/api-key/list')data=[];
if(p==='/api/notification/channels/wechat-mini')data={enabled:false,bound:false,bizType:'HOME_CARD_REMINDER',templateId:null};
if(p==='/api/notification/home-cards')data=[];
if(p==='/api/timeTrackerCategory/admin/list')data=[{id:'9223372036854775807',name:'模拟管理分类',parentId:'0',color:'#427bea',preset:true,isEnabled:1,isTrackTime:1}];
if(p==='/api/notification/preferences')data=[{bizType:'fixture',description:'模拟通知',visible:true,channels:[{channel:'EMAIL',isEnabled:1}]}];
if(p==='/api/menu/admin/tree')data=[];
if(p==='/api/menu/admin/role-options')data=['admin','user'];
if(p==='/api/sysDictType/query')data={items:[{id:'9223372036854775807',dictName:'模拟字典',dictType:'fixture'}],total:1};
if(['/api/user-center/list','/api/sysDictData/query','/api/userDictData/admin/query','/api/feedback/admin/list','/api/system/logs/operation','/api/system/logs/access'].includes(p))data={items:[],total:0};
if(p==='/api/system-config/list')data=[];
if(p==='/api/userDictType/dictTypeEnum')data=[{label:'设备类型',value:'device_type',maxLevel:1}];
if(p==='/api/mbti/test')data={success:true,testId:'mock-test',testUrl:'https://devil.ai/api-personality-test/mock-test'};
if(p==='/api/cbti/questions')data={questions:[{id:1,text:'模拟问题',options:[{label:'模拟选项',value:1}]}],hiddenQuestions:[{id:1,text:"饮品",options:[{label:"茶",value:"tea"}]},{id:2,text:"偏好",options:[{label:"喜欢",value:"like"}]}],dimensionDefs:Array.from({length:15},(_,i)=>({code:"D"+i,name:"维度"+i,model:"C",modelName:"模拟模型",levels:{L:"低",M:"中",H:"高"}}))};
if(p==='/api/cbti/test')data={personality:{code:'QA',name:'模拟人格',motto:'模拟格言',description:'仅用于测试',strengths:['模拟优势'],weaknesses:['模拟弱点'],vector:Array(15).fill(1)},dimensions:Array.from({length:15},(_,i)=>({code:'D'+i,name:'维度'+i,percentage:60,level:'M',levelDesc:'中等',modelName:'模拟模型'})),similarity:88,matchDetails:[]};
if(p==='/api/cbti/personalities'||p==='/api/cbti/results'||p==='/api/mbti/results')data=[];
if(populated){
const id='9223372036854775807';const row={id,dictTypeId:id,preset:true,username:'fixture-row',nickname:'模拟记录',role:'user',email:'row@example.test',dictName:'模拟字典',dictType:'fixture',dictLabel:'模拟字典值',dictValue:'value',sortOrder:0,isEnabled:1,isReadonly:'N',name:'MockMenu',parentId:'0',path:'/mock',meta:{title:'模拟菜单',keepAlive:true},title:'模拟反馈',content:'模拟反馈内容',feedbackType:'BUG',priority:'NORMAL',functionName:'模拟日志',functionItem:'检查',createTime:'2026-10-01 10:00'};
if(['/api/user-center/list','/api/sysDictType/query','/api/sysDictData/query','/api/feedback/admin/list','/api/system/logs/operation','/api/system/logs/access'].includes(p))data={items:[row],total:1};
if(p==='/api/userDictData/admin/query')data={items:[{...row,dictType:'device_type',isReadonly:0}],total:1};
if(p==='/api/menu/admin/tree')data=[{...row,visibleClients:3}];
if(p==='/api/system-config/list')data=[{configKey:'fixture.config',configType:'JSON',configValue:'{"enabled":true}',description:'模拟配置'}];
if(p==='/api/userbinds/list')data=[{id,platform:'github',enabled:true,platformUsername:'fixture-github'}];
if(p==='/api/api-key/list')data=[{id,remark:'模拟Key',hasApiKey:true,createTime:'2026-10-01'}];
if(p==='/api/feedback/admin/'+id)data={...row,comments:[],attachments:[]};
const personality={id,code:'QA',name:'模拟人格',motto:'模拟格言',description:'模拟详情',color:'#427bea',vector:Array(15).fill(1),strengths:['模拟优势'],weaknesses:['模拟弱点']};
if(p==='/api/cbti/personalities'||p==='/api/cbti/admin/personalities')data=[personality];
if(p==='/api/cbti/results')data=[{id,personalityCode:'QA',name:'模拟人格',createTime:'2026-10-01'}];
if(p==='/api/cbti/result/'+id)data={personality,dimensions:Array.from({length:15},(_,i)=>({code:'D'+i,name:'维度'+i,modelName:'模拟模型',percentage:60,level:'M',levelDesc:'中等'})),similarity:88};
if(p==='/api/mbti/results')data=[{id,mbtiType:'INTJ',createTime:'2026-10-01'}];
if(p==='/api/mbti/result/'+id)data={id,mbtiType:'INTJ',predictions:{INTJ:80},resultsPage:'https://devil.ai/mock-result'};
}
if(state.fail&&req.method()!=='GET')return route.fulfill({json:{code:1,message:'模拟保存失败'}});
if (p === '/api/sysDictData/query') data.typeCounts = data.total ? [{ dictType: 'fixture', count: data.total }] : [];
await route.fulfill({json:{code:0,data:data??[]}});});
await page.goto('/');await page.locator('[aria-label="账号"] input').fill('fixture');await page.locator('[aria-label="密码"] input').fill('fixture-password');await page.getByRole('button',{name:'登录',exact:true}).click();await page.locator('.dashboard-scroll').waitFor();return state;
}
async function clickUserRowAction(page, name) {
  const row = page.locator('.user-card').filter({ hasText: '@fixture-row' });
  await row.getByRole('button', { name: '更多操作：模拟记录', exact: true }).click();
  await row.getByRole('button', { name, exact: true }).click();
}
module.exports = { setup, admin, clickUserRowAction };
