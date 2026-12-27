import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { computed, effectScope, reactive, ref, watch } from 'vue'

// 执行设备页、保存接口与请求作用域，用可控的回执模拟前后台切换。
function script(path) {
  let source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  if (path.endsWith('.uvue')) source = source.split('<script setup lang="ts">')[1].split('</script>')[0]
  return source.replace(/^import .*$/gm, '').replace(/^export /gm, '')
}
const code = transformSync([
  script('services/records/page-scope.ts'),
  script('pages/goods/services/devices.ts'),
  script('pages/goods/device-edit.uvue'),
].join('\n'), { loader: 'ts' }).code
const flush = () => new Promise(resolve => setImmediate(resolve))

async function fixture(t) {
  const hooks = { show: [], hide: [], unmount: [] }
  const fire = name => hooks[name].forEach(fn => fn())
  const session = reactive({ token: 'fixture-owner' })
  const writes = [], exits = []
  const env = {
    ref, computed, watch, session, itemRating: { unrated: 0 }, missingRequired: () => false,
    currentPageAccess: () => ({ expired: false }), takeRecordEditorSource: () => null,
    usePhotoPreview: () => ({ backFromPhoto: () => false }),
    onLoad: fn => fn({}), onBackPress() {}, onUnmounted: fn => hooks.unmount.push(fn),
    onShow: fn => hooks.show.push(fn), onHide: fn => hooks.hide.push(fn),
    leaveRecordEditor: path => exits.push(path),
    request(path, method, data) {
      if (method === 'GET') return Promise.resolve({ dictDetailList: [] })
      return new Promise((resolve, reject) => writes.push({ path, method, data, resolve, reject }))
    },
  }
  const effects = effectScope()
  t.after(() => effects.stop())
  const setup = new Function(...Object.keys(env), code + '\nreturn { form, formError, save, saving }')
  const page = effects.run(() => setup(...Object.values(env)))
  fire('show')
  await flush()
  page.form.value.name = '模拟设备'
  return { ...page, session, writes, exits, fire }
}

for (const hidden of [true, false]) test(`设备新增回执在${hidden ? '后台' : '返回后'}到达，只提交一次`, async t => {
  const f = await fixture(t)
  const pending = f.save()
  f.fire('hide')
  await flush()
  assert.equal(f.saving.value, true)
  assert.equal(f.writes[0].method, 'POST')
  assert.equal(f.writes[0].path, '/device')
  if (hidden) {
    f.writes[0].resolve(true)
    await flush()
    assert.equal(f.exits.length, 0)
  }
  f.fire('show')
  void f.save()
  if (!hidden) f.writes[0].resolve(true)
  await pending
  assert.deepEqual(f.exits, ['/pages/goods/devices'])
  // 导航已发起，页面仍在栈顶时再次点击也不能重复创建。
  void f.save()
  assert.equal(f.writes.length, 1)
})

test('设备新增后台保存失败，返回后保留草稿并可手动重试', async t => {
  const f = await fixture(t)
  const pending = f.save()
  f.fire('hide')
  f.writes[0].reject(new Error('模拟拒绝保存'))
  await flush()
  f.fire('show')
  await pending
  assert.equal(f.formError.value, '模拟拒绝保存')
  assert.equal(f.form.value.name, '模拟设备')
  assert.equal(f.saving.value, false)
  assert.equal(f.exits.length, 0)
  const retry = f.save()
  f.writes[1].resolve(true)
  await retry
  assert.equal(f.exits.length, 1)
})

test('设备新增返回 false 时保留表单和失败提示', async t => {
  const f = await fixture(t)
  const pending = f.save()
  f.writes[0].resolve(false)
  await pending
  assert.equal(f.formError.value, '设备保存失败，请重试')
  assert.equal(f.form.value.name, '模拟设备')
  assert.equal(f.saving.value, false)
  assert.equal(f.exits.length, 0)
})

test('换号后旧设备请求晚到不会结束新账号正在进行的保存', async t => {
  const f = await fixture(t)
  const old = f.save()
  f.fire('hide')
  f.session.token = 'fixture-next'
  f.fire('show')
  await flush()
  f.form.value.name = '另一台模拟设备'
  const current = f.save()
  f.writes[0].resolve(true)
  await old
  await flush()
  assert.equal(f.saving.value, true)
  assert.equal(f.exits.length, 0)
  assert.equal(f.writes[1].data.name, '另一台模拟设备')
  f.writes[1].resolve(true)
  await current
  assert.equal(f.exits.length, 1)
})

for (const action of ['换号', '卸载']) test(`设备新增在后台成功，${action}后丢弃旧回执`, async t => {
  const f = await fixture(t)
  const pending = f.save()
  f.fire('hide')
  f.writes[0].resolve(true)
  await flush()
  if (action === '卸载') f.fire('unmount')
  else {
    f.session.token = 'fixture-next'
    f.fire('show')
    await flush()
    assert.equal(f.form.value.name, '')
    assert.equal(f.saving.value, false)
  }
  await pending
  assert.equal(f.exits.length, 0)
  assert.equal(f.writes.length, 1)
})
