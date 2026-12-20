const { expect } = require('./test');

// 坐标手势和几何测量不经过 locator 的稳定性等待，须等真实动效结束。
async function waitForMotion(page) {
  // 动画异常时给出明确失败，而不是耗尽整个测试预算后被误报为测试超时。
  await page.waitForFunction(() => !document.documentElement.classList.contains('aio-page-motion')
    && document.getAnimations().every(animation => {
      const timing = animation.effect?.getComputedTiming();
      return timing?.iterations === Infinity || (!animation.pending && animation.playState !== 'running');
    }), null, { timeout: 15000 });
}

async function capturePageMotion(page, direction, path) {
  await page.waitForFunction(() => {
    // 导航点击前，上一轮的快照动画可能仍在列表中。只暂停本轮正在播放的两个快照。
    if (!document.documentElement.classList.contains('aio-page-motion')) return false;
    const animations = document.getAnimations().filter(a => a.playState === 'running'
      && ['::view-transition-new(root)', '::view-transition-old(root)'].includes(a.effect?.pseudoElement));
    if (animations.length !== 2) return false;
    animations.forEach(animation => { animation.pause(); animation.currentTime = 120; });
    return true;
  });
  try {
    await expect(page.locator('html')).toHaveClass(direction === 'back' ? /aio-page-motion-back/ : /aio-page-motion/);
    const frames = await page.evaluate(() => document.getAnimations().filter(a => a.effect?.pseudoElement?.includes('view-transition'))
      .map(a => ({ target: a.effect.pseudoElement, transforms: a.effect.getKeyframes().map(f => f.transform) })));
    const incoming = frames.find(frame => frame.target.includes('new'));
    const outgoing = frames.find(frame => frame.target.includes('old'));
    expect(incoming.transforms[0]).toContain(direction === 'back' ? '-25%' : '100%');
    expect(outgoing.transforms[1]).toContain(direction === 'back' ? '100%' : '-25%');
    await page.screenshot({ path, fullPage: true });
  } finally {
    await page.evaluate(() => document.getAnimations().filter(a => a.effect?.pseudoElement?.includes('view-transition')).forEach(a => a.play()));
  }
  await expect(page.locator('html')).not.toHaveClass(/aio-page-motion/);
}

async function captureModalMotion(page, leaving, path) {
  await page.waitForFunction(exit => {
    const mask = [...document.querySelectorAll('.modal-mask')].find(node => (node.getAttribute('aria-hidden') === 'true') === exit);
    if (!mask) return false;
    const panel = mask.querySelector('.modal-panel');
    const backdrop = mask.querySelector('.modal-backdrop');
    const animations = document.getAnimations().filter(a => a.effect?.target === backdrop || a.effect?.target === panel);
    if (animations.length !== 2) return false;
    animations.forEach(animation => { animation.pause(); animation.currentTime = 100; });
    return true;
  }, leaving);
  try {
    await page.screenshot({ path, fullPage: true });
  } finally {
    await page.evaluate(() => document.querySelectorAll('.modal-mask').forEach(mask => mask.getAnimations({ subtree: true }).forEach(a => a.play())));
  }
}

async function expectBarTimings(bars) {
  const times = await bars.evaluateAll(elements => elements.map(el => {
    const style = getComputedStyle(el);
    return { delay: Math.round(parseFloat(style.animationDelay) * 1000), duration: Math.round(parseFloat(style.animationDuration) * 1000) };
  }));
  let end = 0;
  for (const { delay, duration } of times) {
    expect(delay).toBe(end);
    expect(duration).toBeGreaterThanOrEqual(80);
    end += duration;
  }
  return { times, end };
}

// 在同一时刻读取所有暂停的柱子，逐一核对已完成、正在生长、尚未开始的实际高度。
async function expectSequentialBars(bars) {
  const timing = await expectBarTimings(bars);
  const samples = await bars.evaluateAll(elements => {
    const animations = elements.map(el => el.getAnimations()[0]);
    const original = animations.map(animation => animation.currentTime);
    const heights = elements.map(el => parseFloat(getComputedStyle(el).height));
    try {
      return animations.map(animation => {
        const { delay, duration } = animation.effect.getTiming();
        for (const item of animations) item.currentTime = delay + duration / 2;
        return elements.map((el, i) => el.getBoundingClientRect().height / heights[i]);
      });
    } finally {
      animations.forEach((animation, i) => { animation.currentTime = original[i]; });
    }
  });
  expect(samples.length).toBeGreaterThan(1);
  samples.forEach((row, current) => row.forEach((height, i) => {
    if (i < current) expect(height).toBeCloseTo(1);
    else if (i > current) expect(height).toBe(0);
    else {
      // 中段已越过一半，最后一段平滑减速收尾。
      expect(height).toBeGreaterThan(0.5);
      expect(height).toBeLessThan(1);
    }
  }));
  return timing;
}

module.exports = { capturePageMotion, captureModalMotion, waitForMotion, expectBarTimings, expectSequentialBars };
