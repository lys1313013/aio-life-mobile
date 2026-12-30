import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse } from '@vue/compiler-sfc'
import { transformSync } from 'esbuild'
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const noop = () => {}

// 先按目标端裁剪条件编译块，再注入组件依赖，以便在同一用例中驱动真实的响应式逻辑。
export function setup(path, deps, result, platform = 'mp-weixin') {
  const module = path.endsWith('.ts')
  const source = readFileSync('src/' + path + (module ? '' : '.uvue'), 'utf8')
  const body = module ? source.replace(/^export /gm, '') : parse(source).descriptor.scriptSetup.content
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext
  const script = preprocess(body, context, { type: 'js' }).replace(/^import .*$/gm, '')
  const { code } = transformSync(script, { loader: 'ts' })
  const bindings = { computed, nextTick, reactive, ref, shallowRef, watch, onMounted: noop, onUnmounted: noop, ...deps }
  return new Function(...Object.keys(bindings), code + '\nreturn ' + result)(...Object.values(bindings))
}
