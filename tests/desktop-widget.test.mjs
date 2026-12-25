import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transform } from 'esbuild'

async function fixture() {
  const source = await readFile(new URL('../src/services/native-desktop-widget.ts', import.meta.url), 'utf8')
  const harness = `
    export const events = []
    export const session = { token: 'fixture' }
    export const mock = { action: '', status: 'enabled' }
    const ref = value => ({ value })
    const watch = (_, cb) => mock.sessionChanged = cb
    const onHomeDataChange = cb => mock.changed = cb
    const observeTodayRecords = cb => mock.rows = cb
    const invalidateTodayRead = () => events.push('invalidate')
    const todayDate = () => '2026-12-26'
    const apiUrl = () => 'https://example.invalid/api/'
    const pushPage = ({url}) => events.push(url)
    function desktopWidget(method, value) {
      if (method === 'take') { const result = mock.action; mock.action = ''; return result }
      if (method === 'status') return mock.status
      if (method === 'sync') events.push(JSON.parse(value))
      else if (method !== 'session') events.push(method)
      return mock.status
    }
    const uni = {
      switchTab({url,success}) { events.push(url); success() },
      showModal({success}) { mock.confirm = () => success({confirm:true}) },
      showToast({title}) { events.push(title) },
    }
  `
  const { code } = await transform(harness + source.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'esm' })
  const m = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64') + '#' + Math.random())
  m.installDesktopWidget()
  return m
}

test('冷启动等首页就绪，只消费一次。热启动按白名单分发，跨日新增取点击日，保留长 ID', async () => {
  const m = await fixture()
  m.mock.action = 'day'
  m.showDesktopWidget()
  assert.deepEqual(m.events, [])
  m.desktopWidgetReady()
  m.showDesktopWidget()
  assert.equal(m.widgetDayRequest.value, 1)
  for (const action of ['create', 'edit:9223372036854775807', '/pages/admin/index', 'edit:']) {
    m.mock.action = action
    m.showDesktopWidget()
  }
  assert.deepEqual(m.events, ['/pages/time/index', '/pages/time/edit?date=2026-12-26', '/pages/time/edit?id=9223372036854775807'])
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
