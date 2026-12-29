const { expectPhoneConfirmation } = require('./support/confirmation');
const { selectOption } = require('./support/select-option');
const { test, expect } = require('./support/test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const JSZip = require('jszip');
const { expectSingleRefundPreview, selectBillFile, billDictionaries, longBill, longMerchant, billColumns } = require('./support/finance-import');
const { waitForMotion } = require('./support/motion');
const { chooseCategory } = require('./support/category-field');
const { stableBox } = require('./support/geometry');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');
const palettes = require('../../src/theme.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });

async function openImport(page, apiMock, options = {}) {
  const writes = [];
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': async request => {
      const key = new URL(request.url()).searchParams.get('dictType');
      expect(billDictionaries).toHaveProperty(key);
      await options.dictionaryWait;
      if (options.dictionaryError) return { json: { code: 1, message: options.dictionaryError, data: null } };
      return ok({ dictDetailList: (options.dictionaries || billDictionaries)[key] });
    },
    'GET /api/bill-import/wechat-rules': async () => {
      await options.rulesWait;
      return ok([]);
    },
    'POST /api/expense/saveBatch': async request => {
      writes.push(request.postDataJSON());
      await options.writeWait;
      return ok(true);
    },
  });
  await page.setViewportSize({ width: options.width || 390, height: options.height || 900 });
  await page.emulateMedia({ colorScheme: options.theme || 'light' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'import-fixture'));
  await page.goto('/#/pages/finance/import');
  return writes;
}

function deferred() {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  return { wait, release };
}

async function expectGuidesClosed(page) {
  const wechat = button(page, '如何导出微信账单');
  const alipay = button(page, '如何导出支付宝账单');
  await expect(wechat).toHaveAttribute('aria-expanded', 'false');
  await expect(alipay).toHaveAttribute('aria-expanded', 'false');
  await expect(wechat).toHaveText('微信账单');
  await expect(alipay).toHaveText('支付宝账单');
  await expect(page.getByText(/导入前可预览|ZIP/i)).toHaveCount(0);
  await expect(page.getByText(/用于个人对账/)).toHaveCount(0);
}

async function expectSourceLayout(page, wide) {
  const [file, picker, wechat, alipay] = await Promise.all([
    button(page, '选择文件'),
    button(page, '默认类型'),
    button(page, '如何导出微信账单'),
    button(page, '如何导出支付宝账单'),
  ].map(control => stableBox(control)));
  for (const control of [file, picker, wechat, alipay]) {
    expect(control.height).toBeGreaterThanOrEqual(spacing.controlMin);
  }
  if (wide) {
    expect(file.x + file.width).toBeLessThanOrEqual(picker.x);
    expect(wechat.x + wechat.width).toBeLessThanOrEqual(alipay.x);
    expect(wechat.y).toBeCloseTo(alipay.y, 0);
  } else {
    expect(file.y + file.height).toBeLessThanOrEqual(picker.y);
    expect(wechat.y + wechat.height).toBeLessThanOrEqual(alipay.y);
    expect(wechat.x).toBeCloseTo(alipay.x, 0);
  }
}

async function expectStaticProvider(page, name) {
  const provider = page.getByText(name, { exact: true });
  await expect(button(page, '更换账单文件')).toHaveCount(0);
  await expect(page.getByText(/更换文件|重选文件|返回预览/)).toHaveCount(0);
  await page.locator('.bill-summary .provider-icon').click();
  await provider.click();
  await expect(button(page, '确认导入')).toBeVisible();
  await expect(button(page, '选择文件')).toHaveCount(0);
}

async function requestCancel(page) {
  await button(page, '返回').click();
  const confirm = dialog(page, '取消导入');
  if (page.viewportSize().width === 390) await expectPhoneConfirmation(confirm);
  await expect(confirm.getByText('是否取消导入？', { exact: true })).toBeVisible();
  await expect(confirm.getByRole('button')).toHaveText(['取消', '确定']);
  await expect(confirm).toContainText('将返回文件选择页，本次修改不会保留。');
  await expect(button(confirm, '取消')).toBeInViewport({ ratio: 1 });
  await expect(button(confirm, '确定')).toBeInViewport({ ratio: 1 });
  return confirm;
}

async function cancelPreview(page) {
  const confirm = await requestCancel(page);
  await button(confirm, '确定').click();
  await waitForMotion(page);
  await expect(button(page, '返回预览')).toHaveCount(0);
  await expect(button(page, '选择文件')).toBeInViewport({ ratio: 1 });
  await expectGuidesClosed(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.bill-summary')).toHaveCount(0);
  await expect(button(page, '确认导入')).toHaveCount(0);
  await expect(button(page, '导入全部')).toHaveCount(0);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`账单选择文件与确认导入共用主题主色和反色文字 ${width} ${theme}`, async ({ page, apiMock }) => {
    const writes = await openImport(page, apiMock, { width, theme });
    const rgb = hex => 'rgb(' + hex.match(/[\da-f]{2}/gi).map(pair => parseInt(pair, 16)).join(', ') + ')';
    const background = rgb(palettes[theme].accentColor);
    const text = rgb(palettes[theme].onAccentColor);
    const choose = button(page, '选择文件');
    await expect(choose).toBeEnabled();
    await expect(choose.locator('.file-cta')).toHaveCSS('background-color', background);
    await expect(choose.locator('.file-title')).toHaveCSS('color', text);
    await selectBillFile(page);
    const submit = button(page, '确认导入');
    await expect(submit).toBeEnabled();
    await expect(submit.locator('.mobile-button-compact-surface')).toHaveCSS('background-color', background);
    await expect(submit.locator('.mobile-button-label')).toHaveCSS('color', text);
    expect(writes).toHaveLength(0);
  });

  test(`支付宝 GBK 账单文件 105 笔，整页预览、统计、编辑、滚动后顶部导入 ${width} ${theme}`, async ({ page, apiMock }, testInfo) => {
    const { utils } = await import('xlsx/dist/cpexcel.full.mjs');
    const dictionary = deferred(), save = deferred();
    const writes = await openImport(page, apiMock, { width, theme, dictionaryWait: dictionary.wait, writeWait: save.wait });
    const shot = async name => {
      await waitForMotion(page);
      await page.screenshot({ path: testInfo.outputPath(name + '.png') });
    };
    await expect(page.getByRole('status', { name: '正在加载默认类型' })).toBeVisible();
    await expect(button(page, '正在加载账单导入')).toBeDisabled();
    const pendingType = page.locator('.type-loading');
    await expect(pendingType).toHaveText('加载中');
    const spinner = pendingType.locator('.loading-spinner');
    const gray = /^rgb\((\d+), \1, \1\)$/;
    await expect(spinner).toHaveCSS('border-top-color', gray);
    await expect(spinner).toHaveCSS('border-right-color', gray);
    const initialType = await stableBox(pendingType);
    await shot('loading');
    const initial = await page.locator('.source-section').boundingBox();
    const guide = page.locator('.guide');
    const initialGuide = await guide.boundingBox();
    dictionary.release();
    await expect(button(page, '选择文件')).toBeEnabled();
    await expect(button(page, '粘贴 CSV 内容')).toHaveCount(0);
    await shot('source');
    expect(await stableBox(button(page, '默认类型'))).toEqual(initialType);
    expect(await page.locator('.source-section').boundingBox()).toEqual(initial);
    expect(await guide.boundingBox()).toEqual(initialGuide);
    await expectGuidesClosed(page);
    await expectSourceLayout(page, width >= 700);
    const choose = button(page, '选择文件');
    const type = button(page, '默认类型');
    const value = type.getByText('餐饮美食', { exact: true });
    const color = await value.evaluate(el => getComputedStyle(el).color);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()]);
    await expect(choose).toBeDisabled();
    await expect(type).toHaveAttribute('aria-disabled', 'true');
    await expect(value).toBeVisible();
    await expect(value).toHaveCSS('color', color);
    await expect(choose).toHaveText('选择账单文件');
    await expect(choose).not.toHaveAttribute('aria-busy', 'true');
    await expect(choose.locator('.file-progress')).toHaveCount(0);
    await shot('selecting');
    await chooser.element().dispatchEvent('cancel');
    await expect(choose).toBeEnabled();
    await expect(type).toBeEnabled();
    await expect(value).toHaveCSS('color', color);
    expect(writes).toHaveLength(0);
    await button(page, '默认类型').click();
    const picker = dialog(page, '选择默认类型');
    await expect(button(picker, '餐饮美食')).toHaveAttribute('aria-pressed', 'true');
    await shot('default-type');
    await button(picker, '关闭').click();
    await expect(picker).toHaveCount(0);
    await expect(button(page, '默认类型')).toHaveText('餐饮美食');
    await expect(button(page, '默认类型').locator(':scope > .category-icon .category-icon-image')).toBeVisible();
    await button(page, '如何导出微信账单').click();
    await expect(page.getByText(/右上角.*下载账单/)).toBeVisible();
    await shot('wechat');
    await button(page, '如何导出微信账单').click();
    await button(page, '如何导出支付宝账单').click();
    await expect(page.getByText(/右上角.*开具交易流水证明/)).toBeVisible();
    await shot('alipay');
    await selectBillFile(page, Buffer.from(utils.encode(936, longBill)));
    const submit = button(page, '确认导入');
    await expect(page.getByText('待导入 105 笔', { exact: true })).toBeVisible();
    await expect(guide).toHaveCount(0);
    await expect(page.getByText('¥2,770.40', { exact: true })).toBeVisible();
    await expect(button(page, '编辑')).toHaveCount(105);
    await expect(button(page, '选择')).toHaveCount(0);
    const firstDay = page.locator('.day').filter({ hasText: '11月30日' });
    await expect(firstDay.getByText('3 笔 · ¥29.20', { exact: true })).toBeVisible();
    await expect(firstDay).not.toContainText('_102030405060708090');
    await expect(firstDay.getByText(longMerchant, { exact: true })).toHaveCount(1);
    await expect(firstDay).toContainText('地铁 星河路 湖畔广场');
    await expect(page.getByText('-¥21.80', { exact: true })).toBeVisible();
    await expect(page.getByText('退 ¥10.00', { exact: true })).toBeVisible();
    await expectStaticProvider(page, '支付宝账单');
    await shot('preview');
    const headerPosition = await submit.boundingBox();
    const back = button(page, '返回');
    const backPosition = await back.boundingBox();
    // H5 的 fixed 即使嵌在滚动区也可能保持原位，另检查正文从导航下方开始。
    const scrollArea = await page.locator('.mobile-page-scroll').boundingBox();
    for (const box of [backPosition, headerPosition]) {
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(scrollArea.y);
    }
    expect(headerPosition.height).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(headerPosition.y).toBeLessThan((await page.locator('.bill-summary').boundingBox()).y);
    const stats = button(page, '统计');
    const statsPosition = await stableBox(stats);
    expect(statsPosition.width).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(statsPosition.height).toBeGreaterThanOrEqual(spacing.controlMin);
    await expect(stats).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await stats.click();
    await expect(button(page, '返回明细')).toHaveText('明细');
    await expect(page.getByRole('figure', { name: '月度支出', exact: true })).toBeVisible();
    for (const name of ['原交易分类', '月度支出']) {
      await expect(page.getByRole('figure', { name, exact: true }).locator('.aio-chart-renderer')).toHaveAttribute('aria-busy', 'false');
    }
    await expect(button(page, '查看交通出行明细')).toContainText('18 笔');
    await expect(button(page, '查看餐饮美食明细')).toContainText('¥717.80');
    await shot('statistics');
    await button(page, '查看交通出行明细').click();
    await expect(page.getByText('交通出行 · 18 笔', { exact: true })).toBeVisible();
    await expect(button(page, '编辑')).toHaveCount(18);
    await expect(button(page, '导入全部')).toBeInViewport();
    await expect(firstDay.locator('.day-heading')).toHaveText('11月30日 周一');
    await expect(firstDay.getByText('¥3.90', { exact: true })).toBeVisible();
    await shot('filtered');
    await button(page, '清除分类筛选').click();
    await expect(firstDay.getByText('3 笔 · ¥29.20', { exact: true })).toBeVisible();
    await expect(button(page, '批量选择')).toHaveText('多选');
    await button(page, '批量选择').click();
    await button(page, '全选').click();
    await expect(page.getByText('已选 105 笔', { exact: true })).toBeVisible();
    await expect(page.getByText('已选金额 ¥2,770.40', { exact: true })).toBeVisible();
    const actions = ['批量编辑', '删除选中', '取消'].map(label => button(page, label));
    for (const action of actions) await expect(action).toBeInViewport({ ratio: 1 });
    const positions = await Promise.all(actions.map(action => action.boundingBox()));
    expect(new Set(positions.map(box => box.y)).size).toBe(1);
    expect(positions[0].x + positions[0].width).toBeLessThanOrEqual(positions[1].x);
    expect(positions[1].x + positions[1].width).toBeLessThanOrEqual(positions[2].x);
    await shot('multi');
    await button(page, '取消').click();
    await expect(submit).toBeInViewport();
    await button(firstDay, '编辑').filter({ hasText: '模拟城市轨道交通' }).click();
    const editor = dialog(page, '导入记录');
    await expect(editor.getByText('交易号 fixture2', { exact: true })).toBeVisible();
    await expect(editor).toContainText('地铁_星河路_2026-11-30 08:12:30');
    await shot('editor');
    await editor.getByRole('textbox', { name: '备注', exact: true }).fill('模拟备注');
    await button(editor, '保存预览').click();
    await expect(editor).toHaveCount(0);
    const cancel = await requestCancel(page);
    await shot('cancel-import');
    await button(cancel, '取消').click();
    await expect(cancel).toHaveCount(0);
    await expect(guide).toHaveCount(0);
    await expect(page.getByText('待导入 105 笔', { exact: true })).toBeVisible();
    await button(page, '编辑').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.bill-summary')).not.toBeInViewport();
    await expect(back).toBeInViewport({ ratio: 1 });
    await expect(submit).toBeInViewport({ ratio: 1 });
    expect(await back.boundingBox()).toEqual(backPosition);
    expect(await submit.boundingBox()).toEqual(headerPosition);
    await shot('bottom');
    const backAtBottom = await requestCancel(page);
    await button(backAtBottom, '取消').click();
    await expect(backAtBottom).toHaveCount(0);
    await expect(button(page, '编辑').last()).toBeInViewport();
    expect(writes).toHaveLength(0);
    await submit.click();
    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await expect(submit).toBeDisabled();
    expect(await submit.boundingBox()).toEqual(headerPosition);
    await shot('submitting');
    await button(page, '返回').click();
    await expect(dialog(page, '取消导入')).toHaveCount(0);
    await expect(submit).toBeDisabled();
    save.release();
    await expect(button(page, '选择文件')).toBeInViewport();
    expect(await page.locator('.source-section').boundingBox()).toEqual(initial);
    expect(await guide.boundingBox()).toEqual(initialGuide);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toHaveLength(105);
    expect(writes[0]).toContainEqual(expect.objectContaining({
      transactionId: 'fixture2', bookkeepingAmount: 3.9, payTypeId: '99', expenseTypeId: '82', remark: '模拟备注',
      expenseDesc: '地铁_星河路_2026-11-30 08:12:30_湖畔广场_2026-11-30 09:00:03',
    }));
  });
}

test('微信与支付宝导出步骤独立展开，微信压缩包提示解压后可重选表格', async ({ page, apiMock }, testInfo) => {
  const rules = deferred();
  const writes = await openImport(page, apiMock, { width: 320, height: 680, rulesWait: rules.wait });
  const wechat = button(page, '如何导出微信账单');
  const alipay = button(page, '如何导出支付宝账单');
  const choose = button(page, '选择文件');
  await expect(choose).toBeEnabled();
  await expectGuidesClosed(page);
  await expectSourceLayout(page, false);
  await expect(page.getByRole('button', { name: /如何导出/ })).toHaveCount(2);
  await expect(choose).toHaveText('选择账单文件');
  await expect(choose).not.toHaveAttribute('aria-description', /导入前可预览|ZIP/i);
  await wechat.click();
  await expect(wechat).toHaveAttribute('aria-expanded', 'true');
  await expect(alipay).toHaveAttribute('aria-expanded', 'false');
  const wechatGuide = page.locator('.provider').filter({ has: wechat });
  await expect(wechatGuide.locator('.step-copy')).toHaveText([
    '打开微信。',
    '进入「我」→「服务」→「钱包」→「账单」→ 右上角「…」→「下载账单」。',
    '选择「用于个人对账」，交易类型选「全部」，选择时间范围和接收方式。',
    '导入下载好的 XLSX 文件。',
  ]);
  await expect(wechatGuide.locator('.step').filter({ hasText: '接收方式' }).locator('.delivery-method')).toHaveText([
    '发到邮箱下载并解压邮件附件。解压码在「微信支付」通知里。',
    '微信内接收打开「账单流水文件」消息，点「查看详情」下载账单。',
  ]);
  await expect(page.getByText(/常见问题|开具交易流水证明|ZIP/i)).toHaveCount(0);
  await expect(page.getByText(/解压码.*微信支付/)).toBeVisible();
  await alipay.press('Enter');
  await expect(alipay).toHaveAttribute('aria-expanded', 'true');
  await expect(wechat).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(/用于个人对账/)).toHaveCount(2);
  const alipayGuide = page.locator('.provider').filter({ has: alipay });
  const steps = alipayGuide.locator('.step-copy');
  await expect(steps).toHaveText([
    '打开支付宝。',
    '进入「我的」→「账单」→ 右上角「…」→「开具交易流水证明」。',
    '选择「用于个人对账」，交易类型选「全部交易」，选择时间范围和接收方式。',
    '导入下载好的 CSV 文件。',
  ]);
  await expect(alipayGuide.locator('.step').filter({ hasText: '接收方式' }).locator('.delivery-method')).toHaveText([
    '发到邮箱下载并解压邮件附件。解压码在支付宝的「服务消息」里。',
    '支付宝内接收在「消息」里打开账单通知，下载账单。',
  ]);
  const lastStep = steps.last();
  await lastStep.scrollIntoViewIfNeeded();
  await expect(lastStep).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(/文件传输助手/)).toHaveCount(0);
  await waitForMotion(page);
  await page.screenshot({ path: testInfo.outputPath('guide-narrow.png') });
  await wechat.press('Space');
  await expect(wechat).toHaveAttribute('aria-expanded', 'false');
  await expect(alipay).toHaveAttribute('aria-expanded', 'true');
  await expect(wechatGuide.locator('.step')).toHaveCount(0);
  await expect(page.getByText(/「下载账单」|微信支付/)).toHaveCount(0);
  await expect(page.getByText(/ZIP|压缩包/i)).toHaveCount(0);
  await expect(page.getByText(/解压码/)).toHaveText('下载并解压邮件附件。解压码在支付宝的「服务消息」里。');
  await expect(lastStep).toBeVisible();
  await alipay.click();
  await expectGuidesClosed(page);
  await wechat.click();
  await expect(choose).toBeEnabled();

  const workbook = readFileSync(join(__dirname, 'qa-domains-fixtures/wechat.xlsx'));
  const zipped = await new JSZip().file('模拟微信账单.xlsx', workbook).generateAsync({ type: 'nodebuffer' });
  const select = async (name, mimeType, buffer, keyboard = false) => {
    const before = await stableBox(wechat);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), keyboard ? choose.press('Enter') : choose.click()]);
    await expect(choose).toBeDisabled();
    await expect(choose).toHaveText('选择账单文件');
    await expect(choose).not.toHaveAttribute('aria-busy', 'true');
    expect(await stableBox(wechat)).toEqual(before);
    await chooser.setFiles({ name, mimeType, buffer });
  };
  await select('模拟微信账单.zip', 'application/zip', zipped, true);
  await expect(page.getByText(/微信账单请先解压.*\.xlsx/)).toBeVisible();
  await expect(choose).toBeEnabled();
  await expect(wechat).toHaveAttribute('aria-expanded', 'true');
  await expect(alipay).toHaveAttribute('aria-expanded', 'false');
  const type = button(page, '默认类型');
  await type.click();
  await button(dialog(page, '选择默认类型'), '交通出行').click();
  const value = type.getByText('交通出行', { exact: true });
  const color = await value.evaluate(el => getComputedStyle(el).color);
  const workers = [];
  page.on('worker', worker => workers.push(worker.url()));
  try {
    await select('模拟微信账单.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', workbook);
    await expect(choose).toHaveText('正在解析账单');
    await expect(type).toHaveAttribute('aria-disabled', 'true');
    await expect(value).toHaveCSS('color', color);
    await page.screenshot({ path: testInfo.outputPath('parsing.png') });
  } finally {
    rules.release();
  }
  await expectSingleRefundPreview(page);
  expect(workers.some(url => url.includes('wechat-excel.worker'))).toBe(true);
  await expectStaticProvider(page, '微信账单');
  await expect(page.getByText(/微信账单请先解压.*\.xlsx/)).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('wechat-preview.png') });
  await expect(wechat).toHaveCount(0);
  await expect(alipay).toHaveCount(0);
  await cancelPreview(page);
  await expect(type).toBeEnabled();
  await expect(value).toBeVisible();
  expect(writes).toHaveLength(0);
});

const smallBill = [
  billColumns,
  '2026-11-01 00:00:00,餐饮美食,模拟商店,fixture,"商品,餐点",支出,12.3,余额,交易成功,fixture2,fixture3,',
  '2026-11-02 09:01:00,餐饮美食,模拟早餐店,fixture,早餐,支出,6.5,余额,交易成功,fixture4,fixture5,',
  '2026-11-05 19:10:00,日用百货,模拟超市,fixture,日用品,支出,60.2,余额,交易成功,fixture6,fixture7,',
].join('\r\n');

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`默认类型弹窗搜索点选、单笔编辑搜索类型保留草稿、取消导入后只补未匹配的分类 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    const names = ['住房物业', '充值缴费', '医疗健康', '教育培训', '运动健身', '数码电器', '家居家装', '服饰装扮',
      '美容美发', '旅行度假', '爱车养车', '宠物用品', '亲子家庭', '人情往来', '快递物流', '酒店住宿',
      '保险', '公益捐赠', '办公用品', '维修服务', '商业服务', '公共交通月票与长途出行'];
    const extra = names.map((dictLabel, index) => ({ id: String(100 + index), dictLabel }));
    const dictionaries = { ...billDictionaries, exp_type: [...billDictionaries.exp_type, ...extra] };
    const writes = await openImport(page, apiMock, { width, theme, dictionaries });
    const source = page.locator('.source-section');
    const trigger = button(source, '默认类型');
    const picker = dialog(page, '选择默认类型');
    const search = picker.getByRole('textbox', { name: '搜索默认类型' });
    await trigger.click();
    await expect(button(picker, '餐饮美食')).toHaveAttribute('aria-pressed', 'true');
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('default-types.png') });
    const last = button(picker, '公共交通月票与长途出行');
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(picker.getByText('分类', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(button(picker, '关闭')).toBeInViewport({ ratio: 1 });
    await expect(search).toBeInViewport({ ratio: 1 });
    await search.fill('没有这项');
    await expect(picker.getByText('未找到匹配的默认类型')).toBeVisible();
    await search.fill(' 交通 ');
    await expect(button(picker, '餐饮美食')).toHaveCount(0);
    await expect(last).toBeVisible();
    await button(picker, '交通出行').click();
    await expect(picker).toHaveCount(0);
    await expect(trigger).toHaveText('交通出行');
    await button(page, '如何导出支付宝账单').click();
    await expect(source).toContainText('交通出行');
    const file = Buffer.from(smallBill.replace('餐饮美食', '模拟未知分类'));
    await selectBillFile(page, file);
    await expect(button(page, '编辑')).toHaveCount(3);
    const breakfast = button(page, '编辑').filter({ hasText: '模拟早餐店' });
    await breakfast.click();
    const editor = dialog(page, '导入记录');
    const remark = editor.getByRole('textbox', { name: '备注', exact: true });
    await remark.fill('模拟草稿');
    const type = button(editor, '类型');
    await type.click();
    const choices = dialog(page, '选择类型');
    const query = choices.getByRole('textbox', { name: '搜索类型' });
    await expect(button(choices, '餐饮美食')).toHaveAttribute('aria-pressed', 'true');
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('record-types.png') });
    await query.fill('住宿');
    await button(choices, '关闭').click();
    await expect(choices).toHaveCount(0);
    await expect(type).toHaveText('餐饮美食');
    await type.click();
    await expect(query).toHaveValue('');
    await query.fill('月票');
    await expect(button(choices, '交通出行')).toHaveCount(0);
    await button(choices, '公共交通月票与长途出行').click();
    await expect(choices).toHaveCount(0);
    await expect(type).toHaveText('公共交通月票与长途出行');
    await expect(remark).toHaveValue('模拟草稿');
    await button(editor, '保存预览').click();
    await expect(breakfast).toContainText('公共交通月票与长途出行 · 支付宝');
    await cancelPreview(page);
    await page.screenshot({ path: info.outputPath('cancelled.png') });
    await trigger.click();
    await expect(search).toHaveValue('');
    await expect(button(picker, '交通出行')).toHaveAttribute('aria-pressed', 'true');
    await search.fill('餐饮');
    await button(picker, '关闭').click();
    await expect(picker).toHaveCount(0);
    await expect(trigger).toHaveText('交通出行');
    await selectBillFile(page, file);
    await expect(button(page, '编辑')).toHaveCount(3);
    expect(writes).toHaveLength(0);
    await button(page, '确认导入').click();
    await expect(button(page, '选择文件')).toBeEnabled();
    expect(writes).toHaveLength(1);
    expect(writes[0].map(row => row.expenseTypeId)).toEqual(['82', '81', '83']);
  });
}

test('账单取消导入后可重选，空账单和错误金额不恢复旧预览，千分位金额可正确提交', { tag: '@core' }, async ({ page, apiMock }) => {
  const writes = await openImport(page, apiMock);
  const original = smallBill.replace('12.3', '"1,234.56"').replace('6.5,余额', '￥52.00,余额');
  await selectBillFile(page, Buffer.from(original));
  const total = page.getByText('¥1,346.76', { exact: true });
  await expect(total).toBeVisible();
  await cancelPreview(page);
  await selectBillFile(page, Buffer.from('模拟空账单'));
  await expect(page.getByText('账单没有可导入的成功支出', { exact: true })).toBeVisible();
  await selectBillFile(page, Buffer.from(original.replace('1,234.56', '1,23.45')));
  await expect(page.getByText('第 2 行交易金额格式有误，请检查文件', { exact: true })).toBeVisible();
  await expect(total).toHaveCount(0);
  await expect(button(page, '选择文件')).toBeEnabled();
  await selectBillFile(page, Buffer.from(original));
  await expect(button(page, '选择文件')).toHaveCount(0);
  await expect(total).toBeVisible();
  expect(writes).toHaveLength(0);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes).toHaveLength(1);
  expect(writes[0].map(row => row.bookkeepingAmount)).toEqual([1234.56, 52, 60.2]);
});

test('统计页返回可继续预览，确认取消后只导入新账单', async ({ page, apiMock }) => {
  const writes = await openImport(page, apiMock);
  await selectBillFile(page, Buffer.from(smallBill));
  await button(page, '统计').click();
  const chart = page.getByRole('figure', { name: '月度支出', exact: true });
  await expect(chart).toBeVisible();
  await expect(chart.locator('.chart-x-label')).toHaveText(['2026-11']);
  await expect(chart.locator('.chart-bar-animated')).toHaveCount(1);
  await expect(chart.locator('.chart-bar-segment')).toHaveCount(2);
  await chart.getByRole('slider').press('ArrowRight');
  await expect(chart.getByRole('tooltip').locator('.chart-category-total')).toHaveText('2026-11 · 合计 79.00元');
  await expect(chart.getByRole('tooltip').locator('.chart-category-amount')).toHaveText(['60.20元', '18.80元']);
  await chart.getByRole('slider').press('Escape');
  const now = Date.now();
  await page.clock.setFixedTime(now);
  const cancel = await requestCancel(page);
  await button(cancel, '取消').click();
  await expect(cancel).toHaveCount(0);
  await expect(chart).toBeVisible();
  await expect(page.getByText('待导入 3 笔', { exact: true })).toBeVisible();

  // 第二次主动返回需跨过 400ms 防连点窗口。
  await page.clock.setFixedTime(now + 500);
  await cancelPreview(page);
  await selectBillFile(page, Buffer.from(smallBill.split('\r\n').slice(0, 2).join('\r\n')));
  await expect(button(page, '编辑')).toHaveCount(1);
  await expect(page.getByText('待导入 1 笔', { exact: true })).toBeVisible();
  await expect(chart).toHaveCount(0);
  expect(writes).toHaveLength(0);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes).toEqual([[expect.objectContaining({ transactionId: 'fixture2', bookkeepingAmount: 12.3 })]]);
});

test('账单同名类型与支付方式按 ID 区分，取消编辑和批量不修改保留原值', async ({ page, apiMock }) => {
  const expenseTypeId = '9223372036854775701';
  const payTypeId = '9223372036854775702';
  const dictionaries = {
    exp_type: [...billDictionaries.exp_type, { id: expenseTypeId, dictLabel: '餐饮美食', dictValue: 'fixture-food', icon: 'lucide:coffee' }],
    pay_type: [...billDictionaries.pay_type, { id: payTypeId, dictLabel: '支付宝', dictValue: 'fixture-pay' }],
  };
  const writes = await openImport(page, apiMock, { dictionaries });
  async function chooseSecond(field, label) {
    await button(page, field).click();
    const picker = dialog(page, '选择' + field);
    const matches = button(picker, label);
    await expect(matches).toHaveCount(2);
    await matches.last().click();
    await expect(picker).toHaveCount(0);
    await expect(button(page, field)).toHaveText(label);
  }
  await chooseSecond('默认类型', '餐饮美食');
  await selectBillFile(page, Buffer.from(smallBill.replace('餐饮美食', '模拟未匹配')));
  const first = button(page, '编辑').filter({ hasText: '模拟商店' });
  const second = button(page, '编辑').filter({ hasText: '模拟早餐店' });
  await first.click();
  const editor = dialog(page, '导入记录');
  await chooseCategory(page, '类型', '交通出行');
  await chooseCategory(page, '支付方式', '微信');
  await button(editor, '取消').click();
  await expect(first).toContainText('餐饮美食 · 支付宝');
  await second.click();
  await chooseSecond('类型', '餐饮美食');
  await chooseSecond('支付方式', '支付宝');
  await button(editor, '保存预览').click();
  await expect(editor).toHaveCount(0);
  await button(page, '批量选择').click();
  await button(page, '选择').filter({ hasText: '模拟超市' }).click();
  await button(page, '批量编辑').click();
  const batch = dialog(page, '批量编辑');
  await chooseSecond('批量类型', '餐饮美食');
  await chooseSecond('批量支付方式', '支付宝');
  await button(batch, '应用').click();
  await expect(batch).toHaveCount(0);
  await button(page, '批量选择').click();
  await button(page, '选择').filter({ hasText: '模拟商店' }).click();
  await button(page, '批量编辑').click();
  await expect(button(batch, '应用')).toBeDisabled();
  await chooseCategory(page, '批量类型', '交通出行');
  await chooseCategory(page, '批量类型', '不修改');
  await chooseCategory(page, '批量支付方式', '微信');
  await button(batch, '应用').click();
  await expect(batch).toHaveCount(0);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject([
    { transactionId: 'fixture2', expenseTypeId, payTypeId: '98' },
    { transactionId: 'fixture4', expenseTypeId, payTypeId },
    { transactionId: 'fixture6', expenseTypeId, payTypeId },
  ]);
});

test('账单文件按金额排序，仅修改指定字段，筛选全选不误删隐藏记录', async ({ page, apiMock }, testInfo) => {
  const writes = await openImport(page, apiMock);
  await selectBillFile(page, Buffer.from(smallBill));
  await expect(page.getByText('¥79.00', { exact: true })).toBeVisible();
  await expect(page.getByText('餐饮美食 · 支付宝 · 商品,餐点', { exact: true })).toBeVisible();
  await button(page, '筛选排序').click();
  const sheet = dialog(page, '筛选');
  await selectOption(page, sheet, '排序', '金额降序');
  await button(sheet, '确定').click();
  await expect(button(page, '编辑').first()).toContainText('模拟超市');
  await button(page, '批量选择').click();
  await button(page, '全选').click();
  await expect(page.getByText('已选金额 ¥79.00', { exact: true })).toBeVisible();
  await button(page, '取消选择').filter({ hasText: '模拟早餐店' }).click();
  await expect(page.getByText('已选金额 ¥72.50', { exact: true })).toBeVisible();
  await waitForMotion(page);
  await page.screenshot({ path: testInfo.outputPath('selected.png') });
  await button(page, '批量编辑').click();
  const batch = dialog(page, '批量编辑');
  await expect(button(batch, '应用')).toBeDisabled();
  await chooseCategory(page, '批量支付方式', '微信');
  await button(batch, '应用').click();
  await expect(batch).toHaveCount(0);
  await expect(button(page, '编辑').filter({ hasText: '模拟超市' })).toContainText('日用百货 · 微信');
  await expect(button(page, '编辑').filter({ hasText: '模拟商店' })).toContainText('餐饮美食 · 微信');
  await button(page, '统计').click();
  await button(page, '查看餐饮美食明细').click();
  await button(page, '批量选择').click();
  await button(page, '全选').click();
  await expect(page.getByText('已选 2 笔', { exact: true })).toBeVisible();
  await button(page, '删除选中').click();
  const confirm = dialog(page, '删除选中');
  await button(confirm, '取消').click();
  await expect(button(page, '取消选择')).toHaveCount(2);
  await button(page, '删除选中').click();
  await button(confirm, '确定').click();
  await expect(page.getByText('待导入 1 笔', { exact: true })).toBeVisible();
  await expect(button(page, '编辑')).toHaveCount(1);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes[0]).toHaveLength(1);
  expect(writes[0][0]).toMatchObject({ transactionId: 'fixture6', expenseTypeId: '83', payTypeId: '98' });
});

test('账单文件只显示重复交易，单笔删除与小数校验后，筛选状态导入整份预览', async ({ page, apiMock }) => {
  const writes = await openImport(page, apiMock);
  await selectBillFile(page, Buffer.from(smallBill.replace('fixture4', 'fixture2')));
  await button(page, '确认导入').click();
  await expect(page.getByText('待处理 · 2 笔', { exact: true })).toBeVisible();
  await expect(page.getByText('交易号重复', { exact: true })).toHaveCount(2);
  expect(writes).toHaveLength(0);
  await button(page, '编辑').filter({ hasText: '模拟早餐店' }).click();
  const editor = dialog(page, '导入记录');
  await button(editor, '删除').click();
  await button(dialog(page, '删除'), '确定').click();
  await expect(button(page, '编辑')).toHaveCount(2);
  await button(page, '编辑').filter({ hasText: '模拟商店' }).click();
  const amount = editor.locator('[aria-label="记账金额"] input');
  await amount.fill('2.675');
  await button(editor, '保存预览').click();
  await expect(editor.getByText('请填写金额，最多两位小数')).toBeVisible();
  await amount.fill('2.67');
  await button(editor, '保存预览').click();
  await expect(page.getByText('¥62.87', { exact: true })).toBeVisible();
  await button(page, '统计').click();
  await expect(button(page, '查看餐饮美食明细')).toContainText('¥2.67');
  await button(page, '查看餐饮美食明细').click();
  await expect(button(page, '编辑')).toHaveCount(1);
  await button(page, '导入全部').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes[0]).toHaveLength(2);
  expect(writes[0]).toContainEqual(expect.objectContaining({ transactionId: 'fixture2', bookkeepingAmount: 2.67 }));
});

test('账单文件缺少交易时间时可原地补全并继续导入', async ({ page, apiMock }, testInfo) => {
  const writes = await openImport(page, apiMock);
  await selectBillFile(page, Buffer.from(smallBill.replace('2026-11-05 19:10:00', '2026-11-31 19:10:00')));
  await button(page, '确认导入').click();
  await expect(page.getByText('待处理 · 1 笔', { exact: true })).toBeVisible();
  await button(page, '编辑').click();
  const editor = dialog(page, '导入记录');
  await button(editor, '保存预览').click();
  await expect(editor.getByText('请选择时间', { exact: true })).toBeVisible();
  await waitForMotion(page);
  await page.screenshot({ path: testInfo.outputPath('missing-date.png') });
  await button(editor, '交易日期').click();
  const today = dialog(page, '交易日期日历').locator('.calendar-today');
  const date = await today.getAttribute('aria-label');
  await today.click();
  await expect(dialog(page, '交易日期日历')).toHaveCount(0);
  const time = editor.locator('uni-picker[aria-label="交易时间"]');
  await time.click();
  await page.locator('.uni-picker-action-confirm:visible').click();
  await expect(time).toHaveText(/\d\d:\d\d/);
  const hhmm = await time.innerText();
  await button(editor, '保存预览').click();
  await expect(button(page, '编辑')).toHaveCount(3);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes[0]).toContainEqual(expect.objectContaining({ transactionId: 'fixture6', expenseDate: date, expenseTime: hhmm.trim() + ':00' }));
});

test('账单文件窄屏大额和长商户名不截断金额，加载失败重试和下拉刷新保留预览', async ({ page, apiMock }, testInfo) => {
  const options = { width: 320, height: 680, dictionaryError: '模拟字典失败' };
  const writes = await openImport(page, apiMock, options);
  await expect(page.getByText('模拟字典失败', { exact: true })).toBeVisible();
  const failed = await stableBox(page.locator('.page-state-initial-error'));
  const guide = page.locator('.guide');
  await button(page, '如何导出微信账单').click();
  await expect(page.getByText(/右上角.*下载账单/)).toBeVisible();
  const beforeRetry = await stableBox(guide);
  const retry = deferred();
  options.dictionaryError = '';
  options.dictionaryWait = retry.wait;
  try {
    await button(page, '重试').click();
    await expect(page.getByRole('status', { name: '正在加载默认类型' })).toBeVisible();
    await waitForMotion(page);
    expect(await stableBox(guide)).toEqual(beforeRetry);
  } finally {
    retry.release();
  }
  await expect(button(page, '选择文件')).toBeEnabled();
  const ready = await stableBox(page.locator('.source-section'));
  expect(ready.height).toBeCloseTo(failed.height, 0);
  expect(await stableBox(guide)).toEqual(beforeRetry);
  await selectBillFile(page, Buffer.from(longBill.replaceAll('21.8', '98765432.61')));
  const amount = page.locator('.bill-summary .amount');
  await expect(amount).toHaveText(/¥1,\d{3},\d{3},\d{3}\.\d\d/);
  expect(await amount.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('large-amount.png') });
  const heading = page.locator('.day-heading').first();
  const before = await stableBox(heading);
  const refresh = deferred();
  options.dictionaryWait = refresh.wait;
  options.dictionaryError = '模拟刷新失败';
  await pullDown(page, '.mobile-page-scroll');
  await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'true');
  await expect(button(page, '编辑')).toHaveCount(105);
  refresh.release();
  await expect(page.getByRole('alert', { name: '更新失败：模拟刷新失败', exact: true })).toBeVisible();
  await expect(button(page, '编辑')).toHaveCount(105);
  // 下拉回弹结束后再点击，避免浏览器为仍在移动的重试按钮自动滚动。
  await waitForMotion(page);
  expect(await stableBox(heading)).toEqual(before);
  options.dictionaryError = '';
  await button(page, '重试').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'false');
  await waitForMotion(page);
  expect(await stableBox(heading)).toEqual(before);
  expect(writes).toHaveLength(0);
});

test('长账单分批展示，同日合计和全选覆盖未滚到的行，追加后按原行号取消选择', async ({ page, apiMock }) => {
  const writes = await openImport(page, apiMock);
  const rows = Array.from({ length: 150 }, (_, i) =>
    `2026-10-01 12:00:00,餐饮美食,模拟商户${i},fixture,模拟餐费,支出,2,余额,交易成功,fixture${i},order${i},`);
  await selectBillFile(page, Buffer.from([billColumns, ...rows].join('\r\n')));
  await expect(page.getByText('150 笔 · ¥300.00', { exact: true })).toBeVisible();
  await expect(button(page, '编辑')).toHaveCount(120);
  await button(page, '批量选择').click();
  await button(page, '全选').click();
  await expect(page.getByText('已选 150 笔', { exact: true })).toBeVisible();
  await expect(page.getByText('已选金额 ¥300.00', { exact: true })).toBeVisible();
  await page.locator('.mobile-page-scroll').hover();
  await page.mouse.wheel(0, 30000);
  await expect(button(page, '取消选择')).toHaveCount(150);
  await button(page, '取消选择').filter({ hasText: '模拟商户149' }).click();
  await expect(page.getByText('已选 149 笔', { exact: true })).toBeVisible();
  await button(page, '批量编辑').click();
  const batch = dialog(page, '批量编辑');
  await chooseCategory(page, '批量支付方式', '微信');
  await button(batch, '应用').click();
  await expect(batch).toHaveCount(0);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes[0]).toHaveLength(150);
  expect(writes[0].filter(row => row.payTypeId === '98')).toHaveLength(149);
  expect(writes[0].find(row => row.transactionId === 'fixture149').payTypeId).toBe('99');
});

test('同日长账单回收屏外行后能回滚、编辑首尾明细并正确导入', async ({ page, apiMock }) => {
  const writes = await openImport(page, apiMock);
  const entries = Array.from({ length: 300 }, (_, i) =>
    `2026-10-01 12:00:00,餐饮美食,商户${i},fixture,模拟餐费,支出,2,余额,交易成功,fixture${i},order${i},`);
  await selectBillFile(page, Buffer.from([billColumns, ...entries].join('\r\n')));
  const blocks = page.locator('.bill-block');
  const first = page.getByText('商户0', { exact: true });
  const last = page.getByText('商户299', { exact: true });
  await expect(first).toBeVisible();
  await page.locator('.mobile-page-scroll').hover();
  for (const count of [9, 12, 15]) {
    await page.mouse.wheel(0, 30000);
    await expect(blocks).toHaveCount(count);
  }
  await page.mouse.wheel(0, 30000);
  await expect(last).toBeInViewport();
  await expect(first).toHaveCount(0);
  const editor = dialog(page, '导入记录');
  for (const [target, id] of [[last, 299], [first, 0]]) {
    if (id === 0) {
      await page.locator('.mobile-page-scroll').hover();
      await page.mouse.wheel(0, -30000);
      await expect(first).toBeInViewport();
    }
    await target.click();
    await expect(editor).toContainText('交易号 fixture' + id);
    await editor.getByRole('textbox', { name: '备注', exact: true }).fill('模拟备注' + id);
    await button(editor, '保存预览').click();
    await expect(editor).toHaveCount(0);
  }
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeEnabled();
  expect(writes[0]).toHaveLength(300);
  for (const id of [0, 299]) expect(writes[0].find(row => row.transactionId === 'fixture' + id).remark).toBe('模拟备注' + id);
});
