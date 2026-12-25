import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compile } from '@vue/compiler-dom'
import { parse } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import { setup } from './support/uvue-setup.mjs'

test('微信分类控件先挂载再接收选项，仍能回显并按 ID 切换', () => {
  const props = Vue.reactive({ modelValue: 'AI', options: undefined })
  const events = []
  const field = setup('components/CategoryField', {
    defineProps: () => props, inject: () => false,
    defineEmits: () => (...args) => events.push(args),
  }, '({ items, selected, opened, select })')
  assert.equal(field.selected.value, undefined)
  props.options = [{ id: 'AI', name: 'AI' }, { id: 'video', name: '视频' }]
  assert.equal(field.selected.value.dictLabel, 'AI')
  field.opened.value = true
  field.select(field.items.value[1].id)
  assert.deepEqual(events, [['update:modelValue', 'video']])
  assert.equal(field.opened.value, false)
})

// 微信在父页面求值插槽，即使 RecordEditPage 还在显示骨架或重试入口。
// 主动展开嵌套插槽，避免 H5 按需渲染掩盖表单为空时的访问错误。
function expandSlots(node) {
  if (Array.isArray(node)) return node.forEach(expandSlots)
  const children = node?.children
  if (Array.isArray(children)) return children.forEach(expandSlots)
  if (children && typeof children === 'object') {
    for (const slot of Object.values(children)) {
      if (typeof slot === 'function') expandSlots(slot())
    }
  }
}

for (const page of ['member/edit', 'records/activity-edit', 'records/honor-edit', 'records/video-edit',
  'tasks/goal-edit', 'finance/card-edit', 'personality/cbti-edit']) {
  test(`微信 ${page} 在草稿就绪前可安全求值正文和操作插槽`, () => {
    const { descriptor } = parse(readFileSync(`src/pages/${page}.uvue`, 'utf8'))
    const { code } = compile(descriptor.template.content, { mode: 'function', prefixIdentifiers: true })
    const render = new Function('Vue', code)({ ...Vue, resolveComponent: name => ({ name }) })
    for (const id of ['', '101']) {
      const tree = render({ id, form: null, draft: null, isAdmin: true, loading: true }, [])
      assert.equal(tree.props.ready, false)
      expandSlots(tree)
    }
  })
}
