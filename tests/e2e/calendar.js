const { expect } = require('./support/test');

async function expectCalendarWithoutTitle(calendar) {
  await expect(calendar.getByRole('button', { name: '选择年份', exact: true })).toBeVisible();
  // 顶部可见文字应从年份或年份范围开始，不能在导航前插入字段名或通用标题。
  await expect(calendar).toHaveText(/^\s*\d{4}\s*(?:年|—)/, { useInnerText: true });
}

// 通过用户可操作的年月面板选日期，不写 DOM 值或触发内部组件事件。
async function selectCalendarDate(page, trigger, value) {
  await trigger.click();
  const calendar = page.getByRole('dialog', { name: /日历$/ });
  await expectCalendarWithoutTitle(calendar);
  await calendar.getByRole('button', { name: '选择年份', exact: true }).click();
  const target = Number(value.slice(0, 4));
  for (let pageIndex = 0; pageIndex < 750; pageIndex++) {
    const year = calendar.getByRole('button', { name: target + '年', exact: true });
    if (await year.count()) { await year.click(); break; }
    const first = Number((await calendar.locator('.calendar-option').first().getAttribute('aria-label')).replace('年', ''));
    await calendar.getByRole('button', { name: target < first ? '上一组年份' : '下一组年份', exact: true }).click();
  }
  await calendar.getByRole('button', { name: Number(value.slice(5, 7)) + '月', exact: true }).click();
  await calendar.getByRole('button', { name: value, exact: true }).click();
  await expect(calendar).toHaveCount(0);
}
module.exports = { expectCalendarWithoutTitle, selectCalendarDate };
