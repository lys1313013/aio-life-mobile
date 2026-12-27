import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/services/web-entry.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm',
})
const { mobileEntryUrl } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const mobile = 'https://mobile.aiolife.top/'

test('H5 自身路由、首页和本地开发不参与 Web 链接转换', () => {
  for (const url of [mobile, mobile + '#/', mobile + '#/pages/tasks/todo?taskId=42',
    'https://aiolife.top/#/task/todo', 'http://localhost:5180/#/task/todo']) {
    assert.equal(mobileEntryUrl(url), null)
  }
})

test('沿用当前移动菜单映射，保留字符串 ID、站点参数和菜单限定的页面模式', () => {
  const id = '9223372036854775807'
  assert.equal(mobileEntryUrl(mobile + '?a=1#/task/todo?taskId=' + id).href,
    mobile + '?a=1#/pages/tasks/todo?taskId=' + id)
  assert.equal(mobileEntryUrl(mobile + '#/record/movie?kind=read&id=4').hash,
    '#/pages/records/library?kind=movie&id=4')
  assert.equal(mobileEntryUrl(mobile + '#/auth/login?redirect=%2Ftask%2Ftodo').hash, '#/pages/home/index')
})

test('仅 Web 支持的路由固定返回主站并禁止再次分流', () => {
  const web = mobileEntryUrl(mobile + '?Desktop=0&a=1#/web-only?tab=2')
  assert.equal(web.href, 'https://aiolife.top/?desktop=1&a=1#/web-only?tab=2')
  assert.equal(mobileEntryUrl(web.href), null)
  assert.equal(mobileEntryUrl(mobile + '#//example.test').origin, 'https://aiolife.top')
})
