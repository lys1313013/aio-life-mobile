const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { dashboardFixture } = require('./fixtures.js');
const { roles } = require('../../src/styles/typography.json');
const master='fixture-master';
const { salt, encrypt, decrypt, state } = require('./fixtures-vault').fixtureVault(master,'9007199254740993');
for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) test(`密码库解锁、编辑失败保留、敏感字段并发校验、离页重新锁定 ${width} ${theme}`,async({page},info)=>{
 await page.setViewportSize({width,height:844});
 await page.emulateMedia({colorScheme:theme});
 let row={id:'9223372036854775807',title:'模拟密码',website:'https://example.test',category:'工作',username:'fixture-user',password:encrypt('fixture-secret'),remark:encrypt('fixture-remark','remark'),salt,favorite:false};
 const writes=[], creates=[];
 let fail=true,deleted=false,detailReads=0,listReads=0;
 let releaseDetail;
 const firstDetail = new Promise(resolve => { releaseDetail = resolve; });
 await page.addInitScript(() => {
  window.vaultClipboard=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.vaultClipboard.push(value);}}});
 });
 await page.route('**/api/**', async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();let data=dashboardFixture(path);
  if(path==='/api/auth/login')data={accessToken:'vault-fixture'};
  if(path==='/api/user/info')data={id:'9007199254740993',nickname:'密码库测试'};
  if(path==='/api/password/key')data=state;
  if(path==='/api/password' && method==='POST'){
   creates.push(route.request().postDataJSON());
   if(creates.length===1)return route.fulfill({json:{code:1,message:'模拟回执丢失'}});
   data=true;
  }
  if(path==='/api/password/list'){listReads++;data=deleted?[]:[row];}
  if(path==='/api/password/'+row.id){
   data=row;
   if(method==='GET'){
    detailReads++;
    if(detailReads===1){
     await firstDetail;
     return route.fulfill({json:{code:1,message:'模拟详情读取失败',data:null}});
    }
    if(detailReads===2)data={...row,remark:'invalid-fixture-cipher'};
   }
   if(method==='PUT'){
    writes.push(route.request().postDataJSON());
    if(fail)return route.fulfill({json:{code:1,message:'保存失败，请重试'}});
    const {previousPassword, previousRemark, ...changes}=writes.at(-1);
    if(previousPassword!==row.password || previousRemark!==row.remark)
      return route.fulfill({json:{code:1,message:'密码或备注已被修改，请重新打开核对'}});
    row={...row,...changes};data=true;
   }
   if(method==='DELETE')deleted=true;
  }
  await route.fulfill({json:{code:0,message:null,data:data??[]}});
 });
 await page.goto('/');await page.locator('[aria-label="账号"] input').fill('fixture');await page.locator('[aria-label="密码"] input').fill('fixture-password');await page.getByRole('button',{name:'登录',exact:true}).click();await expect(page.locator('.dashboard-scroll')).toBeVisible();
 await page.goto('/#/pages/vault/index');
 const card=page.getByRole('button',{name:'编辑密码：模拟密码',exact:true});
 await expect(card.getByRole('img',{name:'已收藏',exact:true})).toHaveCount(0);
 await card.getByRole('button',{name:'复制密码',exact:true}).click();
 const unlock=page.getByRole('dialog',{name:'解锁密码库',exact:true});await unlock.locator('[aria-label="主密码"] input').fill(master);await unlock.getByRole('button',{name:'解锁',exact:true}).click();await expect(unlock).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.vaultClipboard)).toEqual(['fixture-secret']);
 await expect(card.getByRole('button',{name:'密码已复制',exact:true})).toBeVisible();
 await expect(page.getByRole('dialog',{name:'密码记录',exact:true})).toHaveCount(0);
 await expect(card).not.toContainText('fixture-secret');await expect(card).not.toContainText('fixture-user');
 await expect(page.locator('uni-toast')).toBeHidden();
 await expect(card.getByRole('button',{name:'复制密码',exact:true})).toBeVisible();
 const readsBeforeEdit=listReads;
 await card.locator('.vault-title').click();
 const form=page.getByRole('dialog',{name:'密码记录',exact:true});
 const save=form.getByRole('button',{name:'保存',exact:true});
 const title=form.getByRole('textbox',{name:'标题',exact:true});
 const secret=form.locator('[aria-label="密码"] input');
 const showPassword=form.getByRole('button',{name:'显示密码',exact:true});
 const hidePassword=form.getByRole('button',{name:'隐藏密码',exact:true});
 const remark=form.getByRole('textbox',{name:'备注',exact:true});
 let pendingHeight;
 try {
  await expect(form.getByRole('status',{name:'正在打开密码记录'}).locator('.loading-spinner')).toBeInViewport();
  await expect(form.locator('.form-skeleton')).toHaveCount(0);
  await expect(title).toHaveValue(row.title);
  for (const input of [title, secret, remark]) await expect(input).toBeDisabled();
  await expect(secret).toHaveValue('');
  await expect(showPassword).toBeDisabled();
  await expect(remark).toHaveValue('');
  await expect(save).toBeDisabled();
  await expect(form.getByRole('button',{name:'密码生成器',exact:true})).toBeDisabled();
  await expect(form.getByRole('button',{name:'取消',exact:true})).toBeInViewport();
  await waitForMotion(page);
  pendingHeight=(await form.boundingBox()).height;
  await page.screenshot({path:info.outputPath('vault-opening.png')});
 } finally { releaseDetail(); }
 await expect(form.getByRole('alert')).toContainText('模拟详情读取失败');
 const retry=form.getByRole('button',{name:'重试',exact:true});
 await retry.click();
 await expect(form.getByRole('alert')).toContainText('这条记录无法解密');
 await expect(form.getByRole('button',{name:'保存',exact:true})).toHaveCount(0);
 await retry.click();
 await expect(save).toBeEnabled();
 await expect(secret).toHaveValue('fixture-secret');
 await expect(form.getByRole('status',{name:'正在打开密码记录'})).toHaveCount(0);
 await expect.poll(async()=>Math.abs((await form.boundingBox()).height-pendingHeight)).toBeLessThan(2);
 await expect(secret).toHaveAttribute('type','password');
 await expect(secret).toHaveCSS('font-size',roles['password-mask'].size+'px');
 await expect(showPassword).toBeInViewport({ratio:1});
 await expect(form.getByRole('switch',{name:'收藏密码'})).toBeInViewport({ratio:1});
 await page.screenshot({path:info.outputPath('vault-ready.png')});
 await secret.fill('typed-fixture');
 await expect(secret).toBeFocused();
 await expect(secret).toHaveCSS('font-size',roles['password-mask'].size+'px');
 await showPassword.click();
 await expect(secret).toHaveAttribute('type','text');
 await expect(secret).toHaveCSS('font-size',roles.body.size+'px');
 await expect(secret).toHaveValue('typed-fixture');
 await hidePassword.click();
 await expect(secret).toHaveAttribute('type','password');
 await expect(secret).toHaveValue('typed-fixture');
 await form.getByRole('button',{name:'密码生成器',exact:true}).click();
 await form.getByRole('button',{name:'生成密码',exact:true}).click();
 await expect(secret).toHaveValue(/^.{16}$/);
 await expect(secret).toHaveAttribute('type','password');
 await form.getByRole('button',{name:'密码生成器',exact:true}).click();
 await showPassword.click();
 await expect(hidePassword).toBeVisible();
 expect(detailReads).toBe(3);
 expect(listReads).toBe(readsBeforeEdit);
 await form.getByRole('button',{name:'取消',exact:true}).click();
 await expect(form).toHaveCount(0);
 await card.focus();await page.keyboard.press('Enter');
 await expect(secret).toHaveAttribute('type','password');
 await expect(showPassword).toBeEnabled();
 await expect(form.locator('[aria-label="账号"] input')).toHaveValue('fixture-user');
 await expect(form.locator('[aria-label="备注"] textarea')).toHaveValue('fixture-remark');await remark.fill('');await form.locator('[aria-label="密码"] input').fill('changed-fixture');await form.getByRole('button',{name:'保存',exact:true}).click();
 await expect(form.getByRole('alert')).toContainText('保存失败');await expect(form.locator('[aria-label="密码"] input')).toHaveValue('changed-fixture');fail=false;await form.locator('[aria-label="收藏密码"]').click();await form.getByRole('button',{name:'保存',exact:true}).click();await expect(form).toHaveCount(0);
 expect(writes).toHaveLength(2);expect(writes.at(-1).remark).toBeNull();expect(decrypt(writes.at(-1).password)).toBe('changed-fixture');expect(writes.at(-1).salt).toBe(salt);
 expect(decrypt(writes.at(-1).previousPassword)).toBe('fixture-secret');
 expect(decrypt(writes.at(-1).previousRemark,'remark')).toBe('fixture-remark');
 expect(writes.at(-1)).not.toHaveProperty('username');
 expect(row.username).toBe('fixture-user');
 await expect(card.getByRole('img',{name:'已收藏',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'新增密码',exact:true}).click();
 await form.locator('[aria-label="标题"] input').fill('模拟新增');
 await form.locator('[aria-label="密码"] input').fill('fixture-new');
 await form.getByRole('button',{name:'保存',exact:true}).click();
 await expect(form.getByRole('alert')).toContainText('模拟回执丢失');
 await form.getByRole('button',{name:'保存',exact:true}).click();
 await expect(form).toHaveCount(0);
 expect(creates).toHaveLength(2);
 expect(creates[1]).toEqual(creates[0]);
 await page.goto('/#/pages/life/index');await page.goto('/#/pages/vault/index');await expect(page.getByRole('button',{name:'解锁',exact:true})).toBeVisible();await expect(page.getByText('fixture-user',{exact:true})).toHaveCount(0);
 await card.click();await unlock.locator('[aria-label="主密码"] input').fill(master);await unlock.getByRole('button',{name:'解锁',exact:true}).click();await expect(form).toBeVisible();
 await form.getByRole('button',{name:'删除密码',exact:true}).click();
 const confirmation=page.getByRole('dialog',{name:'删除密码',exact:true});await expect(confirmation).toBeVisible();await confirmation.getByRole('button',{name:'确定',exact:true}).click();
 await expect(form).toHaveCount(0);await expect(card).toHaveCount(0);await expect(page.getByText('暂无密码记录',{exact:true})).toBeVisible();expect(deleted).toBe(true);
});
