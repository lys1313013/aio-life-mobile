const { conversationApi, summaries, history } = require('./fixtures-messages');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { expectPhoneConfirmation, expectPlainConfirmation } = require('./support/confirmation');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');
const path = require('node:path');

const latest = '9223372036854775805';
const noticeTitle = '模拟维护通知';
const noticeBody = '这是用于移动端验收的模拟长消息。\n多行正文需要完整换行，也要保留足够的触控区域。';
const notices = [
  ...Array.from({ length: 14 }, (_, day) => ({
    id: String(30 + day), type: 0, receiverId: '1', content: '模拟历史通知 ' + (day + 1),
    createTime: '2026-11-' + String(day + 10) + ' 09:30:00', isRead: true,
  })),
  { id: latest, type: 0, receiverId: '1', title: noticeTitle, content: noticeBody, createTime: '2026-12-01 10:40:00', isRead: false },
];
const privateMessage = {
  id: '82', type: 1, senderId: '2', receiverId: '1', title: 'Chat Message', content: '模拟私信',
  createTime: '2026-12-01 11:00:00', isRead: true,
};
const bookList = '本月书单\n\n' + Array.from({ length: 20 }, (_, i) => '《纸上的旅行 ' + (i + 1) + '》 读书会分享与读后感').join('\n');
const weekly = {
  ...notices.at(-1), title: '一周生活分析 · 11月23日—11月29日', weeklyStart: '2026-11-23',
  content: '时迹　114小时11分，比上一周少53小时49分。\r\n\r\n运动　4天，与上一周持平。\n\n微信读书　1小时31分。',
};
const inbox = [
  weekly, { ...privateMessage, content: bookList },
  { ...privateMessage, id: '83', senderId: '3', content: '周六八点，湖边见。', isRead: false },
  { ...privateMessage, id: '84', senderId: '4', content: 'https://example.com/' + 'x'.repeat(230) },
];
const ok = data => ({ json: { code: 0, message: null, data } });
const failure = message => ({ json: { code: 1, message, data: null } });
const admin = {
  'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['admin'] }),
  'GET /api/user/3/basic': ok({ id: '3', nickname: '林晓' }),
  'GET /api/user/4/basic': ok({ id: '4', nickname: '很长的昵称\n用来检查较小的屏幕是否还能显示时间与摘要' }),
  'GET /api/message/admin/list': ok({ items: inbox, total: inbox.length }),
};

async function startMessages(page, apiMock, theme, actions) {
  await page.addInitScript(mode => {
    localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-mobile-messages');
    localStorage.setItem('aio-life-mobile.theme.v1', mode);
  }, theme);
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    ...conversationApi([...notices, privateMessage]),
    'PUT /api/message/conversations/system/read': ok(null),
    ...actions,
  });
  await page.goto('/#/pages/messages/index');
}

async function openMessages(page, apiMock, theme, actions = {}) {
  await startMessages(page, apiMock, theme, actions);
  await expect(systemRow(page)).toBeInViewport({ ratio: 1 });
  await expect(button(page, '发送消息')).toBeInViewport({ ratio: 1 });
}

const systemRow = page => page.getByRole('button', { name: '与系统通知的会话', exact: true });
const messageBubble = page => page.getByRole('button', { name: '消息操作：' + noticeTitle, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

function gate() {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  return { pending, release };
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`多行书单、周报和长昵称的摘要及完整详情 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 800 });
    const load = gate();
    const active = page.locator('.messages-page-active');
    const shot = name => page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
    let skeleton;
    try {
      await startMessages(page, apiMock, theme, {
        ...admin,
        ...conversationApi(inbox),
        'GET /api/message/conversations': async () => { await load.pending; return ok(summaries(inbox)); },
      });
      const placeholders = active.locator('.conversation-skeleton');
      await expect(placeholders).toHaveCount(inbox.length);
      skeleton = await stableBox(placeholders.nth(1));
      await shot('skeleton');
    } finally { load.release(); }

    const rows = active.locator('.list-row');
    const books = button(active, '与模拟好友的会话');
    await expect(books).toBeVisible();
    await expect(active.getByRole('button', { name: /与很长的昵称/ })).toBeVisible();
    await expect(button(page, '全部已读')).toBeInViewport({ ratio: 1 });
    await expect(rows).toHaveCount(inbox.length);
    expect(await stableBox(rows.nth(1))).toEqual(skeleton);
    const heights = await rows.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
    expect(heights.every(h => h === skeleton.height)).toBe(true);
    await expect(systemRow(page).locator('.conversation-preview')).toHaveText(weekly.title);
    const preview = books.locator('.conversation-preview');
    expect(await preview.textContent()).toMatch(/^本月书单 《纸上的旅行 1》[^\r\n]+$/);
    expect(Array.from(await preview.textContent()).length).toBeLessThanOrEqual(180);
    await expect(preview).toHaveCSS('text-overflow', 'ellipsis');
    expect(await preview.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollHeight === el.clientHeight)).toBe(true);
    await shot('inbox');
    await page.getByRole('tab', { name: '未读' }).click();
    await expect(rows).toHaveCount(2);
    await expect(books).toHaveCount(0);
    await expect(systemRow(page)).toBeInViewport({ ratio: 1 });
    await shot('unread');
    await page.getByRole('tab', { name: '全部' }).click();
    await books.click();
    await expect(page.locator('.chat-messages .bubble-text')).toHaveText(bookList);
    expect(await page.locator('.chat-messages .bubble-text').textContent()).toBe(bookList);
    const input = page.locator('.chat-input textarea');
    const draft = '连续换行的长草稿。\n'.repeat(49) + '最后一行。';
    await input.fill(draft);
    await expect(page.locator('.input-count')).toHaveText(draft.length + '/500');
    await expect(input).toBeInViewport({ ratio: 1 });
    await expect.poll(() => input.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollTop > 0)).toBe(true);
    await shot('long-draft');
    await button(page, '返回').click();
    await expect(books.locator('.draft-label')).toHaveText('[草稿]');
    expect((await stableBox(books)).height).toBe(skeleton.height);
    await books.click();
    await expect(input).toHaveValue(draft);
    await button(page, '返回').click();
    await button(page, '管理消息').click();
    const detailButton = button(page, '查看消息：私信 · 2 → 1');
    await expect(detailButton).toBeInViewport({ ratio: 1 });
    await shot('management');
    await detailButton.click();
    const detail = dialog(page, '消息详情');
    await expect(detail).toBeInViewport({ ratio: 1 });
    expect(await detail.locator('.bubble-text').textContent()).toBe(bookList);
    await expect(detail).toContainText('发件人 ID 2');
    await expect(detail).toContainText('收件人 ID 1');
    await shot('detail');
    await button(detail, '关闭').click();
    await expect(detail).toHaveCount(0);
    await button(page, '发送通知').click();
    const compose = dialog(page, '发送通知');
    await compose.getByRole('textbox', { name: '接收用户 ID' }).fill('4');
    await expect(compose.locator('.recipient-name')).toContainText('很长的昵称');
    await expect(button(compose, '发送')).toBeDisabled();
    await shot('notice-composer');
    await button(compose, '取消').click();
    await button(page, '返回').click();
    await expect(books.locator('.draft-label')).toBeVisible();
  });
}

test('消息初载失败后恢复空态，刷新空态时不再替换为骨架', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let requests = 0;
  const first = gate(), retry = gate(), refresh = gate();
  try {
    await startMessages(page, apiMock, 'dark', {
      'GET /api/message/conversations': async () => {
        const n = ++requests;
        if (n === 1) { await first.pending; return failure('模拟初载失败'); }
        if (n === 2) { await retry.pending; return ok(summaries([])); }
        await refresh.pending;
        return ok(summaries([privateMessage]));
      },
    });
    const active = page.locator('.messages-page-active');
    const skeleton = active.locator('.page-state-placeholder');
    const height = (await stableBox(skeleton)).height;
    first.release();
    const error = active.getByRole('alert');
    await expect(error).toContainText('模拟初载失败');
    expect((await stableBox(error)).height).toBeGreaterThanOrEqual(height);
    await page.screenshot({ path: info.outputPath('initial-error.png') });
    await button(error, '重试').click();
    await expect(skeleton).toBeVisible();
    retry.release();
    const empty = active.getByText('暂无会话', { exact: true });
    await expect(empty).toBeVisible();
    await expect(button(page, '全部已读')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('empty.png') });
    await pullDown(page, '.category-pager-scroll:has(.messages-page-active)');
    await expect.poll(() => requests).toBe(3);
    await expect(empty).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    refresh.release();
    await expect(button(active, '与模拟好友的会话')).toBeInViewport({ ratio: 1 });
    await expect(empty).toHaveCount(0);
  } finally { first.release(); retry.release(); refresh.release(); }
});

test('超过 99 条未读时角标简写，全部已读失败重试后保留原会话', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  let reads = 0;
  const unread = Array.from({ length: 101 }, (_, i) => ({ ...weekly, id: String(i + 1000) }));
  await openMessages(page, apiMock, 'light', {
    ...conversationApi([...unread, privateMessage]),
    'PUT /api/message/read-all': () => ++reads === 1 ? failure('模拟全部已读失败') : ok(null),
  });
  await expect(systemRow(page).locator('.unread-badge')).toHaveText('99+');
  await page.getByRole('tab', { name: '未读' }).click();
  await button(page, '全部已读').click();
  const confirm = dialog(page, '全部已读');
  await expectPhoneConfirmation(confirm);
  await expect(confirm).toContainText('101 条未读消息');
  await button(confirm, '确定').click();
  await expect(confirm.getByRole('alert')).toHaveText('模拟全部已读失败');
  await expect(systemRow(page).locator('.unread-badge')).toHaveText('99+');
  await button(confirm, '确定').click();
  await expect(page.locator('.messages-page-active')).toContainText('暂无未读会话');
  await expect(button(page, '全部已读')).toHaveCount(0);
  await page.getByRole('tab', { name: '全部' }).click();
  await expect(systemRow(page)).toBeVisible();
  await expect(page.locator('.unread-badge')).toHaveCount(0);
  expect(reads).toBe(2);
});

test('并发回复只清理各自已提交的草稿，保留输入中的下一条', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const first = gate();
  const sent = [];
  const threads = [privateMessage, { ...inbox[2], isRead: true }];
  try {
    await startMessages(page, apiMock, 'dark', {
      ...conversationApi(threads),
      'GET /api/user/3/basic': admin['GET /api/user/3/basic'],
      'POST /api/message': async request => {
        const payload = request.postDataJSON();
        sent.push(payload);
        if (payload.receiverId === '2') await first.pending;
        const message = { ...payload, id: '10' + payload.receiverId, senderId: '1', createTime: '2026-12-02 08:00:00' };
        threads.push(message);
        return ok(message);
      },
    });
    const friend = button(page, '与模拟好友的会话');
    const input = page.locator('.chat-input textarea');
    await friend.click();
    await input.fill('  第一条消息  ');
    await button(page, '发送').click();
    await expect.poll(() => sent.length).toBe(1);
    await expect(button(page, '发送')).toBeDisabled();
    await expect(page.locator('.bubble-own.outgoing')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('.outgoing .own-text')).toHaveCSS('color', 'rgb(0, 0, 0)');
    await input.fill('第二条先不发');
    await button(page, '返回').click();
    await button(page, '与林晓的会话').click();
    await expect(input).toHaveValue('');
    await input.fill('另一个会话');
    await button(page, '发送').click();
    await expect(page.locator('.bubble-own')).toHaveText('另一个会话');
    await expect(input).toHaveValue('');
    first.release();
    await button(page, '返回').click();
    await expect(friend).toContainText('第二条先不发');
    await friend.click();
    await expect(page.locator('.bubble-own')).toHaveText('第一条消息');
    await expect(input).toHaveValue('第二条先不发');
    expect(sent).toEqual([
      { type: 1, receiverId: '2', title: 'Chat Message', content: '第一条消息' },
      { type: 1, receiverId: '3', title: 'Chat Message', content: '另一个会话' },
    ]);
  } finally { first.release(); }
});

test('H5 新消息核对收件人，旧查询不能覆盖新选择，发送失败可保留并重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const old = gate();
  let lookups = 0, sends = 0;
  const payload = { receiverId: latest, type: 1, title: 'Chat Message', content: '模拟新消息' };
  try {
    await startMessages(page, apiMock, 'light', {
      'GET /api/message/conversations': ok(summaries([])),
      'GET /api/user/2/basic': async () => {
        lookups++;
        await old.pending;
        return ok({ id: '2', nickname: '旧收件人' });
      },
      ['GET /api/user/' + latest + '/basic']: () => ++lookups === 2
        ? ok({ id: '3', nickname: '不匹配' })
        : ok({ id: latest, nickname: '模拟收件人' }),
      'POST /api/message': request => {
        expect(request.postDataJSON()).toEqual(payload);
        return ++sends === 1 ? failure('模拟发送失败') : ok({ ...payload, id: '102', senderId: '1' });
      },
    });
    await button(page, '发送消息').click();
    const modal = dialog(page, '发送消息');
    const to = modal.getByRole('textbox', { name: '接收用户 ID' });
    const content = modal.getByRole('textbox', { name: '内容' });
    await content.fill('  模拟新消息  ');
    await to.fill('2');
    await expect.poll(() => lookups).toBe(1);
    await expect(button(modal, '发送')).toBeDisabled();
    await to.fill(latest);
    await expect(modal.getByRole('alert')).toContainText('无法核对接收用户');
    await expect(button(modal, '发送')).toBeDisabled();
    await button(modal, '重试核对接收用户').click();
    await expect(modal.locator('.recipient-name')).toHaveText('模拟收件人');
    const oldRequest = page.waitForResponse(response => response.url().endsWith('/api/user/2/basic'));
    old.release();
    await oldRequest;
    await button(modal, '发送').click();
    await expect(modal.getByRole('alert')).toContainText('模拟发送失败');
    await expect(modal.locator('.recipient-name')).toHaveText('模拟收件人');
    await expect(content).toHaveValue('  模拟新消息  ');
    await button(modal, '发送').click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.bubble-own')).toHaveText('模拟新消息');
    expect(sends).toBe(2);
  } finally { old.release(); }
});

test('H5 管理页区分收件人和筛选条件，通知按系统类型发送，删除失败可重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const filters = [], payloads = [];
  let deletes = 0;
  const notice = { ...weekly, receiverId: latest, title: '活动提醒', content: '明天十点见。', weeklyStart: null };
  await startMessages(page, apiMock, 'light', {
    ...admin,
    ['GET /api/user/' + latest + '/basic']: ok({ id: latest, nickname: '模拟收件人' }),
    'GET /api/message/admin/list': request => {
      const user = new URL(request.url()).searchParams.get('userId');
      filters.push(user);
      const items = user === latest ? (payloads.length ? [notice] : []) : inbox;
      return ok({ items, total: items.length });
    },
    'POST /api/message/admin/send': request => { payloads.push(request.postDataJSON()); return ok(null); },
    ['DELETE /api/message/admin/' + latest]: () => ++deletes === 1 ? failure('模拟删除失败') : ok(null),
  });
  await button(page, '管理消息').click();
  await expect(page.locator('.message')).toHaveCount(inbox.length);
  await page.getByRole('textbox', { name: '用户 ID' }).fill(latest);
  await button(page, '筛选').click();
  await expect(page.getByText('没有匹配的消息')).toBeVisible();
  await button(page, '发送通知').click();
  const modal = dialog(page, '发送通知');
  const to = modal.getByRole('textbox', { name: '接收用户 ID' });
  await expect(to).toHaveValue('');
  await to.fill(latest);
  await modal.getByRole('textbox', { name: '标题' }).fill('活动提醒');
  await modal.getByRole('textbox', { name: '内容' }).fill(notice.content);
  await button(modal, '发送').click();
  await expect(page.locator('.message')).toHaveCount(1);
  expect(payloads).toEqual([{ type: 0, title: notice.title, content: notice.content, receiverId: latest }]);
  await button(page, '管理员删除').click();
  const confirm = dialog(page, '管理员删除');
  await expect(confirm).toContainText(notice.title);
  await button(confirm, '确定').click();
  await expect(confirm.getByRole('alert')).toHaveText('模拟删除失败');
  await button(confirm, '确定').click();
  await expect(page.getByText('没有匹配的消息')).toBeVisible();
  await button(page, '清除筛选').click();
  await expect(page.locator('.message')).toHaveCount(inbox.length);
  expect(filters).toEqual([null, latest, latest, null]);
});

test('会话摘要直接返回昵称且无需逐请求资料，下拉刷新无浮动转圈且失败可重试', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const firstLoad = gate();
  const lookups = [];
  page.on('request', request => { if (/\/user\/\d+\/basic/.test(request.url())) lookups.push(request.url()); });
  const refresh = gate();
  const retry = gate();
  let queries = 0;
  try {
    await startMessages(page, apiMock, 'light', {
      'GET /api/message/conversations': async () => {
        const attempt = ++queries;
        if (attempt === 1) await firstLoad.pending;
        if (attempt === 2) {
          await refresh.pending;
          return failure('模拟会话刷新失败');
        }
        if (attempt === 3) await retry.pending;
        return ok(summaries([...notices, privateMessage]));
      },
    });
    const list = page.locator('.messages-page-active .page-state');
    const scroll = page.locator('.category-pager-scroll').filter({ has: list });
    const refresher = scroll.locator('.uni-scroll-view-refresher');
    const spinner = list.getByRole('status', { name: '正在更新内容', exact: true });
    await expect(list.getByRole('status', { name: '正在加载会话', exact: true })).toBeVisible();
    firstLoad.release();
    await expect(button(list, '与模拟好友的会话')).toBeInViewport();
    await expect(list).toHaveAttribute('aria-busy', 'false');
    await expect(spinner).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('summary-with-nickname.png') });
    expect(lookups).toEqual([]);
    await expect(button(list, '与模拟好友的会话')).toBeVisible();

    await pullDown(page, '.category-pager-scroll:has(.messages-page-active)');
    await expect.poll(() => queries).toBe(2);
    await expect(list).toHaveAttribute('aria-busy', 'true');
    await expect(refresher).not.toHaveCSS('height', '0px');
    await expect(systemRow(page)).toBeVisible();
    await expect(spinner).toHaveCount(0);
    refresh.release();
    const error = list.getByRole('alert', { name: '更新失败：模拟会话刷新失败', exact: true });
    await expect(error).toBeVisible();
    await expect(refresher).toHaveCSS('height', '0px');
    const beforeRetry = await stableBox(systemRow(page));
    await button(error, '重试').click();
    await expect.poll(() => queries).toBe(3);
    await expect(list).toHaveAttribute('aria-busy', 'true');
    await expect(spinner).toHaveCount(0);
    expect(await stableBox(systemRow(page))).toEqual(beforeRetry);
    retry.release();
    await expect(list).toHaveAttribute('aria-busy', 'false');
    await expect(error).toHaveCount(0);
    await expect(systemRow(page)).toBeInViewport();
  } finally {
    firstLoad.release();
    refresh.release();
    retry.release();
  }
});

test('手机 H5 通过同源代理读取开发后端返回的公开头像', async ({ page, apiMock, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const imagePath = '/api/f/' + 'a'.repeat(64) + '.png';
  const avatarUrl = new URL(imagePath, baseURL);
  avatarUrl.port = '45678';
  await openMessages(page, apiMock, 'light', {
    ...conversationApi([...notices, privateMessage], { '2': { avatarUrl: avatarUrl.href } }),
    ['GET ' + imagePath]: request => {
      expect(new URL(request.url()).origin).toBe(new URL(baseURL).origin);
      return { contentType: 'image/png', path: path.resolve(__dirname, '../../src/static/book.png') };
    },
  });
  await expect(button(page, '与模拟好友的会话')).toBeVisible();
  const avatar = page.locator('.messages-page-active .conversation[aria-label="与模拟好友的会话"] .avatar img');
  await expect(avatar).toHaveJSProperty('naturalWidth', 72);
});

for (const queryFirst of [false, true]) {
  test(`下拉刷新与会话已读并发时保留正确未读数（${queryFirst ? '查询先完成' : '写入先完成'}）`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 720 });
    const now = Date.now();
    await page.clock.setFixedTime(now);
    const refresh = gate();
    const markRead = gate();
    const newNotice = { ...notices.at(-1), id: '9223372036854775806', title: '并发到达的新通知' };
    let queries = 0;
    let reads = 0;
    try {
      await openMessages(page, apiMock, 'light', {
        'GET /api/message/conversations': async () => {
          if (++queries === 1) return ok(summaries([...notices, privateMessage]));
          await refresh.pending;
          return ok(summaries([...notices, privateMessage, newNotice]));
        },
        'GET /api/message/conversations/system/messages': request => {
          const after = new URL(request.url()).searchParams.get('afterId');
          return ok(after === latest ? [newNotice] : history(notices, 'system'));
        },
        'PUT /api/message/conversations/system/read': async request => {
          expect(new URL(request.url()).searchParams.get('throughId')).toBe(latest);
          reads++;
          await markRead.pending;
          return ok(null);
        },
      });
      const badge = systemRow(page).locator('.unread-badge');
      const list = page.locator('.messages-page-active .page-state');
      await expect(badge).toHaveText('1');
      await expect(list).toHaveAttribute('aria-busy', 'false');

      await pullDown(page, '.category-pager-scroll:has(.messages-page-active)');
      await expect(list).toHaveAttribute('aria-busy', 'true');
      await expect.poll(() => queries).toBe(2);
      // 翻页组件在手势后屏蔽 400ms 内的误触。
      await page.clock.setFixedTime(now + 401);
      await systemRow(page).click();
      await expect.poll(() => reads).toBe(1);

      if (queryFirst) {
        refresh.release();
        await expect(button(page, '消息操作：' + newNotice.title)).toBeVisible();
      }
      markRead.release();
      await expect(page.getByRole('status', { name: '正在更新已读状态' })).toHaveCount(0);
      await button(page, '返回').click();
      if (!queryFirst) {
        await expect(badge).toHaveCount(0);
        refresh.release();
      }
      await expect(list).toHaveAttribute('aria-busy', 'false');
      await expect(badge).toHaveText('1');
    } finally {
      refresh.release();
      markRead.release();
    }
  });
}

test('窄屏右侧短消息的菜单完整留在屏内，点其他消息只收起菜单', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const sent = { ...privateMessage, id: '83', senderId: '1', receiverId: '2', content: '好' };
  await openMessages(page, apiMock, 'dark', conversationApi([weekly, privateMessage, sent]));
  await button(page, '与模拟好友的会话').click();
  const previous = await stableBox(button(page, '消息操作：' + privateMessage.content));
  const outgoing = button(page, '消息操作：好');
  const bubble = await stableBox(outgoing);
  await outgoing.click();
  const options = dialog(page, '消息操作');
  await expect(options).toBeInViewport({ ratio: 1 });
  const panel = await stableBox(options);
  expect(panel.x + panel.width).toBeCloseTo(page.viewportSize().width - spacing.overlayInline, 0);
  expect(panel.y).toBeCloseTo(bubble.y + bubble.height + spacing.detail, 0);
  await page.screenshot({ path: info.outputPath('outgoing-actions.png') });
  await page.mouse.click(previous.x + previous.width / 2, previous.y + previous.height / 2);
  await expect(options).toHaveCount(0);
  await expect(outgoing).toHaveAttribute('aria-expanded', 'false');
});

test('周报操作贴在整张卡片下方，切到双栏后仍跟随卡片', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openMessages(page, apiMock, 'light', conversationApi([weekly]));
  await systemRow(page).click();
  const bubble = button(page, '消息操作：' + weekly.title);
  await expect(button(page, '查看本期分析')).toBeInViewport({ ratio: 1 });
  await bubble.press('Enter');
  const options = dialog(page, '消息操作');
  await expect(options).toBeInViewport({ ratio: 1 });
  for (const width of [390, 820]) {
    if (width === 820) await page.setViewportSize({ width, height: 800 });
    const link = await stableBox(page.locator('.weekly-link'));
    const panel = await stableBox(options);
    expect(panel.y).toBeCloseTo(link.y + link.height + spacing.detail, 0);
    expect(panel.x + panel.width / 2).toBeCloseTo(link.x + link.width / 2, 0);
    await page.screenshot({ path: info.outputPath('weekly-actions-' + width + '.png') });
  }
  // 横屏时卡片上下的空间都不够，三个操作应完整显示，无需再滚动菜单。
  await page.setViewportSize({ width: 720, height: 450 });
  const landscape = await stableBox(options);
  expect(landscape.y + landscape.height / 2).toBeCloseTo(page.viewportSize().height / 2, 0);
  for (const name of ['复制消息', '删除', '取消']) {
    await expect(button(options, name)).toBeInViewport({ ratio: 1 });
  }
  await page.screenshot({ path: info.outputPath('weekly-actions-landscape.png') });
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(button(page, '查看本期分析')).toBeInViewport({ ratio: 1 });
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`消息布局与操作面板 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 720 });
    await openMessages(page, apiMock, theme);
    await page.screenshot({ path: info.outputPath('list.png'), animations: 'disabled' });
    await systemRow(page).click();
    const bubble = messageBubble(page);
    await expect(bubble).toBeInViewport({ ratio: 1 });
    await expect(bubble.getByText(noticeBody, { exact: true })).toBeVisible();
    await expect(page.locator('.chat-input')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('conversation.png') });
    const newest = page.locator('.bubble').filter({ hasText: noticeTitle });
    const before = await stableBox(newest);
    await bubble.click();
    const options = dialog(page, '消息操作');
    await expect(options).toBeInViewport({ ratio: 1 });
    await expect(newest).toHaveAttribute('aria-expanded', 'true');
    const panel = await stableBox(options);
    expect(panel.width).toBeLessThan(before.width);
    expect(panel.x + panel.width / 2).toBeCloseTo(before.x + before.width / 2, 0);
    expect(panel.y + panel.height).toBeCloseTo(before.y - spacing.detail, 0);
    for (const name of ['复制消息', '删除', '取消']) {
      const action = button(options, name);
      await expect(action).toBeInViewport({ ratio: 1 });
      expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(spacing.controlMin);
    }
    expect(await stableBox(newest)).toEqual(before);
    await page.screenshot({ path: info.outputPath('actions.png') });
    await button(options, '删除').click();
    const remove = dialog(page, '删除消息');
    await expect(remove).toContainText('删除后无法恢复。');
    await expect(remove).toContainText(noticeTitle);
    if (width === 390) await expectPhoneConfirmation(remove);
    else await expectPlainConfirmation(remove);
    await page.screenshot({ path: info.outputPath('message-confirmation.png') });
    await button(remove, '取消').click();
    await expect(remove).toHaveCount(0);
    await expect(bubble).toHaveAttribute('aria-expanded', 'false');
    await button(page, '删除当前会话').click();
    const removeAll = dialog(page, '删除当前会话');
    await expect(removeAll).toBeInViewport({ ratio: 1 });
    await expect(removeAll).toContainText('删除「系统通知」会话？');
    await expect(removeAll).toContainText('全部消息都将删除');
    await expect(removeAll).not.toContainText('对方');
    if (width === 390) await expectPhoneConfirmation(removeAll);
    else await expectPlainConfirmation(removeAll);
    await page.screenshot({ path: info.outputPath('confirmation.png') });
    await button(removeAll, '取消').click();
    await expect(removeAll).toHaveCount(0);
    expect(await stableBox(newest)).toEqual(before);
    await button(page, '返回').click();
    await button(page, '与模拟好友的会话').click();
    await expect(page.locator('.chat-input textarea')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('private-conversation.png') });
    const incoming = button(page, '消息操作：' + privateMessage.content);
    const incomingBox = await stableBox(incoming);
    await incoming.click({ button: 'right' });
    await expect(options).toBeInViewport({ ratio: 1 });
    expect((await stableBox(options)).y).toBeCloseTo(incomingBox.y + incomingBox.height + spacing.detail, 0);
    await button(options, '取消').click();
    await expect(options).toHaveCount(0);
    await button(page, '删除当前会话').click();
    await expect(removeAll).toContainText('不影响对方的聊天记录。');
    await button(removeAll, '取消').click();
  });
}

test.describe('手机触屏', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 660 } });

  test('消息长按复制、已读失败重试、单条与整段删除', async ({ page, context, apiMock }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    let reads = 0, singleDeletes = 0, conversationDeletes = 0;
    let finishDelete;
    const deleting = new Promise(resolve => { finishDelete = resolve; });
    await openMessages(page, apiMock, 'light', {
      'PUT /api/message/conversations/system/read': () => ++reads === 1 ? failure('模拟已读失败') : ok(null),
      ['DELETE /api/message/' + latest]: () => ++singleDeletes === 1 ? failure('模拟单条删除失败') : ok(null),
      'DELETE /api/message/conversations/system': async () => {
        if (++conversationDeletes === 1) return failure('模拟会话删除失败');
        await deleting;
        return ok(null);
      },
    });
    await systemRow(page).tap();
    await expect(page.getByRole('alert')).toContainText('模拟已读失败');
    await button(page, '重试已读').tap();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect.poll(() => reads).toBe(2);
    const bubble = messageBubble(page);
    await expect(bubble).toBeInViewport({ ratio: 1 });
    const { x, y, width, height } = await stableBox(bubble);
    const cdp = await context.newCDPSession(page);
    const options = dialog(page, '消息操作');
    await bubble.evaluate(element => {
      element.addEventListener('longpress', () => { element.setAttribute('data-longpress-received', 'true'); }, { once: true });
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
    try {
      await expect(bubble).toHaveAttribute('data-longpress-received', 'true');
      await expect(options).toHaveCount(0);
    } finally {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    }
    await expect(options).toBeVisible();
    await button(options, '复制消息').tap();
    await expect(options).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(noticeTitle + '\n' + noticeBody);

    await bubble.tap();
    await button(options, '删除').tap();
    const remove = dialog(page, '删除消息');
    await button(remove, '确定').tap();
    await expect(remove.getByRole('alert')).toHaveText('模拟单条删除失败');
    await expect(page.locator('.bubble-title').filter({ hasText: noticeTitle })).toBeVisible();
    await button(remove, '确定').tap();
    await expect(remove).toHaveCount(0);
    await expect(bubble).toHaveCount(0);
    await expect(page.locator('.chat-messages').getByText('模拟历史通知 14', { exact: true })).toBeVisible();

    await button(page, '删除当前会话').tap();
    const removeAll = dialog(page, '删除当前会话');
    try {
      await button(removeAll, '确定').tap();
      await expect(removeAll.getByRole('alert')).toHaveText('模拟会话删除失败');
      await expect(page.locator('.chat-messages').getByText('模拟历史通知 14', { exact: true })).toBeVisible();
      await button(removeAll, '确定').tap();
      await expect(button(removeAll, '确定')).toBeDisabled();
      await expect(button(removeAll, '取消')).toBeDisabled();
    } finally {
      finishDelete();
    }
    await expect(removeAll).toHaveCount(0);
    await expect(systemRow(page)).toHaveCount(0);
    await expect(button(page, '与模拟好友的会话')).toBeVisible();
    expect({ singleDeletes, conversationDeletes }).toEqual({ singleDeletes: 2, conversationDeletes: 2 });
  });
});

test('千条记录只取当前会话，顶部翻页失败后原游标重试并保持阅读位置', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 712 });
  const records = Array.from({ length: 1000 }, (_, i) => ({
    ...privateMessage, id: String(9223372036854775807n - BigInt(i)),
    content: '模拟记录 ' + (1000 - i) + (i % 7 === 0 ? '\n第二行' : ''),
    createTime: '2026-12-10 10:00:00',
  }));
  const calls = [];
  const first = gate(), older = gate();
  const route = 'GET /api/message/conversations/2/messages';
  const fixture = conversationApi(records);
  try {
    await startMessages(page, apiMock, 'light', {
      ...fixture,
      [route]: async request => {
        const query = new URL(request.url()).searchParams;
        expect(query.get('pageSize')).toBe('30');
        calls.push(query.get('beforeId'));
        if (calls.length === 1) await first.pending;
        if (calls.length === 2) return failure('模拟更早消息读取失败');
        if (calls.length === 3) await older.pending;
        return fixture[route](request);
      },
    });
    const friend = button(page, '与模拟好友的会话');
    await expect(friend).toBeVisible();
    expect(calls).toEqual([]);
    await friend.click();
    await expect(page.getByRole('status', { name: '正在加载消息' })).toBeVisible();
    expect(calls).toEqual([null]);
    first.release();
    const items = page.locator('.chat-entry');
    const anchor = button(page, '消息操作：模拟记录 971');
    const newest = button(page, '消息操作：模拟记录 1000 第二行');
    await expect(items).toHaveCount(30);
    await expect(newest).toBeInViewport({ ratio: 1 });
    await page.locator('.chat-scroll').hover();
    await page.mouse.wheel(0, -5000);
    await expect(page.getByRole('alert')).toContainText('模拟更早消息读取失败');
    await expect(items).toHaveCount(30);
    const before = await stableBox(anchor);
    await button(page, '重试加载').click();
    await expect.poll(() => calls.length).toBe(3);
    expect(calls).toEqual([null, records[29].id, records[29].id]);
    await expect(items).toHaveCount(30);
    older.release();
    await expect(items).toHaveCount(60);
    await expect.poll(async () => Math.abs((await anchor.boundingBox()).y - before.y)).toBeLessThan(2);
    await button(page, '回到最新消息').click();
    await expect(newest).toBeInViewport({ ratio: 1 });
    expect(calls.length).toBe(3);
  } finally { first.release(); older.release(); }
});

test('跨页搜索和未读命中尾页，首屏不逐人查资料，触底仅重试失败页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const contacts = Array.from({ length: 31 }, (_, i) => ({
    userId: String(9223372036854775700n + BigInt(i)), username: i === 30 ? '林晓' : '模拟用户 ' + i,
    lastMessageId: String(100 - i), time: '2026-12-13 10:01:00', lastMessage: '消息 ' + i,
    avatarUrl: null, unreadCount: i === 30 ? 2 : 0,
  }));
  const calls = [];
  let fail = true;
  const requests = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url()); });
  await startMessages(page, apiMock, 'dark', {
    'GET /api/message/conversations': request => {
      const q = new URL(request.url()).searchParams;
      const filter = q.get('keyword') || q.get('unreadOnly') || '';
      const number = q.get('page');
      calls.push([number, filter]);
      expect(q.get('pageSize')).toBe('30');
      if (filter === '林晓' || filter === 'true') return ok({ items: contacts.slice(-1), total: null });
      if (number === '2' && fail) { fail = false; return failure('第二页失败'); }
      return ok({ items: number === '1' ? contacts.slice(0, 30) : contacts.slice(30), total: null });
    },
    'GET /api/message/unread-count': ok({ count: 2 }),
  });
  const active = page.locator('.messages-page-active');
  const rows = active.locator('.list-row');
  await expect(rows).toHaveCount(30);
  await expect(button(page, '全部已读')).toBeVisible();
  expect(requests.some(url => /\/basic|\/message\/list|\/messages\?/.test(url))).toBe(false);
  await page.getByRole('tab', { name: '未读' }).click();
  await expect(button(active, '与林晓的会话')).toBeVisible();
  await page.getByRole('tab', { name: '全部' }).click();
  await page.getByRole('searchbox', { name: '搜索会话' }).fill('林晓');
  await expect(button(active, '与林晓的会话')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await button(page, '清除搜索').click();
  await expect(rows).toHaveCount(30);
  await rows.first().hover();
  await page.mouse.wheel(0, 5000);
  await expect(active.getByRole('alert')).toContainText('第二页失败');
  await expect(rows).toHaveCount(30);
  await button(active, '重试加载').click();
  await expect(rows).toHaveCount(31);
  await expect(button(active, '与林晓的会话')).toBeVisible();
  expect(calls).toEqual([['1', ''], ['1', 'true'], ['1', '林晓'], ['2', ''], ['2', '']]);
});

test('宽屏切换会话丢弃旧响应，历史失败可重试，键盘发送和下一条草稿互不覆盖', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const old = gate(), send = gate();
  let fetches = 0;
  const payloads = [];
  const other = { ...inbox[2], isRead: true };
  try {
    await startMessages(page, apiMock, 'light', {
      ...conversationApi([privateMessage, other]),
      'GET /api/message/conversations/2/messages': async () => { await old.pending; return ok([privateMessage]); },
      'GET /api/message/conversations/3/messages': () => ++fetches === 1 ? failure('模拟对话加载失败') : ok([other]),
      'POST /api/message': async request => {
        payloads.push(request.postDataJSON());
        await send.pending;
        return ok({ ...payloads[0], id: '104', senderId: '1', createTime: '2026-12-01 11:01:00', isRead: false });
      },
    });
    await button(page, '与模拟好友的会话').click();
    await expect(page.getByRole('status', { name: '正在加载消息' })).toBeVisible();
    await button(page, '与林晓的会话').click();
    await expect(page.getByRole('alert')).toContainText('模拟对话加载失败');
    await expect(page.locator('.chat-input')).toHaveCount(0);
    await button(page.getByRole('alert'), '重试').click();
    await expect(page.locator('.chat-messages .bubble-text')).toHaveText(other.content);
    const stale = page.waitForResponse(response => response.url().includes('/conversations/2/messages'));
    old.release();
    await stale;
    const input = page.getByRole('textbox', { name: '消息内容' });
    await input.fill('第一行');
    await input.press('Shift+Enter');
    await input.pressSequentially('abc');
    // dispatchEvent 使用页面主环境，直接在原生 textarea 上模拟输入法选词。
    await page.locator('.chat-input textarea').dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
    expect(payloads).toEqual([]);
    await input.press('Enter');
    await expect.poll(() => payloads.length).toBe(1);
    await expect(page.getByRole('status', { name: '正在发送' })).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await input.fill('下一条');
    await input.press('Enter');
    send.release();
    await expect(page.getByRole('status', { name: '正在发送' })).toHaveCount(0);
    await expect(input).toHaveValue('下一条');
    await expect(page.locator('.bubble-text')).toHaveText([other.content, '第一行\nabc']);
    expect(payloads).toEqual([{ receiverId: '3', title: 'Chat Message', type: 1, content: '第一行\nabc' }]);
  } finally { old.release(); send.release(); }
});

test('前台仅同步增量，翻看旧消息时保留位置与未读，回到底部后再标记，离开会话停止查询', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.clock.install();
  const rows = Array.from({ length: 24 }, (_, index) => ({
    ...privateMessage, id: String(110 + index), content: '模拟对话记录 ' + index,
  }));
  const route = 'GET /api/message/conversations/2/messages';
  const fixture = conversationApi(rows);
  const cursors = [], reads = [];
  await startMessages(page, apiMock, 'light', {
    ...fixture,
    [route]: request => {
      const params = new URL(request.url()).searchParams;
      expect(params.has('beforeId')).toBe(false);
      expect(params.get('pageSize')).toBe('30');
      cursors.push(params.get('afterId'));
      return fixture[route](request);
    },
    'PUT /api/message/conversations/2/read': request => {
      reads.push(new URL(request.url()).searchParams.get('throughId'));
      return ok(null);
    },
  });
  await button(page, '与模拟好友的会话').click();
  const last = button(page, '消息操作：模拟对话记录 23');
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.locator('.chat-scroll').hover();
  await page.mouse.wheel(0, -2000);
  const jump = button(page, '回到最新消息');
  await expect(jump).toBeVisible();
  const anchor = button(page, '消息操作：模拟对话记录 0');
  const top = await stableBox(anchor);
  rows.push({ ...privateMessage, id: '134', content: '新的来信', isRead: false });
  await page.clock.fastForward(5200);
  const arrived = button(page, '消息操作：新的来信');
  await expect(page.getByText('1 条新消息', { exact: true })).toBeVisible();
  await expect(arrived).not.toBeInViewport();
  expect(await stableBox(anchor)).toEqual(top);
  expect(reads).toEqual([]);
  expect(cursors).toEqual([null, '133']);
  await jump.click();
  await expect(arrived).toBeInViewport({ ratio: 1 });
  await expect.poll(() => reads).toEqual(['134']);
  await page.clock.fastForward(5300);
  await expect.poll(() => cursors).toEqual([null, '133', '134']);
  await page.clock.fastForward(5100);
  await expect(page.locator('.chat-entry')).toHaveCount(25);
  expect(cursors).toHaveLength(3);
  await button(page, '返回').click();
  await expect(button(page, '与模拟好友的会话')).toContainText('新的来信');
  await page.clock.fastForward(60000);
  expect(cursors).toHaveLength(3);
});

test('后台不轮询，恢复后接续两页新增消息，已读写入按上界合并且同步失败可重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.clock.install();
  const rows = [privateMessage];
  const fixture = conversationApi(rows);
  const route = 'GET /api/message/conversations/2/messages';
  const cursors = [], reads = [];
  const mark = gate();
  const visibility = state => page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  try {
    await startMessages(page, apiMock, 'light', {
      ...fixture,
      [route]: request => {
        const after = new URL(request.url()).searchParams.get('afterId');
        cursors.push(after);
        if (cursors.length === 2) return failure('模拟增量同步失败');
        return fixture[route](request);
      },
      'PUT /api/message/conversations/2/read': async request => {
        reads.push(new URL(request.url()).searchParams.get('throughId'));
        if (reads.length === 1) await mark.pending;
        return ok(null);
      },
    });
    await button(page, '与模拟好友的会话').click();
    await expect(page.locator('.chat-entry')).toHaveCount(1);
    await visibility('hidden');
    await page.clock.fastForward(61000);
    expect(cursors).toEqual([null]);
    for (let n = 1; n <= 31; n++)
      rows.push({ ...privateMessage, id: String(82 + n), content: '恢复后消息 ' + n, isRead: false });
    await visibility('visible');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('模拟增量同步失败');
    await expect(page.locator('.chat-entry')).toHaveCount(1);
    await page.clock.fastForward(30000);
    expect(cursors).toEqual([null, '82']);
    await button(alert, '重试加载').click();
    await expect(page.locator('.chat-entry')).toHaveCount(32);
    expect(cursors).toEqual([null, '82', '82', '112']);
    await expect(button(page, '消息操作：恢复后消息 31')).toBeInViewport({ ratio: 1 });
    await expect.poll(() => reads).toEqual(['112']);
    mark.release();
    await expect.poll(() => reads).toEqual(['112', '113']);
    await expect(page.getByRole('status', { name: '正在更新已读状态' })).toHaveCount(0);
    await button(page, '返回').click();
    await expect(button(page, '与模拟好友的会话')).toContainText('恢复后消息 31');
    await expect(button(page, '全部已读')).toHaveCount(0);
  } finally { mark.release(); }
});

test('快速连续触底加载五页会话，回到顶部恢复首行且不重复请求', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const contacts = Array.from({ length: 150 }, (_, i) => ({
    userId: String(2000 + i), username: '模拟联系人' + (i + 1), avatarUrl: null,
    lastMessageId: String(20000 - i), lastMessage: '模拟会话摘要' + (i + 1),
    time: '2026-12-20 12:01:00', unreadCount: 1,
  }));
  const calls = [];
  await startMessages(page, apiMock, 'light', {
    'GET /api/message/conversations': request => {
      const params = new URL(request.url()).searchParams;
      const number = Number(params.get('page'));
      expect(params.get('pageSize')).toBe('30');
      calls.push(number);
      return ok({ items: contacts.slice((number - 1) * 30, number * 30), total: contacts.length });
    },
    'GET /api/message/unread-count': ok({ count: contacts.length }),
  });
  const active = page.locator('.messages-page-active');
  const first = button(active, '与模拟联系人1的会话');
  const last = button(active, '与模拟联系人150的会话');
  await expect(first).toBeInViewport();
  await first.hover();
  for (let number = 2; number <= 5; number++) {
    await page.mouse.wheel(0, 30000);
    await expect(active.locator('.list-block')).toHaveCount(number * 2);
  }
  await page.mouse.wheel(0, 30000);
  await expect(last).toBeInViewport();
  await expect(first).toHaveCount(0);
  await page.mouse.wheel(0, -30000);
  await expect(first).toBeInViewport();
  await expect(last).toHaveCount(0);
  expect(calls).toEqual([1, 2, 3, 4, 5]);
});
