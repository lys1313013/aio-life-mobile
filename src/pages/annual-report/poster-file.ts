/** 大图只在逻辑层解码。小程序预览绑定临时路径，避免把整张图片送入页面数据。 */
export async function previewFile(url: string): Promise<string> {
  if (!url.startsWith('data:image/png;base64,') || !url.split(',')[1]) throw Error('海报生成失败，请重试')
  // #ifdef WEB
  return url
  // #endif
  // #ifndef WEB
  const name = '/annual-ticket-' + Date.now() + '.png'
  // #ifdef MP-WEIXIN
  const path = uni.env.USER_DATA_PATH + name
  // #endif
  // #ifdef APP
  const path = uni.env.CACHE_PATH + name
  // #endif
  await new Promise<void>((resolve, reject) => uni.getFileSystemManager().writeFile({
    filePath: path,
    data: uni.base64ToArrayBuffer(url.split(',')[1]),
    success: () => resolve(),
    fail: () => {
      releasePreview(path)
      reject(Error('海报文件生成失败，请重试'))
    },
  }))
  return path
  // #endif
}

export function releasePreview(path: string) {
  // #ifndef WEB
  if (path) uni.getFileSystemManager().unlink({ filePath: path, fail: () => {} })
  // #endif
}
