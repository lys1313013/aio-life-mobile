const { expect } = require('./test');
const { waitForMotion } = require('./motion');
const spacing = require('../../../src/styles/spacing.json');

async function expectPlainConfirmation(dialog) {
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  const layers = await dialog.evaluate(panel => {
    const mask = panel.closest('.modal-mask');
    const surface = panel.querySelector('.modal-surface');
    return {
      blur: [mask, mask.querySelector('.modal-backdrop'), surface].map(layer => getComputedStyle(layer).backdropFilter),
      surface: getComputedStyle(surface).backgroundColor,
    };
  });
  expect(layers.blur).toEqual(['none', 'none', 'none']);
  expect(layers.surface).toMatch(/^rgb\(/);
  const page = dialog.page();
  await waitForMotion(page);
  const { width, height } = page.viewportSize();
  const prompt = await dialog.boundingBox();
  expect(prompt.x + prompt.width / 2).toBeCloseTo(width / 2, 0);
  expect(prompt.y + prompt.height / 2).toBeCloseTo(height / 2, 0);
  expect(prompt.width).toBeCloseTo(Math.min(360, width - 2 * spacing.overlayInline), 0);
}

async function expectPhoneConfirmation(dialog) {
  await expectPlainConfirmation(dialog);
  await expect(dialog.getByRole('button')).toHaveText(['取消', '确定']);
  const prompt = await dialog.boundingBox();
  const cancel = dialog.getByRole('button', { name: '取消', exact: true });
  const confirm = dialog.getByRole('button', { name: '确定', exact: true });
  await expect(cancel).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(confirm).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const [left, right] = await Promise.all([cancel.boundingBox(), confirm.boundingBox()]);
  expect(left.height).toBeGreaterThanOrEqual(spacing.controlMin);
  expect(right.height).toBeGreaterThanOrEqual(spacing.controlMin);
  expect(left.y).toBeCloseTo(right.y, 0);
  expect(right.x - left.x - left.width).toBeCloseTo(spacing.inline, 0);
  expect(prompt.x + prompt.width - right.x - right.width).toBeCloseTo(spacing.modal, 0);
  expect(prompt.y + prompt.height - right.y - right.height).toBeCloseTo(spacing.modal, 0);
}

module.exports = { expectPlainConfirmation, expectPhoneConfirmation };
