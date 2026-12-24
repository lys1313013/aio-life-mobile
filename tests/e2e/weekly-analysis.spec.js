const { conversationApi } = require('./fixtures-messages');
const { test, expect } = require('./support/test');

const labels = ['一', '二', '三', '四', '五', '六', '日'];
const id = '9223372036854775601';
const message = {
  id,
  weeklyStart: '2026-12-07',
  type: 0,
  title: '一周生活分析 · 2026年12月7日—12月13日',
  receiverId: '1',
  content:
    '时迹　工作用时最多，共23小时10分，占记录时间的44%。与上一周相比，工作增加最多（2小时），家务减少最多（1小时）。\n\n运动　4天，比上一周多1天。周末两天都有运动记录。\n\n微信读书　2小时35分，比上一周少25分钟。周六读得最久，共50分钟。',
  createTime: '2026-12-14 08:00:00',
  isRead: false,
};
const data = {
  period: '2026年12月7日—12月13日',
  previousPeriod: '2026年11月30日—12月6日',
  time: {
    metric: {
      label: '时迹 · 工作',
      value: '23小时10分',
      change: '↑ 2小时',
      comparison: '比上一周多2小时',
      insight: '工作用时最多，共23小时10分，占记录时间的44%。与上一周相比，工作增加最多（2小时），家务减少最多（1小时）。',
    },
    minutes: 3160,
    previousMinutes: 2960,
    previousValue: '49小时20分',
    categories: [
      ['工作', 1390, 1270, '23小时10分', '21小时10分', '44%', '↑ 2小时'],
      ['休息', 1100, 1000, '18小时20分', '16小时40分', '34.8%', '↑ 1小时40分'],
      ['进修', 360, 320, '6小时', '5小时20分', '11.4%', '↑ 40分钟'],
      ['个人项目与兴趣探索', 310, 310, '5小时10分', '5小时10分', '9.8%', '持平'],
      ['家务', 0, 60, '0分钟', '1小时', '0%', '↓ 1小时'],
    ].map(([name, minutes, previousMinutes, value, previousValue, share, change]) => ({
      name,
      minutes,
      previousMinutes,
      value,
      previousValue,
      share,
      change,
    })),
  },
  exercise: {
    metric: {
      label: '运动',
      value: '4天',
      change: '↑ 1天',
      comparison: '比上一周多1天',
      insight: '周末两天都有运动记录。',
    },
    workouts: [2, 4, 6, 7].map((weekday, i) => ({
      weekday,
      date: '12月' + (6 + weekday) + '日',
      types: ['快走', '力量训练', '跑步', '力量训练'][i],
    })),
  },
  reading: {
    metric: {
      label: '微信读书',
      value: '2小时35分',
      change: '↓ 25分钟',
      comparison: '比上一周少25分钟',
      insight: '周六读得最久，共50分钟。',
    },
    days: [12, 24, 0, 30, 19, 50, 20].map((v, i) => ({
      weekday: '周' + labels[i],
      seconds: v * 60,
      value: v + '分钟',
    })),
  },
};

const ok = (result) => ({ json: { code: 0, data: result, message: null } });

for (const width of [390, 820, 1440])
  for (const theme of ['light', 'dark']) {
    test(`从系统通知查看一周生活分析 ${width} ${theme}`, async ({ page, apiMock }, info) => {
      await page.setViewportSize({ width, height: 980 });
      await page.addInitScript((mode) => {
        localStorage.setItem('aio-life-mobile.access-token.v1', 'weekly-demo');
        localStorage.setItem('aio-life-mobile.theme.v1', mode);
      }, theme);
      let count = 0;
      let release;
      const pending = new Promise((resolve) => {
        release = resolve;
      });
      apiMock({
        'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
        'GET /api/auth/secondary-lock/menus': ok([]),
        'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
        ...conversationApi([message]),
        'PUT /api/message/conversations/system/read': ok(null),
        ['GET /api/message/' + id + '/weekly-analysis']: async () => {
          count++;
          if (count === 1) {
            await pending;
            return { json: { code: 1, message: '模拟周报读取失败', data: null } };
          }
          return ok(data);
        },
      });
      await page.goto('/#/pages/messages/index');
      await page.getByRole('button', { name: '与系统通知的会话', exact: true }).click();
      await page.getByText('查看本期分析', { exact: true }).click();
      const skeleton = page.locator('.page-state-placeholder .stack');
      await expect(skeleton).toBeVisible();
      const initial = await skeleton.boundingBox();
      release();
      await expect(page.getByText('模拟周报读取失败')).toBeVisible();
      await page.getByRole('button', { name: '重试' }).click();
      await expect(page.locator('.headline')).toHaveText('一周生活分析');
      await expect(page.getByText('周六 · 50分钟 · 本期最多', { exact: true })).toBeVisible();
      const reading = page.getByRole('group', { name: '每日阅读时长' });
      await expect(reading.getByRole('button')).toHaveCount(7);
      await expect(reading.locator('.weread-stats-bar')).toHaveCount(6);
      await expect(reading.getByRole('button', { name: '周六 · 50分钟 · 本期最多' })).toHaveAttribute('aria-pressed', 'true');
      const stack = page.locator('.stack:has(.headline)');
      const bounds = await stack.boundingBox();
      expect(Math.abs(initial.height - bounds.height)).toBeLessThan(75);
      expect(bounds.width).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath('weekly.png') });
      const rows = page.locator('.usage');
      await expect(rows).toHaveCount(3);
      await expect(rows.first()).toContainText('44%');
      await expect(rows.first()).toContainText('21小时10分');
      await expect(rows.first()).toContainText('23小时10分');
      await page.getByText('查看全部 5 个分类', { exact: true }).click();
      await expect(rows).toHaveCount(5);
      await expect(rows.last()).toContainText('↓ 1小时');
      const category = rows.nth(3).locator('.category-name');
      await expect(category).toHaveText('个人项目与兴趣探索');
      expect(await category.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
      await page.getByText('收起分类', { exact: true }).click();
      await expect(rows).toHaveCount(3);
      await page.getByText('查看运动记录', { exact: true }).click();
      await expect(page.getByText('跑步', { exact: true })).toBeVisible();
      await page.getByLabel('周三 · 0分钟', { exact: true }).click();
      await expect(page.getByText('周三 · 0分钟', { exact: true })).toBeVisible();
      await expect(page.getByLabel('周三 · 0分钟', { exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(reading.locator('.weread-stats-bar').first()).toHaveCSS('background-color', 'rgb(52, 166, 255)');
      await page.screenshot({ path: info.outputPath('weekly-activity.png') });
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await expect(page.getByRole('button', { name: '查看本期分析' })).toBeInViewport();
      await expect(page.locator('.chat-input')).toHaveCount(0);
    });
  }

test('没有时迹记录、运动无权限、阅读暂不可用时分别展示', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weekly-demo'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    ['GET /api/message/' + id + '/weekly-analysis']: ok({
      period: data.period,
      previousPeriod: data.previousPeriod,
      time: {
        minutes: 0,
        previousMinutes: 0,
        previousValue: '0分钟',
        categories: [],
        metric: {
          label: '时迹',
          value: '暂无记录',
          change: '',
          comparison: '',
          insight: '本期暂无时迹记录。',
        },
      },
      exercise: null,
      reading: {
        days: [],
        metric: { label: '微信读书', value: '暂不可用', change: '', comparison: '', insight: '' },
      },
    }),
  });
  await page.goto('/#/pages/messages/weekly-analysis?id=' + id);
  await expect(page.getByText('本期暂无时迹记录。')).toBeVisible();
  await expect(page.getByText('运动', { exact: true })).toHaveCount(0);
  await expect(page.getByText('阅读统计暂不可用')).toBeVisible();
  await expect(page.locator('.usage')).toHaveCount(0);
});
