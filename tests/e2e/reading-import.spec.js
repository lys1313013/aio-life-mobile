const { test, expect } = require('./support/test');
const XLSX = require('xlsx');

const ok = data => ({ json: { code: 0, message: null, data } });
const file = (count = 1) => {
  const id = '9223372036854775807';
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['douban_subject_id', 'title', 'author', 'publication', 'url', 'status', 'marked_date', 'rating', 'remark'],
    ...Array.from({ length: count }, (_, i) => {
      const subjectId = i === 0 ? id : String(10000 + i);
      return [subjectId, i ? '模拟图书 ' + i : '模拟图书', '模拟作者', '模拟出版社',
        'https://book.douban.com/subject/' + subjectId + '/', 'completed', '2026-09-10', 4, '模拟书评'];
    }),
  ]), 'Books');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['key', 'value'], ['format', 'douban-book-export'], ['version', 1], ['source', 'douban'], ['douban_user_id', 'fixture'],
  ]), '_Meta');
  return { name: 'fixture-books.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) };
};

test('阅读导入校验账号、重试已选文件、触底展开书单并整批提交', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'reading-import-fixture'));
  let previews = 0, writes = 0;
  let cachedRequest;
  const row = { id: '99', title: '模拟图书', type: 1, status: 'completed', rankings: [] };
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/creative-works/rankings': ok([]),
    'GET /api/read-record/page': req => {
      const items = writes && req.url().includes('completed') ? [row] : [];
      return ok({ items, total: items.length });
    },
    'POST /api/read-record/import/douban/preview': req => {
      const data = req.postDataJSON();
      expect(data.format).toBe('douban-book-export');
      expect(data.records[0]).toMatchObject({ doubanSubjectId: '9223372036854775807', author: '模拟作者', publication: '模拟出版社', rating: 4, markedDate: '2026-09-10' });
      previews++;
      if (previews === 2) {
        cachedRequest = data;
        return { status: 503, json: { code: 1, message: '模拟预览暂不可用' } };
      }
      if (previews === 3) expect(data).toEqual(cachedRequest);
      const errors = previews === 1 ? [{ rowNumber: 0, message: '导出文件的豆瓣账号 ID 与当前绑定账号不一致' }] : [];
      return ok({ total: data.records.length, newCount: errors.length ? 0 : data.records.length, duplicateCount: 0, errorCount: errors.length, duplicates: [], errors });
    },
    'POST /api/read-record/import/douban': req => {
      expect(req.postDataJSON()).toEqual({ ...cachedRequest, duplicatePolicy: 'skip' });
      expect(req.postDataJSON().records).toHaveLength(68);
      writes++;
      return ok({ createdCount: 68, updatedCount: 0, skippedCount: 0 });
    },
  });
  await page.goto('/#/pages/records/library?kind=read');
  await page.getByRole('button', { name: '豆瓣导入', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '豆瓣阅读导入' });
  const choose = async (count = 1) => {
    const chooser = page.waitForEvent('filechooser');
    await dialog.getByRole('button', { name: '选择 Excel' }).click();
    await (await chooser).setFiles(file(count));
  };
  const submit = dialog.getByRole('button', { name: '导入', exact: true });
  await choose();
  await expect(dialog.getByText('导出文件的豆瓣账号 ID 与当前绑定账号不一致')).toBeVisible();
  await expect(submit).toBeDisabled();
  await choose(68);
  const retry = dialog.getByRole('button', { name: '重试预览' });
  await expect(retry).toBeVisible();
  await expect(submit).toBeDisabled();
  await retry.click();
  const rows = dialog.locator('.import-row');
  await expect(rows).toHaveCount(30);
  await expect(rows.first()).toContainText('新增 · 读过 · 2026-09-10');
  const scroll = dialog.locator('.modal-scroll');
  await scroll.hover();
  await page.mouse.wheel(0, 4000);
  await expect(rows).toHaveCount(60);
  await page.mouse.wheel(0, 4000);
  await expect(rows).toHaveCount(68);
  await expect(rows.last()).toContainText('69 · 模拟图书 67');
  expect(previews).toBe(3);
  await page.screenshot({ path: info.outputPath('reading-import-preview.png') });
  await submit.click();
  await expect(dialog.getByText(/新增 68 · 覆盖 0 · 跳过 0/)).toBeVisible();
  await dialog.getByRole('button', { name: '关闭导入' }).click();
  await expect(page.getByText('模拟图书', { exact: true }).first()).toBeVisible();
  expect(writes).toBe(1);
});
