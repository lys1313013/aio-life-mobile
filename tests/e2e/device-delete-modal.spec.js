const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');
const { deviceStatistics } = require('./support/device-statistics');

test('设备删除只在编辑页内出现，确认失败可重试，成功后返回并更新列表', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await setup(page);
  let removed = false;
  const item = { id: '9223372036854775807', name: '模拟设备', type: '81', status: '1', purchasePrice: 100 };
  await page.route('**/api/device/query?*', route => route.fulfill({ json: {
    code: 0, data: { items: removed ? [] : [item], total: removed ? 0 : 1 },
  } }));
  await page.route('**/api/device/statistics*', route => route.fulfill({ json: {
    code: 0, message: null, data: deviceStatistics(removed ? [] : [item]),
  } }));
  let calls = 0;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/device/9223372036854775807', async route => {
    expect(route.request().method()).toBe('DELETE');
    calls++;
    if (calls === 1) return route.fulfill({ json: { code: 1, message: '模拟删除失败' } });
    await pending;
    removed = true;
    await route.fulfill({ json: { code: 0, data: true } });
  });
  await page.goto('/#/pages/goods/devices');
  await expect(page.locator('.device-page-active').getByText('模拟设备', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '删除设备', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '新增设备', exact: true }).click();
  const editor = page.locator('.record-edit-page');
  await expect(editor.getByRole('button', { name: '删除设备', exact: true })).toHaveCount(0);
  await expect(editor.getByRole('button', { name: '关闭', exact: true })).toHaveCount(0);
  await editor.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '编辑设备', exact: true }).click();
  const remove = editor.getByRole('button', { name: '删除设备', exact: true });
  await expect(remove).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await remove.click();
  const confirmation = page.getByRole('dialog', { name: '删除设备', exact: true });
  await expect(confirmation.getByText('确定删除设备「模拟设备」？', { exact: true })).toBeVisible();
  await confirmation.getByRole('button', { name: '取消', exact: true }).click();
  expect(calls).toBe(0);
  await remove.click();
  await confirmation.getByRole('button', { name: '确定', exact: true }).click();
  await expect(confirmation.getByRole('alert')).toHaveText('模拟删除失败');
  await expect(editor).toBeVisible();
  const save = page.getByRole('button', { name: '保存', exact: true });
  const formActions = editor.locator('.form-actions-primary').filter({ has: save });
  try {
    await confirmation.getByRole('button', { name: '确定', exact: true }).click();
    await expect(save).toBeDisabled();
    await expect(formActions.getByRole('button', { name: '取消', exact: true })).toBeDisabled();
    await expect(confirmation.getByRole('button', { name: '取消', exact: true })).toBeDisabled();
    await expect(remove).toHaveAttribute('aria-busy', 'true');
    await expect(remove).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  } finally {
    release();
  }
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.device-page-active').getByText('模拟设备', { exact: true })).toHaveCount(0);
  expect(calls).toBe(2);
});
