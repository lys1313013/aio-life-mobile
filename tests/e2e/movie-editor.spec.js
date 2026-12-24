const { expectPhoneConfirmation } = require('./support/confirmation');
const { chooseCategory } = require('./support/category-field');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');

const id = '9223372036854775807';
const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const button = (root, name) => root.getByRole('button', { name, exact: true });
const field = (root, name) => root.locator(`[aria-label="${name}"] input`);
const sheet = (page, name) => page.getByRole('dialog', { name, exact: true });

async function setup(page, apiMock, handlers = {}) {
  const writes = [];
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'movie-editor-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/movie/page': ok({ items: [], total: 0 }),
    'GET /api/creative-works/rankings': ok([]),
    'POST /api/movie': request => { writes.push(request.postDataJSON()); return ok(null); },
    'PUT /api/movie': request => { writes.push(request.postDataJSON()); return ok(null); },
    ...handlers,
  });
  return writes;
}

async function openEditor(page, edit = false) {
  await page.goto('/#/pages/records/movie-edit' + (edit ? '?id=' + id : ''));
  const editor = page.locator('.record-edit-page');
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute('aria-label', edit ? '编辑观影' : '新增观影');
  return editor;
}

test('观影只填片名即可加入想看，保存期间拦截重复操作', async ({ page, apiMock }) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const writes = [];
  await setup(page, apiMock, {
    'POST /api/movie': async request => {
      writes.push(request.postDataJSON());
      await pending;
      return ok(null);
    },
  });
  const editor = await openEditor(page);
  const submit = button(editor, '加入想看');
  await expect(button(editor, '想看')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByRole('button', { name: '类型', exact: true })).toHaveText('电影');
  await expect(editor.locator('.form-field')).toHaveCount(3);
  await submit.click();
  await expect(editor.getByText('请输入片名', { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
  await field(editor, '片名').fill('  潮汐以南  ');
  await expect(editor.getByRole('alert')).toHaveCount(0);
  try {
    await submit.click();
    await expect.poll(() => writes.length).toBe(1);
    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await expect(button(editor, '在看')).toBeDisabled();
    await expect(button(editor, '豆瓣导入')).toBeDisabled();
    await expect(button(editor, '取消')).toBeDisabled();
    await expect(field(editor, '片名')).toBeDisabled();
  } finally { release(); }
  await expect(page).toHaveURL(/records\/library\?kind=movie$/);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    title: '潮汐以南', type: 1, status: 'not_started', currentProgress: 0, totalProgress: 0, rating: null, fileId: null,
  });
  expect(writes[0]).not.toHaveProperty('id');
  expect(writes[0]).not.toHaveProperty('coverImgUrl');
});

test('从片单新增观影可以仅存豆瓣链接，加入想看后回到未开始并展示新片', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const records = [];
  await setup(page, apiMock, {
    'GET /api/movie/page': request => {
      const status = new URL(request.url()).searchParams.get('statuses');
      const items = records.filter(record => record.status === status);
      return ok({ items, total: items.length });
    },
    'POST /api/movie': request => {
      records.push({ ...request.postDataJSON(), id });
      return ok(null);
    },
  });
  await page.goto('/#/pages/records/library?kind=movie');
  await expect(button(page, '进行中，0 条')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '新增观影').click();
  const editor = page.locator('.record-edit-page');
  await field(editor, '片名').fill('潮汐以南');
  await button(editor, '豆瓣导入').click();
  const link = sheet(page, '豆瓣导入');
  const url = 'https://movie.douban.com/subject/10001/';
  await field(link, '豆瓣链接').fill(url);
  await button(link, '仅存链接').click();
  await expect(link).toHaveCount(0);
  await button(editor, '加入想看').click();
  await expect(page).toHaveURL(/records\/library\?kind=movie$/);
  await expect(button(page, '未开始，1 条')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, '编辑记录')).toHaveAttribute('aria-description', '潮汐以南');
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ title: '潮汐以南', url, status: 'not_started' });
});

test('观影切换状态与剧集进度，补充信息和放弃填写可撤销', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = await setup(page, apiMock);
  const editor = await openEditor(page);
  await field(editor, '片名').fill('小城来信');
  await chooseCategory(page, '类型', '剧集');
  await button(editor, '在看').click();
  await field(editor, '当前集数').fill('7');
  await field(editor, '总集数').fill('12');
  await editor.getByRole('textbox', { name: '随手记' }).fill('记住第七集的雨声');
  await button(editor, '搁置').click();
  await expect(field(editor, '当前集数')).toHaveValue('7');
  await button(editor, '看过').click();
  await expect(field(editor, '当前集数')).toHaveCount(0);
  await button(editor, '4 星').click();
  await expect(button(editor, '4 星')).toHaveAttribute('aria-pressed', 'true');
  await button(editor, '4 星').click();
  await expect(button(editor, '4 星')).toHaveAttribute('aria-pressed', 'false');
  await button(editor, '5 星').click();
  const more = sheet(page, '补充信息');
  await button(editor, '补充信息').click();
  await field(more, '导演/演员').fill('不会保存');
  await field(more, '当前集数').fill('9');
  await button(more, '取消').click();
  await expect(more).toHaveCount(0);
  await button(editor, '补充信息').click();
  await expect(field(more, '导演/演员')).toHaveValue('');
  await expect(field(more, '当前集数')).toHaveValue('7');
  await field(more, '导演/演员').fill('林知夏');
  await button(more, '完成').click();
  await expect(more).toHaveCount(0);
  await button(editor, '想看').click();
  await expect(button(editor, '5 星')).toHaveCount(0);
  await button(editor, '看过').click();
  await expect(button(editor, '5 星')).toHaveAttribute('aria-pressed', 'true');
  await button(editor, '返回').click();
  await expectPhoneConfirmation(sheet(page, '放弃本次填写？'));
  await button(sheet(page, '放弃本次填写？'), '取消').click();
  await expect(editor.getByRole('textbox', { name: '短评' })).toHaveValue('记住第七集的雨声');
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    title: '小城来信', director: '林知夏', type: 2, status: 'completed', currentProgress: 7, totalProgress: 12,
    rating: 5, remark: '记住第七集的雨声',
  });
});

test('观影编辑加载失败可恢复，日历互限并可清空原有评分和日期', async ({ page, apiMock }) => {
  let reads = 0;
  const writes = await setup(page, apiMock, {
    ['GET /api/movie/' + id]: () => ++reads === 1 ? fail('模拟读取失败') : ok({
      id, type: 1, title: '潮汐以南', director: '林知夏', status: 'completed', rating: 3,
      startDate: '2026-12-10', finishDate: '2026-12-12', currentProgress: 106, totalProgress: 106,
    }),
  });
  const editor = await openEditor(page, true);
  await expect(editor.getByText('模拟读取失败')).toBeVisible();
  await expect(button(editor, '保存')).toHaveCount(0);
  await button(editor, '重试').click();
  await expect(field(editor, '片名')).toHaveValue('潮汐以南');
  await expect(button(editor, '3 星')).toHaveAttribute('aria-pressed', 'true');
  await button(editor, '3 星').click();
  await button(editor, '补充信息').click();
  const more = sheet(page, '补充信息');
  await button(more, '开始日期').click();
  const start = sheet(page, '开始日期日历');
  await expect(button(start, '2026-12-13')).toHaveAttribute('disabled', 'true');
  await button(start, '2026-12-11').click();
  await button(more, '完成').click();
  await expect(more).toHaveCount(0);
  await button(editor, '看完日期').click();
  const finish = sheet(page, '看完日期日历');
  await expect(button(finish, '2026-12-10')).toHaveAttribute('disabled', 'true');
  await button(finish, '清除').click();
  await expect(button(editor, '看完日期')).toHaveText('看完日期');
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(reads).toBe(2);
  expect(writes[0]).toEqual({ id, startDate: '2026-12-11', finishDate: null, rating: null });
});

test('观影豆瓣导入失败保留链接，重试只更新解析到的资料', async ({ page, apiMock }) => {
  const url = 'https://movie.douban.com/subject/10001/';
  const parsed = [];
  const writes = await setup(page, apiMock, {
    'GET /api/movie/parse-douban': request => {
      parsed.push(new URL(request.url()).searchParams.get('url'));
      return parsed.length === 1 ? fail('模拟解析失败') : ok({
        url, type: 1, title: '潮汐以南', director: null, totalProgress: 106, fileId: null, coverImgUrl: null, retryCoverWorkId: null,
      });
    },
  });
  const editor = await openEditor(page);
  await button(editor, '在看').click();
  await field(editor, '已看时长（分钟）').fill('36');
  await button(editor, '补充信息').click();
  const more = sheet(page, '补充信息');
  await field(more, '导演/演员').fill('林知夏');
  await button(more, '4 星').click();
  await button(more, '完成').click();
  await button(editor, '豆瓣导入').click();
  const link = sheet(page, '豆瓣导入');
  await field(link, '豆瓣链接').fill(url);
  await button(link, '导入').click();
  await expect(link.getByText('模拟解析失败')).toBeVisible();
  await expect(field(link, '豆瓣链接')).toHaveValue(url);
  await button(link, '导入').click();
  await expect(link).toHaveCount(0);
  await expect(field(editor, '片名')).toHaveValue('潮汐以南');
  await expect(field(editor, '总时长（分钟）')).toHaveValue('106');
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(parsed).toEqual([url, url]);
  expect(writes[0]).toMatchObject({
    url, title: '潮汐以南', director: '林知夏', currentProgress: 36, totalProgress: 106, rating: 4, status: 'in_progress',
  });
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`观影票根布局及填写路径 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 940 });
    await page.emulateMedia({ colorScheme: theme });
    const writes = await setup(page, apiMock);
    const editor = await openEditor(page);
    const capture = async name => {
      await waitForMotion(page);
      await page.screenshot({ path: info.outputPath(name + '.png') });
    };
    await expect(editor.locator('.movie-poster-art img')).toHaveJSProperty('naturalWidth', 240);
    const ticket = await stableBox(editor.locator('.movie-ticket'));
    const cover = await stableBox(button(editor, '添加封面'));
    const fields = await stableBox(editor.locator('.movie-fields'));
    expect(Math.abs(cover.y - fields.y)).toBeLessThan(3);
    expect(Math.abs(cover.y + cover.height - fields.y - fields.height)).toBeLessThan(3);
    expect(Math.abs(ticket.x * 2 + ticket.width - width)).toBeLessThan(2);
    await expect(button(editor, '加入想看')).toBeInViewport({ ratio: 1 });
    await capture('want');
    await field(editor, '片名').fill('潮汐以南');
    await button(editor, '在看').click();
    await field(editor, '已看时长（分钟）').fill('38');
    await field(editor, '总时长（分钟）').fill('106');
    await capture('watch');
    await button(editor, '看过').click();
    await button(editor, '4 星').click();
    await expect(button(editor, '4 星')).toHaveAttribute('aria-pressed', 'true');
    await editor.getByRole('textbox', { name: '短评' }).fill('最喜欢那班沿海的慢车。窗外的光一点点暗下来，车厢里的人却都亮了起来。');
    await expect(button(editor, '保存')).toBeInViewport({ ratio: 1 });
    await expect(button(editor, '补充信息')).toBeInViewport({ ratio: 1 });
    const stars = await stableBox(editor.locator('.movie-stars'));
    expect(stars.x + stars.width).toBeLessThanOrEqual(ticket.x + ticket.width);
    await capture('done');
    await button(editor, '补充信息').click();
    const more = sheet(page, '补充信息');
    await field(more, '导演/演员').fill('林知夏');
    // 同一编辑页里的补充信息弹窗仍使用描边字段和普通按钮。
    await expect(more.locator('.form-field-input').first()).toHaveCSS('border-top-color', theme === 'dark' ? 'rgb(54, 57, 64)' : 'rgb(216, 221, 228)');
    await expect(more.locator('.form-field-input-filled, .mobile-button-pill')).toHaveCount(0);
    await expect(button(more, '完成')).toBeInViewport({ ratio: 1 });
    await capture('details');
    await button(more, '完成').click();
    await expect(more).toHaveCount(0);
    await button(editor, '取消').click();
    await button(sheet(page, '放弃本次填写？'), '确定').click();
    await expect(editor).toHaveCount(0);
    expect(writes).toEqual([]);
  });
}
