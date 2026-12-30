import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { ref } from 'vue'
import { setup } from './support/uvue-setup.mjs'

const read = file => readFileSync('src/' + file, 'utf8')
const spacing = JSON.parse(read('styles/spacing.json'))
function compile(source, deps, names) {
  const { code } = transformSync(source.replace(/^import .*$/gm, '').replace(/^export /gm, ''), { loader: 'ts' })
  return new Function(...Object.keys(deps), code + '\nreturn { ' + names + ' }')(...Object.values(deps))
}

function button(name, props, click) {
  let now = 10, leaving = false, dispose = () => {}
  const guard = compile(read('services/action-tap.ts'), {
    Date: { now: () => now }, isPageReturning: () => leaving, onBeforeUnmount: fn => { dispose = fn },
  }, 'useActionTap')
  const activate = setup('components/' + name, {
    ...guard, defineProps: () => props, withDefaults: value => value, defineEmits: () => click,
    inject: () => false, isWeixinTabPage: () => false, useWindowResize() {}, spacing,
    uni: { getWindowInfo: () => ({ windowWidth: 390 }) },
  }, 'activate')
  return { activate, advance(ms) { now += ms }, leave() { leaving = true }, dispose }
}

for (const name of ['MobileButton', 'FloatingActionButton', 'DashboardAction']) {
  test(name + ' 防止首次渲染回写前连点，按钮相互独立，离页和卸载后忽略事件', () => {
    const calls = []
    const first = button(name, { preventRepeat: true }, () => calls.push(1))
    const second = button(name, { preventRepeat: true }, () => calls.push(2))
    first.activate()
    first.advance(180)
    first.activate()
    second.activate()
    first.advance(300)
    first.activate()
    first.advance(1000)
    first.leave()
    first.activate()
    second.advance(1000)
    second.dispose()
    second.activate()
    assert.deepEqual(calls, [1, 2, 1])
  })
}

test('防连点期间同步禁用状态，到期允许重试，卸载取消计时', () => {
  let now = 0, dispose, release
  const blocked = ref(false)
  const { useActionTap } = compile(read('services/action-tap.ts'), {
    Date: { now: () => now }, isPageReturning: () => false, onBeforeUnmount: fn => { dispose = fn },
    setTimeout(fn, ms) { assert.equal(ms, 400); release = fn; return 1 },
    clearTimeout() { release = undefined },
  }, 'useActionTap')
  const tap = useActionTap(blocked)
  assert.equal(tap(), true)
  assert.equal(blocked.value, true)
  now = 399
  assert.equal(tap(), false)
  now = 400
  release()
  assert.equal(blocked.value, false)
  assert.equal(tap(), true)
  dispose()
  assert.equal(release, undefined)
})

test('普通按钮保留连续操作，禁用及等待中的操作不触发', () => {
  let calls = 0
  const normal = button('MobileButton', {}, () => calls++)
  normal.activate()
  normal.activate()
  for (const key of ['disabled', 'loading', 'interactionLocked']) {
    button('MobileButton', { preventRepeat: true, [key]: true }, () => calls++).activate()
  }
  assert.equal(calls, 2)
})

const { isPhoneLayout, modalHorizontalBounds } = compile(read('services/mobile-ui.ts'), { spacing }, 'isPhoneLayout, modalHorizontalBounds')
function confirmation(action, width = 768) {
  const events = [], anchors = []
  let dispose
  const props = { action }
  const instance = setup('components/ConfirmAction', {
    defineProps: () => props, withDefaults: value => value,
    defineEmits: () => name => events.push(name), onUnmounted: fn => { dispose = fn },
    getCurrentInstance: () => null, spacing, isPhoneLayout, modalHorizontalBounds,
    uni: {
      getWindowInfo: () => ({ windowWidth: width, windowHeight: 800 }),
      createSelectorQuery() {
        return {
          in() { return this }, select() { return this },
          boundingClientRect(fn) { if (fn) anchors.push(fn); return this }, exec() {},
        }
      },
    },
  }, '{ open, close, confirm, opened, centered, busy, error }')
  return { ...instance, props, dispose, events, anchors, measure() { anchors.shift()({ left: 200, top: 200, width: 44, height: 44 }) } }
}

test('手机普通确认直接居中，无须测量触发按钮，取消不提交', async () => {
  const c = confirmation(() => assert.fail('取消后不应写入'), 390)
  c.props.icon = 'ant-design:undo-outlined'
  c.open()
  assert.equal(c.centered.value, true)
  assert.equal(c.opened.value, true)
  assert.equal(c.anchors.length, 0)
  c.close()
  await c.confirm()
  assert.deepEqual(c.events, ['close'])
})

test('复制网页链接只在确认后执行一次，失败可重试，成功关闭', () => {
  const writes = [], events = []
  const props = { url: 'https://example.com/test' }
  const c = setup('components/BusinessLinkConfirmation', {
    defineProps: () => props, defineEmits: () => name => events.push(name),
    uni: { setClipboardData: options => writes.push(options) },
  }, '{ copy, busy, error }')
  assert.equal(writes.length, 0)
  c.copy()
  c.copy()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].data, props.url)
  writes[0].fail({ errMsg: '模拟复制失败' })
  writes[0].complete()
  assert.equal(c.error.value, '模拟复制失败')
  assert.deepEqual(events, [])
  c.copy()
  writes[1].success()
  writes[1].complete()
  assert.equal(c.busy.value, false)
  assert.deepEqual(events, ['close'])
})

test('删除只认可当前确认框，测量、请求、关闭后迟到的双击都只删除一次', async () => {
  const pending = Promise.withResolvers()
  let writes = 0
  const c = confirmation(() => { writes++; return pending.promise })
  await c.confirm()
  c.open()
  c.open()
  assert.equal(c.anchors.length, 1)
  c.measure()
  const saving = c.confirm()
  c.close()
  await c.confirm()
  assert.equal(c.opened.value, true)
  assert.equal(c.busy.value, true)
  pending.resolve(true)
  await saving
  await c.confirm()
  assert.equal(writes, 1)
  assert.deepEqual(c.events, ['close', 'success'])
})

test('删除取消、禁用和卸载时不执行，失败保留确认框并可重试', async () => {
  let writes = 0
  const c = confirmation(async () => { if (++writes === 1) throw Error('模拟删除失败') })
  c.open(); c.measure(); c.close()
  await c.confirm()
  c.open(); c.measure()
  c.props.triggerDisabled = true
  await c.confirm()
  assert.equal(writes, 0)
  c.props.triggerDisabled = false
  await c.confirm()
  assert.equal(c.error.value, '模拟删除失败')
  assert.equal(c.opened.value, true)
  await c.confirm()
  assert.equal(c.opened.value, false)
  c.open(); c.measure(); c.dispose()
  await c.confirm()
  assert.equal(writes, 2)
})

test('首页新增闪念失败可重试，提交中和成功关闭时均不重复写入', async () => {
  const requests = [], events = []
  const editor = setup('pages/home/RecordCreateModal', {
    defineProps: () => ({ kind: 'think' }), defineEmits: () => event => events.push(event),
    todayDate: () => '2026-12-23', session: { token: 'fixture' }, missingRequired: () => false,
    request(path, method) {
      assert.equal(path, '/thought')
      assert.equal(method, 'POST')
      const job = Promise.withResolvers()
      requests.push(job)
      return job.promise
    },
  }, '{ thought, save, error }')
  editor.thought.value.content = '模拟闪念'
  const writing = editor.save()
  await editor.save()
  assert.equal(requests.length, 1)
  requests[0].reject(Error('模拟保存失败'))
  await writing
  assert.equal(editor.error.value, '模拟保存失败')
  const retry = editor.save()
  requests[1].resolve(true)
  await retry
  await editor.save()
  assert.equal(requests.length, 2)
  assert.deepEqual(events, ['saved'])
})

test('运动批量和单行删除按 ID 互斥，其他行可并行，失败仅释放对应记录', async () => {
  const source = read('pages/records/exercise.uvue')
  const requests = [], selected = ref(['1', '2', '3'])
  const { remove } = compile(source.slice(source.indexOf('const deletingIds ='), source.indexOf('function toggle(id)')), {
    scope: { wait: task => task }, selected, recordRows: ref([]), hasMoreRows: ref(false),
    saving: ref(false), loadStatistics: async () => {},
    deleteExercises(ids) { const job = Promise.withResolvers(); requests.push({ ...job, ids }); return job.promise },
  }, 'remove')
  const first = remove(['1', '2'])
  await assert.rejects(remove(['2']), /正在更新/)
  const other = remove(['3'])
  requests[0].reject(Error('模拟失败'))
  await assert.rejects(first, /模拟失败/)
  await assert.rejects(remove(['3']), /正在更新/)
  const retry = remove(['2'])
  requests[1].resolve(true)
  requests[2].resolve(true)
  await Promise.all([retry, other])
  assert.deepEqual(requests.map(r => r.ids), [['1', '2'], ['3'], ['2']])
  assert.deepEqual(selected.value, ['1'])
})

test('任务步骤与公司经历按原始条目移除，迟到的第二次操作不影响下一项', () => {
  const draft = { steps: [{ id: '1' }, { id: '2' }] }
  const tasks = setup('pages/tasks/components/TaskEditor', {
    defineProps: () => ({ draft, projects: [], busy: false }),
  }, '{ removeStep, addStep }')
  const first = draft.steps[0]
  tasks.removeStep(first)
  tasks.removeStep(first)
  assert.deepEqual(draft.steps, [{ id: '2' }])
  const add = button('MobileButton', { preventRepeat: true }, tasks.addStep)
  add.activate()
  add.activate()
  assert.equal(draft.steps.length, 2)

  const source = read('pages/relationship/person-edit.uvue')
  const companyRows = ref([{ key: 1 }, { key: 2 }])
  const { removeCompany } = compile(source.slice(source.indexOf('function removeCompany('), source.indexOf('function setCompanyEndDate(')),
    { busy: ref(false), companyRows }, 'removeCompany')
  removeCompany(1)
  removeCompany(1)
  assert.deepEqual(companyRows.value, [{ key: 2 }])
})

test('批量改标签成功后关闭仅提交一次，失败仍能使用原选择重试', async () => {
  const writes = [], events = []
  const panel = setup('pages/finance/components/ExpenseTagPanel', {
    defineProps: () => ({ mode: 'batch', expenseIds: ['1', '2'] }),
    defineEmits: () => name => events.push(name), listTags: async () => [],
    changeTags(...args) { const job = Promise.withResolvers(); writes.push({ ...job, args }); return job.promise },
  }, '{ load, selected, confirm, error }')
  await panel.load()
  panel.selected.value = ['7']
  const first = panel.confirm()
  await panel.confirm()
  assert.equal(writes.length, 1)
  writes[0].reject(Error('模拟写入失败'))
  await first
  assert.equal(panel.error.value, '模拟写入失败')
  const retry = panel.confirm()
  assert.deepEqual(writes[1].args, [['1', '2'], ['7'], 'ADD'])
  writes[1].resolve([])
  await retry
  await panel.confirm()
  assert.equal(writes.length, 2)
  assert.deepEqual(events, ['changed', 'close'])
})

test('移动端表单的保存和提交按钮显式启用防连点', () => {
  const missed = []
  for (const file of readdirSync('src', { recursive: true })) {
    if (!file.endsWith('.uvue') || file === 'components/PageSearch.uvue') continue
    const tags = read(file).match(/<MobileButton\b(?:[^">]|"[^"]*")*>/g) ?? []
    for (const tag of tags) {
      if (/@click="(?:save|submit|sendChat|addComment|emit\('save'\))/.test(tag) && !tag.includes('prevent-repeat')) missed.push(file)
    }
  }
  assert.deepEqual(missed, [])
})

test('发送消息等待回执及退出弹窗期间只写一次，失败可以重试', async () => {
  const requests = [], events = []
  const view = setup('pages/messages/MessageComposer', {
    defineProps: () => ({ notice: false, sendingPeers: new Set() }),
    defineEmits: () => name => events.push(name), missingRequired: () => false,
    CHAT_TITLE: '模拟消息', setTimeout: () => 1, clearTimeout() {},
    sendMessage(payload) {
      const task = Promise.withResolvers()
      requests.push({ ...task, payload })
      return task.promise
    },
  }, '{ receiver, recipient, content, submit, error }', 'h5')
  view.receiver.value = '123'
  view.recipient.value = { id: '123' }
  view.content.value = '模拟消息正文'
  const first = view.submit()
  await view.submit()
  assert.equal(requests.length, 1)
  requests[0].reject(Error('模拟发送失败'))
  await first
  assert.equal(view.error.value, '模拟发送失败')
  const retry = view.submit()
  assert.deepEqual(requests[1].payload, requests[0].payload)
  requests[1].resolve({ id: '456' })
  await retry
  await view.submit()
  assert.equal(requests.length, 2)
  assert.deepEqual(events, ['sent'])
})
