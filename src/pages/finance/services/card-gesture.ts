// 横滑以手指的位移为准。首尾继续拖动时逐步增加阻力，避免拉出整屏空白。
export function cardTravel(dx: number, stride: number, credit: boolean) {
  const direction = credit ? 1 : -1;
  const distance = dx * direction;
  if (distance >= 0) return direction * Math.min(stride, distance);
  return dx / (3 + 10 * Math.abs(dx) / stride);
}

// 只采样最近一段横移。折返重新计速，停住再松手不沿用之前的甩动速度。
export function cardSwipeSpeed(started: number) {
  let sample = 0, last = 0, sampleAt = started, lastAt = started;
  function move(dx: number, time: number) {
    if ((dx - last) * (last - sample) < 0 || time - sampleAt >= 80) {
      sample = last;
      sampleAt = lastAt;
    }
    last = dx;
    lastAt = time;
  }
  function release(dx: number, time: number) {
    return time - lastAt > 80 ? 0 : (dx - sample) / Math.max(16, time - sampleAt);
  }
  return { move, release };
}

export function shouldTurnCard(dx: number, dy: number, speed: number, stride: number, threshold: number) {
  const distance = Math.abs(dx);
  if (distance <= Math.abs(dy) * 1.25) return false;
  const forward = speed * Math.sign(dx);
  if (forward < -0.45 && distance < stride / 2) return false;
  return distance >= threshold || (distance >= threshold * 0.6 && forward > 0.45);
}

// 越界只积累看得见的位移。向回拖时立即跟手，无需先走完被阻尼吸收的距离。
export function moveStack(position: number, delta: number, range: number, limit: number) {
  const next = position + delta;
  if (next >= 0 && next <= range) return next;
  const direction = next < 0 ? -1 : 1;
  if (delta * direction <= 0) return next;
  const edge = next < 0 ? 0 : range;
  const stretched = Math.max(0, (position - edge) * direction);
  const pull = (next - edge) * direction - stretched;
  return edge + direction * (limit - (limit - stretched) * Math.exp(-pull * 0.35 / limit));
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

export const stackRebound = motion(280, 1.6);

export function cardSlide(travel: number, stride: number, velocity: number) {
  const distance = Math.abs(travel);
  const speed = Math.max(0, Math.sign(travel) * velocity);
  const ms = Math.round(145 + 165 * Math.min(1, distance / stride) / (1 + speed * 0.28));
  // 初速尽量接近松手速度，短拖回位也不能冲过落点。
  const control = Math.max(0.3, Math.min(1, speed * ms / (3 * Math.max(1, distance))));
  return motion(ms, control);
}
