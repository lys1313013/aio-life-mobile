const { expectAnnouncementOnly } = require('./support/loading');
const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');
const { stableBox } = require('./support/geometry');
const path = require('node:path');
const spacing = require('../../src/styles/spacing.json');
const out = path.resolve('artifacts/bank-card-stack');

test.use({ hasTouch: true });

async function prepare(page, baseURL, width, theme) {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: theme });
  const state = await setup(page, baseURL, 'stack');
  state.cards = Array.from({ length: 7 }, (_, i) => ({ ...state.cards[0], id: String(88 + i), bankName: `模拟银行 ${i + 1}`, cardName: `模拟卡 ${i + 1}`, sortOrder: i, coverColor: ['#334766', '#38605C', '#685174', '#87534F', '#716348', '#414854'][i % 6] }));
  await page.goto('/#/pages/finance/cards');
  await expect(page.locator('.card-stack .card')).toHaveCount(7);
  return state;
}
async function gap(page) {
  return page.locator('.card-stack .card').evaluateAll(nodes => nodes[1].getBoundingClientRect().top - nodes[0].getBoundingClientRect().top);
}
async function touch(cdp, type, x = 0, y = 0) {
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }] });
}
async function startGesture(page, cdp, x, y) {
  await touch(cdp, 'touchStart', x, y);
  // 不停留，后续第一段位移必须直接开始拖动。
}
async function settled(page) {
  await expect(page.locator('.card-stack-rebounding')).toHaveCount(0);
}

test('银行卡反复展开和切换视图后仍能点三点，按钮起手不拖动卡包', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'bank-menu-fixture');
    localStorage.setItem('bank-card-view-mode', 'stack');
  });
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/bank-cards/banks': ok([{ id: '9', name: '模拟银行' }]),
    'GET /api/bank-cards/tags': ok([]),
    'GET /api/bank-cards': ok(['0123', '4567'].map((cardNoLast4, sortOrder) => ({
      id: '922337203685477570' + sortOrder, bankId: '9', bankName: '模拟银行', cardType: 'debit',
      cardName: '模拟卡', status: 'normal', coverFileIds: [], tags: [], cardNoLast4, sortOrder,
    }))),
  });
  await page.goto('/#/pages/finance/cards');
  const first = page.locator('.card').first();
  const face = first.locator('.card-face');
  const more = first.getByRole('button', { name: '银行卡更多操作', exact: true });
  const checkDelete = async () => {
    await more.tap();
    await page.getByRole('menuitem', { name: '删除银行卡' }).tap();
    const dialog = page.getByRole('dialog', { name: '删除银行卡' });
    await expect(dialog).toContainText('删除尾号 0123 的银行卡？');
    await dialog.getByRole('button', { name: '取消' }).tap();
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeEnabled();
  };
  await face.tap({ position: { x: 40, y: 28 } });
  await expect(more).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  const box = await stableBox(more);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await touch(cdp, 'touchStart', x, y);
  await touch(cdp, 'touchMove', x, y - 48);
  await touch(cdp, 'touchCancel');
  await expect(face).toHaveAttribute('aria-expanded', 'true');
  await checkDelete();
  await face.tap();
  await expect(more).toBeHidden();
  await face.tap({ position: { x: 40, y: 28 } });
  await checkDelete();
  await page.getByRole('button', { name: '切换为平铺视图' }).tap();
  await checkDelete();
  await page.getByRole('button', { name: '切换为堆叠视图' }).tap();
  await expect(more).toBeHidden();
  await face.tap({ position: { x: 40, y: 28 } });
  await checkDelete();
});

async function sampleRebound(page) {
  return page.evaluate(() => new Promise(resolve => {
    const started = performance.now(), samples = [];
    function frame() {
      const nodes = document.querySelectorAll('.card-stack .card');
      samples.push(nodes[1].getBoundingClientRect().top - nodes[0].getBoundingClientRect().top);
      if (performance.now() - started < 650) requestAnimationFrame(frame);
      else resolve(samples);
    }
    frame();
  }));
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`卡片起手下拉不刷新，结束或取消后卡片外可刷新 ${width} ${theme}`, async ({ page, baseURL }) => {
    await prepare(page, baseURL, width, theme);
    // 让七张卡完全展开后仍能在卡包下方完成一次完整的刷新手势。
    const cards = page.locator('.card-stack .card-face');
    const initialFace = await stableBox(cards.first());
    const outsideGap = 40, pullDistance = 170;
    const viewportHeight = Math.ceil(initialFace.y + await cards.count() * (initialFace.height + spacing.section)
      + outsideGap + pullDistance + 1);
    await page.setViewportSize({ width, height: viewportHeight });
    await waitForMotion(page);
    const cdp = await page.context().newCDPSession(page);
    let cardRequests = 0;
    page.on('request', r => { if (new URL(r.url()).pathname === '/api/bank-cards') cardRequests++; });
    const face = await stableBox(page.locator('.card-face').first());
    const x = face.x + 80, y = face.y + 28;
    const initial = await gap(page);
    for (const ending of ['touchEnd', 'touchCancel']) {
      const before = cardRequests;
      // 直接下拉应展开卡包，不能把手势移交给刷新，也不能误开编辑。
      await touch(cdp, 'touchStart', x, y);
      for (const dy of [20, 60, 110, 170]) await touch(cdp, 'touchMove', x, y + dy);
      expect((await page.locator('.card-face').first().boundingBox()).y).toBeCloseTo(face.y, 0);
      await touch(cdp, ending);
      await expect(page.locator('.card-face-dragging')).toHaveCount(0);
      await settled(page);
      expect(await gap(page)).toBeGreaterThan(initial);
      await expect(page.locator('.record-edit-page')).toHaveCount(0);
      expect(cardRequests).toBe(before);

      // 卡包下方留白属于滚动容器，确认禁用状态没有遗留到下一次手势。
      const last = await page.locator('.card').last().boundingBox();
      const outsideY = last.y + last.height + outsideGap;
      expect(outsideY + pullDistance).toBeLessThan(viewportHeight);
      const stack = page.locator('.card-stack');
      const beforeRefresh = await stableBox(stack);
      let releaseRefresh;
      const refreshResponse = new Promise(resolve => { releaseRefresh = resolve; });
      await page.route('**/api/bank-cards', async route => {
        await refreshResponse;
        await route.fallback();
      }, { times: 1 });
      try {
        await touch(cdp, 'touchStart', width / 2, outsideY);
        for (const dy of [20, 60, 110, pullDistance]) await touch(cdp, 'touchMove', width / 2, outsideY + dy);
        await touch(cdp, 'touchEnd');
        await expect.poll(() => cardRequests).toBe(before + 1);
        await expectAnnouncementOnly(page.getByRole('status', { name: '正在更新内容', exact: true }));
        await expect(page.locator('.card-stack .card')).toHaveCount(7);
        const refreshingStack = await stableBox(stack);
        // 下拉指示器会平移整个滚动内容，卡片自身的高度和相对位置应保持不变。
        expect(refreshingStack.height).toBeCloseTo(beforeRefresh.height, 0);
        expect((await stableBox(page.locator('.card-face').first())).y - refreshingStack.y)
          .toBeCloseTo(face.y - beforeRefresh.y, 0);
        await page.screenshot({ path: test.info().outputPath(`refresh-${ending}.png`) });
      } finally {
        releaseRefresh();
      }
      await expect(page.getByRole('status', { name: '正在更新内容', exact: true })).toHaveCount(0);
      await expect.poll(async () => (await page.locator('.card-face').first().boundingBox())?.y).toBeCloseTo(face.y, 0);
    }
    // 拖动后的下一次真实轻点先展开；微小手抖不应被判为拖动。
    await touch(cdp, 'touchStart', x, y);
    await touch(cdp, 'touchMove', x + 2, y + 2);
    await touch(cdp, 'touchEnd');
    const editor = page.locator('.record-edit-page');
    await expect(editor).toHaveCount(0);
    await expect(page.locator('.card-face').first()).toHaveAttribute('aria-expanded', 'true');
    // 展开后再次轻点收起，不打开编辑。
    await touch(cdp, 'touchStart', x, y);
    await touch(cdp, 'touchEnd');
    await expect(editor).toHaveCount(0);
    await expect(page.locator('.card-face').first()).toHaveAttribute('aria-expanded', 'false');
  });

  test(`卡包原生触摸连续展开与收拢 ${width} ${theme}`, async ({ page, baseURL }) => {
    const state = await prepare(page, baseURL, width, theme);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let cardRequests = 0;
    page.on('request', r => { if (new URL(r.url()).pathname === '/api/bank-cards') cardRequests++; });
    await waitForMotion(page);
    const cdp = await page.context().newCDPSession(page);
    const face = await page.locator('.card-face').first().boundingBox();
    const x = face.x + 80, y = face.y + 28;
    const initial = await gap(page);
    await startGesture(page, cdp, x, y);
    const samples = [];
    for (const dy of [30, 65, 100]) {
      await touch(cdp, 'touchMove', x, y + dy);
      await expect.poll(() => gap(page)).toBeGreaterThan(initial + dy - 2);
      samples.push(await gap(page));
    }
    expect(samples[1] - samples[0]).toBeCloseTo(35, 0);
    expect(samples[2] - samples[1]).toBeCloseTo(35, 0);
    await touch(cdp, 'touchEnd');
    await expect(page.locator('.card-face-dragging')).toHaveCount(0);
    // 用完整回弹周期内的逐帧读数排除中途吸附又跳回原位。
    const stationary = await sampleRebound(page);
    expect(Math.min(...stationary)).toBeCloseTo(samples[2], 0);
    expect(Math.max(...stationary)).toBeCloseTo(samples[2], 0);
    await expect(page.locator('.card-stack-expanded')).toHaveCount(0);
    await page.screenshot({ path: `${out}/${width}-${theme}-partial.png`, fullPage: true });
    await startGesture(page, cdp, x, y);
    await touch(cdp, 'touchMove', x, y + 320);
    const stretched = await gap(page);
    expect(stretched).toBeGreaterThan(face.height + 12 + 3);
    expect(stretched).toBeLessThan(face.height + 12 + 20);
    await page.screenshot({ path: `${out}/${width}-${theme}-elastic.png` });
    await touch(cdp, 'touchEnd');
    const rebound = await sampleRebound(page);
    await settled(page);
    const full = await gap(page);
    expect(full).toBeCloseTo(face.height + 12, 0);
    expect(Math.min(...rebound)).toBeLessThan(full - 0.2); // 轻微越过原位，再回到边界。
    const separate = await page.locator('.card-face').evaluateAll(nodes => nodes.every((n, i) => i === 0 || n.getBoundingClientRect().top > nodes[i - 1].getBoundingClientRect().bottom));
    expect(separate).toBe(true);
    await page.screenshot({ path: `${out}/${width}-${theme}-separated.png`, fullPage: true });
    // 分段上推逐步收拢；越过边界后反向拖动立即响应。
    await startGesture(page, cdp, x, y + 160);
    await touch(cdp, 'touchMove', x, y + 80);
    expect(await gap(page)).toBeCloseTo(full - 80, 0);
    await touch(cdp, 'touchMove', x, y - 20);
    const nearClosed = await gap(page);
    await touch(cdp, 'touchMove', x, y + 10);
    expect(await gap(page)).toBeGreaterThan(nearClosed);
    await touch(cdp, 'touchCancel');
    await expect(page.locator('.card-face-dragging')).toHaveCount(0);
    await settled(page);

    // 收拢端同样有阻尼，拉得更远时增量变小，且保留可点选区域。
    await startGesture(page, cdp, x, y + 160);
    await touch(cdp, 'touchMove', x, y + 110);
    const compressed = await gap(page);
    await touch(cdp, 'touchMove', x, y + 60);
    const compressedMore = await gap(page);
    await touch(cdp, 'touchMove', x, y + 10);
    const compressedMost = await gap(page);
    expect(compressed).toBeLessThan(initial);
    expect(compressedMore).toBeLessThan(compressed);
    expect(compressedMost).toBeGreaterThanOrEqual(44);
    expect(compressedMore - compressedMost).toBeLessThan(compressed - compressedMore);
    await touch(cdp, 'touchEnd');
    const lowerRebound = await sampleRebound(page);
    await settled(page);
    // 默认露出120px与收拢下限50px不同，回弹应落在收拢下限。
    expect(await gap(page)).toBeCloseTo(50, 0);
    expect(Math.max(...lowerRebound)).toBeGreaterThan(50 + 0.2);
    await page.getByRole('button', { name: '切换为平铺视图' }).click();
    await expect(page.getByRole('button', { name: '银行卡更多操作', exact: true })).toHaveCount(7);
    expect(cardRequests).toBe(0); // 卡包拖动未误触下拉刷新。
    expect(state.calls).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('卡包外正常滚动、触摸取消恢复、鼠标直接拖动', async ({ page, baseURL }) => {
  await prepare(page, baseURL, 768, 'light');
  await waitForMotion(page);
  const cdp = await page.context().newCDPSession(page);
  const face = await page.locator('.card-face').first().boundingBox();
  const x = face.x + 80, y = face.y + 28;
  await startGesture(page, cdp, x, y);
  await touch(cdp, 'touchMove', x, y + 300);
  await touch(cdp, 'touchEnd');
  await settled(page);
  const full = await gap(page);
  const scroller = page.locator('.mobile-page-scroll .uni-scroll-view');
  await touch(cdp, 'touchStart', 60, 620);
  for (const top of [580, 520, 460, 400, 340]) await touch(cdp, 'touchMove', 60, top);
  await touch(cdp, 'touchEnd');
  await expect.poll(() => scroller.evaluateAll(nodes => Math.max(...nodes.map(n => n.scrollTop)))).toBeGreaterThan(50);
  expect(await gap(page)).toBeCloseTo(full, 0);
  await page.getByRole('button', { name: '切换为平铺视图' }).click();
  await page.getByRole('button', { name: '切换为堆叠视图' }).click();
  // 真鼠标无须等待触摸生成的兼容事件保护期。
  await page.locator('.card-face').first().scrollIntoViewIfNeeded();
  const first = await page.locator('.card-face').first().boundingBox();
  await page.mouse.move(first.x + 80, first.y + 120);
  await page.mouse.down();
  await page.mouse.move(first.x + 80, first.y + 40, { steps: 8 });
  await expect(page.locator('.card-face-dragging').first()).toBeVisible();
  await page.mouse.up();
  expect(await gap(page)).toBeLessThan(full - 60);
  await expect(page.locator('.card-stack-expanded')).toHaveCount(0);
  await expect(page.locator('.card-face-dragging')).toHaveCount(0);
});

test('回弹中可重新接住，触摸取消与切换视图不残留动画', async ({ page, baseURL }) => {
  await page.clock.install();
  await prepare(page, baseURL, 390, 'light');
  await waitForMotion(page);
  // 冻结逻辑时钟，避免跨进程发出下一步手势前，回弹清理计时器已经结束。
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  const cdp = await page.context().newCDPSession(page);
  const face = await page.locator('.card-face').first().boundingBox();
  const x = face.x + 80, y = face.y + 28;
  await startGesture(page, cdp, x, y);
  await touch(cdp, 'touchMove', x, y + 300);
  await touch(cdp, 'touchEnd');
  await expect(page.locator('.card-stack-rebounding')).toHaveCount(1);
  await page.clock.fastForward(48);
  await touch(cdp, 'touchStart', x, y + 140);
  // CDP 返回时触摸事件可能尚未交给页面，先确认回弹已被接住。
  await settled(page);
  const caught = await gap(page);
  // 先继续拖动，避免静止按住触发 300ms 长按排序，再验证停住后不继续回弹。
  await touch(cdp, 'touchMove', x, y + 80);
  await expect.poll(() => gap(page)).toBeLessThan(caught);
  const held = await gap(page);
  await page.clock.fastForward(350); // 跨过回弹和排序的计时器。
  expect(await gap(page)).toBeCloseTo(held, 0);
  await expect(page.locator('.card-order-dragging')).toHaveCount(0);
  await touch(cdp, 'touchMove', x, y + 300);
  await expect.poll(() => gap(page)).toBeGreaterThan(face.height + spacing.section);
  await touch(cdp, 'touchCancel');
  await expect(page.locator('.card-stack-rebounding')).toHaveCount(1);
  await page.getByRole('button', { name: '切换为平铺视图' }).click();
  await expect(page.locator('.card-stack-rebounding')).toHaveCount(0);
  await page.getByRole('button', { name: '切换为堆叠视图' }).click();
  const full = await gap(page);
  expect(full).toBeCloseTo(face.height + 12, 0);
  await page.clock.fastForward(650);
  expect(await gap(page)).toBeCloseTo(full, 0);
  await page.clock.resume();
});
