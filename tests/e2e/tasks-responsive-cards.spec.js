const { task } = require('./task-fixture');
const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const { setup } = require('./qa-records-fixtures.js');
const fs = require('fs');
const spacing = require('../../src/styles/spacing.json');
const output = 'artifacts/tasks-responsive-cards';
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`待办真实形态卡片 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page);
    const rows = [
      task({ id: '101', title: '整理季度工作复盘材料并准备团队分享与下一季度行动计划', priority: 2, isStarred: 1, coverKey: 'design', dueDate: '2026-10-15', steps: [
        { id: '201', title: '整理完成的项目记录并补充关键指标与复盘结论', isCompleted: 0, sortOrder: 1 },
        { id: '202', title: '确认团队分享时间', isCompleted: 1, sortOrder: 2 },
        { id: '203', title: '准备分享材料和下一季度行动清单', isCompleted: 0, sortOrder: 3 },
      ] }),
      task({ id: '102', title: '预约年度体检', projectId: null, projectName: null, steps: [], plannedDate: '2026-10-20', startTime: '2026-10-20 10:00:00' }),
      task({ id: '103', title: '整理读书笔记与本周练习计划', priority: 1, coverKey: 'reading' }),
    ];
    await page.route('**/api/tasks?*', route => route.fulfill({ json: { code: 0, data: { items: rows, total: rows.length } } }));
    await page.goto('/#/pages/tasks/todo');
    const cards = page.locator('.todo-page-active .task-card');
    await expect(cards).toHaveCount(3);
    await expect(page.locator('.todo-page-active').getByText('整理完成的项目记录并补充关键指标与复盘结论', { exact: true })).toHaveCount(0);
    await expect(page.locator('.todo-page-active').getByText('确认团队分享时间', { exact: true })).toHaveCount(0);
    await waitForMotion(page);
    const add = page.getByRole('button', { name: '添加任务', exact: true });
    await expect(add).toBeInViewport({ ratio: 1 });
    const fab = await add.boundingBox();
    const art = await cards.locator('.card-art').first().boundingBox();
    expect(Math.abs(art.height - art.width * 210 / 460)).toBeLessThan(1);
    const assign = cards.getByRole('button', { name: '加入项目' });
    await expect(assign).toBeVisible();
    await expect(assign).toHaveText('');
    const right = Math.max(0, (width - spacing.contentMax) / 2) + spacing.page + spacing.inline;
    expect(Math.abs(width - fab.x - fab.width - right)).toBeLessThan(2);
    expect(Math.abs(900 - fab.y - fab.height - spacing.page)).toBeLessThan(2);
    const boxes = await cards.evaluateAll(nodes => nodes.map(node => ({ x: node.getBoundingClientRect().x, y: node.getBoundingClientRect().y, width: node.getBoundingClientRect().width })));
    const inset = Math.max(0, (width - spacing.contentMax) / 2) + spacing.page;
    const lastInRow = boxes[width >= 768 ? 1 : 0];
    expect(Math.abs(boxes[0].x - inset)).toBeLessThan(1);
    expect(Math.abs(width - lastInRow.x - lastInRow.width - inset)).toBeLessThan(1);
    expect(Math.abs(art.x - boxes[0].x - spacing.card)).toBeLessThan(1);
    expect(Math.abs(boxes[0].width - art.width - 2 * spacing.card)).toBeLessThan(1);
    if (width >= 768) {
      expect(Math.abs(boxes[1].y - boxes[0].y)).toBeLessThan(2);
      expect(Math.abs(boxes[1].x - boxes[0].x - boxes[0].width - spacing.section)).toBeLessThan(1);
      expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    } else {
      expect(boxes[1].y).toBeGreaterThan(boxes[0].y);
      expect(boxes[2].y).toBeGreaterThan(boxes[1].y);
    }
    fs.mkdirSync(output, { recursive: true });
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-page.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await cards.filter({ hasText: '整理季度' }).getByRole('button', { name: '查看步骤' }).click();
    await expect(page.locator('.todo-page-active').getByText('确认团队分享时间', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-expanded.png` });
    await page.getByRole('button', { name: /^编辑任务：整理季度/ }).press('Enter');
    const editor = page.getByRole('region', { name: '编辑任务', exact: true });
    await expect(editor).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/tasks\/task-edit\?id=101$/);
    await waitForMotion(page);
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-editor.png` });
    const save = editor.getByRole('button', { name: '保存', exact: true });
    const footerY = (await save.boundingBox()).y;
    const thumbnail = await editor.locator('.thumbnail').first().boundingBox();
    expect(Math.abs(thumbnail.height - thumbnail.width * 210 / 460)).toBeLessThan(1);
    await expect(add).toBeHidden();
    const content = page.getByRole('textbox', { name: '备注' });
    await content.fill('模拟长待办：整理项目资料、准备复盘会议并逐项核对后续安排。'.repeat(8));
    await waitForMotion(page);
    await expect(content).toHaveValue(/模拟长待办/);
    await page.getByRole('textbox', { name: '步骤3' }).evaluate(input => input.scrollIntoView({ block: 'center' }));
    await expect(page.getByRole('textbox', { name: '步骤3' })).toBeInViewport({ ratio: 1 });
    expect((await save.boundingBox()).y).toBeCloseTo(footerY, 0);
    await expect(page.getByRole('button', { name: '保存', exact: true })).toBeInViewport();
    await expect(page.getByRole('button', { name: '取消', exact: true })).toBeInViewport();
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-editor-footer.png` });
    await editor.getByRole('button', { name: '删除任务' }).click();
    const confirmation = page.getByRole('dialog', { name: '删除任务' });
    await expect(confirmation).toContainText('及全部步骤');
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-delete.png` });
    await confirmation.getByRole('button', { name: '取消', exact: true }).click();
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.locator('.todo-page-active').getByText('确认团队分享时间', { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: '管理项目', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '管理项目' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: '展开搜索', exact: true }).click();
    const search = page.getByRole('searchbox', { name: '搜索任务', exact: true });
    await search.fill('体检');
    await expect(cards).toHaveCount(1);
    await search.fill('');
    await expect(cards).toHaveCount(3);
    await page.locator('.projects').getByRole('button', { name: '进入模拟计划' }).click();
    await expect(page.getByText('项目进度')).toBeVisible();
    await expect(add).toBeInViewport({ ratio: 1 });
    await waitForMotion(page);
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-project.png` });
    await page.getByRole('button', { name: '编辑项目', exact: true }).click();
    await waitForMotion(page);
    await page.screenshot({ path: `${output}/todo-${width}-${theme}-project-editor.png` });
  });
}
