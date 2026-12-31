const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures');
const spacing = require('../../src/styles/spacing.json');
const { version, dark } = require('../../src/pages/home/services/home-scenes.generated.json');
const scenePrefix = '/assets/home-scenes/' + version + '/';
const darkPrefix = '/assets/home-scenes/' + dark.version + '/';

async function home(page, apiMock, nickname, time) {
  await page.clock.install({ time: new Date(time) });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'scene-fixture'));
  const ok = data => ({ json: { code: 0, message: null, data } });
  const tasks = [
    ['READ', '今日阅读', '11分', '连续阅读', '66 天', 'svg:weread'],
    ['EXERCISE', '今日运动', '0', '连续运动', '0 天', 'mdi:run'],
    ['DUOLINGO', '多邻国', '未打卡', '连续打卡', '36 天', 'svg:duolingo'],
    ['GITHUB', 'GitHub', '66', '连续提交', '220 天', 'svg:github'],
    ['LEETCODE', '每日一题', '未完成', '今日提交', '0', 'platform:leetcode'],
  ].map(([type,title,value,totalTitle,totalValue,icon],i) => ({
    type,title,value,totalTitle,totalValue,icon,valueColor: i===0||i===3?'#00b46a':'#ef4141',
  }));
  const cards = tasks.map(({type,title,icon},sortOrder)=>({
    cardKey:'overview.'+type.toLowerCase(),title,icon,group:'overview',isEnabled:1,sortOrder,
  }));
  cards.push({cardKey:'section.time',title:'时迹',icon:'mdi:clock',group:'section',isEnabled:1,sortOrder:6});
  apiMock({
    'GET /api/user/info': ok({ id: 'scene-user', nickname, username: 'private-login' }),
    'GET /api/menu/visuals': ok({ menus: [], cards:Object.fromEntries(cards.map(row=>[row.cardKey,{icon:row.icon}])), bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/home/cards': ok(cards),
    'GET /api/dashboard/tasks': ok(tasks),
    ...Object.fromEntries(tasks.map(t=>['GET /api/dashboard/card/'+t.type,ok(t)])),
    'GET /api/userbinds/list': ok([]),
    'GET /api/timeTrackerCategory/all': ok(dashboardFixture('/api/timeTrackerCategory/all')),
    'GET /api/timeRecord/query': ok(dashboardFixture('/api/timeRecord/query')),
  });
  await page.goto('/#/pages/home/index');
  await expect(page.locator('.overview-card').first()).toContainText('66 天');
}

async function expectPicture(page,key,prefix=scenePrefix) {
  const image = page.locator('.scene-picture img');
  await expect(image).toHaveAttribute('src',new RegExp(prefix + key + '\\.webp$'));
  await expect.poll(()=>image.evaluate(node=>[node.naturalWidth,node.naturalHeight])).toEqual([1040,440]);
}

async function expectCorners(page) {
  const header=page.locator('.scene-header');
  await expect(header).toHaveCSS('height','124px');
  const scene=await header.boundingBox();
  const title=await page.locator('.scene-title').boundingBox();
  const date=await page.locator('.scene-date').boundingBox();
  expect(date.y-scene.y).toBe(14);
  expect(scene.y+scene.height-title.y-title.height).toBe(spacing.card + spacing.detail);
  for(const line of [date,title]) {
    expect(line.x+line.width).toBeCloseTo(scene.x+scene.width*.95,0);
  }
  await expect(page.locator('.scene-title')).toHaveCSS('text-align','right');
  await expect(page.locator('.scene-date')).toHaveCSS('text-align','right');
  return {scene,title};
}

test('首页插画跟随北京时间跨时段和跨年，昵称和日期随画面更新', async ({page,apiMock},info)=>{
  await page.setViewportSize({width:390,height:844});
  await home(page,apiMock,'Alex','2026-07-16T10:59:30Z');
  await expectPicture(page,'summer/sunset');
  await expect(page.locator('.scene-title')).toHaveText('傍晚好，Alex');
  await page.clock.fastForward(60000);
  await expectPicture(page,'summer/evening');
  await expect(page.locator('.scene-title')).toHaveText('晚上好，Alex');
  await expect(page.locator('.scene-date')).toHaveText('7月16日 星期四');
  await page.screenshot({ path:info.outputPath('evening.png') });
  const firstTop = (await page.locator('.overview-grid').boundingBox()).y;
  await page.clock.setSystemTime(new Date('2026-12-31T15:59:30Z'));
  await page.clock.fastForward(60000);
  await expectPicture(page,'new-year/midnight');
  await expect(page.locator('.scene-title')).toHaveText('新年好');
  await expect(page.locator('.scene-date')).toHaveText('1月1日 星期五');
  expect((await page.locator('.overview-grid').boundingBox()).y).toBe(firstTop);
});

test('年末切换主题只换当前时段的图和配色，加载时不残留亮图', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 440, height: 820 });
  await page.emulateMedia({ colorScheme: 'light' });
  await home(page, apiMock, 'Alex', '2026-12-31T02:30:00Z');
  await expectPicture(page, 'year-end/morning');
  const header = page.locator('.scene-header');
  const layout = await expectCorners(page);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const path = darkPrefix + 'year-end/morning.webp';
  await page.route('**' + path, async route => {
    await pending;
    await route.fallback();
  });
  try {
    const request = page.waitForRequest('**' + path);
    await page.emulateMedia({ colorScheme: 'dark' });
    await request;
    await expect(header).toHaveCSS('background-color', 'rgb(17, 30, 53)');
    await expect(page.locator('.scene-title')).toHaveText('新年将至');
    await expect(page.locator('.scene-title')).toHaveCSS('color', 'rgb(246, 239, 220)');
    await expect(page.locator('.scene-date')).toHaveCSS('color', 'rgb(206, 220, 244)');
    // H5 的 image 会先清空绘图层，解码完成后再挂载 img。
    await expect(page.locator('.scene-picture div')).toHaveCSS('background-image', 'none');
    await expect(page.locator('.scene-picture img')).toHaveCount(0);
  } finally {
    release();
  }
  await expectPicture(page, 'year-end/morning', darkPrefix);
  expect(await expectCorners(page)).toEqual(layout);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectPicture(page, 'year-end/morning');
  await expect(header).toHaveCSS('background-color', 'rgb(229, 242, 255)');
  await expect(page.locator('.scene-title')).toHaveCSS('color', 'rgb(40, 61, 98)');
});

test('手动深色优先于系统浅色，缺图时保留深底且不请求浅色图', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: 'dark' })));
  const images = [];
  await page.route('**/assets/home-scenes/**', async route => {
    images.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 404, body: '' });
  });
  await home(page, apiMock, 'Alex', '2026-07-16T02:30:00Z');
  await expect.poll(() => images.length).toBe(1);
  await expect(page.locator('.scene-picture')).toHaveCount(0);
  await expect(page.locator('.scene-header')).toHaveCSS('background-color', 'rgb(16, 39, 50)');
  await expect(page.locator('.scene-title')).toHaveText('上午好，Alex');
  await expectCorners(page);
  await page.clock.fastForward(60000);
  expect(images).toEqual([darkPrefix + 'summer/morning.webp']);
});

test('首页窄屏长昵称省略，宽屏插画保持比例，概览仍能点击', async ({page,apiMock},info)=>{
  await page.setViewportSize({width:320,height:700});
  await home(page,apiMock,'模拟一个很长很长的昵称用于排版测试','2026-12-29T13:00:00Z');
  await expectPicture(page,'winter/evening');
  for(const width of [320,359,360,390,440,768,1200]){
    await page.setViewportSize({width,height:820});
    const header = page.locator('.scene-header');
    const contentWidth = Math.min(width, spacing.contentMax) - 2 * spacing.page;
    await expect(header).toHaveCSS('width', contentWidth + 'px');
    await expect(header).toHaveCSS('border-radius', '14px');
    await expect(header).toHaveCSS('overflow', 'hidden');
    await expect(page.locator('.scene-picture')).toHaveCSS('width', Math.min(contentWidth, 416) + 'px');
    const {scene,title}=await expectCorners(page);
    const firstCard=await page.locator('.overview-card').first().boundingBox();
    expect(scene.x).toBe(firstCard.x);
    expect(scene.y).toBe(2 * spacing.detail);
    expect(firstCard.y - scene.y - scene.height).toBe(2 * spacing.detail);
    const picture=await page.locator('.scene-picture').boundingBox();
    expect(Math.abs(picture.width*440/1040-picture.height)).toBeLessThan(1);
    expect(picture.y+picture.height).toBeCloseTo(scene.y+scene.height,0);
    expect(picture.x).toBeCloseTo(scene.x-(width<360?scene.width*.04:0),0);
    expect(title.x).toBeGreaterThanOrEqual(picture.x+picture.width/2-.5);
    await expect(page.locator('.scene-title')).toHaveCSS('text-overflow','ellipsis');
    if(width===320)expect(await page.locator('.scene-title').evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
    await page.screenshot({path:info.outputPath('scene-'+width+'.png')});
  }
  await page.getByRole('button',{name:'刷新今日阅读',exact:true}).click();
  await expect(page.locator('.overview-card').first()).toContainText('11分');
});

test('无昵称时不显示登录名，节日插画优先于冬季', async ({page,apiMock},info)=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:'dark'});
  await home(page,apiMock,'','2027-02-06T12:00:00Z');
  await expectPicture(page,'spring-festival/evening',darkPrefix);
  await expect(page.locator('.scene-title')).toHaveText('新春快乐');
  await expectCorners(page);
  await page.screenshot({path:info.outputPath('spring-festival.png')});
  await page.clock.setSystemTime(new Date('2027-02-13T12:00:00Z'));
  await page.clock.fastForward(60000);
  await expectPicture(page,'winter/evening',darkPrefix);
  await expect(page.locator('.scene-title')).toHaveText('晚上好');
});

test('插画请求只取当前图，失败保留问候和底色，不影响概览', async ({page,apiMock},info)=>{
  await page.setViewportSize({width:390,height:844});
  const images=[];
  await page.route('**/assets/home-scenes/**', async route=>{
    const request = route.request();
    images.push({path:new URL(request.url()).pathname,auth:request.headers().authorization});
    await route.fulfill({status:404,body:''});
  });
  await home(page,apiMock,'Alex','2026-07-16T12:00:00Z');
  await expect.poll(()=>images.length).toBe(1);
  await expect(page.locator('.scene-picture')).toHaveCount(0);
  await expectCorners(page);
  await expect(page.locator('.scene-title')).toHaveText('晚上好，Alex');
  await expect(page.locator('.scene-header')).toHaveCSS('background-color','rgb(41, 41, 72)');
  await expect(page.locator('.scene-date')).toHaveText('7月16日 星期四');
  await page.screenshot({path:info.outputPath('no-picture.png')});
  await page.clock.fastForward(60000);
  expect(images).toEqual([{path:scenePrefix+'summer/evening.webp',auth:undefined}]);
});
