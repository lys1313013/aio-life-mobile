// 只处理四边同色的浅底商品图。沿边缘找相连的底色，保留机身内部同色的细节。
export function clearDeviceBackdrop(pixels: Uint8ClampedArray, width: number, height: number) {
  if (width < 3 || height < 3 || pixels.length !== width * height * 4) return null
  const [r, g, b, alpha] = pixels
  const low = Math.min(r, g, b)
  if (alpha !== 255 || low < 232 || Math.max(r, g, b) - low > 8) return null
  function distance(index: number) {
    const offset = index * 4
    return Math.max(Math.abs(pixels[offset] - r), Math.abs(pixels[offset + 1] - g), Math.abs(pixels[offset + 2] - b))
  }
  const count = width * height
  for (let x = 0; x < width; x++) {
    if (distance(x) > 2 || distance(count - width + x) > 2) return null
  }
  for (let y = 0; y < count; y += width) {
    if (distance(y) > 2 || distance(y + width - 1) > 2) return null
  }

  // 透明像素兼作已访问标记。先跳过原本有透明通道内容的封面。
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return null
  const queue = new Uint32Array(count)
  let end = 0
  function visit(index: number) {
    if (!pixels[index * 4 + 3] || distance(index) > 2) return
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

  // 边缘像素可能已混入浅底。用向内一像素的颜色估算覆盖率，避免深色主题出现白边。
  function soften(index: number, inside: number) {
    const edge = distance(index), solid = distance(inside)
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
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

// 整行设备共用一块缩略图画布，输入来自 useImageSource，结果仅用于当前卡片。
export function createDevicePreview(id: string, component: any) {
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
      const bounds = clearDeviceBackdrop(frame.data, width, height)
      if (!bounds) return source
      ctx.canvas.width = bounds.width
      ctx.canvas.height = bounds.height
      ctx.putImageData(frame, -bounds.left, -bounds.top)
      const url = canvas.toDataURL('image/png')
      return url.startsWith('data:image/png;base64,') ? url : source
    } catch {
      // 平台不支持读写像素或当前格式时，仍显示原图。
      return source
    }
  }
}
