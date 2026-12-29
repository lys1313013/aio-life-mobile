import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transform } from 'esbuild'
import { reactive, shallowRef, watch } from 'vue'

const source = await readFile('src/services/menu-search.ts', 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'cjs' })

test('搜索词校验复用版本、丢弃乱序响应及旧账号结果，断网保留当前配置', async () => {
  const session = reactive({ token: 'first' })
  const calls = []
  function request(path, method, params) {
    return new Promise((resolve, reject) => calls.push({ path, method, params, resolve, reject }))
  }
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => ({
    vue: { shallowRef, watch }, './api.ts': { request }, './session.ts': { session },
  })[name], module, module.exports)
  const { searchKeywords, refreshSearchKeywords: refresh } = module.exports
  const response = version => ({ version, items: [{ menuId: '9007199254740993', searchKeywords: [version] }] })
  const first = refresh()
  const next = refresh()
  calls[1].resolve(response('new'))
  await next
  calls[0].resolve(response('old'))
  await first
  const unchanged = refresh()
  assert.deepEqual(calls[2].params, { client: 'mobile', version: 'new' })
  calls[2].resolve({ version: 'new', items: null })
  await unchanged
  const failure = refresh()
  calls[3].reject(Error('offline'))
  await failure
  assert.deepEqual(searchKeywords.value.get('9007199254740993'), ['new'])
  const stale = refresh()
  session.token = 'second'
  calls[4].resolve(response('stale'))
  await stale
  assert.equal(searchKeywords.value, null)
  const current = refresh()
  assert.deepEqual(calls[5].params, { client: 'mobile' })
  calls[5].resolve({ version: 'empty', items: [] })
  await current
  assert.equal(searchKeywords.value.size, 0)
})
