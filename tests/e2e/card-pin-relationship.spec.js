const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');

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
        await first.click();
        await expect(pin).toBeVisible();
        await waitForMotion(page);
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
        await page.getByRole('button', { name: '取消', exact: true }).click();
        await expect(unpin).toHaveCount(0);
        if (kind === '纪念日') {
          await first.click();
          await page.getByRole('group', { name: '更多操作：' + records[0].title }).getByRole('button', { name: '删除', exact: true }).click();
          const confirmation = page.getByRole('dialog', { name: '删除', exact: true });
          await expect(confirmation).toContainText('删除后无法恢复');
          await confirmation.getByRole('button', { name: '取消', exact: true }).click();
          await expect(first).toBeVisible();
        } else {
          await first.click();
          await page.getByRole('group', { name: '更多操作：' + records[0].title }).getByRole('button', { name: '编辑', exact: true }).click();
          const titleField = page.getByRole('textbox', { name: '标题', exact: true });
          await expect(titleField).toHaveValue(records[0].title);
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
    const relationType = form.locator('uni-picker[aria-label="关系类型"]');
    await relationType.click();
    const menuType = page.locator('.uni-picker-select:visible');
    const wheelType = page.locator('.uni-picker-view-group:visible');
    await expect(menuType.or(wheelType)).toBeVisible();
    if (await menuType.isVisible()) {
      await menuType.getByText('同学', { exact: true }).click();
    } else {
      const indicator = wheelType.locator('.uni-picker-view-indicator');
      await wheelType.hover();
      for (const label of ['挚友', '同学']) {
        await page.mouse.wheel(0, 40);
        const option = wheelType.getByText(label, { exact: true });
        await expect.poll(async () => {
          const selected = await stableBox(indicator);
          const candidate = await stableBox(option);
          return Math.abs(selected.y + selected.height / 2 - candidate.y - candidate.height / 2);
        }).toBeLessThanOrEqual(2);
      }
      await page.locator('.uni-picker-action-confirm:visible').click();
    }
    await expect(relationType).toContainText('同学');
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
    await form.getByRole('button', { name: '保存关系', exact: true }).click();
    await expect(form.getByRole('alert')).toContainText('已添加 1 条关系，1 条待重试');
    await expect(trigger).toContainText(targets[1].name);
    await expect(trigger).not.toContainText(targets[0].name);
    await expect(form.getByRole('textbox', { name: '说明', exact: true })).toHaveValue('同一班级');
    await expect(form.getByRole('button', { name: '保存关系', exact: true })).toBeEnabled();
    await page.screenshot({ path: info.outputPath('partial-failure.png') });
    await form.getByRole('button', { name: '保存关系', exact: true }).click();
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
    await form.getByRole('button', { name: '保存关系', exact: true }).click();
    await expect(firstRelation).toContainText('编辑一条关系');
    expect(writes[3]).toEqual({ relationType: '同学', direction: '双向', description: '编辑一条关系', tags: '模拟标签' });
  });
}
