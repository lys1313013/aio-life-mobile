const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

const id = '9007199254740993201';
const category = '9007199254740993202';
const reply = data => ({ json: { code: 0, message: null, data } });
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function choose(page, label, value) {
  await button(page, label).click();
  const dialog = page.getByRole('dialog', { name: '选择' + label, exact: true });
  await button(dialog, value).click();
  await expect(dialog).toHaveCount(0);
}

for (const [width, theme] of [[440, 'light'], [390, 'dark']]) {
  test('首页直达年度 GraphQL 目标，保持非周期选择视图并保存 ' + theme, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 956 });
    await page.emulateMedia({ colorScheme: theme });
    const original = {
      id, title: '模拟年度目标', type: 6, isPinned: 1, status: 'in_progress', progressMode: 'graphql',
      progressQuery: 'query Original { progress { count } }', progressValuePath: 'progress.count',
      startDate: '2026-01-01 00:00:00', endDate: '2026-12-31 23:59:59',
      targetValue: 60, targetOperator: 'gt', currentValue: 13,
    };
    let row = { ...original };
    const writes = [], previews = [];
    apiMock({
      'GET /api/user/info': reply({id:'101', nickname:'模拟用户'}),
      'GET /api/auth/secondary-lock/unlocks': reply({}),
      'GET /api/auth/secondary-lock/menus': reply([]),
      'GET /api/menu/all': reply([{path:'/task/goal', meta:{menuId:'goal-menu'}}]),
      'GET /api/menu/visuals': reply({menus:[], cards:{}}),
      'GET /api/goals': () => reply([row]),
      'GET /api/statistics/views': reply([{code:'time_activity',name:'时迹',dateName:'记录日期',fields:[
        {code:'duration',name:'时长',kind:'number',filterable:true,functions:['sum','max'],unit:'分钟'},
        {code:'category',name:'分类',kind:'dictionary',dictionary:'time_category',filterable:true,functions:[]},
        {code:'startMinute',name:'开始分钟',kind:'number',filterable:true,functions:[],unit:'分钟'},
        {code:'endMinute',name:'结束分钟',kind:'number',filterable:true,functions:[],unit:'分钟'},
        {code:'days',name:'记录天数',kind:'date',filterable:false,functions:['distinct'],unit:'天'},
      ]}]),
      'GET /api/statistics/views/time_activity/options': reply([{code:category,name:'休息'}]),
      'POST /api/goals/progress/preview': req => {
        previews.push(req.postDataJSON());
        return reply({ currentValue:60, progressPercent:99, achieved:false, variables:{} });
      },
      'PUT /api/goals': req => {
        const patch=req.postDataJSON();
        writes.push(patch);
        row={ ...original, ...patch, currentValue:60, progressCheckedAt:'2026-12-23 12:00:00' };
        delete row.progressQuery;
        delete row.progressValuePath;
        return reply(row);
      },
    });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1',JSON.stringify({type:'string',data:'fixture-single'})));
    await page.goto('/#/pages/tasks/goal-edit?id='+id+'&pinned=1');
    const repeat=page.getByRole('switch',{name:'周期目标'});
    await expect(repeat).toHaveAttribute('aria-checked','false');
    await expect(button(page,'自动统计')).toBeInViewport();
    await expect(button(page,'GraphQL 查询')).toHaveAttribute('aria-pressed','true');
    await waitForMotion(page);
    await page.screenshot({path:info.outputPath('source.png')});
    await button(page,'自动统计').click();
    await choose(page,'数据源','时迹');
    await choose(page,'统计字段','记录天数');
    await button(page,'添加筛选').click();
    const addDialog = page.getByRole('dialog', { name: '添加筛选', exact: true });
    const editDialog = page.getByRole('dialog', { name: '编辑筛选', exact: true });
    const categoryRow = button(page,'编辑筛选：分类 等于 休息');
    await choose(page,'分类','休息');
    await button(addDialog,'确定').click();
    await expect(addDialog).toHaveCount(0);
    await expect(categoryRow).toContainText('休息');
    await button(page,'GraphQL 查询').click();
    await expect(page.getByRole('textbox',{name:'GraphQL 查询'})).toHaveValue(original.progressQuery);
    await button(page,'自动统计').click();
    await expect(categoryRow).toContainText('休息');
    await repeat.click();
    await repeat.click();
    await expect(button(page,'自动统计')).toHaveAttribute('aria-pressed','true');
    await expect(button(page,'统计方式')).toContainText('去重计数');
    await expect(page.getByRole('spinbutton',{name:'目标值'})).toHaveValue('60');
    await expect(page.getByText('超过目标值（＞）',{exact:true}).filter({visible:true})).toBeVisible();
    await waitForMotion(page);
    const [typeBox, startBox, endBox, sourceBox] = await Promise.all(
      ['类型', '开始日期', '结束日期', '自动统计'].map(name => button(page, name).boundingBox()),
    );
    expect(startBox.y).toBeGreaterThanOrEqual(typeBox.y + typeBox.height);
    expect(endBox.y).toBe(startBox.y);
    expect(endBox.y + endBox.height).toBeLessThanOrEqual(sourceBox.y);
    const labelColor = await categoryRow.getByText('分类', { exact: true }).evaluate(el => getComputedStyle(el).color);
    await expect(categoryRow.getByText('休息', { exact: true })).toHaveCSS('color', labelColor);
    await expect(button(page,'添加筛选').getByText('添加筛选', { exact: true })).toHaveCSS('color', labelColor);
    await page.screenshot({path:info.outputPath('view.png')});
    await button(page,'添加筛选').click();
    await choose(page,'筛选字段','开始分钟');
    const value = page.getByRole('spinbutton',{name:'筛选值',exact:true});
    await button(addDialog,'确定').click();
    await expect(addDialog.getByRole('alert')).toHaveText('请填写筛选值');
    await value.fill('0');
    await waitForMotion(page);
    await page.screenshot({path:info.outputPath('filter.png')});
    await button(addDialog,'确定').click();
    await expect(addDialog).toHaveCount(0);
    const start = button(page,'编辑筛选：开始分钟 等于 0');
    await start.click();
    await value.fill('9');
    await button(editDialog,'取消').click();
    await expect(editDialog).toHaveCount(0);
    await expect(start).toBeVisible();
    await button(page,'添加筛选').click();
    await choose(page,'筛选字段','结束分钟');
    await choose(page,'比较方式','至少');
    await value.fill('1');
    await button(addDialog,'确定').click();
    await expect(addDialog).toHaveCount(0);
    await expect(button(page,'编辑筛选：结束分钟 至少 1')).toBeVisible();
    await waitForMotion(page);
    await button(page,'数据源').scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath('conditions.png')});
    await button(page,'执行预览').click();
    await expect(page.getByText('当前值 60 · 99% · 未达标',{exact:true})).toBeVisible();
    await page.screenshot({path:info.outputPath('result.png')});
    expect(previews[0]).toMatchObject({targetOperator:'gt',targetValue:60,startDate:original.startDate,endDate:original.endDate});
    expect(previews[0]).not.toHaveProperty('currentValue');
    expect(previews[0]).not.toHaveProperty('progressQuery');
    expect(writes).toHaveLength(0);
    await button(page,'保存').click();
    await expect(button(page,'编辑目标：模拟年度目标')).toContainText('99%');
    expect(writes).toEqual([{id,progressMode:'view',viewMeasure:{view:'time_activity',field:'days',function:'distinct',filters:[
      {field:'category',operator:'eq',value:category},
      {field:'startMinute',operator:'eq',value:'0'},
      {field:'endMinute',operator:'gte',value:'1'},
    ]}}]);
    await button(page,'编辑目标：模拟年度目标').click();
    await expect(repeat).toHaveAttribute('aria-checked','false');
    await expect(button(page,'数据源')).toContainText('时迹');
    await expect(categoryRow).toContainText('休息');
    await button(page,'保存').click();
    await expect(button(page,'编辑目标：模拟年度目标')).toBeVisible();
    expect(writes).toHaveLength(1);
  });
}
