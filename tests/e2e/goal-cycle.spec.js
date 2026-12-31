const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

const id = '9007199254740993123';
const filterId = '9007199254740993124';
const reply = data => ({ json: { code: 0, message: null, data } });
const fields = [
  { code: 'quantity', name: '运动数量', kind: 'number', filterable: false, unit: '个', functions: ['sum', 'max'], options: [] },
  { code: 'exerciseType', name: '运动类型', kind: 'dictionary', dictionary: 'exercise_type', filterable: true, functions: [], options: [] },
];
const view = { code: 'custom_exercise', name: '模拟训练', dateName: '运动日期', fields };
const result = { id, currentValue: 2, periodStart: '2026-12-21', periodEnd: '2026-12-27', eligibleDays: 5, achievedDays: 2,
  todayValues:[30], conditionNames:['模拟训练 · 运动数量'], conditionUnits:['个'], periodValues:[140],
  cycleState: 'active', progressCheckedAt: '2026-12-23 10:00:00' };

async function setup(page, apiMock, rows = [], handlers = {}) {
  const writes = [];
  let fail = true;
  apiMock({
    'GET /api/user/info': reply({ id: '101', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/unlocks': reply({}),
    'GET /api/auth/secondary-lock/menus': reply([]),
    'GET /api/menu/all': reply([{ path:'/task/goal',meta:{menuId:'goal-menu'} }]),
    'GET /api/menu/visuals': reply({ menus: [], cards: {} }),
    'GET /api/goals': () => reply(rows),
    'GET /api/statistics/views': reply([view]),
    'GET /api/statistics/views/custom_exercise/options': req => {
      expect(new URL(req.url()).searchParams.get('field')).toBe('exerciseType');
      return reply([{code:'9007199254740993122',name:'力量'},{code:filterId,parentId:'9007199254740993122',name:'力量 / 模拟俯卧撑'}]);
    },
    'POST /api/goals/period/preview': req => reply({...req.postDataJSON(), ...result}),
    'POST /api/goals': req => {
      const body=req.postDataJSON();
      writes.push(body);
      rows.push({...body,...result});
      return reply(rows[0]);
    },
    ['GET /api/goals/'+id+'/period']: req => {
      const date = new URL(req.url()).searchParams.get('date');
      return reply({...rows[0],periodDays:[{date,values:[rows[0].currentValue],achieved:true}]});
    },
    ['PUT /api/goals/'+id+'/entry']: req => {
      writes.push(req.postDataJSON());
      if(fail){fail=false;return { json:{code:1,message:'模拟记录失败',data:null} };}
      rows[0].currentValue=req.postDataJSON().value;
      return reply(rows[0]);
    },
    ...handlers,
  });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({type:'string',data:'fixture-cycle'})));
  await page.goto('/#/pages/tasks/goals');
  return writes;
}
const button = (page, name) => page.getByRole('button',{name,exact:true});
const field = (page, name) => page.getByRole(name==='标题'?'textbox':'spinbutton',{name,exact:true});
async function choose(page, name, value) {
  await button(page,name).click();
  const dialog=page.getByRole('dialog',{name:'选择'+name,exact:true});
  await button(dialog,value).click();
  await expect(dialog).toHaveCount(0);
}

for (const [width,theme] of [[390,'light'],[390,'dark'],[768,'light'],[768,'dark'],[1280,'light'],[1280,'dark']]) {
  test('使用管理员发布的视图创建工作日达标天数目标 '+width+' '+theme,async ({page,apiMock},info)=>{
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({colorScheme:theme});
    const writes=await setup(page,apiMock);
    await button(page,'新增目标').click();
    await field(page,'标题').fill('模拟训练计划');
    await page.getByRole('switch',{name:'周期目标'}).click();
    await choose(page,'周期','周');
    await choose(page,'有效日期','法定工作日（含补班）');
    await button(page,'自动统计').click();
    await choose(page,'达标要求','达标天数');
    await choose(page,'数据源','模拟训练');
    await expect(button(page,'预览本期')).toBeDisabled();
    await button(page,'添加筛选').click();
    await button(page,'运动类型').click();
    const picker = page.getByRole('dialog',{name:'选择运动类型',exact:true});
    await expect(button(picker,'力量 / 模拟俯卧撑')).toBeVisible();
    await expect(button(picker,'全部力量')).toHaveCount(0);
    await button(picker,'力量 / 模拟俯卧撑').click();
    await expect(picker).toHaveCount(0);
    const add = page.getByRole('dialog', { name:'添加筛选', exact:true });
    await expect(button(add, '运动类型').locator('.form-field-picker-value')).toHaveText('模拟俯卧撑');
    await button(add, '确定').click();
    await expect(add).toHaveCount(0);
    await field(page,'每天至少（个）').fill('50');
    await field(page,'本期达标天数').fill('3');
    await waitForMotion(page);
    await field(page,'标题').scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath('configuration.png')});
    await button(page,'预览本期').click();
    await expect(page.getByText('2 / 3 天',{exact:true})).toBeVisible();
    await expect(button(page,'保存')).toBeInViewport();
    await page.screenshot({path:info.outputPath('cycle.png')});
    await button(page,'保存').click();
    const card=button(page,'编辑目标：模拟训练计划');
    await expect(card).toContainText('67%');
    await expect(card).toContainText('今日 30 / 50');
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({progressMode:'view',type:2,targetValue:3,cycleRule:{
      interval:1,mode:'days',scope:'work',required:1,conditions:[{value:50,measure:{
        view:'custom_exercise',field:'quantity',function:'sum',filters:[{field:'exerciseType',operator:'eq',value:filterId}],
      }}],
    }});
    expect(writes[0]).not.toHaveProperty('currentValue');
    expect(writes[0]).not.toHaveProperty('progressQuery');
    await card.click();
    await expect(button(page,'编辑筛选：运动类型 等于 模拟俯卧撑')).toContainText('模拟俯卧撑');
    await button(page,'保存').click();
    await expect(card).toBeVisible();
    expect(writes).toHaveLength(1);
  });
}

test('手动记录失败可重试，成功只更新本条并保留日期',async ({page,apiMock})=>{
  const writes=await setup(page,apiMock,[{...result,conditionUnits:[''],conditionNames:['手动记录'],type:2,title:'模拟手动记录',status:'in_progress',targetValue:10,progressMode:'manual',
    startDate:'2026-01-01 00:00:00',cycleRule:{interval:1,mode:'total',scope:'all',required:1,dates:[],excluded:[],conditions:[{value:10}]}}]);
  const card=button(page,'编辑目标：模拟手动记录');
  await card.click();
  await button(page,'查看周期与记录').click();
  await field(page,'当日完成量').fill('8');
  await button(page,'记录').click();
  await expect(page.getByRole('alert').filter({hasText:'模拟记录失败'})).toBeVisible();
  await expect(field(page,'当日完成量')).toHaveValue('8');
  await button(page,'记录').click();
  await expect(page.getByText('8 / 10', {exact:true}).filter({visible:true})).toBeVisible();
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[1].value).toBe(8);
  await button(page,'取消').click();
  await expect(card).toContainText('80%');
});

const employeeRule = () => ({
  interval:1, mode:'days', scope:'work', required:1, dates:[], excluded:[],
  conditions:[{value:50,measure:{view:'custom_exercise',field:'quantity',function:'sum',
    filters:[{field:'exerciseType',operator:'eq',value:filterId}]}}],
});
function trainingRow() {
  return { ...result, type:2, title:'模拟工作日训练', status:'in_progress', targetValue:3, progressMode:'view',
    startDate:'2026-10-01 00:00:00', cycleRule:employeeRule() };
}
test('数据源和分类加载失败后在原处重试，预览只用最新输入，切换来源保留规则', async ({page, apiMock}) => {
  await page.setViewportSize({width:390,height:900});
  let sources = 0, dictionaries = 0, previews = 0, release;
  const slow = new Promise(resolve => { release=resolve; });
  const error = message => ({json:{code:1,message,data:null}});
  const writes=await setup(page,apiMock,[trainingRow()],{
    'GET /api/statistics/views': () => ++sources === 1 ? error('模拟视图加载失败') : reply([view]),
    'GET /api/statistics/views/custom_exercise/options': () => ++dictionaries === 1
      ? error('模拟分类加载失败') : reply([{code:'9007199254740993122',name:'力量'},{code:filterId,parentId:'9007199254740993122',name:'力量 / 模拟俯卧撑'}]),
    ['POST /api/goals/'+id+'/period/preview']: async req => {
      if (++previews === 1) { await slow; return error('过时的模拟预览失败'); }
      return reply({...req.postDataJSON(),...result});
    },
  });
  await button(page,'编辑目标：模拟工作日训练').click();
  const editor=page.getByRole('region',{name:'编辑目标',exact:true});
  await expect(editor.getByRole('alert')).toContainText('模拟视图加载失败');
  await expect(button(editor,'保存')).toBeDisabled();
  await button(editor,'重试').click();
  await expect(editor.getByRole('alert')).toContainText('模拟分类加载失败');
  await expect(button(editor,'保存')).toBeDisabled();
  await button(editor,'重试').click();
  const filter=button(editor,'编辑筛选：运动类型 等于 模拟俯卧撑');
  await expect(filter).toBeVisible();
  await button(editor,'手动记录').click();
  await expect(filter).toHaveCount(0);
  await button(editor,'自动统计').click();
  await expect(filter).toBeVisible();
  expect([sources,dictionaries]).toEqual([2,2]);
  await button(editor,'预览本期').click();
  await expect.poll(()=>previews).toBe(1);
  await field(editor,'本期达标天数').fill('4');
  await button(editor,'预览本期').click();
  await expect(editor.getByRole('status')).toHaveText('2 / 4 天');
  const finished=page.waitForResponse(r=>r.url().endsWith('/goals/'+id+'/period/preview'));
  release();
  await finished;
  await waitForMotion(page);
  await expect(editor.getByRole('alert')).toHaveCount(0);
  await expect(editor.getByRole('status')).toHaveText('2 / 4 天');
  expect(writes).toHaveLength(0);
});

for (const [width,theme] of [[360,'light'],[390,'dark'],[768,'light'],[1280,'dark']]) {
  test('有效日期和按期历史 '+width+' '+theme,async({page,apiMock},info)=>{
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({colorScheme:theme});
    await page.clock.setFixedTime(new Date(2026,11,27,12,0,0));
    const queries=[];
    const training=trainingRow();
    delete training.todayValues;
    const rows=[training,
      {...training,id:'9007199254740993125',type:6,title:'模拟年度目标：记录天数要严格超过 60',progressMode:'manual',
        cycleRule:undefined,currentValue:'60',targetValue:'60',targetOperator:'gt',periodStart:undefined,periodEnd:undefined,
        startDate:'2026-01-01 00:00:00',endDate:'2026-12-31 23:59:59',isPinned:1},
      {...training,id:'9007199254740993126',type:1,title:'本日跳过',cycleState:'skipped',periodStart:'2026-12-27',periodEnd:'2026-12-27',currentValue:null},
      {...training,id:'9007199254740993127',type:2,title:'读取失败时保留原因',progressError:'模拟统计视图已下架',currentValue:null},
      {...training,id:'9007199254740993128',title:'按比例考核',cycleRule:{...employeeRule(),mode:'rate'},targetValue:80,currentValue:40},
      {...training,id:'9007199254740993129',title:'每周运动完成',currentValue:3},
    ];
    const writes=await setup(page,apiMock,rows,{
      ['GET /api/goals/'+id+'/period']: req=>{
        const date=new URL(req.url()).searchParams.get('date');
        queries.push(date);
        const day=date<'2026-12-21'?14:21;
        return reply({...training,periodStart:'2026-12-'+day,periodEnd:'2026-12-'+(day+6),
          periodDays:[10,50,45,75,20].map((v,i)=>({date:'2026-12-'+(day+i),values:[v],achieved:v>=50}))});
      },
    });
    const card=button(page,'编辑目标：模拟工作日训练');
    await expect(card).toContainText('2 / 3 天');
    await expect(button(page,'编辑目标：本日跳过')).toContainText('本期无需执行');
    await expect(button(page,'编辑目标：读取失败时保留原因').getByRole('progressbar')).toHaveCount(0);
    await expect(button(page,'编辑目标：每周运动完成')).toContainText('本期达标');
    await waitForMotion(page);
    await page.screenshot({path:info.outputPath('grid.png')});
    await card.click();
    await button(page,'查看周期与记录').click();
    await expect(page.getByText('所选日期无需执行',{exact:true})).toBeVisible();
    await button(page,'2026-12-24 达标').click();
    await expect(page.getByText('75 / 50个',{exact:true})).toBeVisible();
    expect(queries).toEqual(['2026-12-27']);
    await button(page,'上一期').click();
    await expect(button(page,'2026-12-18 未达标')).toBeVisible();
    await button(page,'下一期').click();
    await expect(button(page,'2026-12-21 未达标')).toHaveAttribute('aria-pressed','true');
    await expect(button(page,'下一期')).toBeDisabled();
    expect(queries).toEqual(['2026-12-27','2026-12-20','2026-12-21']);
    await waitForMotion(page);
    await page.screenshot({path:info.outputPath('history.png')});
    await button(page,'收起记录').click();
    await choose(page,'有效日期','每月指定日期');
    await button(page,'月末').click();
    await button(page,'15').click();
    await choose(page,'有效日期','指定星期');
    await button(page,'周日').click();
    await expect(button(page,'周日')).toHaveAttribute('aria-pressed','true');
    await choose(page,'有效日期','每月指定日期');
    await expect(button(page,'月末')).toHaveAttribute('aria-pressed','true');
    await expect(button(page,'15')).toHaveAttribute('aria-pressed','true');
    const day=await button(page,'月末').boundingBox();
    expect(Math.min(day.width,day.height)).toBeGreaterThanOrEqual(44);
    await waitForMotion(page);
    await page.screenshot({path:info.outputPath('monthdays.png')});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(writes).toHaveLength(0);
  });
}

test('多项条件独立配置，移除后仍保留另一项的统计方式和阈值', async ({ page, apiMock }, info) => {
  await page.setViewportSize({width:390,height:900});
  const writes=await setup(page,apiMock);
  await button(page,'新增目标').click();
  await field(page,'标题').fill('模拟两项训练');
  await page.getByRole('switch',{name:'周期目标'}).click();
  await choose(page,'周期','周');
  await button(page,'自动统计').click();
  await choose(page,'数据源','模拟训练');
  await field(page,'本期至少（个）').fill('80');
  await button(page,'添加条件').click();
  await button(page,'数据源').nth(1).click();
  const source=page.getByRole('dialog',{name:'选择数据源'});
  await button(source,'模拟训练').click();
  await expect(source).toHaveCount(0);
  await button(page,'统计方式').nth(1).click();
  const agg=page.getByRole('dialog',{name:'选择统计方式'});
  await button(agg,'最大值').click();
  await expect(agg).toHaveCount(0);
  await field(page,'本期至少（个）').nth(1).fill('30');
  await choose(page,'组合方式','任意满足一项');
  await button(page,'手动记录').click();
  await button(page,'自动统计').click();
  await expect(button(page,'组合方式')).toContainText('任意满足一项');
  await expect(button(page,'数据源')).toHaveCount(2);
  await button(page,'移除条件 1').scrollIntoViewIfNeeded();
  await waitForMotion(page);
  await page.screenshot({path:info.outputPath('compound.png')});
  await button(page,'移除条件 1').click();
  await expect(button(page,'统计方式')).toContainText('最大值');
  await expect(field(page,'本期至少（个）')).toHaveValue('30');
  await button(page,'保存').click();
  await expect(button(page,'编辑目标：模拟两项训练')).toBeVisible();
  expect(writes[0].targetValue).toBe(30);
  expect(writes[0].cycleRule.conditions).toEqual([{measure:{view:'custom_exercise',field:'quantity',function:'max',filters:[]},value:30}]);
});
