import assert from 'node:assert/strict'
import test from 'node:test'
import { keyboardRuntime, modalHarness, setupModalComponent } from './support/modal.mjs'

const day = '2026-10-26'
const detail = { id: '9223372036854775807', date: day, categoryId: '1', startMinute: 60, endMinute: 119,
  relateId: '9223372036854775806', relateType: 1,
  exercises: [{ id: '9223372036854775805', exerciseTypeId: '2', exerciseCount: 12, description: '模拟运动' }] }
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function harness(props = { recordId: detail.id, initialDate: day }, platform = 'mp-weixin', runtime) {
  const invalidations = []
  const calls = [], pending = [], cleanups = [], events = [], toasts = []
  const request = (name, value) => {
    calls.push([name, value])
    const task = deferred()
    pending.push(task)
    return task.promise
  }
  const session = { token: 'mock-session' }
  const fixture = {
    session,
    defineProps: () => props, withDefaults: value => value, defineEmits: () => event => events.push(event),
    uni: { showToast: options => toasts.push(options) },
    getCurrentInstance: () => null, onMounted: () => {}, onUnmounted: fn => cleanups.push(fn),
    useWindowResize: () => {}, todayDate: () => day, categoryPath: () => '模拟分类',
    getCategories: () => request('categories'), getRecord: id => request('detail', id),
    getDateRecords: date => request('day', date), recommendNext: date => request('recommend', date),
    getRelateTypes: async () => [],
    validateRecord: () => '', freeTimeRanges: () => [], endBounds: () => ({ max: 1439 }),
    createRecord: body => request('create', body), deleteRecord: id => request('delete', id),
    invalidateHomeMediaOrder: (...types) => invalidations.push(types),
    updateRecord: body => request('update', body), recordChanged() {},
  }
  const component = setupModalComponent('TimeRecordEditor', platform, fixture,
    'submit, remove, initialize, id, date, ready, loading, saving, deleting, errorText, form, existing, layoutKey, autoGrowNotes, exerciseCountInput, hoursInput, minutesInput, focusTarget, exerciseFocusTarget, closeExerciseEditor, ' +
    'compactTitleInput, compactDescriptionInput', runtime)
  component.id.value = props.recordId || ''
  component.date.value = props.initialDate || day
  return { ...component, invalidations, calls, pending, session, events, toasts, close: () => cleanups.forEach(fn => fn()) }
}

test('已知日期的编辑立即并发三请求，等待完整数据并保留关联与运动字段', async () => {
  const h = harness()
  const loading = h.initialize()
  assert.deepEqual(h.calls, [['categories', undefined], ['detail', detail.id], ['day', day]])
  h.pending[1].resolve(detail)
  h.pending[2].resolve([detail])
  await new Promise(setImmediate)
  assert.equal(h.ready.value, false)
  h.pending[0].resolve([{ id: '1', name: '模拟分类' }])
  await loading
  assert.equal(h.ready.value, true)
  assert.deepEqual(h.form.value, detail)
  assert.deepEqual(h.existing.value, [detail])
  assert.notEqual(h.form.value.exercises[0], detail.exercises[0])
})

test('仅有 ID 的入口不猜日期，先与分类并发取详情，再查询详情日期', async () => {
  const h = harness({ recordId: detail.id })
  const loading = h.initialize()
  assert.deepEqual(h.calls, [['categories', undefined], ['detail', detail.id]])
  h.pending[0].resolve([])
  h.pending[1].resolve({ ...detail, date: '2026-09-30' })
  await new Promise(setImmediate)
  assert.deepEqual(h.calls.at(-1), ['day', '2026-09-30'])
  h.pending[2].resolve([])
  await loading
  assert.equal(h.date.value, '2026-09-30')
  assert.equal(h.ready.value, true)
})

test('编辑运动只提交打开时的版本，冲突保留数量草稿，撤回运动改动后仅提交标题', async () => {
  const h = harness()
  const initial = h.initialize()
  h.pending[0].resolve([])
  h.pending[1].resolve({ ...detail, exerciseVersion: 'opened' })
  h.pending[2].resolve([detail])
  await initial
  h.form.value.exercises[0].exerciseCount = 23
  const saving = h.submit()
  h.pending[3].resolve([{ ...detail, exerciseVersion: 'newer' }])
  await new Promise(setImmediate)
  assert.deepEqual(h.calls.at(-1), ['update', {
    id: detail.id, exerciseVersion: 'opened', exercises: [{ ...detail.exercises[0], exerciseCount: 23 }],
  }])
  h.pending[4].reject(new Error('运动明细已变更'))
  await saving
  assert.equal(h.errorText.value, '运动明细已变更')
  assert.equal(h.form.value.exercises[0].exerciseCount, 23)
  assert.deepEqual(h.events, [])
  h.form.value.exercises[0].exerciseCount = 12
  h.form.value.title = '仅改标题'
  const retry = h.submit()
  h.pending[5].resolve([detail])
  await new Promise(setImmediate)
  assert.deepEqual(h.calls.at(-1), ['update', { id: detail.id, title: '仅改标题' }])
  h.pending[6].resolve(null)
  await retry
  assert.deepEqual(h.events, ['close'])
})

test('列表日期过期时补查详情日期，补查完成前不允许编辑提交', async () => {
  const h = harness()
  const loading = h.initialize()
  h.pending[0].resolve([])
  h.pending[1].resolve({ ...detail, date: '2026-09-30' })
  h.pending[2].resolve([detail])
  await new Promise(setImmediate)
  assert.deepEqual(h.calls.at(-1), ['day', '2026-09-30'])
  assert.equal(h.ready.value, false)
  const corrected = [{ ...detail, date: '2026-09-30' }]
  h.pending[3].resolve(corrected)
  await loading
  assert.deepEqual(h.existing.value, corrected)
})

for (const failed of [0, 1, 2]) test(`并发请求 ${failed} 失败保留不可提交状态，重试恢复`, async () => {
  const h = harness()
  const loading = h.initialize()
  const values = [[], detail, [detail]]
  h.pending.forEach((task, index) => index === failed ? task.reject(new Error('模拟加载失败')) : task.resolve(values[index]))
  await loading
  assert.equal(h.ready.value, false)
  assert.equal(h.loading.value, false)
  assert.equal(h.errorText.value, '模拟加载失败')
  const retry = h.initialize()
  h.pending.slice(3).forEach((task, index) => task.resolve(values[index]))
  await retry
  assert.equal(h.ready.value, true)
  assert.equal(h.errorText.value, '')
})

for (const invalidate of ['close', 'session', 'generation']) test(`请求中 ${invalidate} 变化后，旧响应不写入表单或继续补查`, async () => {
  const h = harness()
  const loading = h.initialize()
  if (invalidate === 'close') h.close()
  if (invalidate === 'session') h.session.token = 'another-mock-session'
  let latest
  if (invalidate === 'generation') latest = h.initialize()
  h.pending[0].resolve([])
  h.pending[1].resolve({ ...detail, date: '2026-09-30' })
  h.pending[2].resolve([])
  await loading
  assert.equal(h.ready.value, false)
  assert.equal(h.form.value.id, '')
  assert.equal(h.calls.length, invalidate === 'generation' ? 6 : 3)
  if (latest) {
    h.pending[3].resolve([])
    h.pending[4].resolve(detail)
    h.pending[5].resolve([detail])
    await latest
    assert.equal(h.ready.value, true)
  }
})

test('新增分类与推荐并发，全天已满仍禁止提交', async () => {
  const h = harness({ initialDate: '2026-09-30' })
  const loading = h.initialize()
  assert.deepEqual(h.calls, [['categories', undefined], ['recommend', '2026-09-30']])
  h.pending[0].resolve([])
  h.pending[1].resolve({ recommend: null, records: [] })
  await loading
  assert.equal(h.ready.value, false)
  assert.deepEqual(h.events, ['close'])
  assert.equal(h.toasts[0].title, '该天已录入完毕')
  assert.equal(h.loading.value, false)
})

for (const outcome of ['full', 'error', 'available']) test(`切换日期 ${outcome} 保留草稿，仅成功时切换日期与记录`, async () => {
  const h = harness({ initialDate: day })
  h.ready.value = true
  h.form.value = { ...detail, id: '', title: '未保存草稿' }
  h.existing.value = [detail]
  const draft = structuredClone({ ...h.form.value, exercises: [] })
  const loading = h.initialize('2026-10-27')
  h.pending[0].resolve([])
  if (outcome === 'error') h.pending[1].reject(new Error('模拟请求失败'))
  else h.pending[1].resolve({ records: [], recommend: outcome === 'full' ? null : { startMinute: 120, endMinute: 179 } })
  await loading
  assert.equal(h.ready.value, true)
  assert.equal(h.loading.value, false)
  assert.equal(h.form.value.title, draft.title)
  assert.deepEqual(h.form.value.exercises, detail.exercises)
  assert.deepEqual(h.events, [])
  assert.equal(h.date.value, outcome === 'available' ? '2026-10-27' : day)
  assert.equal(h.form.value.date, h.date.value)
  assert.deepEqual(h.existing.value, outcome === 'available' ? [] : [detail])
  assert.equal(h.form.value.startMinute, outcome === 'available' ? 120 : detail.startMinute)
  if (outcome === 'full') assert.equal(h.toasts[0].title, '该天已录入完毕')
  if (outcome === 'error') assert.equal(h.errorText.value, '模拟请求失败')
})

test('iPad 微信横屏用满安全区到键盘的高度，时间留在标题上方，换栏间隔超过 800ms 仍不回中', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const modal = await modalHarness({ content: 242, footerSize: 204 })
  const h = harness({ initialDate: day }, 'mp-weixin', modal.runtime)
  modal.props.moveOnlyIfCovered = true
  modal.props.verticalInset = 40
  modal.props.maxWidth = 440
  Object.assign(modal.windowInfo, { windowWidth: 1152, windowHeight: 752, safeAreaInsets: { top: 32, bottom: 20 } })
  modal.resize()
  const title = h.compactTitleInput, notes = h.compactDescriptionInput
  notes.focus({ detail: { height: 426 } })
  const raised = () => {
    assert.equal(modal.maskBottom.value, 426)
    assert.equal(modal.docked.value, true)
  }
  notes.blur()
  t.mock.timers.tick(834)
  raised()
  title.focus({ detail: { height: 0 } })
  await modal.flush()
  raised()
  assert.equal(modal.scrollStyle.value.height, '90px')
  assert.equal(modal.scrollStyle.value.marginBottom, '0px')
  assert.equal(modal.scrollAnchor.value, 'modal-end')
  for (const [from, to] of [[title, notes], [notes, title]]) {
    to.touch()
    from.blur()
    modal.runtime.emit(0)
    t.mock.timers.tick(834)
    raised()
    to.focus({ detail: { height: 0 } })
    t.mock.timers.tick(200)
    raised()
    modal.runtime.emit(426)
    t.mock.timers.tick(2000)
    raised()
  }
  title.blur()
  modal.runtime.emit(0)
  t.mock.timers.tick(200)
  await modal.flush()
  assert.equal(modal.maskBottom.value, 60)
  assert.equal(modal.scrollStyle.value.height, '242px')
  assert.equal(modal.runtime.hideCount, 0)
  h.close()
  modal.close()
})

for (const first of ['title', 'description']) test('微信时迹从 ' + first + ' 开始，短表单上推一次，换栏、短暂零高度及迟到失焦不重复滚动', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let moves = 0
  const modal = await modalHarness({ content: 242, footerSize: 204, onScrollAnchor: () => { moves++ } })
  modal.props.moveOnlyIfCovered = true
  const h = harness({ initialDate: day }, 'mp-weixin', modal.runtime)
  const controls = { title: h.compactTitleInput, description: h.compactDescriptionInput }
  const other = field => field === 'title' ? 'description' : 'title'
  const draft = { title: '晨跑🏃', description: '模拟描述\n第二行' }
  // 原生高度通知可能先于焦点，也可能先由 focus.detail.height 告知。
  if (first === 'description') modal.runtime.emit(330)
  controls[first].focus({ detail: { height: first === 'title' ? 330 : 0 } })
  h.form.value[first] = draft[first]
  await modal.flush()
  assert.equal(modal.docked.value, true)
  assert.equal(modal.maskBottom.value, 330)
  const height = modal.height.value
  assert.ok(height < 242)
  assert.equal(moves, 1)
  let current = first
  for (let i = 0; i < 20; i++) {
    const next = other(current)
    if (i % 2) {
      controls[next].focus({ detail: { height: 330 } })
      controls[current].blur()
    } else {
      controls[current].blur()
      modal.runtime.emit(0)
      t.mock.timers.tick(33)
      assert.equal(modal.height.value, height)
      controls[next].focus({ detail: { height: 0 } })
    }
    if (!i) h.form.value[next] = draft[next]
    modal.runtime.emit(330)
    t.mock.timers.tick(i % 3 ? 40 : 1400)
    await modal.flush()
    assert.equal(modal.height.value, height)
    assert.equal(modal.keyboardEdge.value, 'footer')
    assert.equal(modal.scrollAnchor.value, 'modal-end')
    assert.equal(modal.runtime.hideCount, 0)
    assert.equal(h.form.value.title, draft.title)
    assert.equal(h.form.value.description, draft.description)
    current = next
  }
  assert.equal(moves, 1)
  controls[current].blur()
  t.mock.timers.tick(300)
  assert.equal(modal.keyboardHeight.value, 330)
  t.mock.timers.tick(1500)
  assert.equal(modal.keyboardHeight.value, 0)
  assert.equal(modal.maskBottom.value, 24)
  h.close()
  modal.close()
  assert.equal(modal.runtime.hideCount, 0)
})

test('微信首次输入高度短暂归零，再次上报同一高度不回中，系统收键盘后可从另一栏进入', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const modal = await modalHarness({ content: 242, footerSize: 204 })
  modal.props.moveOnlyIfCovered = true
  const h = harness({ initialDate: day }, 'mp-weixin', modal.runtime)
  h.compactTitleInput.focus({ detail: { height: 365 } })
  const raised = modal.height.value
  for (const value of [0, 365, 0, 365]) {
    modal.runtime.emit(value)
    t.mock.timers.tick(33)
    assert.equal(modal.height.value, raised)
    assert.equal(modal.maskBottom.value, 365)
  }
  h.compactTitleInput.blur()
  modal.runtime.emit(0)
  t.mock.timers.tick(500)
  assert.equal(modal.maskBottom.value, 24)
  modal.runtime.emit(340)
  h.compactDescriptionInput.focus({ detail: { height: 0 } })
  assert.equal(modal.maskBottom.value, 340)
  assert.equal(modal.runtime.hideCount, 0)
  h.close()
  modal.close()
})

test('iPad 微信首次输入和换栏保持原位，键盘只盖留白不动，遮挡保存才抬升', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const modal = await modalHarness({ content: 240, footerSize: 204 })
  const { runtime } = modal
  const h = harness({ initialDate: day }, 'mp-weixin', runtime)
  modal.props.moveOnlyIfCovered = true
  modal.props.verticalInset = 40
  modal.windowInfo.windowHeight = 1133
  modal.windowInfo.windowWidth = 744
  modal.windowInfo.safeAreaInsets = { top: 24, bottom: 20 }
  modal.resize()
  const initialBottom = modal.maskBottom.value
  assert.equal(initialBottom, 60)
  for (const field of [h.compactTitleInput, h.compactDescriptionInput, h.compactTitleInput, h.compactDescriptionInput]) {
    field.focus({ detail: { height: 336 } })
    await modal.flush()
    assert.equal(modal.keyboardHeight.value, 336)
    assert.equal(modal.maskBottom.value, initialBottom)
    assert.equal(modal.height.value, 240)
    assert.equal(modal.scrollAnchor.value, '')
  }
  runtime.emit(358)
  assert.equal(modal.maskBottom.value, initialBottom)
  runtime.emit(390)
  assert.equal(modal.maskBottom.value, 390)
  assert.equal(modal.docked.value, true)
  runtime.emit(398)
  assert.equal(modal.maskBottom.value, 390)
  runtime.emit(336)
  assert.equal(modal.maskBottom.value, 390)
  runtime.emit(0)
  t.mock.timers.tick(300)
  assert.equal(modal.maskBottom.value, initialBottom)
  h.compactTitleInput.focus({ detail: { height: 400 } })
  assert.equal(modal.maskBottom.value, 400)
  h.compactTitleInput.blur()
  t.mock.timers.tick(300)
  assert.equal(modal.maskBottom.value, 400)
  runtime.emit(0)
  t.mock.timers.tick(200)
  assert.equal(modal.maskBottom.value, initialBottom)
  assert.equal(runtime.hideCount, 0)
  h.close()
  modal.close()
})

test('微信时迹切到描述后连续 20 次回车，背景、弹窗和运动草稿保持稳定，子弹窗独立避让', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let moves = 0
  const modal = await modalHarness({ content: 1200, footerSize: 204, onScrollAnchor: () => { moves++ } })
  modal.props.moveOnlyIfCovered = true
  const { runtime } = modal
  const h = harness({ initialDate: day }, 'mp-weixin', runtime)
  h.form.value.categoryId = '2'
  h.form.value.exercises = detail.exercises
  const layout = h.layoutKey.value
  assert.equal(h.autoGrowNotes, false)
  h.compactTitleInput.focus({ detail: { height: 320 } })
  h.form.value.title = '模拟运动'
  await modal.flush()
  assert.equal(modal.scrollAnchor.value, '')
  const frame = () => [modal.windowHeight.value, modal.viewportTop.value, modal.maskBottom.value, modal.height.value]
  const original = frame()
  h.compactDescriptionInput.focus({ detail: { height: 0 } })
  h.compactTitleInput.blur()
  await modal.flush()
  assert.deepEqual(frame(), original)
  for (let line = 1; line <= 20; line++) {
    h.form.value.description = '模拟备注\n'.repeat(line)
    runtime.emit(320)
    await modal.flush()
    assert.equal(h.layoutKey.value, layout)
    assert.equal(h.focusTarget.value, '')
    assert.deepEqual(frame(), original)
    assert.equal(modal.scrollAnchor.value, '')
  }
  assert.equal(moves, 0)
  h.compactDescriptionInput.blur()
  runtime.emit(0)
  t.mock.timers.tick(300)
  await modal.flush()
  assert.equal(modal.scrollAnchor.value, '')
  assert.equal(modal.height.value, 424)
  const exercise = await modalHarness({ runtime })
  h.exerciseCountInput.focus({ detail: { height: 290 } })
  assert.equal(exercise.keyboardEdge.value, 'field')
  assert.equal(modal.height.value, 424)
  assert.equal(h.exerciseFocusTarget.value, '')
  h.closeExerciseEditor()
  exercise.close()
  assert.equal(h.layoutKey.value, layout)
  assert.equal(h.form.value.title, '模拟运动')
  assert.equal(h.form.value.description, '模拟备注\n'.repeat(20))
  assert.deepEqual(h.form.value.exercises, detail.exercises)
  h.close()
  modal.close()
})

for (const platform of ['h5', 'app-android', 'app-ios']) test(`${platform} 时迹跟随当前焦点，旧失焦和关闭子弹窗不清除新焦点`, () => {
  const h = harness({ initialDate: day }, platform)
  assert.equal(h.autoGrowNotes, true)
  h.hoursInput.focus()
  assert.equal(h.focusTarget.value, '#time-editor-duration-hours')
  h.minutesInput.focus()
  h.hoursInput.blur()
  assert.equal(h.focusTarget.value, '#time-editor-duration-minutes')
  h.compactTitleInput.focus()
  h.compactDescriptionInput.focus()
  h.compactTitleInput.blur()
  assert.equal(h.focusTarget.value, '.compact-description')
  h.exerciseCountInput.focus()
  assert.equal(h.exerciseFocusTarget.value, '.exercise-edit-count')
  h.closeExerciseEditor()
  assert.equal(h.exerciseFocusTarget.value, '')
  assert.equal(h.focusTarget.value, '.compact-description')
  h.compactDescriptionInput.blur()
  assert.equal(h.focusTarget.value, '')
  h.close()
})

test('新增时迹的冲突检查、写入和关闭期间连点只创建一次，失败允许重试', async () => {
  const h = harness({ initialDate: day })
  h.form.value = { date: day, categoryId: '1', startMinute: 60, endMinute: 119 }
  h.ready.value = true
  const first = h.submit()
  await h.submit()
  assert.deepEqual(h.calls.map(c => c[0]), ['day'])
  h.pending[0].resolve([])
  await new Promise(resolve => setImmediate(resolve))
  await h.submit()
  assert.deepEqual(h.calls.map(c => c[0]), ['day', 'create'])
  h.pending[1].reject(Error('模拟写入失败'))
  await first
  assert.equal(h.errorText.value, '模拟写入失败')
  const retry = h.submit()
  h.pending[2].resolve([])
  await new Promise(resolve => setImmediate(resolve))
  h.pending[3].resolve('123')
  await retry
  await h.submit()
  assert.deepEqual(h.calls.map(c => c[0]), ['day', 'create', 'day', 'create'])
  assert.deepEqual(h.events, ['close'])
})

test('删除时迹和保存互斥，成功关闭后不再写入', async () => {
  const h = harness()
  h.ready.value = true
  const first = h.remove()
  await assert.rejects(h.remove(), /正在更新/)
  await h.submit()
  h.pending[0].resolve(true)
  await first
  await h.submit()
  assert.deepEqual(h.calls, [['delete', detail.id]])
  assert.deepEqual(h.events, ['close'])
})

test('删除或解除阅读和观影时迹关联成功后更新对应首页排序', async () => {
  for (const relateType of [1, 2])
  for (const remove of [true, false]) {
    const h = harness()
    const initial = h.initialize()
    h.pending[0].resolve([])
    h.pending[1].resolve({ ...detail, relateType })
    h.pending[2].resolve([detail])
    await initial
    h.form.value.relateType = null
    h.form.value.relateId = null
    const saving = remove ? h.remove() : h.submit()
    if (!remove) {
      h.pending[3].resolve([detail])
      await new Promise(setImmediate)
    }
    assert.equal(h.calls.at(-1)[0], remove ? 'delete' : 'update')
    h.pending.at(-1).resolve(null)
    await saving
    assert.equal(h.invalidations.length, 1)
    assert.equal(h.invalidations[0][0], relateType)
    assert.ok(h.invalidations[0][1] == null)
    assert.deepEqual(h.events, ['close'])
  }
})
