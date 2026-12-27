import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parse } from '@vue/compiler-dom'
import { transform } from 'esbuild'
import { installTimeWidget } from '../scripts/android-widget.mjs'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')

test('今日时迹默认占四列三行，桌面弹窗不提前显示窗口遮罩', async () => {
  const resources = new URL('../src/uni_modules/aio-desktop-widget/utssdk/app-android/res/', import.meta.url)
  const xml = async file => parse(await readFile(new URL(file, resources), 'utf8'), { parseMode: 'base' }).children[0]
  const provider = await xml('xml/aio_time_widget.xml')
  const attr = (node, name) => node.props.find(prop => prop.name === name)?.value.content
  assert.equal(attr(provider, 'android:targetCellWidth'), '4')
  assert.equal(attr(provider, 'android:targetCellHeight'), '3')
  assert.ok(attr(provider, 'android:resizeMode').split('|').includes('vertical'))

  const theme = (await xml('values/aio_time_dialog.xml')).children.find(node => attr(node, 'name') === 'AioTimeEntryTheme')
  const item = name => theme.children.find(node => attr(node, 'name') === 'android:' + name)?.children[0].content
  assert.equal(item('windowIsTranslucent'), 'true')
  assert.equal(item('windowBackground'), '@android:color/transparent')
  assert.equal(item('windowDisablePreview'), 'true')
  assert.equal(item('backgroundDimEnabled'), 'false')
  assert.equal(item('windowAnimationStyle'), '@null')
})

test('桌面卡片只保留弹窗新增，起止时间使用原生滚轮', async () => {
  const layout = new URL('../src/uni_modules/aio-desktop-widget/utssdk/app-android/res/layout/', import.meta.url)
  const widget = await readFile(new URL('aio_time_widget.xml', layout), 'utf8')
  assert.match(widget, /@\+id\/aio_time_add"/)
  assert.doesNotMatch(widget, /aio_time_quick|快记/)
  const picker = parse(await readFile(new URL('aio_time_picker.xml', layout), 'utf8')).children[0]
  assert.equal(picker.tag, 'TimePicker')
  assert.equal(picker.props.find(prop => prop.name === 'android:timePickerMode')?.value.content, 'spinner')
})

test('Android 宿主合入私有临时点击入口和独立进程的私有刷新接收器', async t => {
  const main = await mkdtemp(join(tmpdir(), 'aio-widget-host-'))
  t.after(() => rm(main, { recursive: true, force: true }))
  const manifest = join(main, 'AndroidManifest.xml')
  await copyFile('scripts/android/AndroidManifest.xml', manifest)
  installTimeWidget('src', main, 'scripts/android')
  const doc = parse((await readFile(manifest, 'utf8')).replace(/^<\?xml[^>]*>/, ''))
  const app = doc.children.find(node => node.tag === 'manifest').children.find(node => node.tag === 'application')
  function attrs(tag, name) {
    return app.children.filter(node => node.tag === tag)
      .map(node => Object.fromEntries(node.props.map(prop => [prop.name, prop.value.content])))
      .find(item => item['android:name'] === 'uts.sdk.modules.aioDesktopWidget.' + name)
  }
  const entry = attrs('activity', 'WidgetEntry')
  assert.equal(entry['android:exported'], 'false')
  assert.equal(entry['android:taskAffinity'], '')
  assert.equal(entry['android:excludeFromRecents'], 'true')
  for (const name of ['WidgetRefresh', 'EntryAction']) {
    const receiver = attrs('receiver', name)
    assert.equal(receiver['android:exported'], 'false')
    assert.equal(receiver['android:process'], ':widgetProvider')
  }
  const detail = attrs('activity', 'TimeEntryActivity')
  assert.equal(detail['android:theme'], '@style/AioTimeEntryTheme')
  assert.equal(detail['android:exported'], 'false')
  assert.equal(detail['android:process'], ':widgetProvider')
  assert.equal(detail['android:taskAffinity'], '')
  assert.equal(detail['android:excludeFromRecents'], 'true')
  assert.equal(attrs('service', 'EntryJob')['android:permission'], 'android.permission.BIND_JOB_SERVICE')
  assert.equal(attrs('service', 'TimeRows')['android:permission'], 'android.permission.BIND_REMOTEVIEWS')
})

test('首页预处理后Android 和 iOS 注册桌面点击分发，微信独立注册首屏测量', async () => {
  const home = (await readFile(new URL('../src/pages/home/HomeTab.uvue', import.meta.url), 'utf8')).split('</script>')[0]
  for (const [platform, target] of [['app', 'app-android'], ['app', 'app-ios'], ['mp-weixin'], ['h5']]) {
    const context = initScopedPreContext(platform, {}, target, true).preUVueContext
    const code = preprocess(home, context, { type: 'js' })
    assert.equal(code.includes('tab.onReady(desktopWidgetReady)'), platform === 'app', target || platform)
    assert.equal(code.includes("startup.mark('pageReady')"), platform === 'mp-weixin', target || platform)
  }
})

async function fixture(target = 'app-android') {
  const source = await readFile(new URL('../src/services/native-desktop-widget.ts', import.meta.url), 'utf8')
  const harness = `
    export const events = []
    export const session = { token: 'fixture' }
    export const mock = { action: '', status: 'enabled', pin: 'requested', brand: 'Xiaomi', page: {} }
    const onDesktopWidgetLink = cb => mock.link = cb
    const getCurrentPages = () => [mock.page]
    const setTimeout = cb => { mock.checkPin = cb }
    const ref = value => ({ value })
    const watch = (_, cb) => mock.sessionChanged = cb
    const onHomeDataChange = cb => mock.changed = cb
    const observeTodayRecords = cb => mock.rows = cb
    const invalidateTodayRead = () => events.push('invalidate')
    const invalidatePageAfterWrite = (...args) => events.push(['page', ...args])
    const invalidateHomeAfterWrite = (...args) => { events.push(['home', ...args]); mock.changed(['time']) }
    const apiUrl = () => 'https://example.invalid/api/'
    const pushPage = ({url}) => events.push(url)
    function desktopWidget(method, value) {
      if (method === 'consumeWrite') { const written = mock.written; mock.written = false; return written ? 'written' : '' }
      if (method === 'take') { const result = mock.action; mock.action = ''; return result }
      if (method === 'status') return mock.status
      if (method === 'pin') { events.push('pin'); return mock.pin }
      if (method === 'sync') events.push(JSON.parse(value))
      else if (method !== 'session') events.push(method)
      return mock.status
    }
    const uni = {
      switchTab({url,success,fail}) {
        events.push(url)
        mock.initialDay = widgetDayRequest.value
        if (mock.blocked) fail()
        else if (mock.defer) mock.resume = success
        else success()
      },
      getDeviceInfo() { return { deviceBrand: mock.brand } },
      showModal({success,content}) { mock.content = content; mock.confirm = () => success({confirm:true}) },
      showToast({title}) { events.push(title) },
    }
  `
  const { code } = await transform(harness + preprocess(source, initScopedPreContext('app', {}, target, true).preUVueContext, { type: 'js' }).replace(/^import .*$/gm, ''), { loader: 'ts', format: 'esm' })
  const m = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64') + '#' + Math.random())
  m.installDesktopWidget()
  return m
}

test('小米接受添加请求后按实际绑定反馈，权限被拒时不报成功也不重复添加', async () => {
  for (const status of ['absent', 'disabled']) {
    const m = await fixture()
    m.mock.status = 'absent'
    m.configureDesktopWidget()
    assert.match(m.mock.content, /桌面快捷方式/)
    m.mock.confirm()
    assert.deepEqual(m.events, ['pin'])
    m.mock.status = status
    m.mock.checkPin()
    assert.equal(m.events.length, 2)
    assert.match(m.events[1], status === 'absent' ? /检查.*权限/ : /已添加/)
  }
})

test('添加后切换账号或离开设置不再提示，不支持固定时给出手动入口', async () => {
  for (const change of [m => { m.session.token = 'next' }, m => { m.mock.page = {} }]) {
    const m = await fixture()
    m.mock.status = 'absent'
    m.configureDesktopWidget()
    m.mock.confirm()
    change(m)
    m.mock.checkPin()
    assert.deepEqual(m.events, ['pin'])
  }
  const m = await fixture()
  m.mock.status = 'absent'
  m.mock.pin = 'manual'
  m.configureDesktopWidget()
  m.mock.confirm()
  assert.match(m.mock.content, /全部应用.*安卓小部件/)
  assert.equal(m.mock.checkPin, undefined)
})

test('Android 桌面写入成功只失效一次 App 首页与页面，不回发重复刷新', async () => {
  const m = await fixture()
  m.mock.written = true
  m.showDesktopWidget()
  m.showDesktopWidget()
  assert.deepEqual(m.events, [['page', '/timeRecord', 'POST'], ['home', '/timeRecord', 'POST'], 'invalidate'])
  m.mock.changed(['time'])
  assert.deepEqual(m.events.slice(-2), ['invalidate', 'write'])
})

test('冷启动等首页就绪，新增由组件直接处理，App 只接收白名单动作并保留长 ID', async () => {
  const m = await fixture()
  m.mock.action = 'day'
  m.showDesktopWidget()
  assert.deepEqual(m.events, [])
  m.desktopWidgetReady()
  m.showDesktopWidget()
  assert.equal(m.mock.initialDay, 'opening')
  assert.equal(m.widgetDayRequest.value, 'ready')
  for (const action of ['create', 'edit:9223372036854775807', '/pages/admin/index', 'edit:']) {
    m.mock.action = action
    m.showDesktopWidget()
  }
  assert.deepEqual(m.events, ['/pages/time/index', '/pages/time/edit?id=9223372036854775807'])
})

test('菜单校验拒绝或切换账号后，时迹页不会消费之前的日视图请求', async () => {
  const m = await fixture()
  m.mock.action = 'day'
  m.mock.blocked = true
  m.desktopWidgetReady()
  assert.equal(m.widgetDayRequest.value, '')
  m.mock.blocked = false
  m.mock.action = 'day'
  m.mock.defer = true
  m.showDesktopWidget()
  assert.equal(m.widgetDayRequest.value, 'opening')
  m.session.token = 'another'
  m.mock.sessionChanged()
  m.mock.resume()
  assert.equal(m.widgetDayRequest.value, '')
})

test('切换账号后丢弃旧确认，退出不打开记录，菜单配置变更立即触发权限复核', async () => {
  const m = await fixture()
  m.mock.status = 'disabled'
  m.configureDesktopWidget()
  m.session.token = 'fixture-next'
  m.mock.sessionChanged()
  m.mock.confirm()
  m.mock.changed(['time'])
  m.mock.changed(['access', 'time'])
  m.session.token = ''
  m.mock.action = 'edit:1'
  m.desktopWidgetReady()
  assert.deepEqual(m.events, ['invalidate', 'clear', 'invalidate', 'write', 'invalidate', 'security'])
})

test('未同意展示不传数据，已开启只传必要时迹字段', async () => {
  const m = await fixture()
  const row = { id: '1', categoryId: '2', date: '2026-12-25', startMinute: 0, endMinute: 1, title: '示例' }
  m.mock.status = 'disabled'
  m.mock.rows([row])
  m.mock.status = 'enabled'
  m.mock.rows([{ ...row, description: '不展示', exercises: [{}], relateId: '3' }])
  assert.deepEqual(m.events, [[row]])
})

test('iOS 桌面新增与编辑支持冷启动和热返回，onShow 和原生回调只消费一次', async () => {
  const m = await fixture('app-ios')
  // 只有 Android 会从桌面进程接收写入，iOS 点击只负责跳转。
  m.mock.written = true
  m.mock.action = 'create:2026-12-25'
  m.mock.link()
  m.showDesktopWidget()
  assert.deepEqual(m.events, [])
  m.desktopWidgetReady()
  m.showDesktopWidget()
  m.mock.action = 'edit:9223372036854775807'
  m.mock.link()
  m.showDesktopWidget()
  for (const action of ['create', 'create:2026-12-25&admin=true', '/pages/admin/index']) {
    m.mock.action = action
    m.mock.link()
  }
  m.mock.action = 'day'
  m.mock.link()
  assert.equal(m.widgetDayRequest.value, 'ready')
  assert.deepEqual(m.events, ['/pages/time/edit?date=2026-12-25', '/pages/time/edit?id=9223372036854775807', '/pages/time/index'])
  m.mock.action = 'create:2026-12-26'
  m.mock.link()
  m.showDesktopWidget()
  assert.equal(m.events.length, 4)
  assert.equal(m.events[3], '/pages/time/edit?date=2026-12-26')
})

test('iOS 只在用户确认后授权，切换账号作废旧确认，设置中不调用小米添加接口', async () => {
  const m = await fixture('app-ios')
  m.mock.status = 'disabled'
  m.configureDesktopWidget()
  assert.match(m.mock.content, /主屏幕/)
  assert.match(m.mock.content, /在 App 内打开录入弹窗/)
  assert.deepEqual(m.events, [])
  m.session.token = 'changed'
  m.mock.sessionChanged()
  m.mock.confirm()
  m.configureDesktopWidget()
  m.mock.status = 'enabled'
  m.mock.confirm()
  m.configureDesktopWidget()
  m.mock.status = 'disabled'
  m.mock.confirm()
  assert.deepEqual(m.events, ['invalidate', 'disable', 'enable', 'disable'])
})

test('iOS 原生层只接收汇总字段，不传标题、描述、附件或关联明细', async () => {
  const m = await fixture('app-ios')
  const row = { id: '22', categoryId: '34', date: '2026-12-25', startMinute: 0, endMinute: 1 }
  m.mock.rows([{ ...row, title: '示例', description: '不展示', exercises: [{}], relateId: '3' }])
  assert.deepEqual(m.events, [[row]])
})

test('iOS 全部记录直接打开今天的卡片列表，普通日视图仍单独分发', async () => {
  const m = await fixture('app-ios')
  m.mock.action = 'list'
  m.desktopWidgetReady()
  assert.equal(m.mock.initialDay, 'openingList')
  assert.equal(m.widgetDayRequest.value, 'readyList')
  m.mock.action = 'day'
  m.mock.link()
  assert.equal(m.mock.initialDay, 'opening')
  assert.equal(m.widgetDayRequest.value, 'ready')
  m.mock.blocked = true
  m.mock.action = 'list'
  m.mock.link()
  assert.equal(m.widgetDayRequest.value, '')
  assert.deepEqual(m.events, Array(3).fill('/pages/time/index'))
})
