import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { nextTick, ref, watch } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext
const source = readFileSync('src/services/category-tab-motion.ts', 'utf8')
const script = preprocess(source, context, { type: 'js' }).replace(/^import .*$/gm, '')
const { code } = transformSync(script, { loader: 'ts', format: 'cjs' })

function setup(t) {
  const module = { exports: {} }
  new Function('module', 'ref', 'nextTick', 'onUnmounted', 'spacing', code)(
    module, ref, nextTick, fn => t.after(fn), require('../src/styles/spacing.json'))
  const motion = module.exports.useTabScrollMotion()
  // 同一轮响应式更新合为一次视图提交，记录 scroll-top 和 scroll-with-animation。
  const updates = []
  t.after(watch([motion.offset, motion.moving], values => updates.push(values)))
  return { motion, updates }
}

test('微信衣橱首次定位不滚动，切换分类先开启动画再下发组首位置', async t => {
  const { motion, updates } = setup(t)
  await motion.move(0, 320, false)
  await nextTick()
  await motion.move(320, 1200)
  await nextTick()
  assert.deepEqual(updates, [[320, false], [320, true], [1200, true]])
  motion.observe(680)
  assert.equal(motion.moving.value, true)
  motion.observe(1200)
  assert.equal(motion.moving.value, false)
})

test('微信衣橱快速改选或手动接管时，待发送的旧位置失效', async t => {
  const { motion, updates } = setup(t)
  await Promise.all([motion.move(0, 1200), motion.move(0, 320)])
  await nextTick()
  assert.deepEqual(updates, [[0, true], [320, true]])
  motion.observe(150)
  const reverse = motion.move(150, 0)
  motion.stop(150)
  await reverse
  assert.equal(motion.offset.value, 150)
  assert.equal(motion.moving.value, false)
})

test('微信衣橱手动滚动后重按同组，旧回执不能提前关掉回到组首的动画', async t => {
  const { motion, updates } = setup(t)
  const move = motion.move(240, 0)
  motion.observe(0)
  await move
  await nextTick()
  assert.deepEqual(updates, [[240, true], [0, true]])
})
