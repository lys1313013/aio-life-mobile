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

test.use({viewport:{width:390,height:844},deviceScaleFactor:2});
for (const [code,id] of [['02','#badge-02'],['68','#highlight-68']]) {
  test('导出往返动画 '+code,async({page,apiMock},testInfo)=>{
    await startDemo(page,apiMock);
    const pin=page.locator(id), flight=page.locator('.badge-flight');
    await expect(pin.locator('img')).toHaveCount(1);
    await page.evaluate(()=>{
      document.addEventListener('transitionrun',event=>{
        const el=event.target;
        if(el.matches('.badge-flight')&&event.propertyName==='transform'){
          el.closest('.modal-mask').getAnimations({subtree:true}).forEach(a=>a.pause());
        }else if(el.matches('.detail-copy')&&!el.closest('.modal-mask').querySelector('.badge-return')){
          el.getAnimations().forEach(a=>a.pause());
        }
      });
    });
    const take=async name=>page.screenshot({type:'jpeg',quality:97,path:testInfo.outputPath(name+'.jpg')});
    const wait=async selector=>page.waitForFunction(sel=>document.querySelector(sel)?.getAnimations().some(a=>a.playState==='paused'),selector);
    const render=async (key,name)=>{
      await wait(key);
      const length=await page.locator(key).evaluate(el=>el.getAnimations()[0].effect.getTiming().duration);
      console.log('clip',code,name,length);
      for(let i=0; i*20<length; i++){
        await page.evaluate(t=>document.querySelector('.modal-mask').getAnimations({subtree:true}).forEach(a=>{a.currentTime=t;}),i*20);
        await take(name+'-'+String(i).padStart(3,'0'));
      }
      await page.evaluate(()=>document.querySelector('.modal-mask').getAnimations({subtree:true}).forEach(a=>a.finish()));
    };
    await take('before');
    await pin.click();
    await render('.badge-flight','enter');
    await expect(flight).toHaveCSS('opacity','0');
    await render('.detail-copy','copy');
    await expect(page.locator('.detail-copy')).toHaveCSS('opacity','1');
    await take('open');
    if(code==='02')await button(page,'关闭').click();
    else await page.locator('.detail-shade').click({position:{x:50,y:155}});
    await render('.badge-return','return');
    await expect(flight).toHaveCount(0);
    await expect(pin).toHaveCSS('opacity',code==='68'?'0.54':'1');
    await take('after');
  });
}

