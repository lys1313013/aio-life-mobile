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
const ok = data => ({ json: { code: 0, message: null, data } });
const failure = message => ({ json: { code: 1, message, data: null } });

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
    await expect(page.getByText(noticeBody)).toBeVisible();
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
    await page.screenshot({ path: info.outputPath('confirmation.png') });
    await button(removeAll, '取消').click();
    await expect(removeAll).toHaveCount(0);
    expect(await stableBox(newest)).toEqual(before);
    await button(page, '返回').click();
    await button(page, '与模拟好友的会话').click();
    await expect(page.locator('.chat-input textarea')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('private-conversation.png') });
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
    await button(remove, '确认删除').tap();
    await expect(remove.getByRole('alert')).toHaveText('模拟单条删除失败');
    await expect(page.locator('.bubble-title').filter({ hasText: noticeTitle })).toBeVisible();
    await button(remove, '确认删除').tap();
    await expect(remove).toHaveCount(0);
    await expect(bubble).toHaveCount(0);
    await expect(page.getByText('模拟历史通知 14', { exact: true })).toBeVisible();

    await button(page, '删除当前会话').tap();
    const removeAll = dialog(page, '删除当前会话');
    try {
      await button(removeAll, '确认删除').tap();
      await expect(removeAll.getByRole('alert')).toHaveText('模拟会话删除失败');
      await expect(page.getByText('模拟历史通知 14', { exact: true })).toBeVisible();
      await button(removeAll, '确认删除').tap();
      await expect(button(removeAll, '确认删除')).toBeDisabled();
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
