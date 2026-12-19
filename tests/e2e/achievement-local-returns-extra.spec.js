const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const path = require('node:path');

const ok = data => ({ json: { code: 0, message: null, data } });
const response = (items, extra = {}) => ok({ items, refreshing: false, updatedAt: '2026-12-20 10:25:00', failedSources: [], ...extra });
const items = ['初次翻阅', '猫咪书友', '纸上旅行', '私人图书馆', '经典书架', '七日书香', '秉灯夜读', '沉浸书海', '月月有书']
  .map((name, index) => ({
    name, code: '0' + (index + 1), category: index === 2 || index === 8 ? '隐藏成就' : '阅读', menuPaths: ['/record/read'], condition: index === 4 ? '读完豆瓣图书 Top 250 中的 25 本' : '阅读 ' + (index + 1) + ' 本书',
    current: index === 3 ? null : index === 4 ? 23 : 3, target: index === 4 ? 25 : index + 1, unit: '本',
    hidden: index === 2 || index === 8, lockedMenuPath: index === 7 ? '/record/read' : null, unlocked: index < 3,
    unread: index < 2, trackingSince: null, unlockedOn: index === 2 ? '2018-02-18' : index < 2 ? '2026-12-0' + (index + 1) : null,
  }));
const button = (page, name) => page.getByRole('button', { name, exact: true });
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { release, promise };
}

async function open(page, apiMock, endpoints, width = 390, theme = 'light', direct = false) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript(value => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'achievement-fixture');
    localStorage.setItem('aio-life-mobile.theme.v1', value);
  }, theme);
  const badges = {};
  for (const item of (endpoints['GET /api/achievements']?.json?.data.items || items).filter(item => (!item.hidden || item.unlocked) && !item.lockedMenuPath)) {
    badges['GET /api/achievement-badges/' + item.code + '.png'] = {
      path: path.join(__dirname,'../../../aio-life-server/src/main/resources/achievements/badges',item.code+'.png'),
      contentType: 'image/png',
    };
  }
  apiMock({
    'GET /api/user/info': ok({ id: '123456789012345678', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/menu/visuals': ok({
      menus: [{ menuId: '1513', path: '/profile/achievement', title: '成就图鉴', icon: 'ph:star-duotone', iconColor: '#C17A19' }],
      cards: {},
    }),
    'GET /api/achievements': response(items),
    'POST /api/achievements/refresh': response(items),
    'POST /api/achievements/seen': ok(null),
    ...badges,
    ...endpoints,
  });
  if (direct) {
    await page.goto('/#/pages/records/achievement');
    return;
  }
  await page.goto('/#/pages/profile/index');
  await button(page, '成就图鉴').click();
  await expect(page).toHaveURL(/#\/pages\/records\/achievement$/);
}


const demo=items.map(item=>({...item,unread:false}));
demo[1].condition='累计读完 10 本书';
demo[4]={...demo[4],code:'68',name:'经典拾贝',condition:'读完豆瓣图书 Top 250 同一完整榜单中的 10 本',current:4,target:10};
async function startDemo(page,apiMock,width=390,theme='light',data=demo) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  await open(page,apiMock,{'GET /api/achievements':response(data),'POST /api/achievements/refresh':response(data)},width,theme,true);
  await expect(page.locator('#highlight-02 img')).toHaveCount(1);
  await waitForMotion(page);
}

for(const width of [320,768,1440]){
 test('滚动后真实图案返回 '+width,async({page,apiMock},testInfo)=>{
   const many=demo.concat(Array.from({length:15},(_,i)=>({...demo[6],name:'测试书架'+i,code:String(10+i)})));
   await startDemo(page,apiMock,width,width===320?'dark':'light',many);
   await page.setViewportSize({width,height:width===320?568:700});
   const pin=page.locator('#badge-22');
   await pin.scrollIntoViewIfNeeded();
   await waitForMotion(page);
   await expect(pin).toBeInViewport({ratio:.99});
   await expect(pin.locator('img')).toHaveCount(1);
   const before=await pin.boundingBox();
   await pin.click();
   await expect(page.locator('.detail-copy')).toHaveCSS('opacity','1');
   await page.screenshot({path:testInfo.outputPath('scroll-open-'+width+'.png')});
   await page.evaluate(()=>document.addEventListener('transitionrun',event=>{
     if(event.target.matches('.badge-return')) event.target.closest('.modal-mask').getAnimations({subtree:true}).forEach(a=>a.pause());
   }));
   await button(page,'关闭').click();
   const flight=page.locator('.badge-return');
   await page.waitForFunction(()=>document.querySelector('.badge-return')?.getAnimations().some(a=>a.playState==='paused'));
   for (const t of [0,.14,.28,.5,.73,.999]){
     await flight.evaluate((node,p)=>{
       const time=node.getAnimations()[0].effect.getTiming().duration*p;
       node.closest('.modal-mask').getAnimations({subtree:true}).forEach(a=>{a.currentTime=time;});
     },t);
     await expect(flight.locator('.flight-art')).toBeInViewport({ratio:.985});
     if(t===.28||t===.5||t===.999)await page.screenshot({path:testInfo.outputPath('scroll-'+width+'-'+t+'.png')});
   }
   const end=await flight.boundingBox();
   expect(Math.abs(end.x+end.width/2-before.x-before.width/2)).toBeLessThan(1);
   expect(Math.abs(end.y+end.height/2-before.y-before.height/2)).toBeLessThan(1);
   await flight.evaluate(el=>el.getAnimations().forEach(a=>a.finish()));
   await expect(page.locator('.modal-mask')).toHaveCount(0);
   expect(await pin.boundingBox()).toEqual(before);
   await expect(pin).toHaveCSS('opacity','0.54');
   await page.screenshot({path:testInfo.outputPath('scroll-close-'+width+'.png')});
 });
}
test('在已收藏列表取消收藏失去原位置时关闭',async({page,apiMock})=>{
  await startDemo(page,apiMock);
  const pin=page.locator('#badge-02');
  await pin.click();
  await expect(page.locator('.detail-copy')).toHaveCSS('opacity','1');
  await button(page,'收藏').click();
  await expect(button(page,'取消收藏')).toBeVisible();
  await button(page,'关闭').click();
  await expect(page.locator('.modal-mask')).toHaveCount(0);
  await button(page,'筛选成就').click();
  await button(page,'已收藏').click();
  await button(page,'确定').click();
  await expect(page.locator('#badge-01')).toHaveCount(0);
  await pin.click();
  await expect(page.locator('.detail-copy')).toHaveCSS('opacity','1');
  await button(page,'取消收藏').click();
  await expect(pin).toHaveCount(0);
  await button(page,'关闭').click();
  await expect(page.locator('.modal-mask')).toHaveCount(0);
  await expect(page.getByText('没有符合条件的成就')).toBeVisible();
});
test('在第一帧连点立即收起',async({page,apiMock})=>{
  await startDemo(page,apiMock);
  const pin=page.locator('#highlight-02');
  await page.evaluate(()=>document.addEventListener('transitionrun',e=>{
    if(e.target.matches('.badge-flight')&&!e.target.matches('.badge-return')){
      e.target.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=0;});
    }
  }));
  await pin.click();
  await page.waitForFunction(()=>document.querySelector('.badge-flight')?.getAnimations().some(a=>a.playState==='paused'));
  await button(page,'关闭').click();
  await expect(page.locator('.modal-mask')).toHaveCount(0);
  await expect(pin).toHaveCSS('opacity','1');
});

