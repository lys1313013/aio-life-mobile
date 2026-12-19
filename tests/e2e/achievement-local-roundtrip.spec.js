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

async function track(page,selector,closing) {
  return page.evaluate(({selector,closing})=>{
    window.samples=[];
    const sample=()=>{
      const source=document.querySelector(selector), detail=document.querySelector('.badge-image'),
        flight=document.querySelector('.badge-flight'), art=flight?.querySelector('.flight-art'),
        shade=document.querySelector('.detail-shade');
      const visible=[source,art,detail].filter(v=>v && v.firstElementChild && getComputedStyle(v.firstElementChild).backgroundImage!=='none' &&
        getComputedStyle(v).opacity!=='0' && (v!==art||getComputedStyle(flight).opacity!=='0'));
      const shown=visible[0]||null;
      const r=shown?.getBoundingClientRect();
      const node=!shown?'none':shown===source?'source':shown===detail?'detail':flight.matches('.badge-return')?'return':'enter';
      const f=flight?.getBoundingClientRect();
      window.samples.push([Math.round(performance.now()),visible.length,node,
        r&&Number((r.x+r.width/2).toFixed(2)),r&&Number((r.y+r.height/2).toFixed(2)),r&&Number(Math.min(r.width,r.height).toFixed(2)),
        shade?Number(getComputedStyle(shade).opacity):0, shown&&Number(getComputedStyle(shown).opacity), f&&Number(f.width.toFixed(2))]);
      if(window.samples.length<320 && !(closing?(!detail&&node==='source'):node==='detail'))requestAnimationFrame(sample);
    };
    sample();
  },{selector,closing});
}
for (const selector of ['#badge-02','#highlight-68']) {
  test('自然打开和关闭 '+selector, async({page,apiMock},testInfo)=>{
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await startDemo(page,apiMock);
    const pin=page.locator(selector);
    await expect(pin.locator('img')).toHaveCount(1);
    await track(page,selector,false);
    await pin.click();
    await expect(page.locator('.badge-image')).toHaveCSS('opacity','1');
    await expect(page.locator('.detail-copy')).toHaveCSS('opacity','1');
    await waitForMotion(page);
    const opening=await page.evaluate(()=>window.samples);
    await page.screenshot({path:testInfo.outputPath('open.png')});
    await track(page,selector,true);
    if(selector==='#badge-02')await button(page,'关闭').click();
    else await page.keyboard.press('Escape');
    await expect(page.locator('.modal-mask')).toHaveCount(0);
    await page.waitForFunction(()=>window.samples.at(-1)[2]==='source');
    const closing=await page.evaluate(()=>window.samples);
    await page.screenshot({path:testInfo.outputPath('end.png')});
    require('node:fs').writeFileSync(testInfo.outputPath('frames.json'),JSON.stringify({opening,closing}));
    console.log('stats',selector,opening.length,closing.length,JSON.stringify(errors));
    expect(errors).toEqual([]);
    expect(opening.filter(s=>s[1]!==1)).toEqual([]);
    expect(closing.filter(s=>s[1]!==1)).toEqual([]);
    expect(opening.some(s=>s[2]==='enter')).toBe(true);
    expect(closing.some(s=>s[2]==='return')).toBe(true);
    expect(closing.at(-1).slice(3,8)).toEqual(opening[0].slice(3,8));
  });
}
test('横屏重排再关',async({page,apiMock},testInfo)=>{
  await startDemo(page,apiMock,390,'dark');
  await page.locator('#highlight-02').click();
  await expect(page.locator('.detail-copy')).toHaveCSS('opacity','1');
  await page.setViewportSize({width:844,height:390});
  await waitForMotion(page);
  await expect(page.locator('.badge-image')).toBeInViewport({ratio:.99});
  await page.screenshot({path:testInfo.outputPath('landscape.png')});
  const pin=await page.locator('#highlight-02').boundingBox();
  await track(page,'#highlight-02',true);
  await button(page,'关闭').click();
  await expect(page.locator('.modal-mask')).toHaveCount(0);
  await page.waitForFunction(()=>window.samples.at(-1)[2]==='source');
  const frames=await page.evaluate(()=>window.samples);
  const final=frames.filter(s=>s[2]==='return').at(-1);
  expect(Math.abs(final[3]-pin.x-pin.width/2)).toBeLessThan(2);
  expect(Math.abs(final[4]-pin.y-pin.height/2)).toBeLessThan(2);
});

