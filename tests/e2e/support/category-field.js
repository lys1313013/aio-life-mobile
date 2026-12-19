const { expect } = require('./test');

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

module.exports = { chooseCategory, openAppearance };
