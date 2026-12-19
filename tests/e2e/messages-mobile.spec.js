const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { pullDown } = require('./gestures');
const path = require('node:path');

const latest = '9223372036854775807';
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
    'GET /api/user/2/basic': ok({ id: '2', nickname: '模拟好友' }),
    'GET /api/message/list': ok([...notices, privateMessage]),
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
        'GET /api/message/list': async () => { await load.pending; return ok(inbox); },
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
    expect(await preview.textContent()).toMatch(/^本月书单 《纸上的旅行 1》[^\r\n]+…$/);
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
      'GET /api/message/list': async () => {
        const n = ++requests;
        if (n === 1) { await first.pending; return failure('模拟初载失败'); }
        if (n === 2) { await retry.pending; return ok([]); }
        await refresh.pending;
        return ok([privateMessage]);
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
    'GET /api/message/list': ok([...unread, privateMessage]),
    'PUT /api/message/read-all': () => ++reads === 1 ? failure('模拟全部已读失败') : ok(null),
  });
  await expect(systemRow(page).locator('.unread-badge')).toHaveText('99+');
  await page.getByRole('tab', { name: '未读' }).click();
  await button(page, '全部已读').click();
  const confirm = dialog(page, '全部已读');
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
  try {
    await startMessages(page, apiMock, 'dark', {
      'GET /api/message/list': ok([privateMessage, { ...inbox[2], isRead: true }]),
      'GET /api/user/3/basic': admin['GET /api/user/3/basic'],
      'POST /api/message': async request => {
        const payload = request.postDataJSON();
        sent.push(payload);
        if (payload.receiverId === '2') await first.pending;
        return ok({ ...payload, id: '10' + payload.receiverId, senderId: '1', createTime: '2026-12-02 08:00:00' });
      },
    });
    const friend = button(page, '与模拟好友的会话');
    const input = page.locator('.chat-input textarea');
    await friend.click();
    await input.fill('  第一条消息  ');
    await button(page, '发送').click();
    await expect.poll(() => sent.length).toBe(1);
    await expect(button(page, '发送')).toBeDisabled();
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
      'GET /api/message/list': ok([]),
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

test('消息列表无需等待昵称，下拉刷新无浮动转圈且失败可重试', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const firstLoad = gate();
  const userDetails = gate();
  const refresh = gate();
  const retry = gate();
  let queries = 0;
  try {
    await startMessages(page, apiMock, 'light', {
      'GET /api/user/2/basic': async () => {
        await userDetails.pending;
        return ok({ id: '2', nickname: '模拟好友' });
      },
      'GET /api/message/list': async () => {
        const attempt = ++queries;
        if (attempt === 1) await firstLoad.pending;
        if (attempt === 2) {
          await refresh.pending;
          return failure('模拟会话刷新失败');
        }
        if (attempt === 3) await retry.pending;
        return ok([...notices, privateMessage]);
      },
    });
    const list = page.locator('.messages-page-active .page-state');
    const scroll = page.locator('.category-pager-scroll').filter({ has: list });
    const refresher = scroll.locator('.uni-scroll-view-refresher');
    const spinner = list.getByRole('status', { name: '正在更新内容', exact: true });
    await expect(list.getByRole('status', { name: '正在加载会话', exact: true })).toBeVisible();
    firstLoad.release();
    await expect(button(list, '与2的会话')).toBeInViewport();
    await expect(list).toHaveAttribute('aria-busy', 'false');
    await expect(spinner).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('waiting-for-nickname.png') });
    userDetails.release();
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
    userDetails.release();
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
    'GET /api/user/2/basic': ok({ id: '2', nickname: '模拟好友', avatarUrl: avatarUrl.href }),
    ['GET ' + imagePath]: request => {
      expect(new URL(request.url()).origin).toBe(new URL(baseURL).origin);
      return { contentType: 'image/png', path: path.resolve(__dirname, '../../src/static/book.png') };
    },
  });
  const avatar = button(page, '与模拟好友的会话').locator('.avatar img');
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
        'GET /api/message/list': async () => {
          if (++queries === 1) return ok([...notices, privateMessage]);
          await refresh.pending;
          return ok([...notices, privateMessage, newNotice]);
        },
        'PUT /api/message/conversations/system/read': async () => {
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
    for (const name of ['复制消息', '删除', '取消']) {
      const action = button(options, name);
      await expect(action).toBeInViewport({ ratio: 1 });
      expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await stableBox(newest)).toEqual(before);
    await page.screenshot({ path: info.outputPath('actions.png') });
    await button(options, '删除').click();
    const remove = dialog(page, '删除消息');
    await expect(remove).toContainText('删除后无法恢复。');
    await expect(remove).toContainText(noticeTitle);
    await page.screenshot({ path: info.outputPath('message-confirmation.png') });
    await button(remove, '取消').click();
    await expect(remove).toHaveCount(0);
    await button(page, '删除当前会话').click();
    const removeAll = dialog(page, '删除当前会话');
    await expect(removeAll).toBeInViewport({ ratio: 1 });
    await expect(removeAll).toContainText('删除「系统通知」会话？');
    await expect(removeAll).toContainText('全部消息都将删除');
    await expect(removeAll).not.toContainText('对方');
    await page.screenshot({ path: info.outputPath('confirmation.png') });
    await button(removeAll, '取消').click();
    await expect(removeAll).toHaveCount(0);
    expect(await stableBox(newest)).toEqual(before);
    await button(page, '返回').click();
    await button(page, '与模拟好友的会话').click();
    await expect(page.locator('.chat-input textarea')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('private-conversation.png') });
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
