const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { setup } = require('./qa-domains-fixtures');

// H5 回归视口几何与滚动行为；微信 root-portal 还需编译及真机验证。
for (const kind of ['expense', 'income']) {
  for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
    test(`滚动后支出整页编辑、收入弹窗居中 ${kind} ${width} ${theme}`, async ({ page }) => {
      const height = width === 390 ? 560 : 900;
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme });
      await setup(page);
      const rows = Array.from({ length: 30 }, (_, index) => ({
        id: String(1000 + index), bookkeepingAmount: 12, grossAmount: 12, transactionAmount: 12,
        expenseTypeId: '81', incomeTypeId: '81', payTypeId: '82',
        expenseDate: '2026-10-11', expenseTime: '12:00:00', incomeDate: '2026-10-11', remark: '模拟账目',
      }));
      await page.route(`**/api/${kind}/query*`, route => route.fulfill({ json: { code: 0, data: { items: rows, total: rows.length, totalAmount: (rows.length * 12).toFixed(2) } } }));
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`/#/pages/finance/${kind}`);
      await expect(page.locator('.ledger-row')).toHaveCount(rows.length);
      const edit = page.locator('.ledger-body').nth(12);
      // 等待转场快照停止拦截指针，否则点击重试会在测量后再次滚动账目。
      await waitForMotion(page);
      const scroll = page.locator('.mobile-page-scroll');
      await scroll.hover();
      await page.mouse.wheel(0, 360);
      // 先确认页面收到了滚轮，再将列表中部账目滚入视口。
      await expect.poll(() => scroll.evaluate(root => {
        const pageScroll = Array.from(root.querySelectorAll('.uni-scroll-view'))
          .find(element => element.scrollHeight > element.clientHeight);
        return pageScroll?.scrollTop ?? 0;
      })).toBeGreaterThan(0);
      await edit.scrollIntoViewIfNeeded();
      await expect(edit).toBeInViewport({ ratio: 1 });
      const original = await stableBox(edit);
      await edit.click();
      if (kind === 'expense') {
        const editor = page.getByRole('region', { name: '编辑支出', exact: true });
        await expect(page).toHaveURL(/pages\/finance\/expense-edit\?id=1012$/);
        await expect(editor).toBeVisible();
        await waitForMotion(page);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        const save = editor.getByRole('button', { name: '保存', exact: true });
        const before = await stableBox(save);
        await expect(save).toBeInViewport({ ratio: 1 });
        await editor.getByRole('button', { name: '更多', exact: true }).click();
        const refund = editor.getByRole('spinbutton', { name: '退款金额', exact: true });
        await refund.scrollIntoViewIfNeeded();
        await expect(refund).toBeInViewport();
        expect((await stableBox(save)).y).toBeCloseTo(before.y, 0);
        await page.screenshot({ path: `artifacts/modal-position/${kind}-${width}-${theme}.png` });
        await editor.getByRole('button', { name: '取消', exact: true }).click();
        await expect(page).toHaveURL(/pages\/finance\/expense$/);
        await waitForMotion(page);
        await expect(edit).toBeInViewport();
        expect((await stableBox(edit)).y).toBeCloseTo(original.y, 0);
        await edit.click();
        await editor.getByRole('button', { name: '返回', exact: true }).click();
        await expect(page).toHaveURL(/pages\/finance\/expense$/);
        await waitForMotion(page);
        await expect(edit).toBeInViewport();
        expect((await stableBox(edit)).y).toBeCloseTo(original.y, 0);
        expect(errors).toEqual([]);
        return;
      }
      const dialog = page.getByRole('dialog', { name: '编辑收入', exact: true });
      await expect(dialog).toBeVisible();
      const mask = page.locator('.modal-mask');
      await expect.poll(async () => {
        const box = await mask.boundingBox();
        return box && [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)];
      }).toEqual([0, 0, width, height]);
      await expect.poll(async () => {
        const box = await dialog.boundingBox();
        return Math.abs(box.y + box.height / 2 - height / 2);
      }).toBeLessThan(2);
      const before = await stableBox(dialog);
      expect(before.y).toBeGreaterThanOrEqual(24);
      expect(before.y + before.height).toBeLessThanOrEqual(height - 24);
      await page.screenshot({ path: `artifacts/modal-position/${kind}-${width}-${theme}.png` });

      // 短视口的长表单内部可滚动，操作栏不会跑到屏幕外。
      const cancel = dialog.getByRole('button', { name: '取消', exact: true });
      await cancel.scrollIntoViewIfNeeded();
      const after = await stableBox(dialog);
      expect(Math.abs(after.y - before.y)).toBeLessThan(2);
      await expect(cancel).toBeInViewport();
      await cancel.click();
      await expect(dialog).toHaveCount(0);
      await edit.click();
      await expect(dialog).toBeVisible();
      await mask.click({ position: { x: 2, y: 2 } });
      await expect(dialog).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
}
