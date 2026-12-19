import tabs from './tab-bar.generated.json'

// H5 刷新会清空 uni 页面栈，但同一条浏览器历史仍可能保留站内来源。
function hasPreviousRoute(router: any) {
  const state = window.history.state
  if (state?.__type__ !== 'navigateTo' || state.current !== router?.currentRoute.value.fullPath) return false
  const back = state.back
  return back === '/' || (typeof back === 'string' && back.startsWith('/pages/')
    && back !== state.current && router.resolve(back).matched.length > 0)
}

export function installWebBackNavigation(router: any) {
  uni.addInterceptor('navigateBack', {
    invoke(options) {
      const pages = getCurrentPages()
      if (pages.length !== 1) return
      const route = pages[0].route
      if (!route || tabs.some(tab => tab.pagePath === route)) return

      // 栈里只有当前页时，uni 会把 delta 截为 0，执行一次刷新且不触发 fail。
      if (hasPreviousRoute(router)) {
        router.back()
        const result = { errMsg: 'navigateBack:ok' }
        options.success?.(result)
        options.complete?.(result)
      } else if (options.fail && !options.success) {
        // 业务页用 fail 指定上级页。无参调用由 uni 同时注入 Promise 的 resolve 和 reject。
        const result = { errMsg: 'navigateBack:fail no previous page' }
        options.fail(result)
        options.complete?.(result)
      } else if (route === 'pages/auth/index') {
        uni.reLaunch({ ...options, url: '/pages/login/index' })
      } else {
        const url = route === 'pages/time/edit' ? '/pages/time/index'
          : route === 'pages/data-export/index' ? '/pages/profile/index' : '/pages/life/index'
        uni.switchTab({ ...options, url })
      }
      return false
    },
  })
}
