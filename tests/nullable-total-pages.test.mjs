import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transformSync } from 'esbuild'

const helpers = await import('data:text/javascript;base64,' + Buffer.from(transformSync(await readFile('src/services/pagination.ts', 'utf8'), { loader: 'ts', format: 'esm' }).code).toString('base64'))
const ref = value => ({ value })
async function functionSource(path, name) {
  const source = await readFile('src/' + path, 'utf8')
  const match = source.match(new RegExp('async function ' + name + '\\([^]*?\\n}'))
  assert.ok(match)
  return transformSync(match[0], { loader: 'ts' }).code
}
test('关联设备未知总数、分页失败重试与空页终止', async () => {
  const calls = [], responses = [
    { total: null, items: [{ id: '1', detail: 'preserved' }] },
    Error('offline'),
    { total: null, items: [{ id: '1', name: 'updated' }, { id: '2' }] },
    { total: null, items: [] },
  ]
  const values = { ...helpers, alive: true, sequence: 0, page: 0, searchName: '', retryReset: true,
    ready: ref(false), choices: ref([]), choicesBusy: ref(false), choicesError: ref(''), hasMoreChoices: ref(false), keyword: ref(''),
    maxRows: 1,
    searchDevices: async page => { calls.push(page); const result = responses.shift(); if (result instanceof Error) throw result; return result },
  }
  const load = new Function(...Object.keys(values), await functionSource('pages/finance/components/ExpenseDeviceModal.uvue', 'loadChoices') + '\nreturn loadChoices')(...Object.values(values))
  await load(true)
  assert.deepEqual(calls, [])
  values.ready.value = true
  await load(true)
  assert.deepEqual(calls, [1, 2])
  assert.equal(values.choicesError.value, 'offline')
  assert.deepEqual(values.choices.value, [{ id: '1', detail: 'preserved' }])
  await load()
  assert.deepEqual(calls, [1, 2])
  values.choicesError.value = ''
  await load()
  assert.deepEqual(values.choices.value, [{ id: '1', detail: 'preserved', name: 'updated' }, { id: '2' }])
  assert.deepEqual(calls, [1, 2, 2], '列表已可滚动，等待下一次触底')
  await load()
  await load()
  assert.deepEqual(calls, [1, 2, 2, 3])
  assert.equal(values.hasMoreChoices.value, false)
})
