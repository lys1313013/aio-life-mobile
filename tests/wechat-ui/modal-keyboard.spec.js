const { test, expect } = require('../e2e/support/test');
const { stableBox } = require('../e2e/support/geometry');
const { waitForMotion } = require('../e2e/support/motion');
const { homeCardFixture } = require('../e2e/home-card-fixture');
const { exerciseTypes } = require('../e2e/support/exercise-types');

const response = data => ({ json: { code: 0, message: null, data } });
const common = {
  'GET /api/auth/secondary-lock/menus': response([]),
  'GET /api/menu/visuals': response({ menus: [], cards: {}, bindingRequiredPaths: [] }),
};

async function prepare(page, width, theme, height = 874, safeAreaInsets = null) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(({ theme, safeAreaInsets }) => {
    localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'modal-fixture' }));
    localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: theme }));
    const listeners = new Set();
    globalThis.mockKeyboard = {
      windowInfo: info => safeAreaInsets ? { ...info, safeAreaInsets } : info,
      get capsule() {
        const top = (safeAreaInsets?.top || 0) + 6;
        return { left: innerWidth - 95, right: innerWidth - 8, width: 87, height: 32, top, bottom: top + 32 };
      },
      hideCount: 0,
      hideKeyboard() { this.hideCount++; this.emit(0); },
      onKeyboardHeightChange(fn) { listeners.add(fn); },
      offKeyboardHeightChange(fn) { listeners.delete(fn); },
      emit(height) { for (const fn of listeners) fn({ height }); },
      get count() { return listeners.size; },
    };
    // 点击、失焦、输入和选区全部走浏览器自身的事件。
  }, { theme, safeAreaInsets });
}

async function keyboard(page, height) {
  expect(await page.evaluate(() => globalThis.mockKeyboard.count)).toBe(1);
  await page.evaluate(value => globalThis.mockKeyboard.emit(value), height);
}

async function expectField(dialog, field, keyboardHeight) {
  await expect(field).toBeFocused();
  await expect.poll(async () => {
    const body = await dialog.locator('.modal-viewport').boundingBox();
    const input = await field.boundingBox();
    const box = await dialog.boundingBox();
    return input.y >= body.y - 1 && input.y + input.height <= body.y + body.height + 1
      && box.y + box.height <= dialog.page().viewportSize().height - keyboardHeight;
  }, { message: '输入项和弹窗须完整显示在模拟键盘上方' }).toBe(true);
}

function notesEditor(dialog) {
  const title = dialog.locator('.modal-footer .compact-title input');
  const notes = dialog.locator('.modal-footer .compact-description textarea');
  async function activate(field, touch = false) {
    if (touch) await field.tap();
    else await field.click();
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('maxlength', field === title ? '50' : '200');
  }
  return { title, notes, activate };
}

async function expectNotes(dialog, field, keyboardHeight) {
  await expect(field).toBeFocused();
  await expect.poll(() => dialog.evaluate((panel, keyboardTop) => {
    const areas = ['.compact-title', '.compact-description', '.save-button']
      .map(selector => panel.querySelector(selector).getBoundingClientRect());
    const body = panel.querySelector('.modal-viewport').getBoundingClientRect();
    return areas.every((rect, i) => rect.height >= 44 && rect.top >= (i ? areas[i - 1] : body).bottom - 1
      && rect.top >= 0 && rect.bottom <= keyboardTop);
  }, dialog.page().viewportSize().height - keyboardHeight), { message: '标题、描述和保存栏应处于滚动区下方，均不被键盘遮挡' }).toBe(true);
}

async function captureFields(dialog) {
  return dialog.evaluate(panel => ['.compact-title', '.compact-description', '.save-button']
    .map(selector => panel.querySelector(selector).getBoundingClientRect().toJSON()));
}

test.describe('微信纪念日弹窗触屏输入', () => {
  test.use({ hasTouch: true });
  for (const theme of ['light', 'dark']) test(`iPhone 连续三次点标题，保持原生滚动区和焦点，备注可见 ${theme}`, async ({ page, apiMock }, testInfo) => {
    await prepare(page, 402, theme, 874, { top: 62, bottom: 34 });
    apiMock({
      ...common,
      'GET /api/user/info': response({ id: '7', nickname: '模拟用户' }),
      'GET /api/anniversaryRecords': response([]),
    });
    await page.goto('/#/pages/records/anniversary?create=1');
    const dialog = page.getByRole('dialog', { name: '编辑纪念日', exact: true });
    const title = dialog.getByRole('textbox', { name: '标题', exact: true });
    const remark = dialog.getByRole('textbox', { name: '备注', exact: true });
    const save = dialog.getByRole('button', { name: '保存', exact: true });
    const viewport = dialog.locator('.modal-viewport');
    const native = viewport.locator('.modal-scroll');
    const scroll = native.locator('.uni-scroll-view > .uni-scroll-view');
    await expect(title).toBeVisible();
    await waitForMotion(page);
    const original = await stableBox(dialog);
    const before = await stableBox(native);
    await title.evaluate(node => {
      const scroll = node.closest('.modal-scroll');
      const height = scroll.getBoundingClientRect().height;
      const state = { input: node, blurs: 0, resized: false };
      node.addEventListener('blur', () => { state.blurs++; });
      const observer = new ResizeObserver(() => {
        if (scroll.getBoundingClientRect().height !== height) state.resized = true;
      });
      observer.observe(scroll);
      globalThis.mockKeyboard.title = state;
    });
    for (let i = 0; i < 3; i++) {
      await title.tap();
      await expect(title).toBeFocused();
      await keyboard(page, 373);
      await expectField(dialog, title, 373);
      await expect.poll(async () => (await viewport.boundingBox()).height).toBeLessThan(before.height);
      expect((await native.boundingBox()).height).toBe(before.height);
      expect(await scroll.evaluate(node => node.scrollTop)).toBe(0);
      expect(await title.evaluate(node => {
        const { input, blurs, resized } = globalThis.mockKeyboard.title;
        return { original: node === input && node === document.activeElement, blurs, resized };
      })).toEqual({ original: true, blurs: i, resized: false });
      await page.keyboard.insertText('纪');
      await expect(title).toHaveValue('纪'.repeat(i + 1));
      const box = await save.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(874 - 373);
      if (i === 2) {
        await page.screenshot({ path: testInfo.outputPath('anniversary-title.png') });
        await viewport.hover();
        await page.mouse.wheel(0, 450);
        await expect(dialog.getByRole('switch', { name: '添加到首页' })).toBeInViewport({ ratio: 0.99 });
        await expect(title).toBeFocused();
      }
      await title.blur();
      await keyboard(page, 0);
      await expect.poll(() => dialog.boundingBox()).toEqual(original);
    }
    await remark.tap();
    await keyboard(page, 425);
    await expectField(dialog, remark, 425);
    await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    expect((await native.boundingBox()).height).toBe(before.height);
    await page.keyboard.insertText('模拟备注');
    await expect(remark).toHaveValue('模拟备注');
    await page.screenshot({ path: testInfo.outputPath('anniversary-remark.png') });
    await title.tap();
    await keyboard(page, 373);
    await expectField(dialog, title, 373);
    await expect(title).toHaveValue('纪纪纪');
    await title.blur();
    await keyboard(page, 0);
    await expect.poll(() => dialog.boundingBox()).toEqual(original);
    await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBe(0);
    expect(await page.evaluate(() => globalThis.mockKeyboard.hideCount)).toBe(0);
  });
});

test.describe('微信收入弹窗触屏输入', () => {
  test.use({ hasTouch: true });
  test('iPhone 首次点备注，键盘短暂归零及切换金额时不丢焦，保存始终可见', async ({ page, apiMock }) => {
    await prepare(page, 402, 'light', 874, { top: 62, bottom: 34 });
    apiMock({
      ...common,
      'GET /api/user/info': response({ id: '7', nickname: '模拟用户' }),
      'GET /api/userDictType/getByDictType': response({ dictDetailList: [{ id: '1', dictLabel: '模拟收入' }] }),
      'GET /api/income/statisticsByMonth': response([]),
      'GET /api/income/query': response({ items: [], total: 0, totalAmount: '0.00' }),
    });
    await page.goto('/#/pages/finance/income?create=1');
    const dialog = page.getByRole('dialog', { name: '编辑收入', exact: true });
    const remark = dialog.getByRole('textbox', { name: '备注', exact: true });
    const amount = dialog.getByRole('spinbutton', { name: '金额', exact: true });
    const save = dialog.getByRole('button', { name: '保存', exact: true });
    await expect(remark).toBeVisible();
    await waitForMotion(page);
    const original = await stableBox(dialog);
    await remark.tap();
    await keyboard(page, 373);
    await expectField(dialog, remark, 373);
    const raised = await stableBox(dialog);
    expect(raised.y + raised.height).toBe(874 - 373);
    expect(raised.height).toBe(original.height);
    await remark.fill('模拟备注');
    for (const field of [remark, amount, remark]) {
      if (!(await field.evaluate(node => node === document.activeElement))) await field.tap();
      await keyboard(page, 0);
      const positions = await dialog.evaluate(async node => {
        const frames = [];
        for (let i = 0; i < 2; i++) {
          await new Promise(requestAnimationFrame);
          frames.push(node.getBoundingClientRect().top);
        }
        return frames;
      });
      await keyboard(page, 373);
      expect(positions).toEqual([raised.y, raised.y]);
      await expectField(dialog, field, 373);
      const box = await save.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(874 - 373);
    }
    await remark.blur();
    await keyboard(page, 0);
    await expect.poll(() => dialog.boundingBox()).toEqual(original);
    await expect(remark).toHaveValue('模拟备注');
    expect(await page.evaluate(() => globalThis.mockKeyboard.hideCount)).toBe(0);
  });
});

test.describe('微信首页时迹触屏切换', () => {
  test.use({ hasTouch: true });
  async function openHomeEditor(page, apiMock, extra = {}) {
    apiMock({
      ...common,
      'GET /api/user/info': response({ id: '7', nickname: '模拟用户' }),
      'GET /api/message/unread-count': response({ count: 0 }),
      'GET /api/menu/all': response([]),
      'GET /api/quick-nav/candidates': response([]),
      'GET /api/quick-nav/my': response([]),
      'GET /api/dashboard/tasks': response([]),
      'GET /api/home/cards': response(homeCardFixture().map(item => ({ ...item, isEnabled: Number(item.cardKey === 'section.time') }))),
      'GET /api/timeTrackerCategory/list': response([{ id: '3', name: '卫生', color: '#13c2c2' }]),
      'GET /api/timeTrackerCategory/all': response([{ id: '3', name: '卫生', color: '#13c2c2' }]),
      'GET /api/timeRecord/relateTypes': response([]),
      'GET /api/timeRecord/recommendNext': response({
        recommend: { startMinute: 471, endMinute: 471, categoryId: '3' }, records: [],
      }),
      'GET /api/timeRecord/query': response([]),
      ...extra,
    });
    // H5 底栏的外部阴影图与焦点无关，避免 CDN 请求阻塞首页 load。
    await page.route('https://cdn1000.dcloud.net.cn/img/shadow-grey.png', route => route.fulfill({ status: 204 }));
    await page.goto('/#/pages/home/index', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '新增时迹', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: '记录时间', exact: true });
    const fields = notesEditor(dialog);
    const save = dialog.getByRole('button', { name: '保存', exact: true });
    await expect(fields.title).toBeVisible();
    await expect(fields.notes).toBeVisible();
    await waitForMotion(page);
    await expect(dialog.locator('.compact-notes input, .compact-notes textarea')).toHaveCount(2);
    await expect(dialog.locator('.modal-scroll .compact-notes')).toHaveCount(0);
    await dialog.evaluate(panel => {
      const nodes = [...panel.querySelectorAll('.compact-notes input, .compact-notes textarea')];
      const events = [];
      for (const node of nodes) {
        for (const action of ['focus', 'blur']) node.addEventListener(action, () => events.push([node.tagName, action]));
      }
      window.noteSession = { nodes, events };
    });
    return { dialog, ...fields, save };
  }

  for (const theme of ['light', 'dark']) test(`时迹反复打开分类和运动选择，保留外层模糊和保存配色 ${theme}`, async ({ page, apiMock }, testInfo) => {
    await prepare(page, 390, theme, 866);
    const categories = [{ id: '3', name: '娱乐' }, { id: '4', name: '运动' }];
    const { dialog, save } = await openHomeEditor(page, apiMock, {
      'GET /api/timeTrackerCategory/list': response(categories),
      'GET /api/timeTrackerCategory/all': response(categories),
      'GET /api/exerciseRecord/types': response(exerciseTypes([{ id: '5', dictLabel: '慢跑' }])),
    });
    const outer = page.locator('.modal-mask').filter({ has: dialog }).locator('.modal-backdrop');
    const foreground = theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
    const background = theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)';
    async function checkEditor() {
      await waitForMotion(page);
      await expect(outer).toHaveCSS('opacity', '1');
      await expect(outer).toHaveCSS('backdrop-filter', 'blur(6px)');
      await expect(save).toHaveCSS('background-color', background);
      await expect(save.locator('.action-label')).toHaveCSS('color', foreground);
    }
    await checkEditor();
    await page.screenshot({ path: testInfo.outputPath('time-editor.png') });
    const picker = page.getByRole('dialog', { name: '选择分类', exact: true });
    for (const name of ['娱乐', '运动']) {
      await dialog.getByRole('button', { name: '选择分类', exact: true }).tap();
      await expect(picker).toBeVisible();
      await checkEditor();
      await picker.getByRole('button', { name, exact: true }).tap();
      await expect(picker).toHaveCount(0);
      await checkEditor();
    }
    await dialog.getByRole('button', { name: '添加运动', exact: true }).tap();
    const sports = page.getByRole('dialog', { name: '选择运动', exact: true });
    await expect(sports.getByText('慢跑', { exact: true })).toBeVisible();
    await checkEditor();
    await page.screenshot({ path: testInfo.outputPath('time-sports.png') });
    await sports.getByRole('button', { name: '关闭', exact: true }).tap();
    await expect(sports).toHaveCount(0);
    await checkEditor();
  });

  async function checkSession(field) {
    expect(await field.evaluate(node => {
      const { nodes, events } = window.noteSession;
      return nodes.length === 2 && nodes.every(n => n.isConnected)
        && nodes.includes(node) && node === document.activeElement
        && events.at(-1)[0] === node.tagName && events.at(-1)[1] === 'focus'
        && globalThis.mockKeyboard.hideCount === 0;
    })).toBe(true);
  }

  for (const theme of ['light', 'dark']) test(`安卓独立输入框交替点选，原文和选区互不干扰，点空白和保存由原生处理 ${theme}`, async ({ page, apiMock }, testInfo) => {
    await prepare(page, 390, theme, 866);
    const saved = [];
    const { dialog, title, notes, activate, save } = await openHomeEditor(page, apiMock, {
      'POST /api/timeRecord': request => {
        saved.push(request.postDataJSON());
        return response('9223372036854775807');
      },
    });
    const original = await stableBox(dialog);
    const first = theme === 'light' ? title : notes;
    const second = first === title ? notes : title;
    await activate(first, true);
    await keyboard(page, 330);
    await expectNotes(dialog, first, 330);
    const raised = await stableBox(dialog);
    expect(raised.y).toBeLessThan(original.y);
    expect(raised.y + raised.height).toBe(866 - 330);
    const geometry = await captureFields(dialog);
    const text = field => field === title ? '模拟标题' : '模拟描述\n第二行';
    const fill = async field => {
      if (field === notes && theme === 'light') {
        await notes.fill('模拟描述');
        await notes.press('End');
        await notes.press('Enter');
        await page.keyboard.insertText('第二行');
      } else await field.fill(text(field));
    };
    await fill(first);
    await activate(second, true);
    await expect(second).toHaveValue('');
    await fill(second);
    for (const field of [first, second, first, second, second, first]) {
      await activate(field, true);
      await expectNotes(dialog, field, 330);
      await expect(title).toHaveValue(text(title));
      await expect(notes).toHaveValue(text(notes));
      await checkSession(field);
      expect(await dialog.boundingBox()).toEqual(raised);
      expect(await captureFields(dialog)).toEqual(geometry);
    }
    // 移动 WebKit 的 Home 不移动输入光标。用方向键选中开头两字，描述中的换行保留。
    await activate(title, true);
    for (let i = 0; i < text(title).length; i++) await title.press('ArrowLeft');
    await title.press('Shift+ArrowRight');
    await title.press('Shift+ArrowRight');
    expect(await title.evaluate(node => [node.selectionStart, node.selectionEnd])).toEqual([0, 2]);
    await page.keyboard.insertText('更新');
    await expect(title).toHaveValue('更新标题');
    await expect(notes).toHaveValue(text(notes));
    expect(saved).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath('android-switch.png') });
    await dialog.locator('.modal-footer').tap({ position: { x: 6, y: 6 } });
    await expect(title).not.toBeFocused();
    await expect.poll(() => dialog.boundingBox()).toEqual(original);
    await activate(notes, true);
    await keyboard(page, 330);
    await expectNotes(dialog, notes, 330);
    await expect(notes).toHaveValue(text(notes));
    await save.tap();
    await expect(dialog).toHaveCount(0);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ title: '更新标题', description: '模拟描述\n第二行' });
    expect(await page.evaluate(() => globalThis.mockKeyboard.hideCount)).toBe(0);
    expect(await page.evaluate(() => globalThis.mockKeyboard.count)).toBe(0);
  });

  for (const theme of ['light', 'dark']) test(`iPhone 模拟首次聚焦后高度短暂归零，不回跳、不丢焦、不误触保存 ${theme}`, async ({ page, apiMock }, testInfo) => {
    await prepare(page, 393, theme, 852);
    const { title, notes, dialog, activate } = await openHomeEditor(page, apiMock);
    const first = theme === 'light' ? title : notes;
    const second = first === title ? notes : title;
    const initial = await stableBox(dialog);
    await activate(first, true);
    await keyboard(page, 365);
    await expectNotes(dialog, first, 365);
    const raised = await stableBox(dialog);
    const fields = await captureFields(dialog);
    expect(raised.y).toBeLessThan(initial.y);
    for (const current of [first, second, first]) {
      if (!(await current.evaluate(n => n === document.activeElement))) await activate(current, true);
      const positions = await dialog.evaluate(async panel => {
        const sample = () => panel.getBoundingClientRect().top;
        const frames = [];
        globalThis.mockKeyboard.emit(0);
        for (let i = 0; i < 2; i++) {
          await new Promise(requestAnimationFrame);
          frames.push(sample());
        }
        globalThis.mockKeyboard.emit(365);
        await new Promise(requestAnimationFrame);
        return [...frames, sample()];
      });
      expect(positions).toEqual([raised.y, raised.y, raised.y]);
      await checkSession(current);
      expect(await captureFields(dialog)).toEqual(fields);
    }
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('iphone-first.png') });
    await first.blur();
    await keyboard(page, 0);
    await expect.poll(() => dialog.boundingBox()).toEqual(initial);
  });

  for (const [width, height, keyboardHeight, theme] of [[812, 375, 210, 'dark'], [744, 490, 268, 'light'], [320, 568, 285, 'light']]) {
    test(`短窗口仍能切换标题、输入多行描述和保存 ${width}×${height}`, async ({ page, apiMock }, testInfo) => {
      await prepare(page, width, theme, height);
      const saved = [];
      const { dialog, title, notes, activate, save } = await openHomeEditor(page, apiMock, {
        'POST /api/timeRecord': request => {
          saved.push(request.postDataJSON());
          return response('9223372036854775807');
        },
      });
      const original = await stableBox(dialog);
      await activate(notes, true);
      await keyboard(page, keyboardHeight);
      await expectNotes(dialog, notes, keyboardHeight);
      const raised = await stableBox(dialog);
      const body = await dialog.locator('.modal-viewport').boundingBox();
      const footer = await dialog.locator('.modal-footer').boundingBox();
      expect(raised.y + raised.height).toBe(height - keyboardHeight);
      expect(raised.y).toBe(width > 700 ? 0 : 40);
      expect(body.height).toBeGreaterThan(0);
      expect(body.y + body.height).toBeLessThanOrEqual(footer.y);
      await notes.fill('模拟描述\n第二行\n第三行');
      for (const field of [title, notes, title]) {
        await activate(field, true);
        await expectNotes(dialog, field, keyboardHeight);
        await checkSession(field);
        expect(await dialog.boundingBox()).toEqual(raised);
      }
      await expect(notes).toHaveValue('模拟描述\n第二行\n第三行');
      await page.screenshot({ path: testInfo.outputPath('short-window.png') });
      await title.blur();
      await keyboard(page, 0);
      await expect.poll(() => dialog.boundingBox()).toEqual(original);
      await expect(dialog.getByRole('button', { name: '选择分类', exact: true })).toBeInViewport();
      await activate(title, true);
      await keyboard(page, keyboardHeight);
      await expectNotes(dialog, title, keyboardHeight);
      await title.fill('模拟标题');
      await save.tap();
      await expect(dialog).toHaveCount(0);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ title: '模拟标题', description: '模拟描述\n第二行\n第三行' });
    });
  }

  for (const theme of ['light', 'dark']) test(`iPad 横屏切换两栏时键盘仍在，标题、描述和保存逐帧不回落 ${theme}`, async ({ page, apiMock }, testInfo) => {
    await page.clock.install();
    await prepare(page, 1152, theme, 752, { top: 32, bottom: 20 });
    const { dialog, title, notes, activate } = await openHomeEditor(page, apiMock);
    const original = await stableBox(dialog);
    const body = dialog.locator('.modal-viewport');
    const date = dialog.locator('.compact-date');
    await expect(date).toBeInViewport();
    const first = theme === 'dark' ? notes : title;
    const second = first === notes ? title : notes;
    await activate(first, true);
    const keyboardHeight = 426;
    await keyboard(page, keyboardHeight);
    await expectNotes(dialog, first, keyboardHeight);
    const raised = await stableBox(dialog);
    expect(raised.y + raised.height).toBe(752 - keyboardHeight);
    expect(raised.y).toBe(32);
    expect((await body.boundingBox()).height).toBe(90);
    const range = dialog.locator('.compact-time-range');
    await expect(range).toBeInViewport({ ratio: 0.89 });
    expect((await range.boundingBox()).y).toBeLessThan(raised.y);
    const timeText = range.locator('.compact-time-label, .compact-time-number, .compact-duration');
    await expect(timeText).toHaveCount(5);
    for (const field of await timeText.all()) {
      await expect(field).toBeInViewport({ ratio: 0.99 });
    }
    await expect(date).not.toBeInViewport();
    const geometry = await captureFields(dialog);
    await dialog.evaluate(panel => {
      const nodes = [panel, ...panel.querySelectorAll('.compact-title, .compact-description, .save-button')];
      const tops = () => nodes.map(node => node.getBoundingClientRect().top);
      const start = tops();
      const frames = { count: 0, moved: false };
      const sample = () => {
        frames.count++;
        if (tops().some((value, i) => value !== start[i])) frames.moved = true;
        frames.id = requestAnimationFrame(sample);
      };
      window.switchFrames = frames;
      sample();
    });
    await first.fill(first === title ? '模拟标题' : '模拟描述\n第二行');
    await first.blur();
    await page.clock.runFor(834);
    expect(await captureFields(dialog)).toEqual(geometry);
    await activate(second, true);
    await keyboard(page, keyboardHeight);
    await second.fill(second === title ? '模拟标题' : '模拟描述\n第二行');
    for (const field of [first, second, first]) {
      await activate(field, true);
      await keyboard(page, 0);
      await page.clock.runFor(834);
      expect(await dialog.boundingBox()).toEqual(raised);
      await keyboard(page, keyboardHeight);
      await checkSession(field);
      expect(await captureFields(dialog)).toEqual(geometry);
    }
    const frames = await page.evaluate(() => {
      cancelAnimationFrame(window.switchFrames.id);
      return window.switchFrames;
    });
    expect(frames.count).toBeGreaterThan(100);
    expect(frames.moved).toBe(false);
    await expect(title).toHaveValue('模拟标题');
    await expect(notes).toHaveValue('模拟描述\n第二行');
    await page.screenshot({ path: testInfo.outputPath('ipad-landscape.png') });
    await dialog.screenshot({ path: testInfo.outputPath('ipad-time-panel.png') });
    const scroll = body.locator('.uni-scroll-view > .uni-scroll-view');
    expect(await scroll.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    // 仅改变分屏宽度，微信胶囊进入弹窗水平范围，键盘高度保持不变。
    const bottomGap = () => scroll.evaluate(node => Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop));
    await page.setViewportSize({ width: 640, height: 752 });
    await expect.poll(async () => (await body.boundingBox()).height).toBe(50);
    await expect.poll(bottomGap).toBeLessThanOrEqual(1);
    await expect(range).toBeInViewport();
    await expectNotes(dialog, first, keyboardHeight);
    await page.setViewportSize({ width: 1152, height: 752 });
    await expect.poll(() => dialog.boundingBox()).toEqual(raised);
    await keyboard(page, keyboardHeight + 32);
    await expectNotes(dialog, first, keyboardHeight + 32);
    expect((await body.boundingBox()).height).toBe(58);
    await expect.poll(bottomGap).toBeLessThanOrEqual(1);
    await expect(range).toBeInViewport();
    await expect(date).not.toBeInViewport();
    await first.blur();
    await keyboard(page, 0);
    await expect.poll(() => dialog.boundingBox()).toEqual(original);
    await expect(date).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('ipad-restored.png') });
  });

  for (const theme of ['light', 'dark']) test(`iPad 首次聚焦和切换不移动，遮挡保存时才上移 ${theme}`, async ({ page, apiMock }, testInfo) => {
    await prepare(page, 744, theme, 1133);
    const { dialog, title, notes, activate, save } = await openHomeEditor(page, apiMock);
    const original = await stableBox(dialog);
    const button = await save.boundingBox();
    const clearHeight = Math.floor(page.viewportSize().height - button.y - button.height);
    expect(clearHeight).toBeGreaterThan(336);
    // 从第一次触摸之前就逐帧观察，避免只检查回到原位的最终截图。
    await dialog.evaluate(panel => {
      const positions = () => [panel, panel.querySelector('.compact-title'), panel.querySelector('.compact-description'), panel.querySelector('.modal-footer')]
        .map(node => node?.getBoundingClientRect().top);
      const start = positions();
      const sample = () => {
        const current = positions();
        if (current.length !== start.length || current.some((y, i) => y !== start[i])) window.moved = true;
        window.frame = requestAnimationFrame(sample);
      };
      window.moved = false;
      sample();
    });
    const first = theme === 'light' ? title : notes;
    await activate(first, true);
    await keyboard(page, 336);
    await expectNotes(dialog, first, 336);
    expect(await stableBox(dialog)).toEqual(original);
    await page.screenshot({ path: testInfo.outputPath('ipad-first.png') });
    for (const field of first === title ? [notes, title, notes] : [title, notes, title, notes]) {
      await activate(field, true);
      await expectNotes(dialog, field, 336);
      await checkSession(field);
      expect(await dialog.boundingBox()).toEqual(original);
      await keyboard(page, 336);
      if (field === title) await title.fill('模拟标题');
    }
    await notes.fill('模拟描述\n第二行');
    // 键盘可以盖住面板下方的留白，保存按钮仍完整可见。
    await keyboard(page, clearHeight);
    expect(await stableBox(dialog)).toEqual(original);
    expect(await save.boundingBox()).toEqual(button);
    await page.screenshot({ path: testInfo.outputPath('ipad-switch.png') });
    expect(await page.evaluate(() => {
      cancelAnimationFrame(window.frame);
      return window.moved;
    })).toBe(false);
    await keyboard(page, clearHeight + 1);
    await expectNotes(dialog, notes, clearHeight + 1);
    const raised = await stableBox(dialog);
    expect(raised.height).toBe(original.height);
    expect(raised.y + raised.height).toBe(page.viewportSize().height - clearHeight - 1);
    await keyboard(page, 336);
    expect(await stableBox(dialog)).toEqual(raised);
    await page.screenshot({ path: testInfo.outputPath('ipad-raised.png') });
    await keyboard(page, 0);
    await expect(notes).toBeFocused();
    await expect.poll(() => dialog.boundingBox()).toEqual(original);
    await expect(title).toHaveValue('模拟标题');
    await expect(notes).toHaveValue('模拟描述\n第二行');
    await activate(title, true);
    await keyboard(page, 336);
    await expectNotes(dialog, title, 336);
    await expect(title).toHaveValue('模拟标题');
    await title.blur();
    await keyboard(page, 0);
    await expect(title).not.toBeFocused();
    await expect.poll(() => dialog.boundingBox()).toEqual(original);
  });
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`微信弹窗模拟 时迹切换标题、描述和回车时背景固定 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    await prepare(page, width, theme);
    const date = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'));
    const id = '9223372036854775807', type = '9223372036854775806';
    const record = { id, date, categoryId: '2', startMinute: 540, endMinute: 599, title: '模拟运动', description: '初始备注',
      exercises: Array.from({ length: 20 }, (_, i) => ({ id: String(100 + i), exerciseTypeId: type, exerciseCount: 10 })) };
    apiMock({
      ...common,
      'GET /api/timeTrackerCategory/list': response([{ id: '2', name: '运动', color: '#3fb27f' }]),
      'GET /api/timeTrackerCategory/all': response([{ id: '2', name: '运动', color: '#3fb27f' }]),
      'GET /api/timeRecord/relateTypes': response([]),
      'GET /api/userDictType/getByDictType': response({ dictDetailList: [{ id: type, dictLabel: '俯卧撑' }] }),
      'GET /api/timeRecord/query': request => response(new URL(request.url()).searchParams.get('date') === date ? [record] : []),
      'GET /api/timeRecord/queryByDateRange': request => {
        const range = new URL(request.url()).searchParams;
        return response(range.get('startDate') <= date && date <= range.get('endDate') ? [record] : []);
      },
      [`GET /api/timeRecord/${id}`]: response(record),
    });
    await page.goto('/#/pages/time/index');
    await page.getByRole('button', { name: /^编辑记录 模拟运动/ }).click();
    const editor = page.getByRole('dialog', { name: '编辑时迹', exact: true });
    const { title, notes, activate } = notesEditor(editor);
    const save = editor.getByRole('button', { name: '保存', exact: true });
    await expect(notes).toHaveValue('初始备注');
    await waitForMotion(page);
    const original = await stableBox(editor);
    const background = async () => ({
      track: await page.locator('.timeline-column:has(.timeline-event) .day-track').boundingBox(),
      tabs: await page.locator('uni-tabbar .uni-tabbar').boundingBox(),
      add: await page.getByRole('button', { name: '新增时迹', exact: true }).boundingBox(),
      offset: await page.locator('.tab-scroll > .uni-scroll-view > .uni-scroll-view').evaluate(node => node.scrollTop),
    });
    const before = await background();
    const mask = await page.locator('.modal-mask').boundingBox();
    expect(before.track.height).toBeGreaterThan(0);
    expect(before.tabs.height).toBeGreaterThan(0);
    await activate(title);
    await title.fill('模拟新标题');
    await keyboard(page, 390);
    await expectNotes(editor, title, 390);
    const raised = await stableBox(editor);
    expect(raised.height).toBeLessThan(original.height);
    expect(raised.y + raised.height).toBe(page.viewportSize().height - 390);
    expect(await background()).toEqual(before);
    const scroll = editor.locator('.modal-scroll > .uni-scroll-view > .uni-scroll-view');
    const fixed = await captureFields(editor);
    const viewport = editor.locator('.modal-viewport');
    const body = await viewport.boundingBox();
    expect(fixed[0].top).toBeGreaterThan(body.y + body.height);
    await viewport.hover();
    await page.mouse.wheel(0, 160);
    await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    const offset = await scroll.evaluate(node => node.scrollTop);
    await activate(notes);
    await expectNotes(editor, notes, 390);
    await expect(notes).toHaveValue('初始备注');
    await expect(title).toHaveValue('模拟新标题');
    const descriptionHeight = (await stableBox(notes)).height;
    await notes.fill('模拟第一行');
    for (let line = 2; line <= 10; line++) {
      await notes.press('Enter');
      await page.keyboard.insertText('模拟第' + line + '行');
      await expectNotes(editor, notes, 390);
      expect((await notes.boundingBox()).height).toEqual(descriptionHeight);
      expect(await editor.boundingBox()).toEqual(raised);
      expect(await page.locator('.modal-mask').boundingBox()).toEqual(mask);
      expect(await background()).toEqual(before);
    }
    await expect(notes).toHaveValue(/模拟第10行$/);
    expect(await captureFields(editor)).toEqual(fixed);
    expect(await scroll.evaluate(node => node.scrollTop)).toEqual(offset);
    expect((await save.boundingBox()).y).toBeGreaterThanOrEqual((await notes.boundingBox()).y + descriptionHeight - 1);
    await page.screenshot({ path: testInfo.outputPath('typing.png') });
    await notes.blur();
    await keyboard(page, 0);
    await expect.poll(() => editor.boundingBox()).toEqual(original);
    expect(await background()).toEqual(before);
    await editor.getByRole('button', { name: '俯卧撑第1组，数量10，编辑', exact: true }).click();
    const group = page.getByRole('dialog', { name: '编辑运动组', exact: true });
    const count = group.locator('.exercise-edit-count input');
    const groupSave = group.getByRole('button', { name: '保存', exact: true });
    await expect(count).toBeVisible();
    await waitForMotion(page);
    const groupBox = await stableBox(group);
    await count.fill('18');
    await keyboard(page, 320);
    // 这里键盘只盖到面板留白，输入框和按钮都在键盘上方，不能重新居中。
    await expect(count).toBeFocused();
    expect(await stableBox(group)).toEqual(groupBox);
    const keyboardTop = page.viewportSize().height - 320;
    expect(groupBox.y + groupBox.height).toBeGreaterThan(keyboardTop);
    for (const control of [count, groupSave]) {
      const box = await control.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(groupBox.y);
      expect(box.y + box.height).toBeLessThanOrEqual(keyboardTop);
    }
    await keyboard(page, 350);
    await expectField(group, count, 350);
    expect((await group.boundingBox()).y).toBeLessThan(groupBox.y);
    expect(await editor.boundingBox()).toEqual(original);
    await groupSave.click();
    await expect(group).toHaveCount(0);
    await waitForMotion(page);
    await expect(editor.getByRole('button', { name: '俯卧撑第1组，数量18，编辑', exact: true })).toBeVisible();
    await expect(notes).toHaveValue(/模拟第10行$/);
    expect(await editor.boundingBox()).toEqual(original);
    expect(await background()).toEqual(before);
    await page.screenshot({ path: testInfo.outputPath('restored.png') });
  });
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) test(`微信弹窗模拟 闪念先输入内容再切换备注，失焦后恢复 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
  await prepare(page, width, theme);
  apiMock({ ...common, 'GET /api/thought/query': response({ items: [], total: 0 }) });
  await page.goto('/#/pages/records/notes?kind=think&create=1');
  const dialog = page.getByRole('dialog', { name: '新增闪念', exact: true });
  const content = dialog.getByRole('textbox', { name: '内容', exact: true });
  const remark = dialog.getByRole('textbox', { name: '备注', exact: true });
  await expect(content).toBeVisible();
  await waitForMotion(page);
  const original = await stableBox(dialog);
  await content.fill('模拟闪念');
  await keyboard(page, 400);
  await expectField(dialog, content, 400);
  expect((await dialog.boundingBox()).y).toBeLessThan(original.y);
  await dialog.getByRole('button', { name: '添加备注' }).click();
  await remark.fill('模拟备注');
  // 键盘加高到必须滚动正文，备注在输入区域末尾，滚动目标必须属于弹窗本身。
  await keyboard(page, 540);
  await expectField(dialog, remark, 540);
  await expect.poll(async () => (await dialog.boundingBox()).height).toBeLessThan(original.height);
  await page.screenshot({ path: testInfo.outputPath('thought.png') });
  await remark.blur();
  await expect.poll(() => dialog.boundingBox()).toEqual(original);
  await expect(content).toHaveValue('模拟闪念');
  await expect(remark).toHaveValue('模拟备注');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.mockKeyboard.count)).toBe(0);
});

test('微信弹窗模拟 新增普通时迹在键盘打开后才溢出，标题与描述来回切换不重复滚动', async ({ page, apiMock }) => {
  await prepare(page, 390, 'light');
  apiMock({
    ...common,
    'GET /api/timeTrackerCategory/list': response([{ id: '3', name: '学习', color: '#4a69e0' }]),
    'GET /api/timeRecord/relateTypes': response([]),
    'GET /api/timeRecord/recommendNext': response({
      recommend: { startMinute: 660, endMinute: 730, categoryId: '3' }, records: [],
    }),
    'GET /api/timeRecord/query': response([]),
  });
  await page.goto('/#/pages/time/edit?date=2026-11-15');
  const dialog = page.getByRole('dialog', { name: '记录时间', exact: true });
  const { title, notes, activate } = notesEditor(dialog);
  const scroll = dialog.locator('.modal-scroll > .uni-scroll-view > .uni-scroll-view');
  await expect(title).toBeVisible();
  await waitForMotion(page);
  const original = await stableBox(dialog);
  expect(await scroll.evaluate(node => node.scrollTop)).toBe(0);
  await activate(title);
  await title.fill('模拟学习');
  await keyboard(page, 500);
  await expectNotes(dialog, title, 500);
  const raised = await stableBox(dialog);
  await expect.poll(() => scroll.evaluate(node => node.scrollHeight > node.clientHeight
    && Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop) <= 1)).toBe(true);
  await expect(dialog.locator('.compact-date')).not.toBeInViewport();
  await expect(dialog.locator('.compact-time-range')).toBeInViewport({ ratio: 0.99 });
  const bottom = await scroll.evaluate(node => node.scrollTop);
  await dialog.locator('.modal-viewport').hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBeLessThan(bottom);
  const offset = await scroll.evaluate(node => node.scrollTop);
  for (const field of [notes, title, notes]) {
    await activate(field);
    await expectNotes(dialog, field, 500);
    await expect(field).toHaveValue(field === notes ? '' : '模拟学习');
    expect(await dialog.boundingBox()).toEqual(raised);
    expect(await scroll.evaluate(node => node.scrollTop)).toBe(offset);
  }
  await notes.fill('模拟输入\n第二行\n第三行\n第四行');
  await notes.blur();
  await keyboard(page, 0);
  await expect(notes).not.toBeFocused();
  await expect.poll(() => dialog.boundingBox()).toEqual(original);
  await expect(title).toHaveValue('模拟学习');
  await expect(notes).toHaveValue('模拟输入\n第二行\n第三行\n第四行');
  expect(await scroll.evaluate(node => node.scrollTop)).toBe(0);
});

test('微信独立活动编辑页不接管键盘，切换字段及返回时保留滚动位置', async ({ page, apiMock }) => {
  await prepare(page, 390, 'light');
  const items = Array.from({ length: 16 }, (_, i) => ({
    id: String(i + 1), title: '模拟活动 ' + i, participants: '模拟同伴', venue: '模拟场地',
    eventDate: '2026-12-01', eventType: '1', files: [],
  }));
  apiMock({
    ...common,
    'GET /api/sysDictType/getByDictType': response({ dictDetailList: [{ value: '1', label: '演出' }] }),
    'GET /api/event-records': response({ items, total: items.length }),
  });
  await page.goto('/#/pages/records/activity');
  const add = page.getByRole('button', { name: '新增活动', exact: true });
  const list = page.locator('.mobile-page-scroll > .uni-scroll-view > .uni-scroll-view');
  const listPosition = () => list.evaluate(node => node.scrollTop);
  await expect(page.getByRole('button', { name: '编辑活动：模拟活动 0', exact: true })).toBeVisible();
  await waitForMotion(page);
  await list.hover();
  await page.mouse.wheel(0, 380);
  await expect.poll(listPosition).toBeGreaterThan(0);
  const originalPosition = await listPosition();
  await add.click();
  const form = page.getByRole('region', { name: '新增活动', exact: true });
  const field = name => form.getByRole('textbox', { name, exact: true });
  const body = form.locator('.mobile-page-scroll > .uni-scroll-view > .uni-scroll-view');
  const offset = () => body.evaluate(node => node.scrollTop);
  await form.getByRole('button', { name: '更多信息', exact: true }).click();
  await expect(field('订单号')).toBeVisible();
  await waitForMotion(page);
  expect(await page.evaluate(() => globalThis.mockKeyboard.count)).toBe(0);
  await field('活动名称').fill('模拟名称');
  await expect(field('活动名称')).toBeFocused();
  await body.hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(offset).toBeGreaterThan(0);
  const manual = await offset();
  for (const name of ['城市', '地点']) {
    await field(name).fill('模拟' + name);
    await expect(field(name)).toBeFocused();
    await expect(field(name)).toBeInViewport({ ratio: 0.99 });
    expect(await offset()).toBe(manual);
  }
  await field('地点').blur();
  await body.hover();
  await page.mouse.wheel(0, 900);
  await expect(field('订单号')).toBeInViewport();
  await field('订单号').fill('模拟订单');
  await expect(field('订单号')).toBeFocused();
  await expect(field('订单号')).toBeInViewport({ ratio: 0.99 });
  await expect.poll(offset).toBeGreaterThan(manual);
  await expect(form.getByRole('button', { name: '保存', exact: true })).toBeInViewport();
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(add).toBeVisible();
  await expect.poll(listPosition).toBe(originalPosition);
  expect(await page.evaluate(() => globalThis.mockKeyboard.count)).toBe(0);
});

test('微信里程碑弹窗在已滚动的列表上切换字段，保留手动位置，仅避让被遮挡的描述', async ({ page, apiMock }) => {
  await prepare(page, 390, 'light', 650);
  const items = Array.from({ length: 16 }, (_, i) => ({
    id: String(i + 1), title: '模拟里程碑 ' + i, date: '2026-12-01', type: 'life', tags: [],
  }));
  apiMock({ ...common, 'GET /api/milestones': response(items) });
  await page.goto('/#/pages/records/milestones');
  const list = page.locator('.mobile-page-scroll > .uni-scroll-view > .uni-scroll-view');
  const listPosition = () => list.evaluate(node => node.scrollTop);
  await expect(page.getByRole('button', { name: '编辑里程碑：模拟里程碑 0', exact: true })).toBeVisible();
  await waitForMotion(page);
  await list.hover();
  await page.mouse.wheel(0, 380);
  await expect.poll(listPosition).toBeGreaterThan(0);
  const originalPosition = await listPosition();
  await page.getByRole('button', { name: '新增里程碑', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '编辑里程碑', exact: true });
  const field = name => dialog.getByRole('textbox', { name, exact: true });
  const body = dialog.locator('.modal-scroll > .uni-scroll-view > .uni-scroll-view');
  const offset = () => body.evaluate(node => node.scrollTop);
  await expect(field('标题')).toBeVisible();
  await waitForMotion(page);
  const expanded = await stableBox(dialog);
  await field('标题').fill('模拟名称');
  await keyboard(page, 300);
  await expectField(dialog, field('标题'), 300);
  await dialog.locator('.modal-viewport').hover();
  await page.mouse.wheel(0, 60);
  await expect.poll(offset).toBeGreaterThan(0);
  const manual = await offset();
  await field('标签').fill('模拟标签');
  await keyboard(page, 300);
  await expectField(dialog, field('标签'), 300);
  expect(await offset()).toBe(manual);
  expect(await listPosition()).toBe(originalPosition);
  await field('标签').blur();
  await keyboard(page, 0);
  await expect.poll(() => dialog.boundingBox()).toEqual(expanded);
  await field('描述').fill('模拟描述');
  await keyboard(page, 345);
  await expectField(dialog, field('描述'), 345);
  await expect.poll(offset).toBeGreaterThan(manual);
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeInViewport();
  expect(await listPosition()).toBe(originalPosition);
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await listPosition()).toBe(originalPosition);
  expect(await page.evaluate(() => globalThis.mockKeyboard.count)).toBe(0);
});
