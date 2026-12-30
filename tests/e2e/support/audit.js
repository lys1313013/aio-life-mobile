const fs = require('node:fs');
const path = require('node:path');
const { expect } = require('./test');
const { waitForMotion } = require('./motion');
const spacing = require('../../../src/styles/spacing.json');

// 检查实际可见的左右边界，允许业务页面按需使用整个宽度。
function expectContentBounds(rect, width, { fullWidth = false } = {}) {
  const inset = spacing.page + (fullWidth ? 0 : Math.max(0, width - spacing.contentMax) / 2);
  expect(rect.left).toBeCloseTo(inset, 0);
  expect(rect.right).toBeCloseTo(width - inset, 0);
}

// 路由变更可能先于内容挂载。等首帧、初载骨架和入场动效结束后再取按钮列表或截图。
async function waitForAuditContent(page) {
  await page.evaluate(() => new Promise(requestAnimationFrame));
  // CategoryPager 的相邻页保留真实尺寸和未加载骨架，只有当前页会完成这次请求。
  await expect(page.locator('.page-state-placeholder:not([inert] *):visible')).toHaveCount(0);
  await waitForMotion(page);
}

// 本地分批巡检需要为生成报告保留证据。CI 直接上传 test-results，避免复制到共享临时目录。
function auditEvidence(area) {
  function backup(file) {
    if (process.env.CI) return;
    const directory = '/tmp/qa-' + area + '-evidence';
    fs.mkdirSync(directory, { recursive: true });
    fs.copyFileSync(file, path.join(directory, path.basename(file)));
  }
  function writeEvidence(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    backup(file);
  }
  return { backup, writeEvidence };
}

module.exports = { waitForAuditContent, auditEvidence, expectContentBounds };
