// 越界时用有上限的阻力曲线 s = L * 0.55d / (L + 0.55d)。
// 按已经显示的拉伸量续算，每次事件的步长不影响结果，反向时立即恢复 1:1。
export function moveStack(position: number, delta: number, range: number, lower: number, upper = lower) {
  const next = position + delta;
  if (next >= 0 && next <= range) return next;
  const sign = next < 0 ? -1 : 1;
  if (delta * sign <= 0) return next;
  const edge = next < 0 ? 0 : range;
  const limit = next < 0 ? lower : upper;
  if (!limit) return edge;
  const stretched = Math.max(0, (position - edge) * sign);
  const pull = (next - edge) * sign - stretched;
  const remaining = limit - stretched;
  return edge + sign * (limit - remaining / (1 + 0.55 * pull * remaining / (limit * limit)));
}

// 有相邻页时最多拖过一页。首尾向外拉动只露出少量留白。
export function cardTravel(delta: number, stride: number, credit: boolean, position = 0) {
  const sign = credit ? 1 : -1;
  return sign * moveStack(sign * position, sign * delta, stride, stride * 0.1, 0);
}

// 只用最近一小段位移，避免速度随采样频率跳变。调头后从折返点重新计速。
export function cardSwipeSpeed(started: number) {
  const samples = [{ x: 0, time: started }];
  const windowMs = 80;
  // Android 重采样的最后一次 move 有时会超过抬手位置几像素。
  // 只在测速时忽略微小回移，保留最远点，让连续小步折返仍能累计。
  const reversalSlop = 4;
  let lastStep = 0;
  function move(x: number, time: number) {
    const last = samples[samples.length - 1];
    const delta = x - last.x;
    if (!delta) return;
    if (delta * lastStep < 0) {
      if (Math.abs(delta) < reversalSlop) return;
      samples.splice(0, samples.length - 1);
    }
    lastStep = delta;
    samples.push({ x, time });
    while (samples.length > 2 && samples[1].time <= time - windowMs) samples.shift();
  }
  function release(x: number, time: number) {
    const last = samples[samples.length - 1];
    const delta = x - last.x;
    const pause = Math.max(0, time - last.time);
    // 高速滑动时最后一帧可能预测得偏远。仅对紧跟 move 的抬手点，
    // 允许回修最多半帧的行程，实际落点仍用抬手坐标。
    const previous = samples[samples.length - 2];
    const correction = pause < 8 && previous ? Math.abs(lastStep) * 8 / Math.max(16, last.time - previous.time) : 0;
    const reversed = delta * lastStep < 0 && Math.abs(delta) >= reversalSlop && Math.abs(delta) > correction;
    const from = reversed ? last : samples[0];
    // 留一帧给 touchend，停顿时逐步卸掉速度，避免突然从快甩变成静止。
    const decay = Math.min(1, Math.max(0, (windowMs - pause) / (windowMs - 16)));
    const end = x === last.x ? last.time : time;
    return decay * (x - from.x) / Math.max(16, end - from.time);
  }
  return { move, release };
}

export function shouldTurnCard(dx: number, dy: number, speed: number, stride: number, threshold: number) {
  const distance = Math.abs(dx);
  if (distance <= Math.abs(dy) * 1.25 || distance < threshold * 0.6) return false;
  if (distance >= stride / 2) return true;
  // 慢拖需要明确的行程，快甩按松手速度预估接下来 100ms 的位移。
  const travel = Math.max(threshold, Math.min(stride * 0.22, threshold * 2));
  const forward = speed * Math.sign(dx);
  return forward >= -0.45 && distance + forward * 100 >= travel;
}

// 横纵动效都使用 x(t) = t 的三次贝塞尔，重新按下时从当前帧接手。
function motion(ms: number, control: number) {
  return {
    ms,
    curve: 'cubic-bezier(.333333,' + control + ',.666667,1)',
    remaining(elapsed: number) {
      const t = Math.max(0, Math.min(1, elapsed / ms));
      return (1 - t) * (1 - t) * (1 - (3 * control - 2) * t);
    },
  };
}

// 只在越界后回弹。轻拉快速归位，拉得越满，缓冲时间和回摆幅度越大。
export function stackRebound(stretch: number) {
  const ratio = Math.min(1, Math.abs(stretch));
  return motion(Math.round(170 + 120 * ratio), 1.32 + 0.28 * ratio);
}

export function cardSlide(travel: number, stride: number, velocity: number) {
  const distance = Math.abs(travel);
  const speed = Math.max(0, Math.sign(travel) * velocity);
  const fraction = Math.min(1, distance / stride);
  const ms = Math.round(100 + 220 * Math.pow(fraction, 0.65) / (1 + speed * 0.32));
  // 初速尽量接近松手速度，短拖回位也不能冲过落点。
  const control = Math.max(0.47, Math.min(1, speed * ms / (3 * Math.max(1, distance))));
  return motion(ms, control);
}
