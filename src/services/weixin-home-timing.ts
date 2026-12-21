// 只保留当前窗口的相对时间和请求计数。不记录路由参数、用户、卡片内容或登录信息。
let launchAt = 0
export function markHomeLaunch(start: number, path?: string) {
  launchAt = !path || path === 'pages/home/index' ? start : 0
}

export function beginHomeTiming(requests: () => number) {
  const cold = launchAt > 0
  const start = launchAt || Date.now()
  const before = cold ? 0 : requests()
  launchAt = 0
  const marks: Record<string, number> = {}
  return (stage: string) => {
    if (stage in marks) return
    marks[stage] = Math.max(0, Date.now() - start)
    marks[stage + 'Requests'] = requests() - before
    if (import.meta.env.DEV || import.meta.env.VITE_WEIXIN_HOME_TIMING === '1') {
      console.info('[home timing]', cold ? 'launch' : 'show', stage, marks[stage], marks[stage + 'Requests'])
    }
  }
}
