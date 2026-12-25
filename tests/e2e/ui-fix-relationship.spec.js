const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const success = data => ({ json: { code: 0, message: null, data } });
const sessionFixtures = {
  'GET /api/auth/secondary-lock/menus': success([]),
  'GET /api/menu/visuals': success({ menus: [], cards: {}, bindingRequiredPaths: [] }),
  'GET /api/user/info': success({ id: '1', accountUsername: 'fixture', nickname: '模拟用户' }),
};
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}

const universityId = '240000000000000003';
const companies = [
  { name: '模拟科技公司', startDate: '2021-03-12', endDate: '2022-09-30', ongoing: false },
  { name: '用于检查公司长名称换行的模拟信息技术有限公司华东地区研发分公司', startDate: '2023-01-16', endDate: null, ongoing: true },
];
const person = {
  id: '9223372036854775801', name: '模拟人物甲', category: '社会',
  description: '一起学习的朋友', tags: '学习,运动', birthday: '1994-03-12',
  phone: '13800000000', email: 'example@example.com', undergraduateSchool: '模拟大学', undergraduateSchoolId: universityId,
  socialLinks: 'https://example.com/profile', notes: '用于界面验证的模拟备注', companies,
  relationships: [{
    id: '9223372036854775803', target: { id: '9223372036854775802', name: '模拟人物乙' },
    relationType: '朋友', direction: '双向', description: '模拟关系说明', tags: '同学',
  }, {
    id: '9223372036854775805', target: { id: '9223372036854775804', name: '用于验证长姓名换行和同行操作按钮的模拟人物' },
    relationType: '同学', direction: '单向', description: '这是一条用来检查窄屏换行和操作位置的模拟关系说明。'.repeat(3),
  }, {
    id: '9223372036854775807', target: { id: '9223372036854775806', name: '模拟人物丁' },
    relationType: '同事', direction: '双向',
  }],
};
const graph = {
  nodes: [{ id: person.id, name: person.name, category: person.category },
    ...person.relationships.map(item => ({ ...item.target, category: '社会' }))],
  edges: person.relationships.map(item => ({
    source: person.id, target: item.target.id, relationType: item.relationType, direction: item.direction,
  })),
};

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`relationship loading and detail at ${width} with app ${theme} opposite system`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    await page.addInitScript(value => {
      localStorage.setItem('aio-life-mobile.access-token.v1', 'relationship-visual-fixture');
      localStorage.setItem('aio-life-mobile.theme.v1', value);
    }, theme);
    const initial = gate(), detail = gate(), school = gate();
    apiMock({
      ...sessionFixtures,
      'GET /api/relationships/graph': async () => { await initial.promise; return success(graph); },
      [`GET /api/relationships/persons/${person.id}`]: async () => { await detail.promise; return success(person); },
      [`GET /api/relationships/universities/${universityId}`]: async () => {
        await school.promise;
        return success({
          id: universityId, name: person.undergraduateSchool,
          people: [
            { id: person.id, name: person.name, stages: ['本科'] },
            { ...person.relationships[0].target, stages: ['本科', '硕士'] },
            { ...person.relationships[1].target, stages: ['硕士', '博士'] },
            { ...person.relationships[2].target, stages: ['博士'] },
          ],
        });
      },
      [`GET /api/relationships/persons/${person.relationships[0].target.id}`]: success({
        ...person.relationships[0].target, companies: [], relationships: [],
      }),
    });
    try {
      await page.goto('/#/pages/relationship/index');
      const canvas = page.locator('.preview-body');
      const search = page.getByRole('button', { name: '展开人物搜索', exact: true });
      const add = page.getByRole('button', { name: '新增人物', exact: true });
      const spinner = page.getByRole('status', { name: '正在加载关系图谱', exact: true }).locator('.loading-spinner');
      await expect(spinner).toBeVisible();
      await waitForMotion(page);
      const [bounds, searchBounds, addBounds] = await Promise.all([canvas, search, add].map(locator => stableBox(locator)));
      expect(await spinner.evaluate(element => element.offsetWidth)).toBeLessThanOrEqual(32);
      const ring = await spinner.boundingBox();
      expect(ring.x + ring.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 0);
      expect(ring.y + ring.height / 2).toBeCloseTo(bounds.y + bounds.height / 2, 0);
      await page.screenshot({ path: `artifacts/relationship-loading/loading-${width}-${theme}.png` });
      initial.release();
      await expect(spinner).toHaveCount(0);
      await expect(page.getByRole('button', { name: person.name, exact: true })).toBeVisible();
      expect(await stableBox(canvas)).toEqual(bounds);
      expect(await stableBox(search)).toEqual(searchBounds);
      expect(await stableBox(add)).toEqual(addBounds);

      const node = page.getByRole('button', { name: person.name, exact: true });
      await node.click();
      await page.getByRole('button', { name: '查看' + person.name + '的资料', exact: true }).click();
      await expect(page).toHaveURL(/relationship\/person\?id=/);
      await expect(page.getByRole('status', { name: '正在加载人物详情', exact: true })).toBeVisible();
      detail.release();
      const profile = page.getByRole('button', { name: '编辑人物', exact: true });
      await expect(profile).toContainText(person.name);
      await expect(profile).toContainText(person.description);
      const companyList = page.locator('.company-list');
      await expect(companyList).toContainText(companies[0].name);
      await expect(companyList).toContainText('2021-03-12 至 2022-09-30');
      await expect(companyList).toContainText(companies[1].name);
      await expect(companyList).toContainText('2023-01-16 至今');
      for (const label of ['标签', '生日', '电话', '邮箱', '本科学校', '社交链接', '备注']) {
        await expect(page.locator('.profile-fields .profile-label').filter({ hasText: label })).toHaveCount(1);
      }
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const row = page.getByRole('button', { name: '编辑关系：模拟人物乙', exact: true });
      await expect(row).toContainText('朋友 · 双向');
      await expect(row).toContainText('模拟关系说明');
      await expect(row).toContainText('同学');
      await waitForMotion(page);
      expect((await stableBox(row)).height).toBeGreaterThanOrEqual(44);
      const details = page.locator('.profile-body');
      const contrasts = await details.evaluate(el => {
        const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
        const luminance = channels => channels.map(value => {
          const n = value / 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
        return Array.from(el.querySelectorAll('.profile-ink, .profile-label, .profile-caption')).map(node => {
          const card = node.closest('.profile-card');
          if (!card) return 21;
          const background = luminance(rgb(getComputedStyle(card).backgroundColor));
          const foreground = luminance(rgb(getComputedStyle(node).color));
          return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
        });
      });
      expect(contrasts.length).toBeGreaterThan(10);
      expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(4.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `artifacts/relationship-person/detail-${width}-${theme}.png` });
      await row.click();
      const editor = page.getByRole('dialog', { name: '关系', exact: true });
      await expect(editor.getByRole('button', { name: '保存', exact: true })).toBeVisible();
      await editor.getByRole('button', { name: '删除关系', exact: true }).click();
      const confirmation = page.getByRole('dialog', { name: '删除关系', exact: true });
      await expect(confirmation.getByText('确定删除关系？', { exact: true })).toBeVisible();
      await confirmation.getByRole('button', { name: '取消', exact: true }).click();
      await editor.getByRole('button', { name: '取消', exact: true }).click();
      await expect(editor).toHaveCount(0);
      await expect(row).toBeVisible();
      await page.getByRole('button', { name: person.undergraduateSchool, exact: true }).click();
      const schoolDialog = page.getByRole('dialog', { name: person.undergraduateSchool, exact: true });
      await expect(schoolDialog.getByRole('status', { name: '正在加载关联人物', exact: true })).toBeVisible();
      school.release();
      const member = schoolDialog.getByRole('button', { name: /模拟人物乙/ });
      await expect(member).toContainText('本科 · 硕士');
      await waitForMotion(page);
      const [title, close, name, stages, last] = await Promise.all([
        schoolDialog.getByRole('heading', { name: person.undergraduateSchool }),
        schoolDialog.getByRole('button', { name: '关闭', exact: true }),
        member.locator('.profile-value'),
        member.locator('.school-stage'),
        schoolDialog.getByRole('button', { name: /模拟人物丁/ }),
      ].map(locator => stableBox(locator)));
      expect(title.y + title.height / 2).toBeCloseTo(close.y + close.height / 2, 0);
      expect(name.y + name.height / 2).toBeCloseTo(stages.y + stages.height / 2, 0);
      expect(name.x).toBeCloseTo(title.x, 0);
      expect(stages.x + stages.width).toBeCloseTo(last.x + last.width, 0);
      expect(last.height).toBeGreaterThanOrEqual(spacing.controlMin);
      const dialog = await schoolDialog.boundingBox();
      expect(last.y + last.height).toBeLessThanOrEqual(dialog.y + dialog.height - spacing.modal);
      await page.screenshot({ path: `artifacts/relationship-person/university-${width}-${theme}.png` });
      await member.click();
      await expect(page).toHaveURL(new RegExp('id=' + person.relationships[0].target.id + '$'));
      await expect(profile).toContainText(person.relationships[0].target.name);
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await expect(profile).toContainText(person.name);
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await expect(page).toHaveURL(/relationship\/index$/);
    } finally {
      initial.release();
      detail.release();
      school.release();
    }
  });
}

test('学校名单失败重试后按内容增高，超出可用高度时可滚到最后一人', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'school-fixture'));
  let attempts = 0;
  const people = Array.from({ length: 25 }, (_, index) => ({
    id: String(1000 + index), name: '模拟校友' + index, stages: ['本科', '硕士', '博士'],
  }));
  apiMock({
    ...sessionFixtures,
    [`GET /api/relationships/persons/${person.id}`]: success(person),
    [`GET /api/relationships/universities/${universityId}`]: () => ++attempts === 1
      ? { json: { code: 400, message: '模拟名单加载失败', data: null } }
      : success({ id: universityId, name: person.undergraduateSchool, people }),
  });
  await page.goto('/#/pages/relationship/person?id=' + person.id);
  await page.getByRole('button', { name: person.undergraduateSchool, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: person.undergraduateSchool });
  await expect(dialog.getByRole('alert')).toContainText('模拟名单加载失败');
  await dialog.getByRole('button', { name: '重试' }).click();
  const last = dialog.getByRole('button', { name: /模拟校友24/ });
  await expect(last).toBeAttached();
  await waitForMotion(page);
  expect((await stableBox(dialog)).height).toBeCloseTo(page.viewportSize().height - 2 * spacing.overlayBlock, 0);
  await expect(last).not.toBeInViewport();
  await dialog.hover();
  await page.mouse.wheel(0, people.length * spacing.controlMin);
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(attempts).toBe(2);
});

test('person edit saves ongoing and unknown end dates as separate states', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'company-edit-fixture'));
  const endpoint = '/api/relationships/persons/' + person.id;
  const updatedCompanies = [
    { ...companies[0], endDate: null, ongoing: true },
    { ...companies[1], ongoing: false },
    { name: '新公司', startDate: null, endDate: null, ongoing: true },
  ];
  let currentPerson = person;
  apiMock({
    ...sessionFixtures,
    ['GET ' + endpoint]: () => success(currentPerson),
    ['PUT ' + endpoint]: request => {
      expect(request.postDataJSON().companies).toEqual(updatedCompanies);
      currentPerson = { ...person, companies: updatedCompanies };
      return success(currentPerson);
    },
  });

  await page.goto('/#/pages/relationship/person?id=' + person.id);
  await page.getByRole('button', { name: '编辑人物', exact: true }).click();
  const form = page.getByRole('region', { name: '编辑人物', exact: true });
  const names = form.getByRole('textbox', { name: '公司名称', exact: true });
  await expect(names.nth(0)).toHaveValue(companies[0].name);
  await expect(names.nth(1)).toHaveValue(companies[1].name);

  const endDates = form.getByRole('button', { name: '结束日期', exact: true });
  await endDates.first().click();
  const calendar = page.getByRole('dialog', { name: '结束日期日历', exact: true });
  await expect(calendar.getByRole('button', { name: '今天', exact: true })).toBeVisible();
  await expect(calendar.getByText('结束日期', { exact: true })).toHaveCount(0);
  await waitForMotion(page);
  const [today, ongoing, clear] = await Promise.all(['今天', '至今', '清除'].map(name =>
    stableBox(calendar.getByRole('button', { name, exact: true }))));
  expect(ongoing.y).toBeCloseTo(today.y, 0);
  expect(clear.y).toBeCloseTo(today.y, 0);
  expect(today.x + today.width).toBeLessThanOrEqual(ongoing.x);
  expect(ongoing.x + ongoing.width).toBeLessThanOrEqual(clear.x);
  await calendar.getByRole('button', { name: '至今', exact: true }).click();
  await expect(calendar).toHaveCount(0);
  await expect(endDates.first()).toContainText('至今');

  await endDates.nth(1).click();
  await calendar.getByRole('button', { name: '清除', exact: true }).click();
  await expect(calendar).toHaveCount(0);
  await expect(endDates.nth(1)).toContainText('请选择日期');
  await form.getByRole('button', { name: '新增公司', exact: true }).click();
  await expect(names).toHaveCount(3);
  await names.nth(2).fill(updatedCompanies[2].name);
  await endDates.nth(2).click();
  await expect(calendar).toBeVisible();
  await expect(calendar.getByRole('button', { name: '清除', exact: true })).toHaveCount(0);
  await calendar.getByRole('button', { name: '至今', exact: true }).click();
  await expect(calendar).toHaveCount(0);
  await waitForMotion(page);
  await page.screenshot({ path: 'artifacts/relationship-person/company-editor-390-light.png' });
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page).toHaveURL(/relationship\/person\?id=/);
  const entries = page.locator('.company-entry');
  await expect(entries.nth(0)).toContainText('2021-03-12 至今');
  await expect(entries.nth(1)).toContainText('开始于 2023-01-16');
  await expect(entries.nth(1)).not.toContainText('至今');
  await expect(entries.nth(2).locator('.profile-caption')).toHaveText('至今');
});

test('relationship retry and refresh keep the graph canvas and empty state stable', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'relationship-retry-fixture'));
  const failure = { json: { code: 1, message: '模拟图谱加载失败', data: null } };
  const responses = [
    { ...gate(), response: failure },
    { ...gate(), response: success({ nodes: [], edges: [] }) },
    { ...gate(), response: failure },
    { ...gate(), response: success({ nodes: [graph.nodes[0]], edges: [] }) },
  ];
  let reads = 0;
  apiMock({
    ...sessionFixtures,
    'GET /api/relationships/graph': async () => {
      const next = responses[reads++];
      await next.promise;
      return next.response;
    },
    'GET /api/relationships/universities/search': request => {
      expect(new URL(request.url()).searchParams.get('keyword')).toBe('模拟');
      return success([{ id: universityId, name: person.undergraduateSchool }]);
    },
    'POST /api/relationships/persons': request => {
      expect(request.postDataJSON()).toMatchObject({
        name: person.name, undergraduateSchool: person.undergraduateSchool, undergraduateSchoolId: universityId,
      });
      return success(person);
    },
  });
  try {
    await page.goto('/#/pages/relationship/index');
    const canvas = page.locator('.preview-body');
    const bounds = await stableBox(canvas);
    const initial = page.getByRole('status', { name: '正在加载关系图谱', exact: true });
    const updating = page.getByRole('status', { name: '正在更新内容', exact: true });
    const retry = page.getByRole('button', { name: '重试', exact: true });
    const empty = page.getByText('暂无人物', { exact: true });
    await expect(initial).toBeVisible();
    responses[0].release();
    await expect(page.getByText('模拟图谱加载失败', { exact: true })).toBeVisible();
    await retry.click();
    await expect(initial).toBeVisible();
    responses[1].release();
    await expect(empty).toBeVisible();
    const emptyBounds = await stableBox(empty);
    await page.getByRole('button', { name: '新增人物', exact: true }).click();
    await expect(page).toHaveURL(/relationship\/person-edit$/);
    const form = page.getByRole('region', { name: '新增人物', exact: true });
    await expect(form.getByRole('textbox', { name: '电话', exact: true })).toBeVisible();
    await expect(form.getByRole('textbox', { name: '博士学校', exact: true })).toBeVisible();
    await expect(form.getByRole('textbox', { name: '备注', exact: true })).toBeVisible();
    await form.getByRole('textbox', { name: '姓名', exact: true }).fill(person.name);
    const schoolInput = form.getByRole('textbox', { name: '本科学校', exact: true });
    await schoolInput.fill('模拟');
    await form.getByRole('button', { name: person.undergraduateSchool, exact: true }).click();
    await expect(schoolInput).toHaveValue(person.undergraduateSchool);
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page).toHaveURL(/relationship\/index$/);
    await expect(form).toHaveCount(0);
    await expect(updating).toBeVisible();
    await waitForMotion(page);
    const marker = await stableBox(updating);
    expect(marker.x + marker.width).toBeLessThan(bounds.x + bounds.width / 2);
    expect(marker.y + marker.height).toBeLessThan(bounds.y + bounds.height / 2);
    expect(await stableBox(empty)).toEqual(emptyBounds);
    await page.screenshot({ path: 'artifacts/relationship-loading/empty-refresh.png' });
    responses[2].release();
    await expect(retry).toBeVisible();
    expect(await stableBox(empty)).toEqual(emptyBounds);
    await retry.click();
    await expect(updating).toBeVisible();
    responses[3].release();
    await expect(page.getByRole('button', { name: person.name, exact: true })).toBeVisible();
    await expect(empty).toHaveCount(0);
    expect(await stableBox(canvas)).toEqual(bounds);
    expect(reads).toBe(responses.length);
  } finally {
    for (const response of responses) response.release();
  }
});

test('关系图谱手动解锁后刷新恢复，父锁先到期时收起内容', async ({ page, apiMock }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 440, height: 956 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'menu-restore-fixture'));
  let checks = 0, verifies = 0;
  const locked = page.getByRole('button', { name: '解锁页面', exact: true });
  const node = page.getByRole('button', { name: person.name, exact: true });
  const modal = page.getByRole('dialog', { name: '解锁菜单', exact: true });
  apiMock({
    ...sessionFixtures,
    'GET /api/auth/secondary-lock/menus': success(['parent', 'graph']),
    'GET /api/menu/all': success([{ path: '/group', meta: { menuId: 'parent' }, children: [
      { path: '/relationship', meta: { menuId: 'graph' } },
    ] }]),
    'GET /api/auth/secondary-lock/unlocks': () => {
      checks++;
      return success(verifies ? { '/group': 120000, '/relationship': 300000 } : {});
    },
    'POST /api/auth/secondary-verify': request => {
      expect(request.postDataJSON().menuPath).toBe('/relationship');
      verifies++;
      return success({ menuPath: '/relationship' });
    },
    'GET /api/relationships/graph': success(graph),
  });
  await page.goto('/#/pages/relationship/index');
  await expect(locked).toBeVisible();
  await expect(node).toHaveCount(0);
  await locked.click();
  await modal.locator('input').fill('001234');
  await modal.getByRole('button', { name: '确认密码', exact: true }).click();
  await expect(node).toBeVisible();
  await page.reload();
  await expect(node).toBeVisible();
  await expect(locked).toHaveCount(0);
  await expect(modal).toHaveCount(0);
  expect(checks).toBe(2);
  expect(verifies).toBe(1);
  await page.clock.fastForward(120000);
  await expect(locked).toBeVisible();
  await expect(node).toHaveCount(0);
});

test('刷新时业务先要求二级密码，验证后恢复父菜单锁且忽略旧状态响应', async ({ page, apiMock }) => {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'menu-restore-fixture'));
  const started = gate(), stale = gate();
  let verified = false, reads = 0;
  apiMock({
    ...sessionFixtures,
    'GET /api/auth/secondary-lock/menus': success(['group']),
    'GET /api/menu/all': success([{ path: '/group', meta: { menuId: 'group' }, children: [
      { path: '/relationship', meta: { menuId: 'graph' } },
    ] }]),
    'GET /api/auth/secondary-lock/unlocks': async () => {
      if (verified) return success({ '/group': 1500000 });
      started.release();
      await stale.promise;
      return success({});
    },
    'POST /api/auth/secondary-verify': request => {
      expect(request.postDataJSON().menuPath).toBe('/group');
      verified = true;
      return success({ menuPath: '/group' });
    },
    'GET /api/relationships/graph': async () => {
      reads++;
      await started.promise;
      return verified ? success(graph) : { json: { code: 2001, message: '需要二级密码验证', data: { menuPath: '/group' } } };
    },
  });
  const modal = page.getByRole('dialog', { name: '解锁菜单', exact: true });
  try {
    await page.goto('/#/pages/relationship/index');
    await modal.locator('input').fill('001234');
    await modal.getByRole('button', { name: '确认密码', exact: true }).click();
    await expect(modal).toHaveCount(0);
    const previous = page.waitForResponse(response => response.url().endsWith('/auth/secondary-lock/unlocks') && response.status() === 200);
    stale.release();
    await previous;
    await expect(page.getByRole('button', { name: person.name, exact: true })).toBeVisible();
    expect(reads).toBe(2);
  } finally {
    stale.release();
  }
});
