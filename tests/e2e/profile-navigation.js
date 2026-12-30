const { waitForMotion } = require('./support/motion');
const { expect } = require('@playwright/test');

// 隐藏菜单保留页面功能，页面审计直接访问这些路由。
const retainedProfilePages = Object.freeze({
  '系统设置': '/pages/profile-settings/preferences?section=system',
  'MBTI 测试': '/pages/personality/mbti',
  'CBTI 测试': '/pages/personality/cbti',
  '管理与配置': '/pages/admin/directory',
});

const settingsProfileEntries = ['反馈', '关于', '数据导出', '退出登录'];

// 管理页巡检使用设备分类，六个分类的实际入口由分类导航用例覆盖。
const adminDeviceCategoryURL = '/#/pages/admin/index?kind=user-dict&dictType=device_type';

function createProfileNavigation(click) {
  async function openProfileEntry(page, name) {
    await waitForMotion(page);
    const url = retainedProfilePages[name];
    if (name === 'API Key') {
      await click(page, '账号与安全');
      await expect(page).toHaveURL(/\/pages\/profile-settings\/account-security$/);
      await waitForMotion(page);
      await click(page, 'API Key 管理');
      await expect(page).toHaveURL(/\/pages\/mcp\/api-keys$/);
      await waitForMotion(page);
    } else if (url) await page.goto('/#' + url);
    else {
      if (settingsProfileEntries.includes(name) && page.url().includes('/pages/profile/index')) await click(page, '设置');
      await click(page, name === '基本设置' ? '编辑资料' : name);
      await waitForMotion(page);
    }
  }

  async function back(page) {
    if (page.url().endsWith(adminDeviceCategoryURL)) {
      await openProfileEntry(page, '管理与配置');
      return;
    }
    // 直接访问的页面没有 navigateTo 返回栈，审计结束后回到“我”。
    if (Object.values(retainedProfilePages).some(url => page.url().endsWith('/#' + url))) {
      await page.goto('/#/pages/profile/index');
      return;
    }
    const previous = page.url();
    await page.getByRole('button', { name: '返回', exact: true }).first().click();
    await expect(page).not.toHaveURL(previous);
    await waitForMotion(page);
    if (page.url().includes('/pages/categories/directory') || page.url().includes('/pages/profile-settings/account-security') || page.url().includes('/pages/profile-settings/preferences?section=general')) {
      const intermediate = page.url();
      await page.getByRole('button', { name: '返回', exact: true }).first().click();
      await expect(page).not.toHaveURL(intermediate);
      await waitForMotion(page);
    }
  }

  return { openProfileEntry, back };
}

module.exports = { retainedProfilePages, settingsProfileEntries, createProfileNavigation, adminDeviceCategoryURL };
