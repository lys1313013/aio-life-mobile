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
    '时迹　52小时40分，比上一周多4小时20分。记录最多的是工作，共23小时10分。\n\n运动　4天，比上一周多1天。周末两天都有运动记录。\n\n微信读书　2小时35分，比上一周少25分钟。周六读得最久，共50分钟。',
  createTime: '2026-12-14 08:00:00',
  isRead: false,
};
const data = {
  period: '2026年12月7日—12月13日',
  previousPeriod: '2026年11月30日—12月6日',
  time: {
    metric: {
      label: '时迹',
      value: '52小时40分',
      change: '↑ 4小时20分',
      comparison: '比上一周多4小时20分',
      insight: '记录最多的是工作，共23小时10分。',
    },
    minutes: 3160,
    previousMinutes: 2900,
    previousValue: '48小时20分',
    categories: [
      ['工作', 1390, 1270, '23小时10分', '比上一周多2小时'],
      ['休息', 1100, 1000, '18小时20分', '比上一周多1小时40分'],
      ['进修', 360, 320, '6小时', '比上一周多40分钟'],
      ['家务', 310, 310, '5小时10分', '与上一周持平'],
    ].map(([name, minutes, previousMinutes, value, change]) => ({
      name,
      minutes,
      previousMinutes,
      value,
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
        'GET /api/message/list': ok([message]),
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
      const stack = page.locator('.stack:has(.headline)');
      const bounds = await stack.boundingBox();
      expect(Math.abs(initial.height - bounds.height)).toBeLessThan(75);
      expect(bounds.width).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath('weekly.png') });
      await page.getByText('查看分类变化', { exact: true }).click();
      await expect(page.getByText('工作 · 23小时10分', { exact: true })).toBeVisible();
      await page.getByText('查看运动记录', { exact: true }).click();
      await expect(page.getByText('跑步', { exact: true })).toBeVisible();
      await page.getByLabel('周三 · 0分钟', { exact: true }).click();
      await expect(page.getByText('周三 · 0分钟', { exact: true })).toBeVisible();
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
          value: '0分钟',
          change: '持平',
          comparison: '与上一周持平',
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
  await expect(page.getByText('查看分类变化')).toHaveCount(0);
});
