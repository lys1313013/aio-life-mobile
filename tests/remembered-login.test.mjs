import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transformSync } from 'esbuild'

const key = 'aio-life-mobile.remembered-login.v1'
const source = await readFile('src/services/remembered-login.ts', 'utf8')
const { code } = transformSync(source.replace(/^export /gm, ''), { loader: 'ts' })
const service = new Function('uni', code + '\nreturn { readRememberedUsername, saveRememberedUsername }')

function fixture(value, failWrite = false) {
  const storage = new Map([[key, value], ['session', 'fixture-session']])
  const login = service({
    getStorageSync: name => storage.get(name),
    setStorageSync(name, data) {
      if (failWrite) throw Error('模拟写入失败')
      storage.set(name, data)
    },
    removeStorageSync: name => storage.delete(name),
  })
  return { storage, ...login }
}

test('旧密码只清理一次，账号回填和后续写入只保留用户名', () => {
  const f = fixture({ username: ' fixture ', password: 'old-secret' })
  assert.equal(f.readRememberedUsername(), 'fixture')
  const cleaned = f.storage.get(key)
  assert.deepEqual(cleaned, { username: 'fixture' })
  assert.equal(f.readRememberedUsername(), 'fixture')
  assert.equal(f.storage.get(key), cleaned)
  f.saveRememberedUsername(' next ', 'ignored')
  assert.deepEqual(f.storage.get(key), { username: 'next' })
  assert.equal(f.storage.get('session'), 'fixture-session')
})

test('记录损坏或无法覆盖时移除旧登录提示，保留其他存储', () => {
  for (const f of [
    fixture({ password: 'old-secret' }),
    fixture({ username: '  ', password: 'old-secret' }),
    fixture('invalid-record'),
    fixture({ username: 'fixture', password: 'old-secret' }, true),
  ]) {
    assert.equal(f.readRememberedUsername(), '')
    assert.equal(f.storage.has(key), false)
    assert.equal(f.storage.get('session'), 'fixture-session')
  }
})
