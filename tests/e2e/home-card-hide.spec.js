const { expectPhoneConfirmation } = require('./support/confirmation');
const { test, expect } = require('./support/test');
const { homeCardFixture } = require('./home-card-fixture');

const key = 'overview.exercise';
const readingKey = 'overview.read';
const exercise = { type: 'EXERCISE', title: '今日运动', value: '3', totalValue: '10' };
const reading = { type: 'READ', title: '今日阅读', value: '30', totalValue: '90' };
const ok = data => ({ json: { code: 0, message: null, data } });

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`长按移除卡片，失败后重试并从设置恢复 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    let cards = homeCardFixture().map(card => ({ ...card, isEnabled: Number([key, readingKey].includes(card.cardKey)) }));
    let reads = 0, fail = true;
    const writes = [];
    apiMock({
      'GET /api/user/info': ok({ id: 'fixture-home-hide', nickname: '测试用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/all': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/message/unread-count': ok({ count: 0 }),
      'GET /api/home/cards': () => ok(cards),
      'GET /api/dashboard/tasks': ok([exercise, reading]),
      'GET /api/dashboard/card/EXERCISE': () => { reads++; return ok(exercise); },
      'GET /api/dashboard/card/READ': ok(reading),
      [`PUT /api/home/cards/${key}`]: request => {
        const { isEnabled } = request.postDataJSON();
        writes.push(isEnabled);
        if (fail) return { json: { code: 1, message: '模拟隐藏保存失败', data: null } };
        cards = cards.map(card => card.cardKey === key ? { ...card, isEnabled } : card);
        return ok(cards);
      },
    });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(theme => {
      localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'fixture-home-hide' }));
      localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: theme }));
    }, theme);
    await page.goto('/#/pages/home/index');
    const card = page.locator(`[data-card-key="${key}"]`);
    const otherCard = page.locator(`[data-card-key="${readingKey}"]`);
    const dialog = page.getByRole('dialog', { name: '今日运动卡片操作' });
    const removeButton = dialog.getByRole('button', { name: '确定', exact: true });
    await expect(card.getByRole('button', { name: '刷新今日运动' })).toHaveAttribute('aria-busy', 'false');
    await expect(otherCard.getByRole('button', { name: '刷新今日阅读' })).toHaveAttribute('aria-busy', 'false');

    const box = await card.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    async function holdCard() {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + 20 }] });
      await expect(card).toHaveClass(/home-sort-lifted/);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(dialog).toBeVisible();
    }
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await holdCard();
    await expect(dialog).toContainText('从首页移除「今日运动」卡片？');
    await expect(dialog).toContainText('可在「我 → 首页卡片」中恢复。');
    await expectPhoneConfirmation(dialog);
    await expect(removeButton).toBeEnabled();
    await page.screenshot({ path: info.outputPath('remove-card.png'), animations: 'disabled' });
    await page.mouse.click(8, 8);
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([]);
    expect(reads).toBe(1);

    await holdCard();
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([]);
    await holdCard();
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.detach();
    await removeButton.click();
    await expect(dialog.getByRole('alert')).toHaveText('模拟隐藏保存失败');
    await expect(card).toBeVisible();
    await page.screenshot({ path: info.outputPath('hide-card.png') });

    fail = false;
    await removeButton.click();
    await expect(dialog).toHaveCount(0);
    await expect(card).toHaveCount(0);
    await expect(otherCard).toBeVisible();
    expect(writes).toEqual([0, 0]);
    await page.reload();
    await expect(otherCard).toBeVisible();
    await expect(card).toHaveCount(0);
    expect(reads).toBe(1);

    await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
    await page.getByText('首页卡片', { exact: true }).click();
    const toggle = page.locator(`[data-card-key="${key}"]`).getByRole('switch');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(toggle).toHaveAttribute('aria-readonly', 'false');
    await page.goto('/#/pages/home/index');
    await expect(card).toBeVisible();
    expect(writes).toEqual([0, 0, 1]);
  });
}
