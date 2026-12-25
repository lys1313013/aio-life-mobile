const { test, expect } = require('./support/test');
const { expectRowActions } = require('./support/row-action-menu');
const { waitForMotion } = require('./support/motion');
const { expectPhoneConfirmation } = require('./support/confirmation');
const { stableBox } = require('./support/geometry');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');

const success = data => ({ json: { code: 0, message: null, data } });
const failure = message => ({ json: { code: 1, message, data: null } });
const sessionFixtures = {
  'GET /api/auth/secondary-lock/menus': success([]),
  'GET /api/menu/visuals': success({ menus: [], cards: {}, bindingRequiredPaths: [] }),
  'GET /api/user/info': success({ id: '1', accountUsername: 'fixture', nickname: '模拟用户' }),
};
const firstId = '9223372036854775801';
const secondId = '9223372036854775802';
const thirdId = '9223372036854775803';

async function setup(page, width, theme) {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(value => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'card-relationship-fixture');
    localStorage.setItem('aio-life-mobile.theme.v1', value);
  }, theme);
}

for (const theme of ['light', 'dark']) {
  test(`目标菜单对准三点，靠边及底部完整可见 ${theme}`, async ({ page, apiMock }, info) => {
    await setup(page, 440, theme);
    const rows = [
      ['旅行储蓄', 10, 0, 30000], ['读完十二本书', 6, 8, 12],
      ['坚持晨跑', 3, 4, 10], ['学会摄影', 2, 1, 3],
      ['周末徒步', 3, 3, 4], ['每月观影', 6, 6, 12],
    ].map(([title, type, currentValue, targetValue], index) => ({
      id: String(index + 1), title, type, currentValue, targetValue, status: 'in_progress', isPinned: 0,
    }));
    apiMock({ ...sessionFixtures, 'GET /api/goals': success(rows) });
    await page.goto('/#/pages/tasks/goals');
    const check = async (index, position) => {
      const name = '更多操作：' + rows[index].title;
      const trigger = page.getByRole('button', { name, exact: true });
      const menu = page.getByRole('group', { name, exact: true });
      await trigger.click();
      await expect(menu).toBeInViewport({ ratio: 1 });
      if (position === 'above') {
        // 保持菜单打开，窗口缩小后应重新测量三点的位置并翻转方向。
        await page.setViewportSize({ width: 390, height: 680 });
        await expect(menu).toBeInViewport({ ratio: 1 });
      }
      const panel = await stableBox(menu);
      const button = await trigger.boundingBox();
      const arrow = await menu.locator('.row-menu-arrow').boundingBox();
      const center = button.x + button.width / 2;
      expect(arrow.x + arrow.width / 2).toBeCloseTo(center, 0);
      expect(arrow.y + arrow.height / 2).toBeCloseTo(position === 'above' ? panel.y + panel.height : panel.y, 0);
      if (position === 'right') expect(panel.x + panel.width).toBeCloseTo(page.viewportSize().width - spacing.overlayInline, 0);
      else expect(panel.x + panel.width / 2).toBeCloseTo(center, 0);
      if (position === 'above') expect(panel.y + panel.height).toBeCloseTo(button.y - spacing.detail, 0);
      else expect(panel.y).toBeCloseTo(button.y + button.height + spacing.detail, 0);
      await page.screenshot({ path: info.outputPath('goal-menu-' + position + '.png') });
      // 分别点三点所在位置与菜单外的空白区域，均应只收起菜单。
      await page.mouse.click(position === 'right' ? spacing.page : center, button.y + button.height / 2);
      await expect(menu).toHaveCount(0);
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    };
    await check(0, 'below');
    await check(1, 'right');
    await check(4, 'above');
  });
}

test('目标菜单删除可取消，失败后重试只移除所选目标', async ({ page, apiMock }, info) => {
  await setup(page, 390, 'light');
  const record = { type: 3, status: 'in_progress', currentValue: 2, targetValue: 10 };
  const records = [
    { ...record, id: firstId, title: '模拟阅读目标', isPinned: 1 },
    { ...record, id: secondId, title: '模拟运动目标', isPinned: 0 },
  ];
  const writes = [];
  let reads = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  apiMock({
    ...sessionFixtures,
    'GET /api/goals': () => { reads++; return success(records); },
    'POST /api/goals/batchDelete': async request => {
      writes.push(request.postDataJSON());
      if (writes.length === 1) return failure('模拟删除失败');
      await pending;
      return success(null);
    },
  });
  await page.goto('/#/pages/tasks/goals');
  const more = page.getByRole('button', { name: '更多操作：模拟阅读目标' });
  const other = page.getByRole('button', { name: '更多操作：模拟运动目标' });
  const menu = page.getByRole('group', { name: '更多操作：模拟阅读目标' });
  const dialog = page.getByRole('dialog', { name: '删除', exact: true });
  const confirm = dialog.getByRole('button', { name: '确定', exact: true });
  const openDelete = async () => {
    await more.click();
    await menu.getByRole('button', { name: '删除', exact: true }).click();
    await expect(dialog).toContainText('确定删除目标“模拟阅读目标”？删除后无法恢复。');
  };
  await openDelete();
  await expectPhoneConfirmation(dialog);
  await page.screenshot({ path: info.outputPath('goal-delete.png') });
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
  await openDelete();
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText('模拟删除失败');
  try {
    await confirm.click();
    await expect(confirm).toBeDisabled();
    await expect(more).toBeDisabled();
    await expect(other).toBeEnabled();
  } finally {
    release();
  }
  await expect(more).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  await expect(other).toBeVisible();
  expect(writes).toEqual([{ idList: [firstId] }, { idList: [firstId] }]);
  expect(reads).toBe(1);
});

test('目标下拉刷新期间可跨行删除和固定，旧响应只更新未改动的字段', async ({ page, apiMock }) => {
  await setup(page, 390, 'light');
  const record = { type: 3, status: 'in_progress', currentValue: 1, targetValue: 3, isPinned: 0 };
  const reading = { ...record, id: firstId, title: '模拟阅读' };
  const running = { ...record, id: secondId, title: '模拟跑步' };
  const refresh = Promise.withResolvers();
  let reads = 0;
  apiMock({
    ...sessionFixtures,
    'GET /api/goals': async () => {
      if (++reads === 1) return success([reading, running]);
      await refresh.promise;
      return success([reading, { ...running, currentValue: 2 }]);
    },
    'POST /api/goals/batchDelete': success(null),
    [`PUT /api/goals/${secondId}/pin`]: () => success({ ...running, isPinned: 1 }),
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const first = button('更多操作：模拟阅读');
  const second = button('更多操作：模拟跑步');
  const pinned = button('编辑目标：模拟跑步').getByRole('img', { name: '已固定到首页' });
  await page.goto('/#/pages/tasks/goals');
  await expect(first).toBeEnabled();
  try {
    await pullDown(page, '.mobile-page-scroll');
    await expect.poll(() => reads).toBe(2);
    await first.click();
    await button('删除').click();
    await page.getByRole('dialog', { name: '删除', exact: true }).getByRole('button', { name: '确定' }).click();
    await expect(first).toHaveCount(0);
    await second.click();
    await button('固定到首页').click();
    await expect(pinned).toBeVisible();
    await expect(second).toBeEnabled();
  } finally {
    refresh.resolve();
  }
  await expect(button('编辑目标：模拟跑步')).toContainText('2 / 3');
  await expect(first).toHaveCount(0);
  await expect(pinned).toBeVisible();
  expect(reads).toBe(2);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  for (const [kind, route, api] of [
    ['目标', 'tasks/goals', '/api/goals'],
    ['纪念日', 'records/anniversary', '/api/anniversaryRecords'],
  ]) {
    test(`${kind}菜单固定、跨卡片并发及失败恢复 ${width} ${theme}`, async ({ page, apiMock }, info) => {
      await setup(page, width, theme);
      const record = { type: 3, status: 'in_progress', currentValue: 2, targetValue: 10, targetDate: '2026-12-08' };
      const records = [
        { ...record, id: firstId, title: '模拟' + kind + '甲', isPinned: 0 },
        { ...record, id: secondId, title: '模拟' + kind + '乙', isPinned: 1 },
      ];
      const requests = [];
      let release;
      const pending = new Promise(resolve => { release = resolve; });
      const writePin = item => async request => {
        const body = request.postDataJSON();
        requests.push({ id: item.id, ...body });
        if (item.id === firstId && requests.length === 1) {
          await pending;
          return failure('模拟固定失败');
        }
        item.isPinned = body.isPinned;
        return success(item);
      };
      apiMock({
        ...sessionFixtures,
        [`GET ${api}`]: () => success(records),
        [`PUT ${api}/${firstId}/pin`]: writePin(records[0]),
        [`PUT ${api}/${secondId}/pin`]: writePin(records[1]),
      });
      const first = page.getByRole('button', { name: '更多操作：' + records[0].title, exact: true });
      const second = page.getByRole('button', { name: '更多操作：' + records[1].title, exact: true });
      const pin = page.getByRole('button', { name: '固定到首页', exact: true });
      const unpin = page.getByRole('button', { name: '取消固定到首页', exact: true });
      const status = page.getByRole('img', { name: '已固定到首页', exact: true });
      try {
        await page.goto('/#/pages/' + route);
        await expect(first).toBeEnabled();
        await expect(status).toHaveCount(1);
        await expect(pin).toHaveCount(0);
        await expect(unpin).toHaveCount(0);
        const goal = page.getByRole('button', { name: '编辑目标：' + records[0].title, exact: true });
        const menu = page.getByRole('group', { name: '更多操作：' + records[0].title, exact: true });
        const footerLayout = () => goal.locator('.goal-dates, .progress-track, .row-menu-trigger').evaluateAll(nodes =>
          nodes.map(node => node.getBoundingClientRect().toJSON()));
        const beforeMenu = kind === '目标' ? await footerLayout() : null;
        await first.click();
        await expect(pin).toBeVisible();
        await waitForMotion(page);
        await expectRowActions(menu, ['编辑', '删除', '固定到首页']);
        if (kind === '目标') {
          expect(beforeMenu).toHaveLength(3);
          expect(await footerLayout()).toEqual(beforeMenu);
        }
        await page.screenshot({ path: info.outputPath('menu.png') });
        await pin.click();
        await expect(first).toBeDisabled();
        await expect(status).toHaveCount(2);
        const triggerBox = await first.boundingBox();
        await page.mouse.click(triggerBox.x + triggerBox.width / 2, triggerBox.y + triggerBox.height / 2);
        await expect(first).toHaveAttribute('aria-expanded', 'false');
        await expect(second).toBeEnabled();
        await second.click();
        await unpin.click();
        await expect(second).toBeEnabled();
        await expect(status).toHaveCount(1);
        await expect.poll(() => requests).toEqual([{ id: firstId, isPinned: 1 }, { id: secondId, isPinned: 0 }]);
        release();
        await expect(page.getByText('模拟固定失败', { exact: true })).toBeVisible();
        await expect(status).toHaveCount(0);
        await first.click();
        await pin.click();
        await expect(first).toBeEnabled();
        await expect(status).toHaveCount(1);
        await first.click();
        await expect(unpin).toBeVisible();
        await expectRowActions(menu, ['编辑', '删除', '取消固定到首页']);
        const actionText = await stableBox(unpin.getByText('取消固定到首页', { exact: true }));
        const deleteText = await menu.getByText('删除', { exact: true }).boundingBox();
        expect(deleteText.x).toBeCloseTo(actionText.x, 0);
        expect(actionText.height).toBeCloseTo(deleteText.height, 0);
        await unpin.press('Escape');
        await expect(unpin).toHaveCount(0);
        await expect(first).toBeFocused();
        if (kind === '纪念日') {
          await first.click();
          await menu.getByRole('button', { name: '删除', exact: true }).click();
          const confirmation = page.getByRole('dialog', { name: '删除', exact: true });
          await expect(confirmation).toContainText('删除后无法恢复');
          await confirmation.getByRole('button', { name: '取消', exact: true }).click();
          await expect(first).toBeVisible();
        } else {
          await first.click();
          await menu.getByRole('button', { name: '编辑', exact: true }).click();
          const titleField = page.getByRole('textbox', { name: '标题', exact: true });
          await expect(titleField).toHaveValue(records[0].title);
          if (width === 390) {
            await page.getByRole('button', { name: '删除目标', exact: true }).click();
            const confirmation = page.getByRole('dialog', { name: '删除目标', exact: true });
            await expectPhoneConfirmation(confirmation);
            await expect(page.getByText('模拟固定失败', { exact: true })).toBeHidden();
            await page.screenshot({ path: info.outputPath('goal-edit-delete.png') });
            await confirmation.getByRole('button', { name: '取消', exact: true }).click();
            await expect(confirmation).toHaveCount(0);
            await expect(titleField).toHaveValue(records[0].title);
          }
          await page.getByRole('button', { name: '取消', exact: true }).click();
          await expect(titleField).toBeHidden();
        }
      } finally {
        release();
      }
    });
  }

  test(`人物关联按姓名多选、部分失败只重试失败项 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await setup(page, width, theme);
    const source = { id: firstId, name: '模拟自己', category: '社会', companies: [], relationships: [] };
    const targets = [{ id: secondId, name: '模拟同学甲' }, { id: thirdId, name: '模拟同学乙' }];
    const writes = [];
    let failSecond = true;
    apiMock({
      ...sessionFixtures,
      [`GET /api/relationships/persons/${firstId}`]: () => success(source),
      'GET /api/relationships/graph': success({ nodes: [source, ...targets], edges: [] }),
      'POST /api/relationships': request => {
        const body = request.postDataJSON();
        writes.push(body);
        if (body.targetPersonId === thirdId && failSecond) {
          failSecond = false;
          return failure('模拟关联保存失败');
        }
        source.relationships.push({
          id: body.targetPersonId === secondId ? '201' : '202',
          target: targets.find(item => item.id === body.targetPersonId),
          relationType: body.relationType, direction: body.direction, description: body.description, tags: body.tags,
        });
        return success(null);
      },
      'PUT /api/relationships/201': request => {
        const body = request.postDataJSON();
        writes.push(body);
        Object.assign(source.relationships[0], body);
        return success(null);
      },
    });
    await page.goto('/#/pages/relationship/person?id=' + firstId);
    await page.getByRole('button', { name: '新增关系', exact: true }).click();
    const form = page.getByRole('dialog', { name: '关系', exact: true });
    const chooser = page.getByRole('dialog', { name: '选择关联人物', exact: true });
    const trigger = form.getByRole('button', { name: /^选择关联人物/ });
    await form.getByRole('button', { name: '关系类型', exact: true }).click();
    const types = page.getByRole('dialog', { name: '选择关系类型', exact: true });
    await types.getByRole('textbox', { name: '搜索关系类型' }).fill('同学');
    await expect(types.getByRole('button', { name: '朋友', exact: true })).toHaveCount(0);
    await types.getByRole('button', { name: '同学', exact: true }).click();
    await expect(types).toHaveCount(0);
    await expect(form.getByRole('button', { name: '关系类型', exact: true })).toContainText('同学');
    await form.getByRole('textbox', { name: '说明', exact: true }).fill('同一班级');
    await form.getByRole('textbox', { name: '标签', exact: true }).fill('模拟标签');
    await trigger.click();
    const search = chooser.getByRole('textbox', { name: '搜索人物', exact: true });
    await expect(chooser.getByRole('button', { name: source.name, exact: true })).toHaveCount(0);
    await search.fill('同学甲');
    await expect(chooser.getByRole('button', { name: targets[1].name, exact: true })).toHaveCount(0);
    await chooser.getByRole('button', { name: targets[0].name, exact: true }).click();
    await search.fill('同学乙');
    await chooser.getByRole('button', { name: targets[1].name, exact: true }).click();
    await search.fill('同学');
    await expect(chooser.getByRole('button', { pressed: true })).toHaveCount(2);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('people-picker.png') });
    await chooser.getByRole('button', { name: '完成（已选 2 人）', exact: true }).click();
    await expect(trigger).toContainText(targets.map(item => item.name).join('、'));
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(form.getByRole('alert')).toContainText('已添加 1 条关系，1 条待重试');
    await expect(trigger).toContainText(targets[1].name);
    await expect(trigger).not.toContainText(targets[0].name);
    await expect(form.getByRole('textbox', { name: '说明', exact: true })).toHaveValue('同一班级');
    await expect(form.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
    await page.screenshot({ path: info.outputPath('partial-failure.png') });
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(form).toHaveCount(0);
    const expected = { sourcePersonId: source.id, relationType: '同学', direction: '双向', description: '同一班级', tags: '模拟标签' };
    expect(writes.slice(0, 3)).toEqual(expect.arrayContaining([
      { ...expected, targetPersonId: secondId },
      { ...expected, targetPersonId: thirdId },
    ]));
    expect(writes[2]).toEqual({ ...expected, targetPersonId: thirdId });
    expect(writes.filter(item => item.targetPersonId === secondId)).toHaveLength(1);
    const firstRelation = page.getByRole('button', { name: '编辑关系：' + targets[0].name, exact: true });
    await expect(page.getByRole('button', { name: '编辑关系：' + targets[1].name, exact: true })).toBeVisible();
    await firstRelation.click();
    await expect(form.getByRole('textbox', { name: '关联人物', exact: true })).toBeDisabled();
    await form.getByRole('textbox', { name: '说明', exact: true }).fill('编辑一条关系');
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(firstRelation).toContainText('编辑一条关系');
    expect(writes[3]).toEqual({ relationType: '同学', direction: '双向', description: '编辑一条关系', tags: '模拟标签' });
  });
}
