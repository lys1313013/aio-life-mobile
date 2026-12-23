import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

const source = readFileSync(new URL('../../src/services/page-push.ts', import.meta.url), 'utf8')
const code = transformSync(source, { loader: 'ts', format: 'cjs' }).code

// 原生回执、目标入栈、页面挂载和手势返回分别驱动，不依赖固定的过渡时间。
export function pageStack(uni) {
  const pages = [{}]
  const module = {}
  new Function('module', 'uni', 'getCurrentPages', code)(module, uni, () => pages)
  return {
    ...module.exports,
    enter() { pages.push({}); module.exports.observePageStack() },
    back() { pages.pop() },
  }
}
