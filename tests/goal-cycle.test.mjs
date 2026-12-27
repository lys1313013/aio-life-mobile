import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

async function load(path) {
  const code = await build({ entryPoints: [path], bundle:true, format:'esm', write:false });
  return import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));
}
const { startOfCycle, cyclePayload, newCycle } = await load('src/pages/tasks/services/goal-cycle.ts');
const { goalDraft, goalUpdate } = await load('src/pages/tasks/services/goal-changes.ts');
const { cycleSummary,goalProgressPercent } = await load('src/services/goal-progress.ts');
const { minimalRequestPayload } = await load('src/services/api-payload.ts');
const { homeDataRevision, invalidateHomeAfterWrite } = await load('src/services/home-refresh.ts');

test('自然周期与周一边界，手动目标不携带查询和快照',()=>{
  assert.equal(startOfCycle(2,new Date(2027,0,3)),'2026-12-28 00:00:00');
  assert.equal(startOfCycle(4,new Date(2027,11,3)),'2027-10-01 00:00:00');
  const rule=newCycle(10);
  const payload=cyclePayload({progressMode:'manual',cycleRule:rule,startDate:startOfCycle(1),currentValue:9,progressQuery:'不发送'});
  assert.equal(payload.targetValue,10);
  assert.equal(payload.currentValue,undefined);
  assert.equal(payload.progressQuery,undefined);
  rule.conditions[0].value=20;
  assert.equal(payload.cycleRule.conditions[0].value,10);
});

test('多条件筛选保留字符串 ID，修改标题不重发规则，自动统计不覆盖快照',()=>{
  const id='9007199254740993124';
  const cycleRule={...newCycle(1),required:2,scope:'weekdays',dates:[1,3,5],conditions:[
    {measure:{view:'training',field:'quantity',function:'max',filters:[{field:'type',operator:'eq',value:id}]},value:50},
    {measure:{view:'reading',field:'records',function:'count',filters:[]},value:1},
  ]};
  const row={id,title:'训练',type:2,status:'in_progress',progressMode:'view',cycleRule,startDate:startOfCycle(2),currentValue:1};
  const draft=goalDraft(cyclePayload(row));
  assert.equal(draft.targetValue,2);
  assert.deepEqual(goalUpdate(draft,cyclePayload({...row,title:'新标题'})),{id,title:'新标题'});
  const changed=structuredClone(cycleRule);
  changed.conditions[0].measure.filters[0].column='不发送';
  const body=minimalRequestPayload('/goals/period/preview','POST',{...row,cycleRule:changed,owner:'other'});
  assert.deepEqual(body.cycleRule,cycleRule);
  assert.equal(body.owner,undefined);
  assert.deepEqual(minimalRequestPayload('/goals/'+id+'/period/preview','POST',{...row,cycleRule:changed,owner:'other'}),body);
  assert.throws(()=>cyclePayload({...row,cycleRule:{...cycleRule,dates:[]}}),/有效日期/);
  assert.throws(()=>cyclePayload({...row,cycleRule:{...cycleRule,mode:'rate'},targetValue:101}),/比例/);
});

test('未达到目标不能四舍五入到百分之百，预览不失效首页，来源写入后刷新目标',()=>{
  const row={cycleRule:newCycle(1000),targetValue:1000,currentValue:999};
  assert.equal(goalProgressPercent(row),99);
  assert.equal(cycleSummary({...row,cycleState:'skipped'}),'本期无需执行');
  assert.equal(cycleSummary({...row,progressError:'工作日历缺失'}),'工作日历缺失');
  const before=homeDataRevision('goal');
  invalidateHomeAfterWrite('/goals/period/preview','POST');
  invalidateHomeAfterWrite('/goals/9007199254740993123/period/preview','POST');
  assert.equal(homeDataRevision('goal'),before);
  invalidateHomeAfterWrite('/exerciseRecord/1','PUT');
  assert.equal(homeDataRevision('goal'),before+1);
});
const { goalForm, goalDrafts, goalSourcePayload } = await load('src/pages/tasks/services/goal-editor.ts');
const { measureUnit, filterError, singleViewPayload } = await load('src/pages/tasks/services/goal-cycle.ts');
const { adjacentDate, goalDates, goalTile, visibleGoalDays } = await load('src/pages/tasks/services/goal-presentation.ts');

test('一次性、周期、手动和自动各保留草稿，标题共用，自选日期不随周期重置', () => {
  const row = goalForm({ title:'训练', type:6, progressMode:'graphql', progressQuery:'query Q { count }', currentValue:0,
    targetOperator:'gt', targetValue:60, startDate:'2025-01-01 08:15:10', endDate:'2025-12-31 23:59:59' });
  const drafts = goalDrafts();
  drafts.chooseSource(row, 'view');
  row.viewMeasure = {view:'training',field:'days',function:'distinct',filters:[{field:'minute',operator:'eq',value:'0'}]};
  drafts.toggleCycle(row, true);
  drafts.chooseDate(row,'startDate','2025-11-08');
  drafts.chooseType(row,2);
  assert.equal(row.startDate,'2025-11-08 00:00:00');
  row.cycleRule.conditions[0].measure.filters[0].value='25';
  row.cycleRule.conditions.push({measure:{view:'reading',field:'records',function:'count',filters:[]},value:2});
  row.cycleRule.required=2;
  drafts.chooseSource(row,'manual');
  row.cycleRule.conditions[0].value='5';
  assert.equal(cyclePayload(row).targetValue,5);
  assert.equal(cyclePayload(row).cycleRule.conditions[0].measure,undefined);
  drafts.chooseSource(row,'view');
  assert.equal(row.cycleRule.conditions.length,2);
  assert.equal(row.cycleRule.required,2);
  row.title='标题已改';
  drafts.toggleCycle(row,false);
  assert.equal(row.type,6);
  assert.equal(row.currentValue,0);
  assert.equal(row.targetOperator,'gt');
  assert.equal(row.progressMode,'view');
  assert.equal(singleViewPayload(row).viewMeasure.filters[0].value,'0');
  assert.equal(row.startDate,'2025-01-01 08:15:10');
  assert.equal(row.endDate,'2025-12-31 23:59:59');
  drafts.toggleCycle(row,true);
  assert.equal(row.title,'标题已改');
  assert.equal(row.startDate,'2025-11-08 00:00:00');
  assert.equal(row.cycleRule.conditions[0].measure.filters[0].value,'25');
  assert.equal(row.cycleRule.required,2);
  drafts.toggleCycle(row,false);
  drafts.chooseSource(row,'graphql');
  assert.equal(row.progressQuery,'query Q { count }');
});

test('保留按周、按月选择与天数、比例目标，不混用不同口径',()=>{
  const row=goalForm(), draft=goalDrafts();
  draft.toggleCycle(row,true);
  draft.chooseScope(row.cycleRule,'weekdays');
  row.cycleRule.dates=[1,3,5];
  draft.chooseScope(row.cycleRule,'monthdays');
  assert.deepEqual(row.cycleRule.dates,[]);
  row.cycleRule.dates=[5,32];
  draft.chooseScope(row.cycleRule,'weekdays');
  assert.deepEqual(row.cycleRule.dates,[1,3,5]);
  draft.chooseScope(row.cycleRule,'monthdays');
  assert.deepEqual(row.cycleRule.dates,[5,32]);
  draft.chooseMode(row,'days');
  row.targetValue=3;
  draft.chooseMode(row,'rate');
  row.targetValue=85.25;
  draft.chooseMode(row,'days');
  assert.equal(cyclePayload(row).targetValue,3);
  draft.chooseMode(row,'rate');
  assert.equal(cyclePayload(row).targetValue,85.25);
  row.type=6;
  row.cycleRule.interval=11;
  assert.throws(()=>cyclePayload(row),/1 至 10/);
});

test('筛选值按实际类型验证，计数不会错误显示成分钟',()=>{
  const numeric={kind:'number',filterable:true,code:'value',unit:'分钟'};
  const views=[{code:'training',fields:[numeric]}];
  const measure={view:'training',field:'value',function:'count'};
  assert.equal(measureUnit(views,measure),'条');
  assert.equal(measureUnit(views,{...measure,function:'sum'}),'分钟');
  assert.equal(filterError(numeric,{operator:'gte',value:'0'}),'');
  assert.equal(filterError(numeric,{operator:'lt',value:'-12.25'}),'');
  assert.match(filterError(numeric,{operator:'gte',value:'2.555'}),/小数/);
  assert.match(filterError({...numeric,kind:'enum'},{operator:'gte',value:'abc'}),/比较方式/);
});

test('历史视窗跟随有效日和跨年边界，非有效日落在期末不会返回第一组',()=>{
  const days=Array.from({length:12},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0')}));
  assert.equal(visibleGoalDays(days,'2026-12-20').at(-1).date,'2026-12-12');
  assert.equal(visibleGoalDays(days,'2026-12-01')[0].date,'2026-12-01');
  assert.equal(visibleGoalDays(days,'2026-12-08')[2].date,'2026-12-08');
  assert.deepEqual(visibleGoalDays([],'2026-12-08'),[]);
  assert.equal(adjacentDate('2027-01-01',-1),'2026-12-31');
  assert.equal(adjacentDate('2028-02-28',1),'2028-02-29');
  assert.equal(goalDates({periodStart:'2026-12-28',periodEnd:'2027-01-03',type:2},'2026'),'2026-12-28 ~ 2027-01-03');
});

test('卡片按数值比较，严格超过显示明确门槛，跳过或数据异常时不显示零进度',()=>{
  const base={progressCheckedAt:'2026-10-05 08:00:00',status:'in_progress',progressMode:'view',viewMeasure:{},type:6,currentValue:'9',targetValue:'60',targetOperator:'gt'};
  assert.equal(goalTile(base).state,'进行中');
  assert.equal(goalTile({...base,currentValue:'100'}).state,'已完成');
  assert.equal(goalTile({...base,currentValue:'60'}).percent,99);
  assert.match(goalTile(base).value,/＞ 60/);
  const cycle={...base,cycleRule:newCycle(60),viewMeasure:null,currentValue:null,cycleState:'skipped'};
  assert.equal(goalTile(cycle).percent,null);
  assert.equal(goalTile(cycle).period,'每年');
  assert.equal(goalTile({...base,currentValue:null,progressError:'数据源不可用'}).percent,null);
});

test('手动新建只提交手动值，不携带其他来源和预览字段，比例明确标注百分数',()=>{
  const row=goalForm(), drafts=goalDrafts();
  drafts.chooseSource(row,'graphql');
  row.progressQuery='query Q { count }';
  drafts.chooseSource(row,'view');
  drafts.chooseSource(row,'manual');
  row.currentValue=0;
  const body=goalSourcePayload(row,{});
  assert.equal(body.currentValue,0);
  for(const key of ['cycleRule','viewMeasure','progressQuery','progressVariables','progressVariableBindings','progressValuePath']) assert.equal(key in body,false);
  assert.equal(goalDates({type:6,startDate:'2026-01-01',endDate:'2026-12-31'},'2026'),'2026-01-01 ~ 12-31');
  assert.equal(cycleSummary({cycleRule:{...newCycle(10),mode:'rate'},targetValue:80,currentValue:40,achievedDays:2,eligibleDays:5}),'40% / 80% · 2/5 天');
});

test('组合要求按筛选集合判重，数值尾零等价，文本与字符串 ID 保持原值', () => {
  const views = [{code:'custom',fields:[{code:'amount',kind:'number'},{code:'city',kind:'text'}]}];
  const upper = {field:'amount',operator:'lte',value:'12'};
  const condition = (field,value) => ({value:1,measure:{view:'custom',field:'amount',function:'avg',
    filters:[upper,{field,operator:'eq',value}]}});
  const payload = (field,a,b) => {
    const second = condition(field,b);
    second.measure.filters.reverse();
    second.measure.filters.push(upper);
    return cyclePayload({ type:2,progressMode:'view',startDate:startOfCycle(2),
      cycleRule:{...newCycle(1),conditions:[condition(field,a),second]} },views);
  };
  assert.throws(() => payload('amount','2','2.00'),/重复/);
  assert.doesNotThrow(() => payload('amount','2','3'));
  assert.doesNotThrow(() => payload('city','2','2.00'));
  assert.doesNotThrow(() => payload('category','9007199254740992','9007199254740993'));
});
