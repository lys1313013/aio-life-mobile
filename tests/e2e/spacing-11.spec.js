const { waitForAuditContent } = require('./support/audit');
const spacing = require('../../src/styles/spacing.json');
const { waitForMotion } = require('./support/motion');
const { dismissModal } = require('./modal');
const {test,expect}=require('./support/test');
const fs=require('node:fs'); const {setup,admin,clickUserRowAction}=require('./qa-platform-fixtures');
const out='artifacts/spacing-audit/11';fs.mkdirSync(out,{recursive:true});
async function click(p,n){
 if ((n === 'API Key' || settingsProfileEntries.includes(n)) && p.url().includes('/pages/profile/index')) return openProfileEntry(p, n);
 if (p.url().includes('/pages/mcp/api-keys') && n === '新增') n = '创建 API Key';
 if (p.url().includes('/pages/admin/index?kind=users') && ['编辑', '删除'].includes(n)) {
  return clickUserRowAction(p, n);
 }
 if (['dict-data','dict-types'].some(kind => (p.url().includes('kind=' + kind) || p.url().includes('/pages/admin/' + kind))) && ['编辑','删除'].includes(n) && await p.getByRole('dialog').count() === 0) {
  await p.getByRole('button',{name:/更多操作$/}).first().click();
 }
 if (p.url().includes('/pages/profile/index') && ['修改密码','菜单锁'].includes(n)) {
  await p.getByRole('button',{name:'账号与安全',exact:true}).click();
 }
 const directory = p.url().includes('/pages/admin/directory');
 const previous = p.url();
 await p.getByRole('button',{name:n,exact:true}).last().click();
 if (directory && admin.some(([, , title]) => title === n)) {
  await expect(p).not.toHaveURL(previous);
  await waitForMotion(p);
 }
}
const { createProfileNavigation, settingsProfileEntries, userDictionaryURL } = require('./profile-navigation');
const { openProfileEntry, back } = createProfileNavigation(click);

function expectCardPadding(row) {
  const inset = spacing.card + 'px';
  const feedback = row.class.split(' ').includes('admin-feedback-card');
  for (const side of ['paddingTop', 'paddingRight', 'paddingBottom']) expect(row[side]).toBe(inset);
  expect(row.paddingLeft).toBe(feedback ? '0px' : inset);
  if (feedback) {
    // 左侧整列是选择按钮，点击区域应从卡片左缘开始。
    expect(row.toggle, '反馈卡片缺少选择按钮').toBeDefined();
    expect(row.toggle.x).toBeCloseTo(row.x, 0);
    expect(row.toggle.width).toBe(spacing.controlMin);
    expect(row.toggle.height).toBeGreaterThanOrEqual(spacing.controlMin);
  }
}

async function shot(p, n) {
  await waitForAuditContent(p);
  const path = `${out}/${n}.png`;
  if (process.env.SPACING11_REUSE_EVIDENCE !== '1' || !fs.existsSync(path) || fs.statSync(path).size === 0) {
    await p.screenshot({ path, fullPage: true });
  }
  const rows = await p.locator('.mobile-page-content,.ui-page-body,.ui-card,.modal-content,.modal-panel,.ui-toolbar,.ui-field-row,.icon-button,.navigation-button,.ui-field-compact,.ui-row,.profile-entry')
    .evaluateAll(nodes => nodes.filter(node => node.getBoundingClientRect().width).map(node => {
      const box = node.getBoundingClientRect(), style = getComputedStyle(node);
      const toggle = node.querySelector(':scope > .admin-feedback-toggle');
      return {
        class: node.className, x: box.x, y: box.y, width: box.width, height: box.height,
        padding: style.padding, paddingTop: style.paddingTop, paddingRight: style.paddingRight,
        paddingBottom: style.paddingBottom, paddingLeft: style.paddingLeft,
        gap: style.gap, margin: style.margin, display: style.display,
        toggle: toggle?.getBoundingClientRect().toJSON(),
      };
    }));
  fs.writeFileSync(`${out}/${n}.json`, JSON.stringify(rows, null, 2));
  for (const row of rows) {
    if (row.class.includes('ui-card')) expectCardPadding(row);
    if (row.class.includes('ui-modal-content')) {
      expect(row.paddingTop).toBe(spacing.modalTop + 'px');
      for (const side of ['paddingRight', 'paddingBottom', 'paddingLeft']) expect(row[side]).toBe(spacing.modal + 'px');
    }
    if (row.class.includes('ui-field-compact')) expect(row.margin).toBe('0px');
    if (row.class.includes('navigation-button') || row.class.includes('icon-button')) {
      expect(row.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(row.height).toBeGreaterThanOrEqual(spacing.controlMin);
    }
  }
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
async function dialog(p,n,action){await click(p,action);const d=p.getByRole('dialog').last();await expect(d).toBeVisible();await shot(p,n);await d.evaluate(n=>{const all=[n,...n.querySelectorAll('*')];const scroll=all.filter(x=>x.scrollHeight>x.clientHeight+5 && /auto|scroll/.test(getComputedStyle(x).overflowY));scroll.forEach(x=>x.scrollTop=x.scrollHeight)});await shot(p,n+'-bottom');await dismissModal(p);}
test('11 手机平台全部物理页与模式',async({page:p})=>{test.setTimeout(180000);await p.setViewportSize({width:390,height:900});await setup(p,true);await p.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:[{id:'category',title:'个人分类',children:[]},{id:'dashboard',title:'时间看板',children:[]}],hiddenMenuIds:[]}}}));await p.locator('uni-tabbar').getByText('我',{exact:true}).click();await shot(p,'390-light-profile');let i=0;
for(const [entry,key,action] of [['基本设置','settings',null],['账号绑定','bindings','新增绑定'],['修改密码','password',null],['菜单显示','menu',null],['菜单锁','security','修改二级密码'],['API Key','keys','新增'],['消息通知','notifications',null],['系统设置','system',null],['MBTI 测试','mbti','历史详情'],['CBTI 测试','cbti','QA · 模拟人格'],['关于','about',null]]){const theme=i++%2?'dark':'light';await p.emulateMedia({colorScheme:theme});await openProfileEntry(p,entry);await shot(p,`390-${theme}-${key}`);if(action)await dialog(p,`390-${theme}-${key}-modal`,action);if(key==='mbti'){await click(p,'开始测试');await expect(p).toHaveURL(/personality\/external/);await shot(p,'390-light-external');await back(p);}await back(p);}
  await openProfileEntry(p, '管理与配置');
  await shot(p, '390-light-admin-directory');
  for (const [kind, , title] of admin) {
    await p.emulateMedia({ colorScheme: i++ % 2 ? 'dark' : 'light' });
    if (kind === 'user-dict') await p.goto(userDictionaryURL);
    else await click(p, title);
    if (kind === 'feedback') {
      await expect(p.getByRole('button', { name: '选择反馈', exact: true })).toBeVisible();
    }
    await shot(p, `390-admin-${kind}`);
    if (['users', 'menus', 'user-dict', 'dict-types', 'dict-data'].includes(kind)) {
      await dialog(p, `390-admin-${kind}-new`, '新增');
      const edit = kind === 'menus' ? '编辑模拟菜单' : kind === 'user-dict' ? '编辑模拟字典值，排序 0，启用' : '编辑';
      await dialog(p, `390-admin-${kind}-edit`, edit);
    }
    await back(p);
  }
  await back(p);
await openProfileEntry(p,'分类管理（管理员）');await click(p,'时迹分类');await shot(p,'390-dark-categories-admin');await dialog(p,'390-dark-categories-admin-modal','编辑分类：模拟管理分类');await back(p);
await p.locator('uni-tabbar').getByText('我',{exact:true}).click();await click(p,'分类管理');await click(p,'时迹分类');await shot(p,'390-light-categories-personal');await dialog(p,'390-light-categories-modal','编辑分类：学习');await back(p);await p.locator('uni-tabbar').getByText('我',{exact:true}).click();await click(p,'退出登录');await p.getByRole('alertdialog').getByRole('button', { name: '确定', exact: true }).click();await shot(p,'390-dark-login');for(const entry of ['注册账号','忘记密码']){await click(p,entry);await shot(p,entry==='注册账号'?'390-light-auth-register':'390-dark-auth-reset');await back(p);}
});
for(const width of [768,1440])test(`11 平板桌面 ${width}`,async({page:p})=>{test.setTimeout(90000);await p.setViewportSize({width,height:900});await setup(p,true);await p.route('**/api/menu/preferences?client=mobile',r=>r.fulfill({json:{code:0,data:{menus:[{id:'category',title:'个人分类',children:[]},{id:'dashboard',title:'时间看板',children:[]}],hiddenMenuIds:[]}}}));await p.locator('uni-tabbar').getByText('我',{exact:true}).click();await shot(p,`${width}-light-profile`);await click(p,'API Key');await shot(p,`${width}-light-preferences`);await dialog(p,`${width}-light-key-modal`,'新增');await back(p);await p.emulateMedia({colorScheme:'dark'});await openProfileEntry(p,'管理与配置');await click(p,'用户中心');await shot(p,`${width}-dark-admin`);await dialog(p,`${width}-dark-admin-modal`,'编辑');});
