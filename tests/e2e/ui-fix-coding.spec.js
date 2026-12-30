const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { dashboardFixture } = require('./fixtures.js');

const days = Array.from({ length: 365 }, (_, i) => ({ date: new Date(Date.UTC(2025, 10, 1 + i)).toISOString().slice(0, 10), contributionCount: i % 9 }));
const repos = Array.from({ length: 35 }, (_, i) => ({
  id: String(i), name: `fixture-repo-${i}`, full_name: `fixture/repo-${i}`,
  html_url: `https://example.com/fixture/repo-${i}`,
  description: i === 0 ? '移动端生活管理客户端，支持记录、追踪和数据统计，包含多个跨端业务模块。' : i % 4 === 3 ? '' : '模拟服务与数据处理工具',
  language: ['TypeScript', 'Java', 'Python'][i % 3],
  stargazers_count: i, forks_count: i % 5, pushed_at: '2026-10-20', fork: i === 1,
}));

const latest = days[days.length - 1];
const activeDays = days.filter(day => day.contributionCount > 0);
const leetcodeCalendar = {
  userCalendar: {
    submissionCalendar: JSON.stringify(Object.fromEntries(activeDays.map(day => [Date.parse(day.date) / 1000, day.contributionCount]))),
    totalActiveDays: activeDays.length,
  },
};

test.use({ timezoneId: 'UTC' });

async function expectCalendarScroll(page, screenshotPath) {
  const calendar = page.locator('.calendar-surface');
  const heatmap = calendar.locator('.calendar-scroll');
  const latestDay = heatmap.getByLabel(`${latest.date} · ${latest.contributionCount} 次提交`, { exact: true });
  await expect(latestDay).toBeAttached();
  await calendar.scrollIntoViewIfNeeded();
  await stableBox(calendar);
  const remaining = () => heatmap.evaluate(element => element.getBoundingClientRect().right - element.querySelector('.calendar-canvas').getBoundingClientRect().right);
  await expect.poll(remaining, { message: '热力图默认滚动到最新日期' }).toBeGreaterThanOrEqual(-1);
  await expect(latestDay).toBeInViewport({ ratio: 1 });
  await expect(heatmap.locator('.uni-scroll-view[style]').first()).toHaveCSS('scrollbar-width', 'none');
  await calendar.screenshot({ path: screenshotPath });
  if (page.viewportSize().width === 390) {
    await heatmap.hover();
    await page.mouse.wheel(-300, 0);
    await expect.poll(remaining, { message: '仍可向左滚动查看更早的提交' }).toBeLessThan(-100);
    await page.mouse.wheel(300, 0);
    await expect.poll(remaining).toBeGreaterThanOrEqual(-1);
  }
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`编程菜单热力图与列表 ${width} ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(value => localStorage.setItem('aio-life-mobile.theme.v1', value), theme);
    await page.route(/\/api\/github\/(?:calendar|repos|repository\/[^?]+)(?:\?|$)/, async route => {
      const url = route.request().url();
      let data = repos;
      if (url.includes('/github/calendar')) data = { data: { user: { contributionsCollection: { contributionCalendar: { totalContributions: 1000, weeks: [{ contributionDays: days }] } } } } };
      if (url.includes('/contributors')) {
        const index = Number(new URL(url).searchParams.get('name').split('-')[1]);
        data = [{ login: 'fixture', contributions: index === 31 ? 999 : index === 2 ? 950 : 512 - index * 5 }];
      }
      if (url.includes('/repository/info')) data = { parent: { stargazers_count: 32 } };
      await route.fulfill({ json: { code: 0, data } });
    });
    await page.route('**/api/leetcode/data/**', async route => {
      const section = new URL(route.request().url()).pathname.split('/').pop();
      let data = {};
      if (section === 'profile') data = { userProfilePublicProfile: { siteRanking: 100, profile: { reputation: 8 } }, userProfileUserQuestionProgress: {} };
      else if (section === 'calendar') data = leetcodeCalendar;
      else if (section === 'daily') data = { todayRecord: [] };
      else if (section === 'recent') data = { recentACSubmissions: [] };
      await route.fulfill({ json: { code: 0, data } });
    });
    await page.route(`${testInfo.project.use.baseURL}/api/**`, async route => {
      const path = new URL(route.request().url()).pathname;
      if (/^\/api\/github\/(calendar|repos|repository\/)/.test(path) || path.startsWith('/api/leetcode/data/')) return route.fallback();
      let data = dashboardFixture(path);
      if (path === '/api/auth/login') data = { accessToken: 'coding-ui-fixture' };
      if (path === '/api/user/info') data = { id: '7', nickname: '模拟用户', accountUsername: 'fixture' };
      if (path === '/api/menu/visuals') data = { menus: [], cards: {}, bindingRequiredPaths: [] };
      if (path === '/api/userbinds/list') data = ['github', 'leetcode', 'csdn'].map(platform => ({ platform, platformUsername: 'fixture' }));
      if (path === '/api/github/recent-commits') data = [{ id: '1', repo: 'fixture', message: '模拟最近提交', actor: 'fixture', date: '2026-10-20T10:30:00.000+08:00' }];
      if (path === '/api/csdn/stats') data = { viewCount: 1234567, originalCount: 1200, rank: 1234, fansCount: 2000, likeCount: 3000, commentCount: 4000 };
      if (path === '/api/csdn/articles') data = [{ id: '1', title: '模拟长摘要文章', description: '这是一篇用于检查摘要展开和收起的模拟文章。'.repeat(40), postTime: '2026-10-20', viewCount: 123456, commentCount: 2, url: 'https://example.com' }];
      await route.fulfill({ json: { code: 0, data: data === undefined ? [] : data } });
    });
    await page.goto('/');
    await page.locator('[aria-label="账号"] input').fill('fixture');
    await page.locator('[aria-label="密码"] input').fill('fixture-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.locator('.dashboard-scroll')).toBeVisible();
    await page.goto('/#/pages/coding/github');
    await expect(page.locator('.month-label').filter({ hasText: '月' }).first()).toBeVisible();
    await test.step('GitHub 热力图滚动', () => expectCalendarScroll(page, testInfo.outputPath('github-calendar.png')));
    expect(await page.locator('.month-label').filter({ hasText: '月' }).first().evaluate(label => ({
      width: label.getBoundingClientRect().width,
      parentWidth: label.parentElement.getBoundingClientRect().width,
      clips: label.scrollWidth > label.clientWidth,
    }))).toMatchObject({ width: 40, clips: false });
    await expect(page.locator('.calendar-week .level-1').first()).toBeAttached();
    await expect(page.locator('.calendar-week .level-4').first()).toBeAttached();
    const sort = page.getByLabel('排序', { exact: true });
    const repoList = page.locator('.repo-list');
    const firstRepo = repoList.locator('.repo-row').first();
    await expect(firstRepo).toContainText('fixture-repo-0');
    await expect(firstRepo.getByLabel('我的提交 512', { exact: true })).toBeVisible();
    await expect(repoList.getByText('来源 Star 32', { exact: true })).toBeVisible();
    const openRepo = firstRepo.getByRole('button', { name: '打开仓库 fixture-repo-0', exact: true });
    await expect(openRepo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const target = await stableBox(openRepo);
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
    await page.locator('.section-tabs').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: testInfo.outputPath('github-repositories.png') });
    if (width === 1440 && theme === 'light') {
      const context = page.context();
      await context.route(repos[0].html_url, route => route.fulfill({ body: '模拟仓库' }));
      const opened = context.waitForEvent('page');
      await openRepo.click();
      const repository = await opened;
      await expect(repository).toHaveURL(repos[0].html_url);
      await repository.close();

      await sort.click();
      await page.locator('.uni-picker-select:visible').getByText('Star', { exact: true }).click();
      await expect(firstRepo).toContainText('fixture-repo-34');
      await sort.click();
      await page.locator('.uni-picker-select:visible').getByText('我的提交', { exact: true }).click();
      await expect(firstRepo).toContainText('fixture-repo-31');
      await expect(repoList.locator('.repo-row').nth(1)).toContainText('fixture-repo-2');
    }
    await page.getByRole('button', { name: '最近提交', exact: true }).click();
    await expect(page.getByText('模拟最近提交', { exact: true })).toBeVisible();
    await expect(page.getByText('2026-10-20T10:30:00.000+08:00')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('github-commits.png'), fullPage: true });
    await page.getByRole('button', { name: '仓库', exact: true }).click();
    await expect(page.getByText('fixture-repo-34', { exact: true })).toBeAttached();
    await page.goto('/#/pages/coding/csdn');
    await expect(page.getByText('1,234,567', { exact: true })).toBeVisible();
    const summary = page.locator('.record-description');
    await expect(summary).toHaveClass(/description-collapsed/);
    await page.screenshot({ path: testInfo.outputPath('csdn-collapsed.png'), fullPage: true });
    await page.getByRole('button', { name: '展开摘要', exact: true }).click();
    await expect(summary).not.toHaveClass(/description-collapsed/);
    await page.getByRole('button', { name: '收起摘要', exact: true }).click();
    await expect(summary).toHaveClass(/description-collapsed/);
    await page.clock.setFixedTime(new Date(latest.date + 'T12:00:00Z'));
    await page.goto('/#/pages/coding/leetcode');
    await expect(page.locator('.month-label').filter({ hasText: '月' }).first()).toBeVisible();
    await test.step('LeetCode 提交日历滚动', () => expectCalendarScroll(page, testInfo.outputPath('leetcode-calendar.png')));
    expect(await page.locator('.month-label').filter({ hasText: '月' }).first().evaluate(label => ({
      width: label.getBoundingClientRect().width,
      parentWidth: label.parentElement.getBoundingClientRect().width,
      clips: label.scrollWidth > label.clientWidth,
    }))).toMatchObject({ width: 40, clips: false });
  });
}
