const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');
const { setup, id } = require('./qa-records-fixtures.js');

for (const width of [390, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    test(`纪念日卡片与菜单 ${width} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const state = await setup(page);
      state.anniversaries = [
        { id, title: '模拟项目研发中心', targetDate: '2026-09-20', icon: '✈️', color: 'from-pink-400 to-rose-500', remark: '' },
        { id: '2', title: '模拟工作纪念日长标题完整展示', targetDate: '2021-07-25', icon: '💼', color: 'from-gray-700 to-gray-900', remark: '' },
        { id: '3', title: '模拟项目', targetDate: '2025-09-23', icon: '🌟', color: 'from-purple-400 to-indigo-500', remark: '模拟备注完整保留' },
        { id: '4', title: '模拟生日', targetDate: '2000-01-01', icon: '🎂', color: 'from-cyan-400 to-blue-500', remark: '' },
      ];
      await page.goto('/#/pages/records/anniversary');
      await page.reload();
      const cards = page.locator('.event-card');
      const more = page.getByRole('button', { name: '更多操作：模拟项目研发中心', exact: true });
      const menu = page.getByRole('group', { name: '更多操作：模拟项目研发中心', exact: true });
      const remove = menu.getByRole('button', { name: '删除', exact: true });
      await expect(cards).toHaveCount(4);
      await expect(page.getByRole('button', { name: '编辑纪念日', exact: true })).toHaveCount(0);
      await expect(remove).toHaveCount(0);
      const boxes = await cards.evaluateAll(nodes => nodes.map(n => {
        const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right };
      }));
      expect(boxes[0].y).toBe(boxes[1].y);
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
      expect(boxes.every(b => b.x >= 0 && b.right <= width)).toBe(true);
      const flight = cards.filter({ hasText: '模拟项目研发中心' }).locator('.category-icon-image img').first();
      await expect(flight).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
      await page.screenshot({ path: info.outputPath('anniversary.png') });
      await more.click();
      await expect(menu).toBeVisible();
      await page.screenshot({ path: info.outputPath('action-menu.png') });
      await page.getByRole('button', { name: '编辑纪念日', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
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
      await expect(page.getByRole('button', { name: '图标 飞机', exact: true })).toHaveAttribute('aria-pressed', 'true');
      const preview = page.locator('.anniversary-preview img');
      await expect(preview).toHaveAttribute('src', await flight.getAttribute('src'));
      const birthday = page.getByRole('button', { name: '图标 生日', exact: true });
      await birthday.click();
      await expect(birthday).toHaveAttribute('aria-pressed', 'true');
      const cake = await birthday.locator('img').getAttribute('src');
      await expect(preview).toHaveAttribute('src', cake);
      await page.screenshot({ path: info.outputPath('anniversary-picker.png') });
      await page.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(state.writes.at(-1)).toMatchObject({ method: 'PUT', body: { id, icon: '🎂' } });
      await expect(flight).toHaveAttribute('src', cake);
      await page.getByRole('button', { name: '新增纪念日', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('button', { name: '外观设置', exact: true }).click();
      const gift = page.getByRole('button', { name: '图标 礼物', exact: true });
      await expect(gift).toHaveAttribute('aria-pressed', 'true');
      await expect(preview).toHaveAttribute('src', await gift.locator('img').getAttribute('src'));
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
