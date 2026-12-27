const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');
const { setup } = require('./qa-domains-fixtures');
const fs = require('node:fs');
const path = require('node:path');
const out = path.resolve('artifacts/bank-card-compact');

for (const width of [320, 390, 600, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`银行卡卡面及菜单 H5模拟 ${width} ${theme}`, async ({ page, baseURL }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const state = await setup(page, baseURL);
      state.cards = [
        { ...state.cards[0], cardNoFirst4: '6222', cardType: 'debit', cardName: null, bankCode: 'ICBC', bankName: '模拟工商银行', coverColor: null },
        { ...state.cards[0], id: '89', cardNoFirst4: '0012', cardNoLast4: '8901', bankName: '模拟超长银行名称用于检查标题与按钮', cardName: '模拟白金信用卡', alias: '差旅信用卡', status: 'frozen', creditLimit: 123456.78, statementDay: 12, repaymentDay: 28, coverColor: '#685174', tags: [{ id: '90', name: '差旅消费' }], remark: '模拟备注：银行卡信息与卡面分层展示，长文字自然换行。', sortOrder: 2 },
        { ...state.cards[0], id: '90', cardNoFirst4: '4333', coverFileIds: ['b3863ef5-d24e-4120-964e-000000000110'], bankName: '模拟图片封面长银行名称', cardType: 'credit', creditLimit: 50000, statementDay: 12, repaymentDay: 28, sortOrder: 3 },
      ];
      await page.route('**/api/file/preview/b3863ef5-d24e-4120-964e-000000000110', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="378"><rect width="600" height="378" fill="#e5edf8"/><circle cx="460" cy="110" r="190" fill="#adc4e0"/></svg>' }));
      await page.route('**/api/bank-cards/90/number', route => route.fulfill({ json: { code: 0, data: '4333000000000001234' } }));
      await page.route('**/api/bank-cards/88/number', route => route.fulfill({ json: { code: 0, data: '6222000000000001234' } }));
      await page.goto('/#/pages/finance/cards');
      await expect(page.locator('.card-grid .card')).toHaveCount(1);
      const typeSwitch = page.getByRole('group', { name: '银行卡类型', exact: true });
      const debit = typeSwitch.getByRole('button', { name: '储蓄卡', exact: true });
      const credit = typeSwitch.getByRole('button', { name: '信用卡', exact: true });
      const lens = typeSwitch.locator('.category-glass-overlay .category-glass-lens');
      const expectSelectionAt = async button => {
        const tab = await stableBox(button);
        await expect.poll(async () => {
          const indicator = await lens.boundingBox();
          return indicator ? Math.max(
            Math.abs(indicator.x - tab.x - spacing.detail),
            Math.abs(indicator.width - tab.width + 2 * spacing.detail),
            Math.abs(indicator.height - spacing.compactRowMin + spacing.detail),
          ) : Infinity;
        }).toBeLessThan(1);
      };
      await expect(debit).toHaveAttribute('aria-pressed', 'true');
      await expect(lens).toBeVisible();
      await expectSelectionAt(debit);
      const selectedBackground = await lens.evaluate(node => getComputedStyle(node).backgroundColor);
      expect(selectedBackground).not.toBe('rgba(0, 0, 0, 0)');
      await expect(debit.getByText('储蓄卡', { exact: true })).toHaveCSS('text-decoration-line', 'none');
      for (const button of [debit, credit]) {
        const { width, height } = await button.boundingBox();
        expect(width).toBeGreaterThanOrEqual(44);
        expect(height).toBeGreaterThanOrEqual(44);
      }
      await expect(page.locator('.card .number, .card .face-type, .card .face-tail')).toHaveCount(0);
      await expect(page.locator('.card-face').first()).toHaveCSS('background-color', 'rgb(135, 83, 79)');
      await page.screenshot({ path: `${out}/${width}-${theme}-debit.png`, fullPage: true });
      await credit.click();
      await expect(page.locator('#card-layer-credit')).toHaveAttribute('aria-hidden', 'false');
      await expect(page.locator('#card-layer-credit')).toHaveAttribute('aria-busy', 'false');
      await expect(credit).toHaveAttribute('aria-pressed', 'true');
      await expect(debit).toHaveAttribute('aria-pressed', 'false');
      await expectSelectionAt(credit);
      await expect(lens).toHaveCSS('background-color', selectedBackground);
      await expect(page.locator('.card-grid .card')).toHaveCount(2);
      await expect(page.locator('.navigation-title')).toHaveCount(0);
      await expect(page.locator('.card-actions')).toHaveCount(0);
      await expect(page.locator('.card-grid').getByText(/信用额度：/)).toHaveCount(2);
      await expect(page.locator('.card-face-image')).toHaveCount(1);
      fs.mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}/${width}-${theme}.png`, fullPage: true });
      const geometry = await page.locator('.card').evaluateAll(cards => cards.map(card => {
        const face = card.querySelector('.card-face').getBoundingClientRect();
        const more = card.querySelector('.card-more').getBoundingClientRect();
        return { placed: more.left >= face.left && more.right <= face.right + 1, width: more.width, height: more.height };
      }));
      for (const card of geometry) { expect(card.placed).toBe(true); expect(card.width).toBeGreaterThanOrEqual(44); expect(card.height).toBeGreaterThanOrEqual(44); }
      const positions = await page.locator('.card').evaluateAll(cards => cards.map(card => {
        const face = card.querySelector('.card-face').getBoundingClientRect();
        const more = card.querySelector('.card-more').getBoundingClientRect();
        return {
          menuAtBottomRight: more.right <= face.right + 1 && (card.querySelector('.card-face-image') ? more.top >= face.bottom : more.top > face.top + face.height / 2 && more.bottom <= face.bottom),
        };
      }));
      for (const position of positions) {
        expect(position.menuAtBottomRight).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const imageCard = page.locator('.card').filter({ has: page.locator('.card-face-image') });
      await expect(imageCard.locator('.face-middle')).toHaveCount(0);
      await expect(imageCard.locator('.card-image-footer .number')).toHaveCount(0);
      const footerLayout = await imageCard.evaluate(card => {
        const face = card.querySelector('.card-face').getBoundingClientRect();
        const footer = card.querySelector('.card-image-footer').getBoundingClientRect();
        const caption = card.querySelector('.footer-caption').getBoundingClientRect();
        const more = card.querySelector('.card-more').getBoundingClientRect();
        return { outside: footer.top >= face.bottom, separated: caption.right <= more.left, aligned: Math.abs(caption.top + caption.height / 2 - more.top - more.height / 2) < 2 };
      });
      expect(footerLayout).toEqual({ outside: true, separated: true, aligned: true });
      const imageMore = imageCard.getByRole('button', { name: '银行卡更多操作', exact: true });
      await imageMore.click();
      await page.getByRole('menuitem', { name: '查看卡号', exact: true }).click();
      const numberDialog = page.getByRole('dialog', { name: '银行卡卡号', exact: true });
      await expect(numberDialog.locator('.card-number-detail')).toHaveText('4333 0000 0000 0001 234');
      await page.screenshot({ path: `${out}/${width}-${theme}-full-number.png`, fullPage: true });
      await numberDialog.getByRole('button', { name: '关闭', exact: true }).click();
      await debit.click();
      // 选中标签早于滑动结束，等储蓄卡图层接管交互后再点菜单。
      const debitLayer = page.locator('#card-layer-debit');
      await expect(debitLayer).toHaveAttribute('aria-hidden', 'false');
      await expect(debitLayer).toHaveAttribute('aria-busy', 'false');
      const more = debitLayer.getByRole('button', { name: '银行卡更多操作', exact: true });
      await more.click();
      await expect(page.getByRole('menu')).toBeVisible();
      await page.screenshot({ path: `${out}/${width}-${theme}-menu.png`, fullPage: true });
      await page.getByRole('menuitem', { name: '查看卡号', exact: true }).click();
      await expect(numberDialog.locator('.card-number-detail')).toHaveText('6222 0000 0000 0001 234');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await numberDialog.getByRole('button', { name: '关闭', exact: true }).click();
      await expect(page.locator('.card .number')).toHaveCount(0);
      await page.getByRole('button', { name: '银行卡更多操作', exact: true }).first().click();await page.getByRole('menuitem', { name: '编辑银行卡', exact: true }).click();
      await expect(page.locator('.record-edit-page')).toBeVisible();
      await page.getByRole('button', { name: '更多信息', exact: true }).click();
      await expect(page.getByRole('textbox', { name: '开户支行', exact: true })).toBeVisible();
      await page.screenshot({ path: `${out}/${width}-${theme}-editor.png`, fullPage: true });
      await page.locator('.record-edit-page').getByRole('button', { name: '取消', exact: true }).click();
      await more.click();
      await page.getByRole('menuitem', { name: '删除银行卡', exact: true }).click();
      await expect(page.getByRole('dialog', { name: '删除银行卡', exact: true })).toBeVisible();
      await page.screenshot({ path: `${out}/${width}-${theme}-confirm.png`, fullPage: true });
      await page.getByRole('button', { name: '取消', exact: true }).click();
      await expect(page.locator('.card-grid .card')).toHaveCount(1);
      expect(state.calls).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}
