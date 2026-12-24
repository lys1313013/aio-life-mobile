const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

test.use({ hasTouch: true });

async function openCards(page, apiMock, mode, width, theme = 'light') {
  await page.setViewportSize({ width, height: 960 });
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(view => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'motion-fixture');
    localStorage.setItem('bank-card-view-mode', view);
  }, mode);
  const cards = ['debit', 'credit'].flatMap((cardType, group) => Array.from({ length: group ? 3 : 6 }, (_, i) => ({
    id: String(100 + 10 * group + i), cardType, bankId: '9', status: 'normal', sortOrder: i,
    bankName: '模拟银行 ' + (i + 1), cardName: group ? '模拟信用卡' : '模拟储蓄卡',
    coverColor: ['#334766', '#38605C', '#685174', '#87534F', '#716348', '#414854'][i + group],
    tags: [], coverFileIds: [],
  })));
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/bank-cards': ok(cards),
    'GET /api/bank-cards/banks': ok([{ id: '9', name: '模拟银行' }]),
    'GET /api/bank-cards/tags': ok([]),
  });
  await page.goto('/#/pages/finance/cards');
  await expect(page.locator('.card-sort-item')).toHaveCount(6);
  await waitForMotion(page);
}

function finger(cdp) {
  return (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: x == null ? [] : [{ x, y, id: 1 }],
  });
}

for (const [width, theme] of [[1194, 'light'], [1920, 'dark']]) {
  test(`大屏平铺横滑与折返，列宽保持居中，指示线跟手 ${width}`, async ({ page, apiMock }) => {
    await openCards(page, apiMock, 'grid', width, theme);
    const deck = page.locator('.card-browser-viewport');
    const box = await stableBox(deck);
    const columns = width >= 1440 ? 3 : 2;
    expect(box.width).toBeCloseTo(columns * 520 + (columns - 1) * spacing.section, 0);
    expect(box.x).toBeCloseTo((width - box.width) / 2, 0);
    const x = box.x + box.width * 0.8, y = box.y + 60;
    const line = page.locator('.category-underline-moving');
    const initial = await stableBox(line);
    const lastTab = await stableBox(page.getByRole('button', { name: '信用卡', exact: true }));
    const touch = finger(await page.context().newCDPSession(page));
    await touch('touchStart', x, y);
    await touch('touchMove', x - (box.width + spacing.section) / 2, y);
    await expect(page.locator('.card-layer')).toHaveCount(2);
    await expect.poll(async () => (await line.boundingBox()).x).toBeCloseTo((initial.x + lastTab.x) / 2, 0);
    // 直接命中已移出静止卡包范围的两个外缘，防止透明父层仍在裁切。
    const sides = await deck.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      return [bounds.left / 2, innerWidth - bounds.left / 2].map(left =>
        document.elementFromPoint(left, bounds.top + 60)?.closest('.card-face')?.closest('.card-layer')?.id);
    });
    expect(sides).toEqual(['card-layer-debit', 'card-layer-credit']);
    await page.screenshot({ path: `artifacts/bank-card-stack/grid-${width}-swipe.png` });
    await touch('touchCancel');
    await expect(page.locator('.card-layer')).toHaveCount(1);
    await expect(page.locator('#card-layer-debit')).toBeVisible();
    await expect.poll(async () => (await line.boundingBox()).x).toBeCloseTo(initial.x, 0);
    const finalBox = await stableBox(deck);
    expect(finalBox).toEqual(box);
    await expect(page.locator('.card-stack-expanded,.card-order-dragging')).toHaveCount(0);
  });
}

test('按住第四张卡上下拖动时跟手，松手后位置稳定，切换类型分别记忆', async ({ page, apiMock }) => {
  await openCards(page, apiMock, 'stack', 1024);
  const touch = finger(await page.context().newCDPSession(page));
  const faces = page.locator('.card-stack .card-face');
  const first = await stableBox(faces.first()), held = await stableBox(faces.nth(3));
  const x = held.x + 80, y = held.y + 25;
  await touch('touchStart', x, y);
  for (const offset of [54, 108, 24, -48]) {
    await touch('touchMove', x, y + offset);
    await expect.poll(async () => (await faces.nth(3).boundingBox()).y).toBeCloseTo(held.y + offset, 0);
    expect((await faces.first().boundingBox()).y).toBeCloseTo(first.y, 0);
  }
  await touch('touchEnd');
  await expect(page.locator('.card-face-dragging,.card-stack-rebounding')).toHaveCount(0);
  expect((await stableBox(faces.nth(3))).y).toBeCloseTo(held.y - 48, 0);
  await page.getByRole('button', { name: '信用卡', exact: true }).click();
  await expect(faces).toHaveCount(3);
  expect((await stableBox(faces.nth(1))).y - first.y).toBeCloseTo((held.y - first.y) / 3, 0);
  await page.getByRole('button', { name: '储蓄卡', exact: true }).click();
  await expect(faces).toHaveCount(6);
  expect((await stableBox(faces.nth(3))).y).toBeCloseTo(held.y - 48, 0);
  await expect(page.locator('.card-stack-expanded,.card-order-dragging')).toHaveCount(0);
});

test('减少动态效果时仍可跟手，松手后不播放横滑和越界回弹动画', async ({ page, apiMock }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openCards(page, apiMock, 'stack', 390);
  const touch = finger(await page.context().newCDPSession(page));
  const faces = page.locator('.card-stack .card-face');
  const first = await stableBox(faces.first());
  const x = first.x + 200, y = first.y + 24;
  // 监听整个操作期间的状态，避免等动画结束后才做否定断言。
  await page.evaluate(() => {
    window.cardMotion = [];
    const observer = new MutationObserver(() => {
      if (document.querySelector('.card-browser-moving,.card-stack-rebounding')) window.cardMotion.push('moving');
    });
    observer.observe(document.querySelector('.card-swipe-window'), { subtree: true, attributes: true, childList: true });
  });
  await touch('touchStart', x, y);
  await touch('touchMove', x, y + 300);
  await expect(page.locator('.card-face-dragging').first()).toBeVisible();
  await touch('touchEnd');
  await expect(page.locator('.card-face-dragging')).toHaveCount(0);
  expect((await stableBox(faces.nth(1))).y - first.y).toBeCloseTo(first.height + spacing.section, 0);
  await touch('touchStart', x, y);
  await touch('touchMove', x - 125, y);
  await expect(page.locator('.card-layer')).toHaveCount(2);
  await touch('touchEnd');
  await expect(faces).toHaveCount(3);
  await expect(page.locator('#card-layer-credit')).toBeVisible();
  expect(await page.evaluate(() => window.cardMotion)).toEqual([]);
});

test('横滑松手后可在过渡中反向接住，不跳到终点或误展开', async ({ page, apiMock }) => {
  await openCards(page, apiMock, 'stack', 744, 'dark');
  const deck = await stableBox(page.locator('.card-browser-viewport'));
  const x = deck.x + 380, y = deck.y + 32;
  // 在浏览器的实际过渡首帧发出反向按下，避免测试进程调度慢而错过整段动画。
  await page.evaluate(({ x, y }) => {
    const lane = document.querySelector('.card-browser-viewport');
    const grab = event => {
      if (event.propertyName !== 'transform' || event.target.id !== 'card-layer-credit') return;
      lane.removeEventListener('transitionstart', grab);
      const face = event.target.querySelector('.card-face');
      const before = face.getBoundingClientRect().left;
      face.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: x, clientY: y }));
      requestAnimationFrame(() => {
        window.interruptedSlide = { before, after: face.getBoundingClientRect().left };
      });
    };
    lane.addEventListener('transitionstart', grab);
  }, { x: x - 150, y });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 150, y, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(() => !!window.interruptedSlide);
  const caught = await page.evaluate(() => window.interruptedSlide);
  expect(caught.before).toBeGreaterThan(deck.x + 100);
  expect(caught.after).toBeGreaterThan(deck.x + 100);
  await page.mouse.move(x - 40, y, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.card-layer')).toHaveCount(1);
  await expect(page.locator('#card-layer-debit')).toBeVisible();
  await expect(page.locator('.card-stack-expanded,.card-order-dragging')).toHaveCount(0);
});
