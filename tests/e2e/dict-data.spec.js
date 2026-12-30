const { scrollPageToBottom } = require('./gestures');
const { test, expect } = require('./support/test');
const fs = require('node:fs');
const tab = (page, name) => page.getByRole('group', { name: '字典分类' }).getByRole('button', { name, exact: true });
const { waitForMotion } = require('./support/motion');
const out = 'artifacts/dict-data-a';
fs.mkdirSync(out, { recursive: true });
const row = (i, type = 'bank') => ({id: String(9223372036854775000n + BigInt(i)), dictTypeId:type === 'bank'?'91':'92', dictLabel: type === 'bank' ? '模拟银行 ' + i : '模拟设备状态 ' + i, dictValue:'CODE_' + i, dictType:type, dictName:type === 'bank'?'银行':'设备状态', sortOrder:i, isEnabled:i % 2 ? 1:0, remark:i === 1?'用于验证备注换行和信息密度的模拟说明。':'', updateTime:'2026-10-05 10:20:30'});
async function setup(page) {
  const state = { requests:[], failMore:false, pending:null, emptyMore:false, writes:[], changes:[], failWrite:false, deleted:[] };
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1',JSON.stringify({type:'string',data:'dict-data-fixture'})));
  await page.route('**/api/user/info',r=>r.fulfill({json:{code:0,data:{id:'9001',roles:['admin']}}}));
  await page.route('**/api/auth/secondary-lock/menus',r=>r.fulfill({json:{code:0,data:[]}}));
  await page.route('**/api/menu/visuals?client=mobile', route => route.fulfill({ json: { code: 0, data: { menus: [], cards: {}, bindingRequiredPaths: [] } } }));
  await page.route('**/api/sysDictType/query?*',r=>r.fulfill({json:{code:0,data:{items:[{id:'92',dictName:'设备状态',dictType:'device_status'},{id:'91',dictName:'银行',dictType:'bank'}],total: 2}}}));
  await page.route('**/api/sysDictData/query?*',async r=>{
    const q=Object.fromEntries(new URL(r.request().url()).searchParams); state.requests.push(q);
    if (state.pending) await state.pending;
    if(q.page==='2' && state.failMore) return r.fulfill({json:{code:1,message:'模拟分页失败'}});
    const type=q.dictType;
    const items=q.dictLabel ? (q.dictLabel==='不存在'?[]:[row(1,type)]) : q.page==='1'?Array.from({length:20},(_,i)=>row(i+1,type)):state.emptyMore?[]:[row(20,type),row(21,type),row(22,type)];
    const total = q.dictLabel ? items.length : 22 - state.deleted.length;
    const typeCounts = q.page === '1' ? (total ? ['device_status', 'bank'].map(dictType => ({ dictType, count: total })) : []) : null;
    await r.fulfill({json:{code:0,data:{items:items.filter(item=>!state.deleted.includes(item.id)),total,typeCounts}}});
  });
  await page.route('**/api/sysDictData',r=>{state.writes.push(r.request().postDataJSON());return r.fulfill({json:{code:0,data:true}})});
  await page.route(/\/api\/sysDictData\/\d+$/, r=>{
    const request=r.request(), id=new URL(request.url()).pathname.split('/').at(-1);
    state.changes.push({method:request.method(),id,body:request.postDataJSON()});
    if(state.failWrite)return r.fulfill({json:{code:1,message:'模拟删除失败'}});
    if(request.method()==='DELETE')state.deleted.push(id);
    return r.fulfill({json:{code:0,data:true}});
  });
  await page.goto('/#/pages/admin/index?kind=dict-data');
  await expect(page.locator('.dict-row')).toHaveCount(20);
  return state;
}
function deferQuery(state) {
  let release;
  state.pending = new Promise(resolve => { release = resolve; });
  return () => { state.pending = null; release(); };
}
test('类型即时筛选、搜索、旧请求隔离、重置、新增默认类型',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const state=await setup(page);
  await expect(tab(page, '全部')).toHaveCount(0);
  await expect(tab(page, '设备状态')).toHaveAttribute('aria-pressed', 'true');
  expect(state.requests).toEqual([{page:'1',pageSize:'20',dictType:'device_status'}]);
  await expect(tab(page, '设备状态')).toContainText('22');
  await expect(tab(page, '银行')).toContainText('22');
  const release = deferQuery(state);
  try {
    await tab(page, '银行').click();
    await expect.poll(()=>state.requests.at(-1).dictType).toBe('bank');
    state.pending = null;
    await tab(page, '设备状态').click();
    await expect(page.locator('.dict-title').first()).toHaveText('模拟设备状态 1');
    const stale = page.waitForResponse(response => new URL(response.url()).searchParams.get('dictType') === 'bank');
    release();
    await (await stale).finished();
    await waitForMotion(page);
    await expect(page.locator('.dict-title').first()).toHaveText('模拟设备状态 1');
  } finally {
    release();
  }
  await tab(page, '银行').click();
  await expect(page.locator('.dict-title').first()).toHaveText('模拟银行 1');
  await page.getByRole('button', { name: '展开搜索' }).click();
  const search = page.getByRole('searchbox', { name: '搜索展示值' });
  await search.fill('不存在');
  await expect(page.getByText('没有匹配的字典数据',{exact:true})).toBeVisible();
  expect(state.requests.at(-1)).toMatchObject({dictType:'bank',dictLabel:'不存在',page:'1'});
  await expect(tab(page, '银行')).toContainText('0');
  await page.getByRole('button', { name: '清空搜索' }).click();
  await expect(page.locator('.dict-row')).toHaveCount(20);
  expect(state.requests.at(-1)).toMatchObject({dictType:'bank',page:'1'});
  await search.fill('模拟');
  await expect(page.locator('.dict-row')).toHaveCount(1);
  await expect(tab(page, '银行')).toContainText('1');
  await waitForMotion(page);
  await page.screenshot({path:out + '/390-light-search.png'});
  await page.getByRole('button',{name:'排序设置',exact:true}).click();
  await page.getByRole('button',{name:'重置筛选',exact:true}).click();
  await expect(page.locator('.dict-row')).toHaveCount(20);
  expect(state.requests.at(-1)).toEqual({page:'1',pageSize:'20',dictType:'bank'});
  await expect(tab(page, '银行')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.dict-title').first()).toHaveText('模拟银行 1');
  await expect(page.locator('.dict-group')).toHaveCount(0);
  await expect(page.locator('.uni-picker-action-confirm:visible')).toHaveCount(0);
  await waitForMotion(page);
  await page.screenshot({path:`${out}/390-light-bank.png`});
  await page.getByRole('button',{name:'新增',exact:true}).click();
  const modal=page.getByRole('dialog');
  await expect(modal.getByRole('button',{name:'字典类型',exact:true})).toContainText('银行');
  await modal.getByRole('textbox',{name:'实际值',exact:true}).fill('TEST');
  await modal.getByRole('textbox',{name:'展示值',exact:true}).fill('模拟新增');
  await modal.getByRole('button',{name:'保存',exact:true}).click();
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].dictTypeId).toBe('91');
});
test('实际触底、请求去重、失败重试、跨页去重和末页停止',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const state=await setup(page); state.failMore=true;
  await scrollPageToBottom(page);
  await expect(page.getByText('模拟分页失败',{exact:true})).toBeVisible();
  await expect(page.locator('.dict-row')).toHaveCount(20);
  expect(state.requests.filter(q=>q.page==='2')).toHaveLength(1);
  state.failMore=false;
  const release = deferQuery(state);
  try {
    await page.getByRole('button',{name:'重试加载',exact:true}).click();
    await expect(page.getByRole('status',{name:'正在加载更多'})).toBeVisible();
    await scrollPageToBottom(page);
  } finally {
    release();
  }
  await expect(page.locator('.dict-row')).toHaveCount(22);
  expect(state.requests.filter(q=>q.page==='2')).toHaveLength(2);
  await scrollPageToBottom(page);
  expect(state.requests.some(q=>q.page==='3')).toBe(false);
});
test('空分页后停止请求',async({page})=>{
  const state=await setup(page);state.emptyMore=true;
  await scrollPageToBottom(page);
  await expect.poll(()=>state.requests.length).toBe(2);
  await expect(page.getByText('已全部加载', { exact: true })).toBeVisible();
  await scrollPageToBottom(page);
  expect(state.requests.length).toBe(2);
  await expect(page.locator('.dict-row')).toHaveCount(20);
});
for(const width of [390,820,1440]) for(const dark of [false,true]) test(`布局 ${width} ${dark?'dark':'light'}`,async({page})=>{
  await page.setViewportSize({width,height:960});
  await page.addInitScript(dark=>localStorage.setItem('aio-life-mobile.theme.v1',JSON.stringify({type:'string',data:dark?'dark':'light'})),dark);
  await setup(page);
  await expect(page.locator('.dict-title').first()).toBeVisible();
  const height = await page.locator('.dict-row').first().evaluate(el=>el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(44);
  expect(height).toBeLessThanOrEqual(46);
  await expect(page.locator('.dict-row').first().getByRole('button',{name:'编辑',exact:true})).toHaveCount(0);
  await expect(page.locator('.dict-row').first().getByRole('button',{name:'删除',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await waitForMotion(page);
  await page.screenshot({path:`${out}/${width}-${dark?'dark':'light'}.png`});
  await page.locator('.dict-row').first().getByRole('button',{name:/更多操作$/}).click();
  await expect(page.getByRole('dialog',{name:'字典操作'})).toBeVisible();
  await page.screenshot({path:`${out}/${width}-${dark?'dark':'light'}-actions.png`});
  await page.getByRole('dialog').getByRole('button',{name:'编辑',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({path:`${out}/${width}-${dark?'dark':'light'}-edit.png`});
});

test('单行详情保留完整信息，更多菜单编辑及删除失败恢复',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const state=await setup(page);
  const first=page.locator('.dict-row').first();
  await first.locator('.dict-row-content').click();
  const detail=page.getByRole('dialog',{name:'字典详情'});
  await expect(detail).toContainText('CODE_1');
  await expect(detail).toContainText('用于验证备注换行和信息密度的模拟说明。');
  await expect(detail).toContainText('2026-10-05 10:20:30');
  await page.screenshot({path:`${out}/390-light-details.png`});
  await detail.getByRole('button',{name:'关闭',exact:true}).click();
  await first.getByRole('button',{name:/更多操作$/}).click();
  await page.getByRole('dialog').getByRole('button',{name:'编辑',exact:true}).click();
  const editor=page.getByRole('dialog');
  await editor.getByRole('textbox',{name:'展示值',exact:true}).fill('模拟修改');
  await editor.getByRole('button',{name:'保存',exact:true}).click();
  await expect.poll(()=>state.changes.length).toBe(1);
  expect(state.changes[0]).toEqual({method:'PUT',id:row(1).id,body:{dictLabel:'模拟修改'}});
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'展开搜索',exact:true})).toBeEnabled();
  await first.getByRole('button',{name:/更多操作$/}).click();
  await page.getByRole('dialog').getByRole('button',{name:'删除',exact:true}).click();
  const confirm=page.getByRole('dialog').last();
  await expect(confirm).toContainText('确定删除');
  state.failWrite=true;
  await confirm.getByRole('button',{name:'确定',exact:true}).click();
  await expect(confirm).toContainText('模拟删除失败');
  await expect(page.locator('.dict-row')).toHaveCount(20);
  state.failWrite=false;
  await confirm.getByRole('button',{name:'确定',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.dict-title').first()).toHaveText('模拟设备状态 2');
  expect(state.changes.filter(item=>item.method==='DELETE').map(item=>item.id)).toEqual([row(1).id,row(1).id]);
});

for (const dark of [false,true]) test(`分页等待时名称保持可读 ${dark?'dark':'light'}`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(dark=>localStorage.setItem('aio-life-mobile.theme.v1',JSON.stringify({type:'string',data:dark?'dark':'light'})),dark);
  const state=await setup(page);
  let release;
  const pending=new Promise(resolve=>{release=resolve});
  await page.route('**/api/sysDictData/query?*',async route=>{
    const q=new URL(route.request().url()).searchParams;
    if(q.get('page')==='2')await pending;
    await route.fallback();
  });
  const before=await page.locator('.dict-title').last().evaluate(el=>({text:el.textContent,color:getComputedStyle(el).color,background:getComputedStyle(el.closest('.dict-row-content')).backgroundColor}));
  try {
    await scrollPageToBottom(page);
    await expect(page.getByRole('status', { name: '正在加载更多', exact: true })).toBeVisible();
    await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('button', { name: '展开搜索', exact: true })).toBeEnabled();
    await expect(page.locator('.dict-row-content').last()).toBeEnabled();
    const during=await page.locator('.dict-title').last().evaluate(el=>({text:el.textContent,color:getComputedStyle(el).color,background:getComputedStyle(el.closest('.dict-row-content')).backgroundColor}));
    fs.writeFileSync(`${out}/pagination-${dark?'dark':'light'}.json`,JSON.stringify({before,during},null,2));
    await page.screenshot({path:`${out}/pagination-${dark?'dark':'light'}.png`});
    expect(during).toEqual(before);
  } finally { release(); }
  await expect(page.locator('.dict-row')).toHaveCount(22);
  expect(state.requests.filter(q=>q.page==='2')).toHaveLength(1);
});

test('窄屏按选中类型显示数据，实际值和不同状态对齐，菜单可打开完整详情', async ({ page, apiMock }) => {
  const types = [
    { id: '11', dictName: '设备状态', dictType: 'device_status' },
    { id: '12', dictName: '支出类型', dictType: 'exp_type' },
  ];
  const items = [
    { ...types[0], id: '21', dictLabel: '使用中', dictValue: '1', isEnabled: 0 },
    { ...types[0], id: '22', dictLabel: '已维修', dictValue: '12', isEnabled: 1 },
    { ...types[1], id: '23', dictLabel: '日常交通与跨城公共交通费', dictValue: 'cross_city_transportation', isEnabled: 1 },
    { ...types[0], id: '24', dictLabel: '已停用', dictValue: '99', isEnabled: 0 },
  ];
  const ok = data => ({ json: { code: 0, message: null, data } });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'dict-group-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', roles: ['admin'] }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/sysDictType/query': ok({ items: types, total: types.length }),
    'GET /api/sysDictData/query': request => {
      const type = new URL(request.url()).searchParams.get('dictType');
      const matches = items.filter(item => item.dictType === type);
      return ok({ items: matches, total: matches.length, typeCounts: [
        { dictType: 'device_status', count: 3 }, { dictType: 'exp_type', count: 1 },
      ] });
    },
  });
  await page.goto('/#/pages/admin/index?kind=dict-data');
  await expect(page.locator('.dict-title')).toHaveText(['使用中', '已维修', '已停用']);
  await expect(page.locator('.dict-status')).toHaveText(['停用', '正常', '停用']);
  await waitForMotion(page);
  for (const selector of ['.dict-value', '.dict-status']) {
    const edges = await page.locator(selector).evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().right));
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
  }
  await tab(page, '支出类型').click();
  await expect(page.locator('.dict-title')).toHaveText([items[2].dictLabel]);
  await page.getByRole('button', { name: items[2].dictLabel + '更多操作', exact: true }).click();
  await page.getByRole('dialog', { name: '字典操作' }).getByRole('button', { name: '查看详情' }).click();
  const detail = page.getByRole('dialog', { name: '字典详情' });
  await expect(detail).toContainText(items[2].dictLabel);
  await expect(detail).toContainText(items[2].dictValue);
});

test('长分类栏按展示值统计所有类型，切换分类保留搜索和排序', async ({ page, apiMock }) => {
  const types = ['设备状态', '支出类型', '支付方式', '银行', '收入类型', '书籍类型', '设备类型', '运动类型', '学历', '职业', '工作类型'].map(
    (dictName, index) => ({ id: String(index + 1), dictName, dictType: 'type_' + index }),
  );
  const groups = [
    ['使用中', '已损坏', '已送人', '吃灰中'],
    ['餐饮美食', '交通出行', '居家物业', '通讯缴费', '购物', '工作', '教育培训', '生活服务'],
    ['银行卡', '现金'],
    ['模拟银行'],
  ];
  const rows = groups.flatMap((labels, index) => labels.map((dictLabel, i) => ({
    ...types[index], id: String(100 * (index + 1) + i), dictTypeId: types[index].id,
    dictValue: String(i + 1), dictLabel, isEnabled: index === 0 ? 0 : 1,
  })));
  const ok = data => ({ json: { code: 0, message: null, data } });
  await page.setViewportSize({ width: 440, height: 956 });
  await page.addInitScript(() => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'dict-tabs-fixture');
    localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({type: 'string', data: 'dark'}));
  });
  let query;
  apiMock({
    'GET /api/user/info': ok({ id: '1', roles: ['admin'] }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/sysDictType/query': ok({ items: types, total: types.length }),
    'GET /api/sysDictData/query': request => {
      query = Object.fromEntries(new URL(request.url()).searchParams);
      const matches = rows.filter(row => row.dictLabel.includes(query.dictLabel || ''));
      const byType = dictType => matches.filter(row => row.dictType === dictType);
      const items = byType(query.dictType);
      const typeCounts = types.map(({dictType}) => ({ dictType, count: byType(dictType).length })).filter(item => item.count > 0);
      return ok({ items, total: items.length, typeCounts });
    },
  });
  await page.goto('/#/pages/admin/index?kind=dict-data');
  await expect(page.getByText(/^共 \d+ 条$/)).toHaveCount(0);
  await expect(page.locator('.page-search-actions').getByRole('button', {name:'排序设置'})).toBeVisible();
  await expect(tab(page, '支出类型')).toContainText('8');
  await expect(tab(page, '设备状态')).toContainText('4');
  await waitForMotion(page);
  await page.screenshot({path:out + '/440-dark-tabs.png'});
  const button = name => page.getByRole('button', { name, exact: true });
  await button('排序设置').click();
  await button('排序').click();
  await page.getByRole('dialog', {name:'选择排序'}).getByRole('button', {name:'展示值'}).click();
  await button('升序').click();
  await expect.poll(() => query.descending).toBe('true');
  await waitForMotion(page);
  await page.screenshot({path:out + '/440-dark-sort.png'});
  await button('排序设置').click();
  await button('展开搜索').click();
  await page.getByRole('searchbox', { name: '搜索展示值' }).fill('银行');
  await expect(tab(page, '设备状态')).toContainText('0');
  await expect(tab(page, '支付方式')).toContainText('1');
  await tab(page, '支付方式').click();
  await expect(page.locator('.dict-title')).toHaveText(['银行卡']);
  expect(query).toMatchObject({ page:'1', dictType:'type_2', dictLabel:'银行', sortField:'dictLabel', descending:'true' });
  await expect(tab(page, '全部')).toHaveCount(0);
  await expect(tab(page, '银行')).toContainText('1');
  await button('展开搜索').click();
  await expect(page.getByRole('searchbox', { name: '搜索展示值' })).toHaveValue('银行');
  await waitForMotion(page);
  await page.screenshot({path:out + '/440-dark-search.png'});
});

test('分类汇总未返回时选中项仍显示分页总数，列表滚动后可从顶部排序', async ({page, apiMock}) => {
  const ok = data => ({json: {code:0, message:null, data}});
  const types = [{id:'91', dictName:'银行', dictType:'bank'}, {id:'92', dictName:'设备状态', dictType:'device_status'}];
  await page.setViewportSize({width:320, height:700});
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1','dict-count-fixture'));
  apiMock({
    'GET /api/user/info': ok({id:'1', roles:['admin']}),
    'GET /api/menu/visuals': ok({menus:[], cards:{}, bindingRequiredPaths:[]}),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/sysDictType/query': ok({items:types,total:2}),
    'GET /api/sysDictData/query': request => {
      const q = new URL(request.url()).searchParams;
      const start = (Number(q.get('page')) - 1) * 20;
      return ok({items:Array.from({length:Math.min(20, 23-start)}, (_, i) => row(start+i+1)),total:23,typeCounts:null});
    },
  });
  await page.goto('/#/pages/admin/index?kind=dict-data');
  await expect(tab(page,'银行')).toContainText('23');
  await expect(tab(page,'设备状态')).not.toContainText('0');
  await expect(page.locator('.dict-count')).toHaveCount(0);
  await scrollPageToBottom(page);
  await expect(page.locator('.dict-row')).toHaveCount(23);
  await page.getByRole('button',{name:'排序设置',exact:true}).click();
  await expect(page.getByRole('button',{name:'排序',exact:true})).toBeInViewport();
});
