const { test, expect } = require('./test');

async function touchFrom(target, run) {
  const cdp = await target.page().context().newCDPSession(target.page());
  const { x, y, width, height } = await target.boundingBox();
  const send = (type, ...offsets) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: offsets.map(([dx, dy], id) => ({ id, x: x + width / 2 + dx, y: y + height / 2 + dy })),
  });
  try {
    await send('touchStart', [0, 0]);
    await run(send);
  } finally {
    await cdp.detach();
  }
}

// 从按住到抬手逐帧读取合成后的实际坐标，不暂停动画，也不依赖退出中已经隐藏的可访问名称。
async function dragSheet(sheet, { dismiss = false, cancel = false, from } = {}) {
  await expect(sheet).toHaveCSS('transform', 'none');
  const grip = sheet.locator('.modal-sheet-handle');
  await expect(grip).toBeVisible();
  const target = from || (dismiss ? sheet.getByText('筛选', { exact: true }) : grip);
  const trace = await sheet.evaluateHandle(panel => {
    const shade = panel.closest('.modal-mask').querySelector('.modal-backdrop');
    const button = panel.querySelector('[aria-label="确定"]');
    const frame = () => ({
      top: panel.getBoundingClientRect().top, footer: button.getBoundingClientRect().top,
      opacity: Number(getComputedStyle(shade).opacity),
    });
    const samples = [frame()];
    const release = [];
    function sample() {
      if (!panel.isConnected) return;
      release.push(frame());
      if (panel.getAnimations().length) requestAnimationFrame(sample);
    }
    panel.addEventListener('touchend', () => requestAnimationFrame(sample), { once: true });
    panel.addEventListener('touchcancel', () => requestAnimationFrame(sample), { once: true });
    return { samples, release, frame };
  });
  const moves = dismiss || cancel ? [25, 68, 37, 82] : [25, 70, 32];
  await touchFrom(target, async send => {
    for (const dy of moves) {
      await send('touchMove', [0, dy]);
      await trace.evaluate(({ frame, samples }) => new Promise(resolve => requestAnimationFrame(() => {
        samples.push(frame());
        resolve();
      })));
    }
    await send(cancel ? 'touchCancel' : 'touchEnd');
  });
  if (dismiss) await expect(sheet.page().locator('.modal-mask')).toHaveCount(0);
  else await expect(sheet).toHaveCSS('transform', 'none');
  const { samples, release } = await trace.evaluate(({ samples, release }) => ({ samples, release }));
  await trace.dispose();
  await test.info().attach(dismiss ? '拖动退出' : cancel ? '中断回弹' : '回拉复位', {
    body: JSON.stringify({ moves, samples, release }), contentType: 'application/json',
  });
  const rest = samples[0];
  for (const [i, dy] of moves.entries()) {
    const frame = samples[i + 1];
    expect(frame.top - rest.top).toBeCloseTo(dy, 0);
    expect(frame.footer - rest.footer).toBeCloseTo(dy, 0);
    expect(frame.opacity).toBeLessThan(1);
    expect(frame.opacity < samples[i].opacity).toBe(dy > (moves[i - 1] || 0));
  }
  const last = samples.at(-1);
  expect(release.length).toBeGreaterThan(1);
  const direction = dismiss ? 1 : -1;
  let previous = last;
  for (const frame of release) {
    expect(direction * (frame.top - previous.top)).toBeGreaterThanOrEqual(-0.5);
    expect(direction * (frame.opacity - previous.opacity)).toBeLessThanOrEqual(0.001);
    previous = frame;
  }
  expect(release.some(frame => frame.top > (dismiss ? last.top : rest.top) + 1
    && frame.top < (dismiss ? sheet.page().viewportSize().height : last.top) - 1)).toBe(true);
}
module.exports = { dragSheet, touchFrom };
