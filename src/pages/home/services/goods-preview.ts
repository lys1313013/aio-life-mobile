// 只清理与主体完全分离的微小碎点。按八邻域连接，保留斜线、分开的耳机和半透明阴影。
function removeSpecks(pixels: Uint8ClampedArray, width: number, height: number, queue: Uint32Array) {
  const count = width * height
  const limit = Math.max(1, Math.floor(count / 10000))
  const seen = new Uint8Array(count)
  let removed = 0, largest = 0
  for (let start = 0; start < count; start++) {
    if (seen[start] || !pixels[start * 4 + 3]) continue
    queue[0] = start
    seen[start] = 1
    let end = 1
    for (let i = 0; i < end; i++) {
      const index = queue[i], x = index % width
      for (let row = index - width; row <= index + width; row += width) {
        if (row < 0 || row >= count) continue
        for (let next = x ? row - 1 : row; next <= (x + 1 < width ? row + 1 : row); next++) {
          if (seen[next] || !pixels[next * 4 + 3]) continue
          seen[next] = 1
          queue[end++] = next
        }
      }
    }
    largest = Math.max(largest, end)
    if (end > limit) continue
    for (let i = 0; i < end; i++) pixels[queue[i] * 4 + 3] = 0
    removed += end
  }
  // 主体至少要比碎点总面积大四倍，避免清掉点阵图案。
  return { removed, reliable: largest > removed * 4 }
}

// 返回 null 时丢弃试处理的像素，原图仍保留在画布上。
export function clearGoodsBackdrop(pixels: Uint8ClampedArray, width: number, height: number) {
  if (width < 3 || height < 3 || pixels.length !== width * height * 4) return null
  const count = width * height
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 255) continue
    // 已有透明通道时不按颜色抠图，也不改变原有构图。
    const { removed, reliable } = removeSpecks(pixels, width, height, new Uint32Array(count))
    return removed && reliable ? { left: 0, top: 0, width, height } : null
  }
  const [r, g, b] = pixels
  const low = Math.min(r, g, b)
  if (low < 232 || Math.max(r, g, b) - low > 8) return null
  function distance(index: number) {
    const offset = index * 4
    return Math.max(Math.abs(pixels[offset] - r), Math.abs(pixels[offset + 1] - g), Math.abs(pixels[offset + 2] - b))
  }
  // 允许压缩导致的轻微色差，选取四边实际需要的容差，纯色背景不放宽。
  let tolerance = 2
  for (let x = 0; x < width; x++) {
    tolerance = Math.max(tolerance, distance(x), distance(count - width + x))
  }
  for (let y = 0; y < count; y += width) {
    tolerance = Math.max(tolerance, distance(y), distance(y + width - 1))
  }
  if (tolerance > 6) return null

  // 只去掉与边缘相连的浅底，透明像素兼作已访问标记。
  const queue = new Uint32Array(count)
  let end = 0
  function visit(index: number) {
    if (!pixels[index * 4 + 3] || distance(index) > tolerance) return
    pixels[index * 4 + 3] = 0
    queue[end++] = index
  }
  visit(0)
  for (let i = 0; i < end; i++) {
    const index = queue[i], x = index % width
    if (x > 0) visit(index - 1)
    if (x + 1 < width) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index + width < count) visit(index + width)
  }
  if (end === count) return null
  // 如果几乎只剩下按键或开孔，不要将它们放大成整张缩略图。
  if (count - end < count / 32 || !removeSpecks(pixels, width, height, queue).reliable) return 'rounded'

  // 边缘像素可能已混入浅底。用向内一像素的颜色估算覆盖率，避免深色主题出现白边。
  let edges = 0, ambiguous = 0
  function soften(index: number, inside: number) {
    const edge = distance(index), solid = distance(inside)
    edges++
    if (Math.max(edge, solid) < 24) ambiguous++
    if (solid < 12 || edge >= solid) return
    const coverage = edge / solid
    const offset = index * 4
    // 只有三通道都符合底色与内侧像素的混合结果时才处理，保护白色外壳和高光。
    for (let c = 0; c < 3; c++) {
      const expected = pixels[c] + (pixels[inside * 4 + c] - pixels[c]) * coverage
      if (Math.abs(expected - pixels[offset + c]) > 4) return
    }
    for (let c = 0; c < 3; c++) pixels[offset + c] = pixels[inside * 4 + c]
    pixels[offset + 3] = Math.round(255 * coverage)
  }

  // 只收掉透明留白，横图和竖图仍按各自的完整轮廓居中。
  let left = width, top = height, right = 0, bottom = 0
  for (let index = 0; index < count; index++) {
    const a = index * 4 + 3
    if (!pixels[a]) continue
    if (!pixels[a - 4]) soften(index, index + 1)
    else if (!pixels[a + 4]) soften(index, index - 1)
    else if (!pixels[a - width * 4]) soften(index, index + width)
    else if (!pixels[a + width * 4]) soften(index, index - width)
    const x = index % width, y = Math.floor(index / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  // 白色外壳和浅底混在一起时，继续抠图容易留下破碎的轮廓。
  if (ambiguous * 4 >= edges) return 'rounded'
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

// 每张设备或衣橱卡片各用一块缩略图画布，输入来自 useImageSource，结果仅用于当前卡片。
export function createGoodsPreview(id: string, component: any) {
  let surface: Promise<any> | undefined
  return async (source: string): Promise<string> => {
    try {
      if (!surface) {
        surface = new Promise((resolve, reject) => uni.createCanvasContextAsync({
          id, component, success: resolve, fail: reject,
        }))
      }
      const canvas = await surface
      const image = canvas.createImage()
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = reject
        image.src = source
      })
      if (!image.width || !image.height) return source
      // 只对缩略尺寸读像素。绘制到导出之间不跨异步边界，避免多图互相覆盖。
      const ratio = Math.min(1, 320 / Math.max(image.width, image.height))
      const width = Math.max(1, Math.round(image.width * ratio))
      const height = Math.max(1, Math.round(image.height * ratio))
      const ctx = canvas.getContext('2d')
      ctx.canvas.width = width
      ctx.canvas.height = height
      ctx.drawImage(image, 0, 0, width, height)
      const frame = ctx.getImageData(0, 0, width, height)
      const bounds = clearGoodsBackdrop(frame.data, width, height)
      if (!bounds) return source
      if (bounds === 'rounded') {
        // 按原图比例裁圆角，避免 aspectFit 留白导致容器圆角落在图片外。
        const radius = Math.min(width, height) / 10
        ctx.save()
        ctx.clearRect(0, 0, width, height)
        ctx.beginPath()
        ctx.moveTo(radius, 0)
        ctx.arcTo(width, 0, width, height, radius)
        ctx.arcTo(width, height, 0, height, radius)
        ctx.arcTo(0, height, 0, 0, radius)
        ctx.arcTo(0, 0, width, 0, radius)
        ctx.clip()
        ctx.drawImage(image, 0, 0, width, height)
        ctx.restore()
      } else {
        ctx.canvas.width = bounds.width
        ctx.canvas.height = bounds.height
        ctx.putImageData(frame, -bounds.left, -bounds.top)
      }
      const url = canvas.toDataURL('image/png')
      return url.startsWith('data:image/png;base64,') ? url : source
    } catch {
      // 平台不支持读写像素或当前格式时，仍显示原图。
      return source
    }
  }
}
