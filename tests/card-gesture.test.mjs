import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/pages/finance/services/card-gesture.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const { cardSlide, cardSwipeSpeed, cardTravel, moveStack, shouldTurnCard, stackRebound } =
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('横滑双向等速，拖过一页停止，首尾继续拖有阻力且有上限', () => {
  for (const sign of [-1, 1]) {
    const credit = sign > 0;
    assert.equal(cardTravel(sign * 106, 532, credit), sign * 106);
    assert.equal(cardTravel(sign * 840, 532, credit), sign * 532);
    const edge = dx => Math.abs(cardTravel(-sign * dx, 532, credit));
    assert.ok(edge(120) < 120 && edge(120) > edge(60));
    assert.ok(edge(120) - edge(60) < edge(60));
    assert.ok(edge(1600) < 532 / 10);
  }
});

test('短甩可切换，停住、斜滑、快速折返不误切换', () => {
  for (const sign of [-1, 1]) {
    const swipe = cardSwipeSpeed(100);
    swipe.move(sign * 30, 140);
    const speed = swipe.release(sign * 30, 144);
    assert.ok(shouldTurnCard(sign * 30, 2, speed, 532, 44));
    assert.equal(shouldTurnCard(sign * 30, 2, swipe.release(sign * 30, 250), 532, 44), false);
    assert.equal(shouldTurnCard(sign * 100, 98, speed, 532, 44), false);
    swipe.move(sign * 180, 290);
    swipe.move(sign * 90, 330);
    assert.equal(shouldTurnCard(sign * 90, 2, swipe.release(sign * 90, 345), 532, 44), false);
    assert.ok(shouldTurnCard(sign * 90, 2, swipe.release(sign * 90, 460), 532, 44));
  }
});

test('上下拖动在边界内等速，长距离越界后立即反向，阻尼与事件频率无关', () => {
  const move = (position, delta) => moveStack(position, delta, 200, 4.5);
  assert.equal(move(10, 67), 77);
  assert.equal(move(77, -67), 10);
  for (const [edge, sign] of [[0, -1], [200, 1]]) {
    const one = move(edge - sign * 20, sign * 60);
    let many = edge - sign * 20;
    for (let step = 0; step < 60; step++) many = move(many, sign);
    assert.ok(Math.abs(one - many) < 1e-8);
    const stretched = move(one, sign * 1000);
    assert.ok((stretched - edge) * sign > 4 && (stretched - edge) * sign <= 4.5);
    assert.equal(move(stretched, -sign * 12), stretched - sign * 12);
  }
});

test('回弹中途接手只经过边界一次，回弹结束后没有残留位移', () => {
  const samples = Array.from({ length: stackRebound.ms + 1 }, (_, t) => stackRebound.remaining(t));
  assert.equal(samples[0], 1);
  assert.ok(Math.min(...samples) > -0.12 && Math.min(...samples) < -0.08);
  assert.equal(samples.filter((value, i) => value < 0 && samples[i - 1] >= 0).length, 1);
  assert.equal(Math.abs(stackRebound.remaining(stackRebound.ms + 150)), 0);
});

test('短回位与快甩用时更短，横移全程单调且不越过落点', () => {
  const whole = cardSlide(532, 532, 0);
  const flick = cardSlide(-350, 532, -1.2);
  assert.ok(whole.ms > cardSlide(42, 532, 0).ms);
  assert.ok(flick.ms < cardSlide(-350, 532, 0).ms);
  for (const slide of [whole, flick, cardSlide(28, 532, 3)]) {
    assert.equal(slide.remaining(0), 1);
    for (let t = 1; t <= slide.ms; t++) {
      assert.ok(slide.remaining(t) <= slide.remaining(t - 1));
      assert.ok(slide.remaining(t) >= 0);
    }
    assert.equal(slide.remaining(slide.ms), 0);
  }
});
