const { expect } = require('./test');
const { waitForMotion } = require('./motion');
const { stableBox } = require('./geometry');

async function chooseCategory(page, fieldLabel, optionName, pickerLabel = fieldLabel) {
  const field = page.getByRole('button', { name: fieldLabel, exact: true });
  await field.click();
  const picker = page.getByRole('dialog', { name: '选择' + pickerLabel, exact: true });
  await picker.getByRole('button', { name: optionName, exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(field).toContainText(optionName);
}

async function openAppearance(page, editor) {
  await editor.getByRole('button', { name: '图标和颜色', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '选择图标和颜色', exact: true });
  await expect(picker).toBeVisible();
  return picker;
}

async function swipeCategory(page, name, dx = -84, dy = 0) {
  const target = page.locator('.category-row').filter({
    has: page.getByRole('switch', { name: '启用分类：' + name, exact: true }),
  });
  return swipeCategoryRow(target, dx, dy);
}

async function swipeCategoryRow(target, dx = -84, dy = 0, cancel = false) {
  const page = target.page();
  await target.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await stableBox(target);
  const touch = await page.context().newCDPSession(page);
  const point = step => ({ x: x + width / 2 + dx * step / 7, y: y + height / 2 + dy * step / 7 });
  try {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
    for (let i = 1; i <= 7; i++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(i)] });
    }
    await touch.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  } finally { await touch.detach(); }
}

async function inspectWardrobeCategoryActions(page, shot) {
  const name = '模拟衣柜分类';
  const button = label => page.getByRole('button', { name: label, exact: true });
  for (const label of ['新增衣橱分类', '编辑分类' + name, '删除分类：' + name]) {
    const deleting = label.startsWith('删除');
    if (deleting) await swipeCategoryRow(button('查看分类' + name));
    await button(label).click();
    const dialog = page.getByRole('dialog', { name: deleting ? '删除分类' + name : '衣橱分类编辑', exact: true });
    await expect(dialog).toBeVisible();
    await waitForMotion(page);
    await shot(label);
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await waitForMotion(page);
  }
}

module.exports = { chooseCategory, openAppearance, swipeCategory, swipeCategoryRow, inspectWardrobeCategoryActions };
