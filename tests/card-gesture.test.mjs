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

test('横滑到边缘或越过整页后，折返从眼前的位置直接往回走', () => {
  for (const sign of [-1, 1]) {
    const move = (position, dx) => cardTravel(dx, 378, sign > 0, position);
    const edge = move(0, -sign * 160);
    const back = move(edge, sign * 16);
    assert.equal(back, edge + sign * 16);
    assert.equal(move(move(0, sign * 480), -sign * 16), sign * 362);
    let fine = 0;
    for (let i = 0; i < 160; i++) fine = move(fine, -sign);
    assert.ok(Math.abs(fine - edge) < 1e-8);
  }
});

test('慢拖按卡包宽度判断，快甩可以缩短行程，轻微抖动不触发切换', () => {
  for (const sign of [-1, 1]) {
    const turn = (dx, speed, stride = 378) => shouldTurnCard(sign * dx, 0, sign * speed, stride, 44);
    assert.equal(turn(50, 0), false);
    assert.equal(turn(74, 0, 308), true);
    assert.equal(turn(74, 0, 532), false);
    assert.equal(turn(50, 0.8), true);
    assert.equal(turn(16, 2), false);
    assert.equal(turn(100, -1), false);
  }
});

test('甩动速度对触摸采样频率稳定，停顿时逐渐衰减，松手前最后一个反向点能刹住', () => {
  for (const step of [8, 16, 32]) {
    const swipe = cardSwipeSpeed(0);
    for (let t = step; t <= 160; t += step) swipe.move(t, t);
    const fast = swipe.release(160, 160);
    assert.ok(Math.abs(fast - 1) < 0.001);
    assert.ok(swipe.release(160, 216) < fast * 0.5);
    assert.equal(swipe.release(160, 260), 0);
    assert.ok(swipe.release(130, 176) < -0.45);
  }
});

test('末帧小幅回修不抵消快甩，连续回拖超过容差后从折返点测速', () => {
  for (const sign of [-1, 1]) {
    const swipe = cardSwipeSpeed(0);
    swipe.move(sign * 30, 42);
    swipe.move(sign * 52.5, 72);
    const turns = (dx, time) => shouldTurnCard(sign * dx, 0, swipe.release(sign * dx, time), 378, 44);
    assert.ok(turns(50, 74));
    swipe.move(sign * 51, 76);
    swipe.move(sign * 50, 80);
    assert.ok(turns(50, 82));
    swipe.move(sign * 45, 85);
    assert.equal(turns(40, 90), false);
  }
});

test('快速甩动的末帧允许按速度修正采样偏移，持续折返和慢拖仍能刹住', () => {
  for (const sign of [-1, 1]) {
    const swipe = cardSwipeSpeed(0);
    for (const [x, t] of [[6, 13], [22, 30], [42, 46], [56.5, 63]]) swipe.move(sign * x, t);
    const turns = (x, time) => shouldTurnCard(sign * x, 0, swipe.release(sign * x, time), 378, 44);
    assert.equal(turns(50, 66), true);
    assert.equal(turns(40, 66), false);
    assert.equal(turns(50, 79), false);
    const slow = cardSwipeSpeed(0);
    slow.move(sign * 90, 400);
    slow.move(sign * 96, 440);
    assert.ok(sign * slow.release(sign * 90, 443) < 0);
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

test('展开端比收拢端有更多弹性，较长拉伸仍有反馈且不过界', () => {
  const move = (position, delta) => moveStack(position, delta, 200, 6, 14);
  assert.ok(move(0, -1000) > -6);
  assert.ok(move(200, 120) > move(200, 60) + 1);
  assert.ok(move(200, 120) > 208 && move(200, 1000) < 214);
  assert.ok(move(0, -60) - move(0, -120) > 0.2);
  assert.equal(move(211, -10), 201);
});

test('轻拉短回弹，充分拉伸后仅经过边界一次，结束后没有残留位移', () => {
  const bounce = stackRebound(1);
  const light = stackRebound(0.2);
  assert.ok(light.ms < bounce.ms);
  const samples = Array.from({ length: bounce.ms + 1 }, (_, t) => bounce.remaining(t));
  const short = Array.from({ length: light.ms + 1 }, (_, t) => light.remaining(t));
  assert.ok(Math.min(...short) > Math.min(...samples));
  assert.equal(samples[0], 1);
  assert.ok(Math.min(...samples) > -0.12 && Math.min(...samples) < -0.08);
  assert.equal(samples.filter((value, i) => value < 0 && samples[i - 1] >= 0).length, 1);
  assert.equal(Math.abs(bounce.remaining(bounce.ms + 150)), 0);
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
