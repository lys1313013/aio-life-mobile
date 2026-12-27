import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { computed, effectScope, reactive, ref, watch } from 'vue'

// 执行页面、写入等待和支出请求组装，用受控回执模拟切后台。
function script(path) {
  let source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  if (path.endsWith('.uvue')) source = source.split('<script setup lang="ts">')[1].split('</script>')[0]
  return source.replace(/^import .*$/gm, '').replace(/^export /gm, '')
}
const code = transformSync([
  script('services/form-required.ts'),
  script('services/records/page-scope.ts'),
  script('pages/finance/services/finance-entry.ts'),
  script('pages/finance/expense-edit.uvue'),
].join('\n'), { loader: 'ts' }).code
const flush = () => new Promise(resolve => setImmediate(resolve))

function fixture(t) {
  const hooks = { show: [], hide: [], unmount: [] }
  const fire = name => hooks[name].forEach(fn => fn())
  const writes = [], exits = []
  const env = {
    ref, computed, watch, session: reactive({ token: 'fixture-owner' }),
    currentPageAccess: () => ({ expired: false }), calendarToday: () => '2026-12-01',
    takeRecordEditorSource: () => ({ record: { types: [], payments: [] } }),
    leaveRecordEditor: path => exits.push(path),
    onLoad: fn => fn({}), onBackPress() {}, onUnmounted: fn => hooks.unmount.push(fn),
    onShow: fn => hooks.show.push(fn), onHide: fn => hooks.hide.push(fn),
    request(path, method, data) {
      return new Promise((resolve, reject) => writes.push({ path, method, data, resolve, reject }))
    },
  }
  const effects = effectScope()
  t.after(() => { fire('unmount'); effects.stop() })
  const setup = new Function(...Object.keys(env), code + '\nreturn { draft, formError, save, saving, stageDevice }')
  const page = effects.run(() => setup(...Object.values(env)))
  fire('show')
  Object.assign(page.draft.value, { bookkeepingAmount: '19.90', expenseTypeId: '1', payTypeId: '2' })
  page.stageDevice(null, { name: '模拟耳机' })
  return { ...page, fire, writes, exits }
}

for (const hidden of [true, false]) test(`无交易号支出带新设备，${hidden ? '后台' : '返回后'}收到回执只提交一次`, async t => {
  const f = fixture(t)
  const pending = f.save()
  f.fire('hide')
  const first = f.writes[0]
  assert.equal(first.path, '/expense')
  assert.equal(first.method, 'POST')
  assert.equal(first.data.transactionId, undefined)
  assert.equal(first.data.newDevice.name, '模拟耳机')
  if (hidden) first.resolve(true)
  await flush()
  assert.equal(f.saving.value, true)
  assert.deepEqual(f.exits, [])
  f.fire('show')
  void f.save()
  if (!hidden) first.resolve(true)
  await pending
  assert.equal(f.writes.length, 1)
  assert.deepEqual(f.exits, ['/pages/finance/expense'])
})

test('后台明确拒绝记账，返回后保留金额和新设备，手动重试才再次写入', async t => {
  const f = fixture(t)
  const pending = f.save()
  f.fire('hide')
  f.writes[0].resolve(false)
  await flush()
  f.fire('show')
  await pending
  assert.match(f.formError.value, /未保存/)
  assert.equal(f.writes.length, 1)
  assert.deepEqual(f.exits, [])
  const retry = f.save()
  assert.equal(f.writes[1].data.bookkeepingAmount, 19.9)
  assert.equal(f.writes[1].data.newDevice.name, '模拟耳机')
  f.writes[1].resolve(true)
  await retry
  assert.deepEqual(f.exits, ['/pages/finance/expense'])
})
