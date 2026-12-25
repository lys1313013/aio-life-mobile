// #ifdef APP-ANDROID
import { watch, ref } from 'vue'
import { desktopWidget } from '../uni_modules/aio-desktop-widget'
import { apiUrl } from './api.ts'
import { session } from './session.ts'
import { onHomeDataChange } from './home-refresh.ts'
import { todayDate, observeTodayRecords, invalidateTodayRead } from './dashboard.ts'
import { pushPage } from './page-push.ts'

export const widgetDayRequest = ref(0)
let ready = false

function call(method: string, value = '') {
  try { return desktopWidget(method, value, apiUrl('/').slice(0, -1)) }
  catch { return 'error' }
}

export function installDesktopWidget() {
  watch(() => session.token, () => {
    widgetDayRequest.value = 0
    invalidateTodayRead()
    call('clear')
  }, { flush: 'sync' })
  onHomeDataChange(keys => {
    if (!session.token) return
    if (keys.includes('access') || keys.includes('time')) invalidateTodayRead()
    if (keys.includes('access')) call('security')
    else if (keys.includes('time')) call('write')
  })
  observeTodayRecords(rows => {
    if (!session.token || !Array.isArray(rows) || rows.some(row => !row) || call('status') !== 'enabled') return
    // 只传日汇总所需字段，避免正文、附件及关联数据进入桌面进程。
    const compact = rows.map(({ id, categoryId, date, startMinute, endMinute, title }) =>
      ({ id, categoryId, date, startMinute, endMinute, title }))
    const json = JSON.stringify(compact)
    call('sync', json.length <= 180000 ? json : '')
  })
}

function feedback(title: string) { uni.showToast({ title, icon: 'none' }) }

export function configureDesktopWidget() {
  const owner = session.token
  if (!owner) return
  const status = call('status')
  if (status === 'error') return feedback('无法读取桌面设置，请重试')
  const enabled = status === 'enabled'
  const absent = status === 'absent'
  uni.showModal({
    title: '今日时迹桌面组件',
    content: absent ? '添加后，点击桌面卡片确认展示当前账号的时迹。'
      : enabled ? '关闭后，所有桌面时迹卡片都会隐藏记录并清除本地快照。'
        : '允许所有桌面时迹卡片展示当前账号的时长、最近记录标题和分类，并在后台更新。菜单加锁后会隐藏内容。',
    confirmText: absent ? '添加' : enabled ? '关闭展示' : '允许展示',
    success(result) {
      if (!result.confirm || session.token !== owner) return
      if (absent) {
        if (call('pin') !== 'requested') uni.showModal({
          title: '手动添加', content: '长按桌面空白处，从安卓小部件中添加「今日时迹」。', showCancel: false,
        })
        return
      }
      const resultState = enabled ? call('disable') : call('enable', owner)
      if (resultState !== (enabled ? 'disabled' : 'enabled')) feedback('桌面设置失败，请检查 HTTPS 配置后重试')
    },
  })
}

export function showDesktopWidget() {
  call('session', session.token)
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
  if (action === 'retry') {
    if (call('retry') === 'error') feedback('刷新失败，请重试')
    return
  }
  if (action === 'day') {
    uni.switchTab({ url: '/pages/time/index', success: () => { widgetDayRequest.value++ } })
  } else if (action === 'create' || action.startsWith('edit:') && action.length > 5) {
    const query = action === 'create' ? 'date=' + todayDate() : 'id=' + encodeURIComponent(action.slice(5))
    pushPage({ url: '/pages/time/edit?' + query })
  }
}
// #endif
