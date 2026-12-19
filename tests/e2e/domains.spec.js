const { baseURL } = require('../support/base-url.cjs');
const {test,expect}=require('./support/test');
const {dashboardFixture}=require('./fixtures.js');
async function setup(page){const state={rows:[{id:'9223372036854775807',grossAmount: 100,incomeTypeId:'81',incomeDate:'2026-10-01',remark:'模拟收入',taxAmount:8}],writes:[],fail:false};await page.addInitScript(()=>localStorage.setItem('aio-life-mobile.access-token.v1','domain-fixture'));await page.route((baseURL + '/api/**'),async route=>{const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();let data=dashboardFixture(path);if(path==='/api/user/info')data={id:'1',accountUsername:'fixture',nickname:'模拟用户',roles:['admin']};if(path==='/api/menu/locked')data=[];if(path==='/api/userDictType/getByDictType')data={dictDetailList:[{id:'81',dictLabel:'工资',dictValue:'1'}]};if(path==='/api/income/query')data={items:state.rows,total:state.rows.length,totalAmount:state.rows.reduce((sum,row)=>sum+row.grossAmount,0).toFixed(2)};if(path==='/api/income' || /^\/api\/income\/\d+$/.test(path)){state.writes.push({path,method,data:method==='DELETE'?null:route.request().postDataJSON()});if(state.fail)return route.fulfill({json:{code:1,message:'模拟保存失败'}});if(method==='POST')state.rows.push({...route.request().postDataJSON(),id:'9223372036854775806'});if(method==='PUT')state.rows=state.rows.map(row=>row.id===path.split('/').at(-1)?{...row,...route.request().postDataJSON()}:row);if(method==='DELETE')state.rows=state.rows.filter(row=>row.id!==path.split('/').at(-1));data=true}if(path==='/api/income/statisticsByMonth'||path==='/api/income/statisticsByYear')data=[{year:2026,month:10,detail:[{typeId:'81',typeName:'工资',grossAmount: 100}]}];if(data===undefined)data=[];return route.fulfill({json:{code:0,data}})});await page.goto('/#/pages/finance/income');await expect(page.getByText('模拟收入',{exact:true})).toBeVisible();return state}
for(const width of [390,768,1440])for(const scheme of ['light','dark'])test(`财务布局与编辑弹窗 ${width} ${scheme}`,async({page})=>{await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:scheme});const errors=[];page.on('pageerror',error=>errors.push(error.message));await setup(page);await page.getByRole('button',{name:'新增',exact:true}).click();await expect(page.getByRole('dialog',{name:'编辑收入'})).toBeVisible();const box=await page.locator('.modal-panel').boundingBox();expect(box.width).toBeLessThanOrEqual(Math.min(600,width-32));expect(box.y).toBeGreaterThan(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:require('node:path').resolve(__dirname,`../../test-results/domains-${width}-${scheme}.png`),fullPage:true});await page.getByRole('button',{name:'取消',exact:true}).click();expect(errors).toEqual([])});
test('收入CRUD失败恢复保留大ID和附属字段', async ({ page }) => {
  const state = await setup(page);
  const editor = page.getByRole('dialog', { name: '编辑收入', exact: true });
  const amount = editor.locator('[aria-label="金额"] input');
  const save = editor.getByRole('button', { name: '保存', exact: true });

  await page.getByRole('button', { name: /^编辑收入：模拟收入/ }).click();
  await amount.fill('200');
  state.fail = true;
  await save.click();
  await expect(editor.getByText('模拟保存失败', { exact: true })).toBeVisible();
  await expect(amount).toHaveValue('200');
  state.fail = false;
  await save.click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByText('¥200.00', { exact: true })).toBeVisible();
  expect(state.writes.at(-1).data).not.toHaveProperty('taxAmount');
  expect(state.rows[0].taxAmount).toBe(8);
  expect(state.writes.at(-1).path).toBe('/api/income/9223372036854775807');
  expect(state.writes.at(-1).data).not.toHaveProperty('id');

  await page.getByRole('button', { name: /^编辑收入：模拟收入/ }).click();
  await editor.getByRole('button', { name: '删除收入', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('模拟收入', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '新增', exact: true }).click();
  await amount.fill('88');
  await editor.getByRole('button', { name: '类型', exact: true }).click();
  await page.getByRole('dialog', { name: '选择类型', exact: true }).getByRole('button', { name: '工资', exact: true }).click();
  await editor.locator('[aria-label="备注"] textarea').fill('模拟新增');
  await save.click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.ledger-row').getByText('模拟新增', { exact: true })).toBeVisible();
  expect(state.writes.at(-1)).toMatchObject({ method: 'POST', data: { incomeTypeId: '81' } });
});
