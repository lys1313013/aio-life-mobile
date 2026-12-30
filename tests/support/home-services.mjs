import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as vue from 'vue'

export function gate() {
  let resolve, reject
  const promise = new Promise((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { resolve, reject, promise }
}

// 执行完整的首页模块，保留模块间真实调用。只替换页面外部接口和平台环境。
const cache = new Map()
export function homeServices(deps, preprocess = source => source) {
  const modules = new Map()
  function load(path) {
    if (path === 'vue') return { ...vue, ...deps }
    if (!path.startsWith('./use-home-')) return deps
    if (modules.has(path)) return modules.get(path)
    const source = preprocess(readFileSync(new URL('../../src/pages/home/services/' + path, import.meta.url), 'utf8'))
    if (!cache.has(source)) cache.set(source, transformSync(source, { loader: 'ts', format: 'cjs' }).code)
    const module = { exports: {} }
    new Function('module', 'require', 'setInterval', 'clearInterval', 'document', cache.get(source))(
      module,
      load,
      deps.setInterval ?? setInterval,
      deps.clearInterval ?? clearInterval,
      deps.document,
    )
    modules.set(path, module.exports)
    return module.exports
  }
  return {
    ...load('./use-home-overview.ts'),
    ...load('./use-home-sections.ts'),
    ...load('./use-home-lifecycle.ts'),
    ...load('./use-home-card-removal.ts'),
  }
}
