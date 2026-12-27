const { test, expect } = require('./support/test');
const { exerciseTypes } = require('./support/exercise-types');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const day = '2026-11-15';
const recordId = '9223372036854775807';
const typeId = '9223372036854775806';
const response = data => ({ json: { code: 0, message: null, data } });

async function prepareEditor(page, theme) {
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(theme => {
    localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'keyboard-fixture' }));
    localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: theme }));
  }, theme);
}

const exerciseCategories = response([{ id: '2', name: '运动', color: '#3fb27f' }]);
const editorMocks = {
  'GET /api/auth/secondary-lock/menus': response([]),
  'GET /api/menu/visuals': response({ menus: [], cards: {}, bindingRequiredPaths: [] }),
  'GET /api/timeTrackerCategory/list': exerciseCategories,
  'GET /api/timeRecord/relateTypes': response([]),
  'GET /api/exerciseRecord/types': response(exerciseTypes([{ id: typeId, dictLabel: '俯卧撑' }])),
};

async function expectInputVisible(dialog, input) {
  await expect.poll(async () => {
    const viewport = await dialog.locator('.modal-scroll').boundingBox();
    const field = await input.boundingBox();
    return field.y >= viewport.y && field.y + field.height <= viewport.y + viewport.height;
  }, { message: '当前输入项应完整显示在弹窗滚动区内' }).toBe(true);
  const save = dialog.getByRole('button', { name: '保存', exact: true });
  await expect(save).toBeInViewport();
  expect(await save.evaluate(node => {
    const box = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  })).toBe(true);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`时迹输入避让与恢复 ${width} ${theme}`, async ({ page, apiMock }) => {
    const originalHeight = 900;
    await page.setViewportSize({ width, height: originalHeight });
    await prepareEditor(page, theme);
    const record = { id: recordId, date: day, categoryId: '2', startMinute: 600, endMinute: 659,
      title: '模拟运动', description: '模拟备注', exerciseVersion: 'opened',
      exercises: Array.from({ length: 20 }, (_, index) => ({ id: String(100 + index), exerciseTypeId: typeId, exerciseCount: 10 })) };
    apiMock({
      ...editorMocks,
      [`GET /api/timeRecord/${recordId}`]: response(record),
      'GET /api/timeRecord/query': response([record]),
    });
    await page.goto(`/#/pages/time/edit?id=${recordId}&date=${day}`);
    const editor = page.getByRole('dialog', { name: '编辑时迹', exact: true });
    const notes = editor.locator('.compact-description textarea');
    await expect(notes).toHaveValue('模拟备注');
    await waitForMotion(page);
    const original = await stableBox(editor);
    await page.screenshot({ path: `artifacts/time-keyboard/${width}-${theme}-normal.png` });
    await notes.fill('模拟输入中的备注，键盘收起后保留。');
    // 缩小可见视口模拟软键盘；微信键盘事件与原生滚动另行验证。
    const keyboardViewport = 460;
    await page.setViewportSize({ width, height: keyboardViewport });
    await expectInputVisible(editor, notes);
    const reduced = await stableBox(editor);
    expect(reduced.y).toBeGreaterThanOrEqual(spacing.overlayBlock + spacing.modal);
    expect(reduced.y + reduced.height).toBeLessThanOrEqual(keyboardViewport - spacing.overlayBlock - spacing.modal + 1);
    await page.screenshot({ path: `artifacts/time-keyboard/${width}-${theme}-typing.png` });
    const title = editor.locator('.compact-title input');
    await title.fill('模拟标题修改');
    await expectInputVisible(editor, title);
    await page.setViewportSize({ width, height: originalHeight });
    await expect.poll(async () => Math.abs((await editor.boundingBox()).height - original.height)).toBeLessThan(1);
    await expect(notes).toHaveValue('模拟输入中的备注，键盘收起后保留。');
    await expect(title).toHaveValue('模拟标题修改');
    await editor.getByRole('button', { name: '俯卧撑第1组，数量10，编辑', exact: true }).click();
    const exercise = page.getByRole('dialog', { name: '编辑运动组', exact: true });
    const count = exercise.locator('.exercise-edit-count input');
    await count.fill('18');
    await page.setViewportSize({ width, height: keyboardViewport });
    await expectInputVisible(exercise, count);
    await exercise.getByRole('button', { name: '保存', exact: true }).click();
    await expect(exercise).toHaveCount(0);
    await page.setViewportSize({ width, height: originalHeight });
    await expect.poll(async () => Math.abs((await editor.boundingBox()).height - original.height)).toBeLessThan(1);
    await expect(editor.getByRole('button', { name: '俯卧撑第1组，数量18，编辑', exact: true })).toBeVisible();
    await expect(notes).toHaveValue('模拟输入中的备注，键盘收起后保留。');
  });
}

for (const selectFirst of [true, false]) {
  test(`新增时迹${selectFirst ? '先选运动' : '未选分类校验后'}输入标题和描述`, async ({ page, apiMock }) => {
    const normal = { width: 402, height: 874 };
    const typing = { width: normal.width, height: 440 };
    await page.setViewportSize(normal);
    await prepareEditor(page, 'light');
    let saved;
    apiMock({
      ...editorMocks,
      'GET /api/timeTrackerCategory/all': exerciseCategories,
      'GET /api/timeRecord/recommendNext': response({
        recommend: { startMinute: 660, endMinute: 730, categoryId: '' }, records: [],
      }),
      'GET /api/timeRecord/query': response([]),
      'GET /api/timeRecord/queryByDateRange': response([]),
      'POST /api/timeRecord': request => {
        saved = request.postDataJSON();
        return response(recordId);
      },
    });
    await page.goto(`/#/pages/time/edit?date=${day}`);
    const editor = page.getByRole('dialog', { name: '记录时间', exact: true });
    const title = editor.locator('.compact-title input');
    const notes = editor.locator('.compact-description textarea');
    const save = editor.getByRole('button', { name: '保存', exact: true });
    async function chooseExercise() {
      await editor.getByRole('button', { name: '选择分类', exact: true }).click();
      const categories = page.getByRole('dialog', { name: '选择分类', exact: true });
      await categories.getByRole('button', { name: '运动', exact: true }).click();
      await expect(categories).toHaveCount(0);
      await expect(editor.getByRole('button', { name: '添加运动', exact: true })).toBeVisible();
      await expect(editor.getByRole('alert')).toHaveCount(0);
    }
    if (selectFirst) await chooseExercise();
    await title.click();
    await page.setViewportSize(typing);
    await expectInputVisible(editor, title);
    await expect(title).toBeFocused();
    await page.keyboard.insertText('模拟健身');
    if (!selectFirst) {
      await save.click();
      await page.setViewportSize(normal);
      await expect(editor.getByRole('alert')).toHaveText('请选择分类');
    }
    await notes.click();
    await page.setViewportSize(typing);
    await expectInputVisible(editor, notes);
    await expect(notes).toBeFocused();
    const lines = ['模拟多行备注', '第二行', '第三行', '第四行', '保留草稿'];
    await page.keyboard.insertText(lines[0]);
    for (const line of lines.slice(1)) {
      await notes.press('Enter');
      await expect(notes).toBeFocused();
      await page.keyboard.insertText(line);
    }
    const draft = lines.join('\n');
    await expect(notes).toHaveValue(draft);
    await expectInputVisible(editor, notes);
    await page.screenshot({ path: `artifacts/time-keyboard/new-${selectFirst ? 'exercise' : 'validation'}.png` });
    await notes.blur();
    await page.setViewportSize(normal);
    if (!selectFirst) await chooseExercise();
    await expect(title).toHaveValue('模拟健身');
    await expect(notes).toHaveValue(draft);
    await expectInputVisible(editor, notes);
    const add = editor.getByRole('button', { name: '添加运动', exact: true });
    await expect(add).toBeInViewport({ ratio: 1 });
    const description = await stableBox(notes);
    expect((await stableBox(save)).y).toBeGreaterThanOrEqual(description.y + description.height);
    await page.screenshot({ path: `artifacts/time-keyboard/new-${selectFirst ? 'exercise' : 'validation'}-restored.png` });
    await save.click();
    await expect.poll(() => saved).toMatchObject({
      title: '模拟健身', description: draft, categoryId: '2', date: day,
    });
    await expect(page).toHaveURL(/#\/pages\/time\/index$/);
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
  });
}
