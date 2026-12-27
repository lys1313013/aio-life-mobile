const { expect } = require('./test');

// 更新仍有读屏状态，但不绘制进度图形，也不能挡住卡片操作。
async function expectAnnouncementOnly(status) {
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toHaveCSS('pointer-events', 'none');
  await expect(status).toHaveCSS('position', 'absolute');
  await expect(status.locator('.loading-spinner, .loading-track')).toHaveCount(0);
  await expect(status).toBeEmpty();
}

module.exports = { expectAnnouncementOnly };
