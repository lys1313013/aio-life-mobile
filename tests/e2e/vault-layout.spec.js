const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures.js');
const { pullDown } = require('./gestures.js');
const { stableBox } = require('./support/geometry.js');

const fixtureRows = [
  { id:'9223372036854775807',title:'DeepSeek',category:'学习',favorite:true },
  { id:'9223372036854775806',title:'GitHub api token',website:'https://code.example.test',category:'学习',favorite:false },
  { id:'9223372036854775805',title:'Google',category:'其他',favorite:false },
  { id:'9223372036854775804',title:'bandizip',category:'生活',favorite:false },
  { id:'9223372036854775803',title:'阿里云 ACR 固定密码 / 一个需要完整换行展示的很长的模拟标题',category:'工作',favorite:false },
  { id:'9223372036854775802',title:'OpenRouter',category:'其他',favorite:false },
];

async function setup(page, theme) {
  await page.addInitScript(theme => localStorage.setItem('aio-life-mobile.theme.v1', theme), theme);
  const state = { rows:fixtureRows, error:false, hold:null, release:null };
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data=dashboardFixture(path);
    if(path==='/api/auth/login')data={accessToken:'vault-layout-fixture'};
    if(path==='/api/user/info')data={id:'9007199254740993',nickname:'密码卡片模拟用户'};
    if(path==='/api/password/categories')data=['其他','学习','生活','工作'];
    if(path==='/api/password/list') {
      if(state.hold)await state.hold;
      if(state.error)return route.fulfill({json:{code:1,message:'模拟读取失败'}});
      data=state.rows;
    }
    await route.fulfill({json:{code:0,message:null,data:data??[]}});
  });
  await page.goto('/');
  await page.locator('[aria-label="账号"] input').fill('fixture');
  await page.locator('[aria-label="密码"] input').fill('fixture-password');
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page.locator('.dashboard-scroll')).toBeVisible();
  return state;
}

for(const width of [390,820,1280])for(const theme of ['light','dark']){
  test(`标题优先密码卡片 ${width} ${theme}`,async({page},testInfo)=>{
    await page.setViewportSize({width,height:960});
    const state=await setup(page,theme);
    state.hold=new Promise(resolve=>{state.release=resolve;});
    await page.goto('/#/pages/vault/index');
    const skeleton=page.getByRole('status',{name:'正在加载密码记录',exact:true});
    await expect(skeleton).toBeVisible();
    const categoriesLoading = page.getByRole('status', { name: '正在加载密码分类', exact: true });
    let firstPlaceholder, categoryPlaceholder;
    try {
      await expect(categoriesLoading).toBeVisible();
      await expect(categoriesLoading.locator('.vault-tab-line')).toHaveCount(5);
      await expect(categoriesLoading.getByRole('button')).toHaveCount(0);
      categoryPlaceholder = await stableBox(categoriesLoading);
      firstPlaceholder = await stableBox(skeleton.locator('.vault-card').first());
      await page.screenshot({ path: testInfo.outputPath('vault-loading.png') });
    } finally { state.release(); state.hold = null; }
    const cards=page.locator('.vault-card[role="button"]');
    await expect(cards).toHaveCount(6);
    const shortcuts = page.getByRole('group', { name: '密码分类快捷筛选', exact: true });
    const allShortcut = shortcuts.getByRole('button', { name: '全部', exact: true });
    const studyShortcut = shortcuts.getByRole('button', { name: '学习', exact: true });
    await expect(shortcuts.getByRole('button')).toHaveCount(5);
    await expect(allShortcut).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.vault-card-dark')).toHaveCount(theme==='dark'?6:0);
    await expect(categoriesLoading).toHaveCount(0);
    const firstCard = await stableBox(cards.first());
    expect(Math.abs(firstCard.height - firstPlaceholder.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(firstCard.y - firstPlaceholder.y)).toBeLessThanOrEqual(1);
    expect(Math.abs((await stableBox(shortcuts)).height - categoryPlaceholder.height)).toBeLessThanOrEqual(1);
    await expect(cards.first().getByRole('img',{name:'已收藏',exact:true})).toBeVisible();
    await expect(cards.nth(1).getByRole('img',{name:'已收藏',exact:true})).toHaveCount(0);
    const geometry=await cards.first().evaluate(card=>{
      const rect=card.getBoundingClientRect(),tag=card.querySelector('.vault-category-tag').getBoundingClientRect(),star=card.querySelector('.vault-favorite').getBoundingClientRect(),copy=card.querySelector('.vault-copy').getBoundingClientRect();
      return {starRight:star.x>rect.x+rect.width/2,tagLeft:tag.x<rect.x+rect.width/2,copyRight:copy.x>rect.x+rect.width/2,fontSize:parseFloat(getComputedStyle(card.querySelector('.vault-title')).fontSize)};
    });
    expect(geometry).toEqual({starRight:true,tagLeft:true,copyRight:true,fontSize:18});
    const starSource=await cards.first().locator('.vault-favorite image, .vault-favorite img').first().getAttribute('src');
    const starSvg=starSource.includes(';base64,')?Buffer.from(starSource.split(',')[1],'base64').toString('utf8'):decodeURIComponent(starSource);
    expect(starSvg).toContain(theme==='dark'?'#f6c94c':'#bd8700');
    for(const card of await cards.all()){
      const box=await card.boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);
      const overflow=await card.evaluate(el=>[...el.querySelectorAll('*')].some(child=>child.getBoundingClientRect().right>el.getBoundingClientRect().right+1));
      expect(overflow).toBe(false);
    }
    await page.screenshot({path:testInfo.outputPath(`vault-${width}-${theme}.png`),fullPage:true});
    state.hold=new Promise(resolve=>{state.release=resolve;});
    const before=await cards.nth(1).evaluate(el=>({top:el.offsetTop,height:el.offsetHeight}));
    await pullDown(page,'.mobile-page-scroll');
    await expect(page.getByRole('status',{name:'正在更新内容',exact:true})).toBeVisible();
    expect(await cards.nth(1).evaluate(el=>({top:el.offsetTop,height:el.offsetHeight}))).toEqual(before);
    await expect(page.getByRole('status',{name:'正在加载密码记录',exact:true})).toHaveCount(0);
    await expect(categoriesLoading).toHaveCount(0);
    await expect(shortcuts).toBeVisible();
    state.release();state.hold=null;
    await expect(page.getByRole('status',{name:'正在更新内容',exact:true})).toHaveCount(0);
    const header = page.locator('.page-navigation');
    const openSearch = header.getByRole('button', { name: '展开搜索', exact: true });
    const search = header.getByRole('searchbox', { name: '搜索标题或网站', exact: true });
    const filter = header.getByRole('button', { name: '筛选密码', exact: true });
    await expect(search).toBeHidden();
    await expect(filter).toBeVisible();
    await expect(header.getByRole('button', { name: '解锁', exact: true })).toBeVisible();
    await studyShortcut.click();
    await expect(cards).toHaveCount(2);
    await expect(studyShortcut).toHaveAttribute('aria-pressed', 'true');
    await expect(filter).toHaveAccessibleDescription('分类：学习');
    await allShortcut.click();
    await expect(cards).toHaveCount(6);
    await openSearch.click();
    await search.fill('GitHub');
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('GitHub api token');
    await search.fill('没有匹配');
    await expect(page.getByText('没有匹配的密码', { exact: true })).toBeVisible();
    await search.fill('CODE.EXAMPLE');
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('GitHub api token');

    await page.screenshot({ path: testInfo.outputPath('search.png') });
    await studyShortcut.click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('GitHub api token');
    await allShortcut.click();
    await expect(cards).toHaveCount(1);
    await filter.click();
    await expect(search).toBeHidden();
    const sheet = page.getByRole('dialog', { name: '快捷筛选', exact: true });
    await stableBox(sheet);
    await page.screenshot({ path: testInfo.outputPath('filter.png') });
    await sheet.locator('uni-picker[aria-label="分类"]').click();
    const dropdown = page.locator('.uni-picker-select:visible');
    const wheel = page.locator('.uni-picker-content:visible .uni-picker-view-group');
    await expect(dropdown.or(wheel)).toBeVisible();
    if (await dropdown.isVisible()) {
      await dropdown.getByText('其他', { exact: true }).click();
    } else {
      const indicator = wheel.locator('.uni-picker-view-indicator');
      const { height } = await stableBox(indicator);
      await wheel.hover();
      await page.mouse.wheel(0, height);
      const option = wheel.getByText('其他', { exact: true });
      await expect.poll(async () => Math.abs((await option.boundingBox()).y - (await indicator.boundingBox()).y)).toBeLessThan(1);
      await page.locator('.uni-picker-action-confirm:visible').click();
    }
    await expect(cards).toHaveCount(1);
    await sheet.getByRole('button', { name: '确定', exact: true }).click();
    await expect(filter).toHaveAccessibleDescription('分类：其他');
    await expect(shortcuts.getByRole('button', { name: '其他', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('没有匹配的密码', { exact: true })).toBeVisible();

    await openSearch.click();
    await expect(search).toHaveValue('CODE.EXAMPLE');
    await header.getByRole('button', { name: '清空搜索', exact: true }).click();
    await expect(cards).toHaveCount(2);
    await filter.click();
    const reset = sheet.getByRole('button', { name: '重置', exact: true });
    await reset.click();
    await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(cards).toHaveCount(2);
    await filter.click();
    await expect(sheet.locator('uni-picker[aria-label="分类"]')).toContainText('其他');
    await reset.click();
    await sheet.getByRole('button', { name: '确定', exact: true }).click();
    await expect(cards).toHaveCount(6);
    await expect(allShortcut).toHaveAttribute('aria-pressed', 'true');
  });
}

test('密码卡片失败重试、空态和单条刷新保留布局',async({page})=>{
  const state=await setup(page,'light');state.error=true;
  await page.goto('/#/pages/vault/index');await expect(page.getByRole('alert')).toContainText('模拟读取失败');
  const pendingTabs = page.getByRole('status', { name: '正在加载密码分类', exact: true });
  await expect(pendingTabs).toHaveCount(0);
  state.error=false;state.rows=[];
  state.hold = new Promise(resolve => { state.release = resolve; });
  try {
    await page.getByRole('button',{name:'重试',exact:true}).click();
    await expect(pendingTabs).toBeVisible();
  } finally { state.release(); state.hold = null; }
  await expect(page.getByText('暂无密码记录',{exact:true})).toBeVisible();
  await expect(pendingTabs).toHaveCount(0);
  await expect(page.getByRole('group', { name: '密码分类快捷筛选' })).toHaveCount(0);
  const empty=page.getByText('暂无密码记录',{exact:true}),before=await empty.evaluate(el=>({top:el.offsetTop,height:el.offsetHeight}));
  state.hold=new Promise(resolve=>{state.release=resolve;});await pullDown(page,'.mobile-page-scroll');await expect(empty).toBeVisible();expect(await empty.evaluate(el=>({top:el.offsetTop,height:el.offsetHeight}))).toEqual(before);state.release();state.hold=null;
  await expect(page.getByRole('status',{name:'正在更新内容',exact:true})).toHaveCount(0);
  state.rows=[fixtureRows[0]];await pullDown(page,'.mobile-page-scroll');await expect(page.locator('.vault-card[role="button"]')).toHaveCount(1);
  state.error=true;await pullDown(page,'.mobile-page-scroll');await expect(page.getByRole('alert')).toHaveAccessibleName('更新失败：模拟读取失败');await expect(page.locator('.vault-card[role="button"]')).toHaveCount(1);
  state.error=false;await page.getByRole('button',{name:'重试',exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);
});
