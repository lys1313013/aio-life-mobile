const { expect } = require('./test');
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
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await touch.detach(); }
}

module.exports = { chooseCategory, openAppearance, swipeCategory };
