const { test, expect } = require('./support/test');
const { attachmentKey } = require('./fixtures.js');
const { setup } = require('./qa-domains-fixtures');
const path = require('node:path');
const spacing = require('../../src/styles/spacing.json');
const out = path.resolve('artifacts/bank-card-stack');

for (const width of [320, 390, 768, 1194, 1440]) for (const theme of ['light', 'dark']) {
  test(`银行卡堆叠点击展开收起、菜单编辑与视图记忆 ${width} ${theme}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // 新用户按窗口选择初始视图，主动切换后记忆选择。
    const state = await setup(page, baseURL, null);
    const colors = ['#123b74', '#685174', '#163e32', '#1c2029', '#c7e3d9', '#716348', '#bc342f'];
    state.cards = colors.map((color, i) => ({
      ...state.cards[0], id: String(88 + i), sortOrder: i,
      bankName: `示例银行 ${i + 1}`, cardName: `示例卡 ${i + 1}`, cardNoFirst4: '6222',
      coverColor: color, coverFileIds: i % 2 ? [] : [attachmentKey(i)],
      // 公共模板与私人图片混排，均复用相同堆叠交互。
      ...(i === 0 ? { coverTemplateId: '901', coverTemplateFileId: attachmentKey(0), coverFileIds: [] } : {}),
    }));
    await page.route('**/api/file/preview/b3863ef5-d24e-4120-964e-*', route => {
      const i = Number(route.request().url().split('-').pop());
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="605"><rect width="960" height="605" fill="${colors[i]}"/><path d="M350 700 Q400 100 950 120 M410 700 Q480 180 990 160 M470 700 Q570 220 1000 200" fill="none" stroke="#ffffff33" stroke-width="5"/><circle cx="74" cy="78" r="30" fill="#dfc584"/><text x="125" y="96" font-family="sans-serif" font-size="46" fill="${i === 4 ? '#163e32' : '#fff'}">DEMO BANK ${i + 1}</text><text x="65" y="495" fill="#dfc584" font-family="sans-serif" font-size="24">SAMPLE CARD · ${i + 1}</text></svg>` });
    });
    await page.goto('/#/pages/finance/cards');
    if (width >= 768) {
      await expect(page.locator('.card-sort-item')).toHaveCount(7);
      const grid = await page.locator('.card-grid .card-face').evaluateAll(nodes =>
        nodes.map(node => ({ top: node.getBoundingClientRect().top, width: node.getBoundingClientRect().width })));
      const columns = width >= 1440 ? 3 : 2;
      expect(grid.filter(face => Math.abs(face.top - grid[0].top) < 1)).toHaveLength(columns);
      const available = width - 2 * spacing.page - (columns - 1) * spacing.section;
      expect(grid[0].width).toBeCloseTo(Math.min(available / columns, 520), 0);
      await page.getByRole('button', { name: '切换为堆叠视图' }).click();
    }
    await expect(page.locator('.card-stack .card')).toHaveCount(7);
    await expect(page.locator('.cover')).toHaveCount(4);
    await expect(page.getByRole('button', { name: '银行卡更多操作', exact: true })).toHaveCount(0);
    const faces = page.locator('.card-grid .card-face');
    const positions = await faces.evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width, left: r.left }; }));
    const cardWidth = Math.min(width - 2 * spacing.page, 520);
    const inset = (width - cardWidth) / 2;
    for (const face of positions) {
      expect(face.left).toBeCloseTo(inset, 0);
      expect(face.width).toBeCloseTo(cardWidth, 0);
    }
    const back = await page.getByRole('button', { name: '返回', exact: true }).boundingBox();
    const add = await page.getByRole('button', { name: '新增银行卡', exact: true }).boundingBox();
    const tabs = await page.locator('.pager-tabs').boundingBox();
    expect(back.x).toBeCloseTo(spacing.page, 0);
    expect(add.x + add.width).toBeCloseTo(width - spacing.page, 0);
    expect(tabs.x + spacing.inline).toBeCloseTo(spacing.page, 0);
    expect(tabs.width - 2 * spacing.inline).toBeCloseTo(width - 2 * spacing.page, 0);
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i].top - positions[i - 1].top).toBeGreaterThanOrEqual(44);
      expect(positions[i].top).toBeLessThan(positions[i - 1].bottom);
    }
    await page.screenshot({ path: `${out}/${width}-${theme}-stack.png`, fullPage: true });
    // 点顶部露出区域，确认命中对应卡片，而非被后面的卡面截获。
    await faces.nth(0).click({ position: { x: 40, y: 30 } });
    const editor = page.locator('.record-edit-page');
    await expect(editor).toHaveCount(0);
    await expect(faces.nth(0)).toHaveAttribute('aria-expanded', 'true');
    const first = page.locator('.card').first();
    await expect(first.locator('.card-image-footer')).toBeVisible();
    const firstBox = await first.boundingBox(), secondBox = await page.locator('.card').nth(1).boundingBox();
    expect(secondBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height);
    await first.getByRole('button', { name: '银行卡更多操作' }).click();
    await expect(page.getByRole('menuitem', { name: '编辑银行卡', exact: true })).toBeVisible();
    await page.getByRole('menuitem', { name: '查看卡号', exact: true }).click();
    const numberDialog = page.getByRole('dialog', { name: '银行卡卡号', exact: true });
    await expect(numberDialog.locator('.card-number-detail')).toHaveText('6222 0000 1234');
    await numberDialog.getByRole('button', { name: '关闭', exact: true }).click();
    await first.getByRole('button', { name: '银行卡更多操作' }).click();
    await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();
    await expect(page.locator('.record-edit-page')).toBeVisible();
    await page.locator('.record-edit-page').getByRole('button', { name: '取消', exact: true }).click();
    // 键盘同样先展开另一张卡，前一张收起，不直接进入编辑。
    await faces.nth(1).press('Enter');
    await expect(editor).toHaveCount(0);
    await expect(faces.nth(0)).toHaveAttribute('aria-expanded', 'false');
    await expect(faces.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: '银行卡更多操作' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    const menu = await page.getByRole('menu').boundingBox();
    expect(menu.x).toBeGreaterThanOrEqual(0);
    expect(menu.x + menu.width).toBeLessThanOrEqual(width);
    await page.getByRole('menuitem', { name: '删除银行卡', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '删除银行卡', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await page.screenshot({ path: `${out}/${width}-${theme}-expanded.png`, fullPage: true });
    await faces.nth(1).press('Space');
    await expect(editor).toHaveCount(0);
    await expect(faces.nth(1)).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('button', { name: '切换为平铺视图' }).click();
    await faces.first().click();
    await expect(editor).toHaveCount(0);
    await page.getByRole('button', { name: '银行卡更多操作', exact: true }).first().click();
    await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: '切换为堆叠视图' })).toBeVisible();
    await page.getByRole('button', { name: '切换为堆叠视图' }).click();
    await page.reload();
    await expect(page.locator('.card-stack .card')).toHaveCount(7);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.calls).toEqual([]);
    expect(errors).toEqual([]);
  });
}
