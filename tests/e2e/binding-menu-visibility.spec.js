const { test, expect } = require('./support/test');

const ok = data => ({ json: { code: 0, message: null, data } });
const github = { id: '1401', title: 'GitHub', path: '/coding/github' };
const leetcode = { id: '1402', title: 'LeetCode', path: '/coding/leetcode' };
const other = { id: '1501', title: '阅读', path: '/record/read' };
const account = { id: '9223372036854775807', platform: 'github', platformUsername: 'fixture-user' };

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
    .getByRole('button', { name: '解除绑定', exact: true }).click();
  await expect(page.getByText('还没有绑定账号', { exact: true })).toBeVisible();

  await page.goto('/#/pages/life/index');
  await expect(page.getByRole('button', { name: '阅读', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'GitHub', exact: true })).toHaveCount(0);
  await expect(page.getByText('编程', { exact: true })).toHaveCount(0);
});
