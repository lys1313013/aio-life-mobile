const { test, expect } = require('./support/test');
const { expectRowActions } = require('./support/row-action-menu');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');
const { setup, id } = require('./qa-records-fixtures.js');

// 卡面按渐变提亮图标，编辑预览和选择区在深色模式下提亮图标。
const svg = src => Buffer.from(src.split(',')[1], 'base64').toString();
const shape = src => svg(src).replace(/#[0-9a-f]{6}/gi, 'currentColor');

async function expectCardIcon(card, previewSrc, tint) {
  const expected = svg(previewSrc).replace(/#[0-9a-f]{6}/gi, tint);
  await expect.poll(async () => svg(await card.getAttribute('src'))).toBe(expected);
}

for (const width of [390, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    test(`纪念日卡片与菜单 ${width} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const state = await setup(page);
      state.anniversaries = [
        { id, title: '模拟项目研发中心', targetDate: '2026-09-20', icon: '✈️', color: 'from-emerald-400 to-teal-500', remark: '', isPinned: 1 },
        { id: '2', title: '模拟工作纪念日长标题完整展示', targetDate: '2021-07-25', icon: '🏢', color: 'from-cyan-400 to-blue-500', remark: '' },
        { id: '3', title: '模拟项目', targetDate: '2025-09-23', icon: '🌟', color: 'from-purple-400 to-indigo-500', remark: '模拟备注完整保留，换行时避开更多操作', isPinned: 1 },
        { id: '4', title: '模拟生日', targetDate: '2000-01-01', icon: '🎂', color: 'from-gray-700 to-gray-900', remark: '' },
      ];
      await page.goto('/#/pages/records/anniversary');
      await page.reload();
      const cards = page.locator('.event-card');
      const more = page.getByRole('button', { name: '更多操作：模拟项目研发中心', exact: true });
      const menu = page.getByRole('group', { name: '更多操作：模拟项目研发中心', exact: true });
      const remove = menu.getByRole('button', { name: '删除', exact: true });
      await expect(cards).toHaveCount(4);
      await expect(page.getByRole('button', { name: '编辑', exact: true })).toHaveCount(0);
      await expect(remove).toHaveCount(0);
      const boxes = await cards.evaluateAll(nodes => nodes.map(n => {
        const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right };
      }));
      expect(boxes[0].y).toBe(boxes[1].y);
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
      expect(boxes.every(b => b.x >= 0 && b.right <= width)).toBe(true);
      const pin = page.getByRole('img', { name: '已固定到首页', exact: true });
      await expect(pin).toHaveCount(2);
      for (const card of await cards.all()) {
        const glyph = card.locator('.anniversary-icon img');
        await expect(glyph).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
        expect(svg(await glyph.getAttribute('src'))).not.toContain('#ffffff');
        const bounds = await card.boundingBox();
        const trigger = await card.getByRole('button', { name: /^更多操作：/ }).boundingBox();
        expect(trigger.width).toBeGreaterThanOrEqual(spacing.controlMin);
        expect(trigger.height).toBeGreaterThanOrEqual(spacing.controlMin);
        expect(trigger.x + trigger.width).toBeCloseTo(bounds.x + bounds.width, 0);
        expect(trigger.y + trigger.height).toBeCloseTo(bounds.y + bounds.height, 0);
        for (const field of await card.locator('.event-date, .event-remark').all()) {
          const text = await field.boundingBox();
          expect(text.x + text.width + spacing.detail).toBeLessThanOrEqual(trigger.x);
        }
        if (await card.locator(pin).count()) {
          const icon = await card.locator(pin).boundingBox();
          expect(icon.y - bounds.y).toBeCloseTo(spacing.card, 0);
          expect(bounds.x + bounds.width - icon.x - icon.width).toBeCloseTo(spacing.card, 0);
        }
      }
      const flight = cards.filter({ hasText: '模拟项目研发中心' }).locator('.anniversary-icon img');
      const office = cards.filter({ hasText: '模拟工作纪念日' }).locator('.anniversary-icon img');
      expect(svg(await office.getAttribute('src'))).toContain('#b1d4ff');
      await page.screenshot({ path: info.outputPath('anniversary.png') });
      await more.click();
      await expect(menu).toBeVisible();
      await expectRowActions(menu, ['编辑', '删除', '取消固定到首页']);
      await page.screenshot({ path: info.outputPath('action-menu.png') });
      await menu.getByRole('button', { name: '编辑', exact: true }).click();
      await expect(page.getByRole('dialog', { name: '编辑纪念日', exact: true })).toBeVisible();
      const container = page.locator('.anniversary-preview');
      await expect(container).toHaveCSS('background-image', 'none');
      await expect(container).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(container.locator('.anniversary-icon')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await page.getByRole('button', { name: '外观设置', exact: true }).click();
      const choices = page.locator('.emoji-choice img');
      await expect(choices).toHaveCount(10);
      const buttons = page.locator('.emoji-choice');
      expect(await buttons.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')))).toEqual(
        ['礼物', '生日', '爱心', '婚姻', '家', '成长', '飞机', '钥匙', '奖杯', '星光'].map(name => '图标 ' + name),
      );
      await waitForMotion(page);
      const cells = await buttons.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
      expect(cells.every(cell => cell.width >= spacing.controlMin && cell.height >= spacing.controlMin)).toBe(true);
      expect(new Set(cells.map(cell => cell.y)).size).toBe(width === 390 ? 2 : 1);
      if (width === 390) expect(cells.slice(0, 5).map(cell => cell.x)).toEqual(cells.slice(5).map(cell => cell.x));
      await expect.poll(() => choices.evaluateAll(images => images.every(img => img.naturalWidth > 0))).toBe(true);
      const airplane = page.getByRole('button', { name: '图标 飞机', exact: true });
      await expect(airplane).toHaveAttribute('aria-pressed', 'true');
      const preview = container.locator('img');
      const airplaneImage = await airplane.locator('img').getAttribute('src');
      await expect(preview).toHaveAttribute('src', airplaneImage);
      await expectCardIcon(flight, airplaneImage, '#94d0ff');
      const birthday = page.getByRole('button', { name: '图标 生日', exact: true });
      await birthday.click();
      await expect(birthday).toHaveAttribute('aria-pressed', 'true');
      const birthdayImage = await birthday.locator('img').getAttribute('src');
      await expect(preview).toHaveAttribute('src', birthdayImage);
      await page.screenshot({ path: info.outputPath('anniversary-picker.png') });
      await page.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(state.writes.at(-1)).toMatchObject({ method: 'PUT', body: { id, icon: '🎂' } });
      await expectCardIcon(flight, birthdayImage, '#ffbba6');
      await page.getByRole('button', { name: '新增纪念日', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('button', { name: '外观设置', exact: true }).click();
      const gift = page.getByRole('button', { name: '图标 礼物', exact: true });
      await expect(gift).toHaveAttribute('aria-pressed', 'true');
      expect(shape(await preview.getAttribute('src'))).toBe(shape(await gift.locator('img').getAttribute('src')));
      await expect(buttons).toHaveCount(10);
      await page.screenshot({ path: info.outputPath('anniversary-default.png') });
      await page.getByRole('button', { name: '取消', exact: true }).click();
      await more.click();
      await remove.click();
      const confirm = page.getByRole('dialog', { name: '删除', exact: true });
      await expect(confirm).toContainText('确定删除纪念日“模拟项目研发中心”？删除后无法恢复。');
      const bounds = await confirm.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath('delete-confirmation.png') });
      await confirm.getByRole('button', { name: '取消', exact: true }).click();
      expect(state.writes).toHaveLength(1);
      await more.click();
      await remove.click();
      state.fail = true;
      await confirm.getByRole('button', { name: '确定', exact: true }).click();
      await expect(confirm).toContainText('模拟保存失败');
      await expect(cards).toHaveCount(4);
      state.fail = false;
      await confirm.getByRole('button', { name: '确定', exact: true }).click();
      await expect(confirm).toHaveCount(0);
      await expect(cards).toHaveCount(3);
      expect(state.writes.at(-1).body).toEqual({ idList: [id] });
      expect(errors).toEqual([]);
    });
  }
}

for (const width of [390, 768, 1280]) for (const theme of ['light', 'dark']) {
  test(`纪念日完整图库、搜索和保存 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'anniversary-picker-fixture'));
    const ok = data => ({ json: { code: 0, message: null, data } });
    const record = { id, title: '纪念日测试', type: 'countdown', targetDate: '2026-07-20', icon: '💟', color: 'from-pink-400 to-rose-500', remark: '模拟备注' };
    const writes = [];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/auth/secondary-lock/unlocks': ok({}),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/menu/all': ok([{ path: '/my-hub/anniversary', meta: { title: '纪念日', menuId: '1' } }]),
      'GET /api/anniversaryRecords': () => ok([record]),
      'PUT /api/anniversaryRecords': req => {
        writes.push(req.postDataJSON());
        Object.assign(record, writes.at(-1));
        return ok(record);
      },
    });
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto('/#/pages/records/anniversary');
    const cardIcon = page.locator('.event-card .anniversary-icon');
    await expect(cardIcon).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const tile = cardIcon.locator('img');
    await expect(tile).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
    const calendarImage = await tile.getAttribute('src');
    await button('更多操作：纪念日测试').click();
    await button('编辑').click();
    const title = page.getByRole('textbox', { name: '标题', exact: true });
    await title.fill('同学聚会');
    await button('外观设置').click();
    await button('清新蓝').click();
    const preview = page.locator('.anniversary-preview img');
    await expect(preview).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
    const calendarPreview = await preview.getAttribute('src');
    await expectCardIcon(tile, calendarPreview, '#ffbacf');
    await button('全部图标').click();
    const dialog = page.getByRole('dialog', { name: '选择纪念日图标', exact: true });
    await expect(dialog).toBeVisible();
    const options = page.locator('.picker-grid .picker-choice');
    await expect(options).toHaveCount(60);
    await expect(button('常用')).toHaveAttribute('aria-pressed', 'true');
    await expect(button('常用')).toContainText('192');
    await expect(button('全部')).toContainText('1512');
    await expect(button('图标 纪念日')).toHaveAttribute('aria-pressed', 'true');
    await expectCardIcon(dialog.locator('.picker-preview img'), calendarImage, '#ffc3d5');
    await waitForMotion(page);
    await expect.poll(() => options.locator('img').evaluateAll(images => images.length > 0 && images.every(img => img.naturalWidth > 0))).toBe(true);
    const gridBounds = await page.locator('.picker-grid').boundingBox();
    const cells = await options.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
    expect(cells.every(cell => cell.width >= spacing.controlMin && cell.height >= spacing.controlMin && cell.left >= gridBounds.x - 1 && cell.right <= gridBounds.x + gridBounds.width + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath('anniversary-library.png') });
    await options.last().scrollIntoViewIfNeeded();
    await expect(options).toHaveCount(120);
    await options.last().scrollIntoViewIfNeeded();
    await expect(options).toHaveCount(180);
    await button('旅行与探索').click();
    await expect(button('图标 飞机')).toBeInViewport();
    await expect(options).toHaveCount(60);
    await button('爱情与纪念').click();
    await expect(button('图标 纪念日')).toBeInViewport();
    await button('返回编辑').click();
    await expect(title).toHaveValue('同学聚会');
    await expect(preview).toHaveAttribute('src', calendarPreview);
    await expect(button('清新蓝')).toHaveAttribute('aria-pressed', 'true');
    await button('全部图标').click();
    await button('全部').click();
    const search = page.getByRole('textbox', { name: '搜索全部图标', exact: true });
    await search.fill('结婚');
    await expect(button('图标 婚姻')).toBeVisible();
    await search.fill('没有这个结果');
    await expect(dialog.getByText('没有匹配的图标')).toBeVisible();
    await search.fill('ph:address-book-duotone');
    await expect(options).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('anniversary-search.png') });
    const chosen = await button('图标 通讯录').locator('img').getAttribute('src');
    await button('图标 通讯录').click();
    await expect(title).toHaveValue('同学聚会');
    await expect(page.locator('.emoji-choice[aria-pressed="true"]')).toHaveCount(0);
    await expect(preview).toHaveAttribute('src', chosen);
    expect(writes).toHaveLength(0);
    await button('保存').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ id, title: '同学聚会', type: 'countdown', targetDate: '2026-07-20', remark: '模拟备注', icon: 'ph.address-book', color: 'from-cyan-400 to-blue-500' });
    await expectCardIcon(tile, chosen, '#ffc289');
    const savedIcon = await tile.getAttribute('src');
    expect(svg(chosen)).toContain(theme === 'light' ? '#d87a23' : '#ffb534');
    await page.reload();
    await expect(tile).toHaveAttribute('src', savedIcon);
  });
}

test('纪念日快捷项无需加载完整图库，图库加载失败可重试并保留草稿', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'anniversary-loading-fixture'));
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/auth/secondary-lock/unlocks': ok({}),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/menu/all': ok([{ path: '/my-hub/anniversary', meta: { title: '纪念日', menuId: '1' } }]),
    'GET /api/anniversaryRecords': ok([]),
  });
  let requests = 0;
  await page.route(/anniversary-glyphs[^/]*\.js/, route => {
    requests++;
    return requests === 1 ? route.abort('failed') : route.continue();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto('/#/pages/records/anniversary');
  await button('新增纪念日').click();
  const title = page.getByRole('textbox', { name: '标题', exact: true });
  await title.fill('初次远行');
  await button('外观设置').click();
  await button('图标 飞机').click();
  expect(requests).toBe(0);
  await button('全部图标').click();
  await expect(page.getByText('图标库加载失败')).toBeVisible();
  expect(requests).toBe(1);
  await button('重试').click();
  await expect(page.locator('.picker-choice')).toHaveCount(60);
  await button('图标 纪念日').click();
  await expect(title).toHaveValue('初次远行');
  await button('全部图标').click();
  await expect(button('图标 纪念日')).toHaveAttribute('aria-pressed', 'true');
  expect(requests).toBe(2);
});
