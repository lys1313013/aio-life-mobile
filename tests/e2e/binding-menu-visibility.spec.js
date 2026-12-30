const { test, expect } = require('./support/test');

const ok = data => ({ json: { code: 0, message: null, data } });
const github = { id: '1401', title: 'GitHub', path: '/coding/github' };
const leetcode = { id: '1402', title: 'LeetCode', path: '/coding/leetcode' };
const other = { id: '1501', title: '阅读', path: '/record/read' };
const account = { id: '9223372036854775807', platform: 'github', enabled: true, platformUsername: 'fixture-user' };

test('未绑定 GitHub 时直达提示绑定，保存与解绑后同步更新全部目录', async ({ page, apiMock }) => {
  let bound = false;
  let restrictions = 0;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'binding-menu-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟账号', roles: ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': () => {
      restrictions++;
      return ok({
        menus: [], cards: {},
        bindingRequiredPaths: bound ? [leetcode.path] : [github.path, leetcode.path],
      });
    },
    'GET /api/menu/preferences': () => ok({
      hiddenMenuIds: [],
      menus: [other, ...(bound ? [{ id: '1400', title: '编程', children: [github] }] : [])],
    }),
    'GET /api/quick-nav/candidates': () => ok([other, ...(bound ? [github] : [])]
      .map(({ id, ...menu }) => ({ menuId: id, ...menu }))),
    'GET /api/userbinds/list': () => ok(bound ? [account] : []),
    'POST /api/userbinds': request => {
      expect(request.postDataJSON()).toEqual({ platform: account.platform, platformUsername: account.platformUsername });
      bound = true;
      return ok(true);
    },
    [`DELETE /api/userbinds/${account.id}`]: () => {
      bound = false;
      return ok(true);
    },
  });

  await page.goto('/#/pages/coding/github');
  await page.getByRole('button', { name: '去绑定账号', exact: true }).click();
  await expect(page).toHaveURL(/\/pages\/profile-settings\/bindings$/);
  await page.getByRole('button', { name: '绑定第一个账号', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '绑定账号', exact: true });
  await editor.getByRole('textbox', { name: '账号 / 用户名', exact: true }).fill(account.platformUsername);
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '编辑GitHub绑定', exact: true })).toBeVisible();
  await expect.poll(() => restrictions).toBeGreaterThan(1);

  await page.goto('/#/pages/life/index');
  await expect(page.getByRole('button', { name: 'GitHub', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'LeetCode', exact: true })).toHaveCount(0);
  await expect(page.getByText('编程', { exact: true })).toBeVisible();

  await page.goto('/#/pages/profile-settings/bindings');
  await page.getByRole('button', { name: '解除GitHub绑定', exact: true }).click();
  await page.getByRole('dialog', { name: '解除账号绑定', exact: true })
    .getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByText('还没有绑定账号', { exact: true })).toBeVisible();

  await page.goto('/#/pages/life/index');
  await expect(page.getByRole('button', { name: '阅读', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'GitHub', exact: true })).toHaveCount(0);
  await expect(page.getByText('编程', { exact: true })).toHaveCount(0);
});

test('扇贝旧绑定可补填并验证 API Key，保存失败时保留表单', async ({ page, apiMock }, info) => {
  const id = '9223372036854775807';
  const key = 'fixture-shanbay-key';
  const requestBody = { id, platform: 'shanbay', accessToken: key };
  let saved = false;
  let verified = false;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'shanbay-binding-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟账号', roles: ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/userbinds/list': () => ok([{ id, platform: 'shanbay', enabled: true, platformUsername: saved ? 'fixture-learner' : 'legacy-id' }]),
    'POST /api/userbinds/verify': request => {
      expect(request.postDataJSON()).toEqual(requestBody);
      verified = true;
      return ok({ accountName: 'fixture-learner' });
    },
    'PUT /api/userbinds': request => {
      if (!request.postDataJSON().accessToken) {
        expect(request.postDataJSON()).toEqual({ id, platform: 'shanbay' });
        return { json: { code: 1, message: '请填写扇贝 API Key', data: null } };
      }
      expect(request.postDataJSON()).toEqual(requestBody);
      saved = true;
      return ok(true);
    },
  });

  await page.goto('/#/pages/profile-settings/bindings');
  const edit = page.getByRole('button', { name: '编辑扇贝单词绑定', exact: true });
  await edit.click();
  const editor = page.getByRole('dialog', { name: '绑定账号', exact: true });
  const input = editor.locator('[aria-label="API Key"] input');
  await expect(editor.getByRole('textbox', { name: '账号 / 用户名', exact: true })).toHaveCount(0);
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor.getByRole('alert')).toHaveText('请填写扇贝 API Key');
  await editor.getByRole('button', { name: '填写说明', exact: true }).click();
  await expect(editor.getByText(/web\.shanbay\.com\/web\/main\/skill/)).toBeVisible();
  for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await expect(input).toBeVisible();
    await page.screenshot({ path: info.outputPath(`shanbay-binding-${width}-${theme}.png`) });
  }
  await input.fill(key);
  await editor.getByRole('button', { name: '验证', exact: true }).click();
  await expect(page.locator('uni-toast')).toHaveText('验证成功 · fixture-learner');
  expect(verified).toBe(true);
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(edit).toContainText('fixture-learner');
  await edit.click();
  await expect(input).toHaveValue('');
});

test('停用绑定可恢复，新增只列出未绑定平台，切换失败仅回退本行', async ({ page, apiMock }, info) => {
  const { waitForMotion } = require('./support/motion');
  const rows = [{ ...account }, { id: '92', platform: 'shanbay', enabled: true }];
  const writes = [];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let menuReads = 0;
  apiMock({
    'GET /api/user/info': ok({ id: '7', nickname: '模拟账号', roles: [] }),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': () => {
      menuReads++;
      return ok({ menus: [], cards: {}, bindingRequiredPaths: rows[0].enabled ? [] : [github.path] });
    },
    'GET /api/userbinds/list': request => {
      expect(new URL(request.url()).searchParams.get('includeDisabled')).toBe('true');
      return ok(rows);
    },
    [`PUT /api/userbinds/${account.id}/enabled`]: async request => {
      writes.push(request.postDataJSON());
      await pending;
      rows[0].enabled = request.postDataJSON().enabled;
      return ok(true);
    },
    'PUT /api/userbinds/92/enabled': request => {
      expect(request.postDataJSON()).toEqual({ enabled: false });
      return { json: { code: 1, message: '模拟停用失败', data: null } };
    },
    [`DELETE /api/userbinds/${account.id}`]: () => ok(true),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'binding-fixture'));
  await page.goto('/#/pages/profile/index');
  const button = name => page.getByRole('button', { name, exact: true });
  const githubSwitch = page.getByRole('switch', { name: '启用GitHub绑定' });
  const shanbaySwitch = page.getByRole('switch', { name: '启用扇贝单词绑定' });
  const shot = async name => {
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath(name + '.png') });
  };
  await button('账号绑定').click();
  await expect(button('编辑扇贝单词绑定')).toContainText('已绑定');
  await expect(githubSwitch).toBeChecked();
  const before = menuReads;
  try {
    await githubSwitch.click();
    await expect(githubSwitch).not.toBeChecked();
    await expect(button('解除GitHub绑定')).toBeDisabled();
    await githubSwitch.click();
    await shanbaySwitch.click();
    await expect(page.locator('uni-toast')).toHaveText('模拟停用失败');
    await expect(shanbaySwitch).toBeChecked();
    await expect(githubSwitch).not.toBeChecked();
    expect(writes).toEqual([{ enabled: false }]);
  } finally {
    release();
  }
  await expect.poll(() => menuReads).toBeGreaterThan(before);
  await page.reload();
  await expect(githubSwitch).toHaveAttribute('aria-checked', 'false');
  await shot('bindings-dark');
  await button('编辑GitHub绑定').click();
  await expect(page.locator('.binding-account-input input')).toHaveValue(account.platformUsername);
  await shot('edit-dark');
  await button('取消').click();
  await button('新增绑定').click();
  await expect(button('平台')).toContainText('LeetCode');
  await shot('add-dark');
  await button('平台').click();
  const picker = page.getByRole('dialog', { name: '选择平台' });
  await expect(picker.locator('[aria-pressed]')).toHaveText(['LeetCode', 'CSDN', '多邻国', '豆瓣', '微信读书']);
  await shot('platforms-dark');
  await picker.getByRole('button', { name: 'CSDN' }).click();
  await button('取消').click();
  await githubSwitch.click();
  await expect.poll(() => rows[0].enabled).toBe(true);
  await expect(githubSwitch).toBeChecked();
  expect(writes).toEqual([{ enabled: false }, { enabled: true }]);

  rows.push(...['leetcode', 'csdn', 'duolingo', 'douban', 'weread']
    .map((platform, i) => ({ id: String(101 + i), platform, enabled: true })));
  await page.reload();
  await expect(page.getByRole('switch')).toHaveCount(7);
  await expect(button('新增绑定')).toHaveCount(0);
  await button('解除GitHub绑定').click();
  await button('确定').click();
  await button('新增绑定').click();
  await expect(button('平台')).toContainText('GitHub');
  await button('平台').click();
  await expect(picker.locator('[aria-pressed]')).toHaveText(['GitHub']);
});
