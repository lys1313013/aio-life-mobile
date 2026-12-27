// #ifdef APP-ANDROID || APP-IOS
import { watch, ref } from 'vue'
import { desktopWidget } from '../uni_modules/aio-desktop-widget'
// #ifdef APP-IOS
import { onDesktopWidgetLink } from '../uni_modules/aio-desktop-widget'
// #endif
import { apiUrl } from './api.ts'
import { session } from './session.ts'
import { invalidateHomeAfterWrite, onHomeDataChange } from './home-refresh.ts'
import { invalidatePageAfterWrite } from './page-refresh-state.ts'
import { observeTodayRecords, invalidateTodayRead } from './dashboard.ts'
import { pushPage } from './page-push.ts'

export const widgetDayRequest = ref<'opening' | 'ready' | 'openingList' | 'readyList' | ''>('')
let ready = false
let receivingWrite = false

function call(method: string, value = '') {
  try { return desktopWidget(method, value, apiUrl('/').slice(0, -1)) }
  catch { return 'error' }
}

export function installDesktopWidget() {
  // #ifdef APP-IOS
  // iOS 的 URL 回调可能晚于 onShow。冷启动和热返回都只消费一次。
  onDesktopWidgetLink(() => { if (ready) dispatch() })
  // #endif
  watch(() => session.token, () => {
    widgetDayRequest.value = ''
    invalidateTodayRead()
    // #ifdef APP-ANDROID
    call('clear')
    // #endif
    // #ifdef APP-IOS
    call(session.token ? 'disable' : 'clear')
    // #endif
  }, { flush: 'sync' })
  onHomeDataChange(keys => {
    if (!session.token) return
    if (keys.includes('access') || keys.includes('time')) invalidateTodayRead()
    if (keys.includes('access')) call('security')
    else if (keys.includes('time') && !receivingWrite) call('write')
  })
  observeTodayRecords(rows => {
    if (!session.token || !Array.isArray(rows) || rows.some(row => !row) || call('status') !== 'enabled') return
    // 只传日汇总所需字段，避免正文、附件及关联数据进入桌面进程。
    const compact = rows.map(row => ({
      id: row.id, categoryId: row.categoryId, date: row.date,
      startMinute: row.startMinute, endMinute: row.endMinute,
      // #ifdef APP-ANDROID
      title: row.title,
      // #endif
    }))
    const json = JSON.stringify(compact)
    call('sync', json.length <= 180000 ? json : '')
  })
}

function feedback(title: string) { uni.showToast({ title, icon: 'none' }) }

// #ifdef APP-ANDROID
function requestWidgetPin(owner: string, xiaomi: boolean) {
  if (call('pin') !== 'requested') {
    uni.showModal({
      title: '手动添加', showCancel: false,
      content: xiaomi ? '长按桌面空白处，依次选择「小部件」「全部应用」「安卓小部件」，找到「今日时迹」。'
        : '长按桌面空白处，从安卓小部件中添加「今日时迹」。',
    })
    return
  }
  // 小米桌面拒绝快捷方式权限时也会接受请求。只检查一次实际绑定，不自动重发。
  if (!xiaomi) return
  const page = getCurrentPages().slice(-1)[0]
  setTimeout(() => {
    if (session.token !== owner || getCurrentPages().slice(-1)[0] !== page) return
    const status = call('status')
    if (status === 'absent') feedback('未看到卡片？请检查「桌面快捷方式」权限')
    else if (status === 'disabled') feedback('已添加，请点击桌面卡片开启展示')
  }, 1200)
}

// #endif

export function configureDesktopWidget() {
  const owner = session.token
  if (!owner) return
  const status = call('status')
  if (status === 'error') return feedback('无法读取桌面设置，请重试')
  const enabled = status === 'enabled'
  // #ifdef APP-IOS
  if (status === 'unavailable') return feedback('请解锁设备并检查桌面组件的共享权限')
  const locked = status === 'locked' ? '时迹或关联菜单已加锁，请先解除菜单锁。' : ''
  uni.showModal({
    title: '今日时迹桌面组件',
    content: enabled ? '关闭后，所有时迹组件都会清除本地快照并停止更新。'
      : locked + '允许在桌面展示当前账号的时长、分类和最近记录，并在后台更新。点「＋」在 App 内打开录入弹窗。长按主屏幕添加「今日时迹」。',
    confirmText: enabled ? '关闭展示' : '允许展示',
    success(result) {
      if (!result.confirm || session.token !== owner) return
      const next = enabled ? call('disable') : call('enable', owner)
      if (next !== (enabled ? 'disabled' : 'enabled')) feedback('设置失败，请检查共享权限和 HTTPS 配置后重试')
    },
  })
  // #endif
  // #ifdef APP-ANDROID
  const absent = status === 'absent'
  const xiaomi = absent && /^(xiaomi|redmi|poco)$/i.test(uni.getDeviceInfo().deviceBrand || '')
  uni.showModal({
    title: '今日时迹桌面组件',
    content: absent ? '添加后，点击桌面卡片确认展示当前账号的时迹。' +
      (xiaomi ? '若未添加，请在系统应用权限的「其他权限」中允许「桌面快捷方式」后重试。' : '')
      : enabled ? '关闭后，所有桌面时迹卡片都会隐藏记录并清除本地快照。'
        : '允许所有桌面时迹卡片展示当前账号的时长、最近记录标题和分类，并在后台更新。点「保存」会直接新增时迹。菜单加锁后会隐藏内容。',
    confirmText: absent ? '添加' : enabled ? '关闭展示' : '允许展示',
    success(result) {
      if (!result.confirm || session.token !== owner) return
      if (absent) return requestWidgetPin(owner, xiaomi)
      const resultState = enabled ? call('disable') : call('enable', owner)
      if (resultState !== (enabled ? 'disabled' : 'enabled')) feedback('桌面设置失败，请检查 HTTPS 配置后重试')
    },
  })
  // #endif
}

export function showDesktopWidget() {
  const state = call('session', session.token)
  // #ifdef APP-ANDROID
  if (session.token && state === 'enabled' && call('consumeWrite') === 'written') {
    // 桌面进程已刷新自身。仅使主应用的页面和首页卡片失效，避免再次回发。
    receivingWrite = true
    try {
      invalidatePageAfterWrite('/timeRecord', 'POST')
      invalidateHomeAfterWrite('/timeRecord', 'POST')
    } finally { receivingWrite = false }
  }
  // #endif
  if (ready) dispatch()
}

export function desktopWidgetReady() {
  ready = true
  dispatch()
}

function dispatch() {
  const action = call('take')
  if (!session.token || !action) return
  if (action === 'setup') return configureDesktopWidget()
  // #ifdef APP-IOS
  if (/^create:\d{4}-\d{2}-\d{2}$/.test(action)) {
    pushPage({ url: '/pages/time/edit?date=' + action.slice(7) })
    return
  }
  // #endif
  const list = action === 'list'
  if (action === 'day' || list) {
    // Vapor 首次创建页面时已绘制顶部周期选择器，首帧就要用日视图。
    const owner = session.token
    widgetDayRequest.value = list ? 'openingList' : 'opening'
    uni.switchTab({
      url: '/pages/time/index',
      success: () => { if (session.token === owner) widgetDayRequest.value = list ? 'readyList' : 'ready' },
      fail: () => { if (session.token === owner) widgetDayRequest.value = '' },
    })
  } else if (action.startsWith('edit:') && action.length > 5) {
    pushPage({ url: '/pages/time/edit?id=' + encodeURIComponent(action.slice(5)) })
  }
}
// #endif
