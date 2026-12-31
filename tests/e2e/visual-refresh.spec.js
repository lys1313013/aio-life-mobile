const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { setup } = require('./qa-domains-fixtures');
const fs = require('node:fs');

const output = 'artifacts/web-parity-visual-refresh';
const longId = '9223372036854775807';
async function subscriptions(page) {
  await page.clock.install({ time: new Date('2026-10-01T12:00:00') });
  await setup(page);
  const state = {
    fail: false,
    writes: [],
    // 列表接口返回已排好的顺序。此账号尚未拖动，按未过期优先、组内到期日升序返回。
    rows: [
      { id: longId, name: '模拟即将到期订阅', status: 'expiring', remainingDays: '3', category: 'video', expiryDate: '2026-10-04', remark: '模拟备注，保存后应保留' },
      { id: '44', name: '模拟名称特别长的家庭共享影音年度订阅', status: 'active', remainingDays: '40', category: 'video', expiryDate: '2026-11-10' },
      { id: '46', name: '模拟云盘订阅', status: 'active', remainingDays: '60', category: 'cloud', expiryDate: '2026-11-30' },
      { id: '43', name: '模拟音乐订阅', status: 'active', remainingDays: '80', category: 'music', expiryDate: '2026-12-20' },
      { id: '41', name: '模拟过期订阅', status: 'expired', remainingDays: '-30', category: 'study', expiryDate: '2026-09-01' },
      { id: '45', name: '模拟第二个过期订阅', status: 'expired', remainingDays: '-15', category: 'cloud', expiryDate: '2026-09-16' },
    ].map((row) => ({ startDate: '2026-01-01', price: 99, monthlyAmount: 8.25, billingCycle: 'year', provider: '模拟平台', autoRenew: 0, color: '#1677ff', isPinned: 0, ...row, remainingDays: String(row.remainingDays) })),
  };
  await page.route('**/api/membership/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const data = {
      '/api/membership/list': state.rows,
      '/api/membership/providers': [],
      '/api/membership/stats': { activeCount: 3, expiringCount: 1, renewingCount: 0, expiredCount: 2, expiringThisMonthCount: 1, renewingThisMonthCount: 0, monthlyAmount: 33 },
    }[path];
    expect(data, path).toBeDefined();
    return route.fulfill({ json: { code: 0, message: null, data } });
  });
  await page.route('**/api/membership', (route) => {
    const body = route.request().postDataJSON();
    state.writes.push({ method: route.request().method(), body });
    if (state.fail) return route.fulfill({ json: { code: 1, message: '模拟保存失败，请重试' } });
    const index = state.rows.findIndex((row) => row.id === body.id);
    state.rows[index] = { ...state.rows[index], ...body };
    return route.fulfill({ json: { code: 0, data: state.rows[index] } });
  });
  await page.goto('/#/pages/member/index');
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(4);
  await page.getByRole('switch', { name: '包含过期', exact: true }).click();
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(6);
  return state;
}

for (const width of [390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`订阅紧凑卡片与长编辑表单 ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      const state = await subscriptions(page);
      fs.mkdirSync(output, { recursive: true });
      const cards = page.locator('.member-page-active .member-card');
      await expect(cards.first()).toContainText('模拟即将到期订阅');
      await expect(cards.nth(4)).toContainText('过期订阅');
      const boxes = await cards.evaluateAll((nodes) => nodes.map((node) => {
        const b = node.getBoundingClientRect();
        return { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right };
      }));
      if (width < 700) {
        expect(boxes[1].x).toBeCloseTo(boxes[0].x, 0);
        expect(boxes[1].y).toBeGreaterThanOrEqual(boxes[0].y + boxes[0].height);
      } else {
        expect(boxes[1].y).toBeCloseTo(boxes[0].y, 0);
        expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width);
      }
      for (const box of boxes) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width + 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${output}/member-${width}-${theme}.png`, fullPage: true });
      await cards.first().click();
      const dialog = page.getByRole('region', { name: '编辑订阅', exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('textbox', { name: '名称', exact: true })).toHaveValue('模拟即将到期订阅');
      await waitForMotion(page);
      const box = await dialog.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(901);
      await page.screenshot({ path: `${output}/member-${width}-${theme}-edit.png`, fullPage: true });
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await page.getByRole('button', { name: '新增订阅', exact: true }).click();
      const create = page.getByRole('region', { name: '新增订阅', exact: true });
      await expect(create.getByRole('button', { name: '选择会员平台' })).toBeEnabled();
      await waitForMotion(page);
      const placeholderColor = theme === 'dark' ? 'rgb(160, 166, 177)' : 'rgb(98, 110, 130)';
      await expect(create.getByText('请选择日期', { exact: true }).first()).toHaveCSS('color', placeholderColor);
      for (const [label, text] of [['名称', '请输入订阅名称'], ['价格', '¥ 0.00'], ['当前月均', '¥ 0.00'], ['备注', '请输入备注']]) {
        const hint = create.locator(`[aria-label="${label}"]`).getByText(text, { exact: true });
        await expect(hint).toBeVisible();
        await expect(hint).toHaveCSS('color', placeholderColor);
      }
      await page.screenshot({ path: `${output}/member-${width}-${theme}-create.png` });
      const price = create.locator('input[aria-label="价格"]');
      await price.fill('12.50');
      const amounts = create.getByText('¥ 0.00', { exact: true }).filter({ visible: true });
      await expect(amounts).toHaveCount(0);
      await price.clear();
      await expect(amounts).toHaveCount(2);
      expect(state.writes).toEqual([]);
    });
  }
}

test('订阅编辑失败恢复保留完整字段和长ID', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await subscriptions(page);
  await expect(page.locator('.member-page-active .member-card')).toHaveCount(6);
  await page.getByRole('button', { name: '编辑订阅：模拟即将到期订阅', exact: true }).click();
  const dialog = page.getByRole('region', { name: '编辑订阅', exact: true });
  await dialog.getByRole('textbox', { name: '名称', exact: true }).fill('模拟即将到期订阅更新');
  state.fail = true;
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toContainText('模拟保存失败，请重试');
  await expect(dialog.getByRole('textbox', { name: '名称', exact: true })).toHaveValue('模拟即将到期订阅更新');
  state.fail = false;
  const retry = dialog.getByRole('button', { name: '保存', exact: true });
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: '编辑订阅：模拟即将到期订阅更新', exact: true })).toBeVisible();
  const update = { method: 'PUT', body: { id: longId, name: '模拟即将到期订阅更新' } };
  expect(state.writes).toEqual([update, update]);
  expect(state.rows.find(row => row.id === longId)).toMatchObject({
    ...update.body, remark: '模拟备注，保存后应保留', category: 'video', provider: '模拟平台', monthlyAmount: 8.25,
  });
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`工具和反馈紧凑列表及详情 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page);
    const feedback = [0, 1, 2].map((i) => ({ id: String(70 + i), title: ['模拟建议：完善记录的筛选与统计', '模拟问题：长标题列表与触控区域验收', '模拟反馈：希望增加图表对比'][i], content: '模拟反馈正文，记录具体场景和期望行为。', feedbackType: ['SUGGESTION', 'BUG', 'QUESTION'][i], summary: '模拟反馈摘要，说明具体场景。', commentCount: i, status: ['PENDING', 'PROCESSING', 'RESOLVED'][i], createTime: '2026-10-01 12:00:00', comments: [], files: [] }));
    await page.route('**/api/feedback/my*', (route) => route.fulfill({ json: { code: 0, data: { items: feedback, total: feedback.length } } }));
    await page.route('**/api/feedback/my/*', (route) => route.fulfill({ json: { code: 0, data: feedback[0] } }));
    fs.mkdirSync(output, { recursive: true });
    for (const [route, action, dialogName] of [
      ['mcp/index', '输入参数并调用 fixture_tool', 'fixture_tool'],
      ['records/feedback', '反馈详情', '反馈详情'],
    ]) {
      await page.goto('/#/pages/' + route);
      const button = page.getByRole('button', { name: action, exact: true }).first();
      await expect(button).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const prefix = `${output}/${route.replace('/', '-')}-${width}-${theme}`;
      await page.screenshot({ path: prefix + '-page.png', fullPage: true });
      await button.click();
      const dialog = page.getByRole('dialog', { name: dialogName, exact: true });
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(901);
      await page.screenshot({ path: prefix + '-detail.png', fullPage: true });
    }
  });
}
