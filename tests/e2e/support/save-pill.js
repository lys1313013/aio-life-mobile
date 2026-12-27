const { expect } = require('./test');
const { roles } = require('../../../src/styles/typography.json');

const black = 'rgb(0, 0, 0)';
const white = 'rgb(255, 255, 255)';

// 胶囊的原生 button 是透明触控区，底色和描边在内部表面。
async function expectSavePill(save, dark) {
  const surface = save.locator('.mobile-button-pill-surface');
  const label = save.locator('.mobile-button-label');
  await expect(surface).toHaveCSS('background-color', dark ? white : black);
  await expect(surface).toHaveCSS('border-width', '0px');
  await expect(surface).toHaveCSS('border-radius', '24px');
  await expect(label).toHaveCSS('color', dark ? black : white);
  await expect(label).toHaveCSS('font-size', roles.title.size + 'px');
  await expect(label).toHaveCSS('font-weight', String(roles.title.weight));
  await expect(label).toHaveCSS('text-shadow', 'none');
}

async function expectSaveSpinner(save, dark) {
  const spinner = save.locator('.mobile-button-spinner');
  await expect(spinner).toBeVisible();
  await expect(spinner).toHaveCSS('border-top-color', dark ? black : white);
  await expect(spinner).toHaveCSS('border-left-color', dark ? 'rgba(0, 0, 0, 0.3)' : 'rgba(255, 255, 255, 0.3)');
}

module.exports = { expectSavePill, expectSaveSpinner };
