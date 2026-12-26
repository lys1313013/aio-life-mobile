// 相同附件在 useImageSource 合并后只占一个名额，给列表请求和编辑预览留出带宽。
const waiting: (() => void)[] = []
let running = 0
export async function scheduleListImage(request: () => Promise<string>) {
  if (running < 4) running++
  else await new Promise<void>(resolve => waiting.push(resolve))
  try {
    return await request()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}
