// 业务 GET 与图片下载共用退避间隔和故障分类。返回 0 表示次数已用完。
export function getRetryDelay(retries: number) {
  return retries < 5 ? 1000 * 2 ** retries : 0
}

export function isServerFailure(status: number) {
  return status >= 500 && status < 600
}

export function transportFailure(message: string, code?: number) {
  if (/abort|cancel/i.test(message)) return 'cancelled'
  if (/timed?\s*out|超时/i.test(message)) return 'timeout'
  // H5 的 XHR 网络错误和超时都可能返回 5，只有超时会带 timeout。
  // #ifndef WEB
  if (code === 5) return 'timeout'
  // #endif
  return 'network'
}
