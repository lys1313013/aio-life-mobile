import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
import { ref } from 'vue'

const source = await readFile(new URL('../../src/services/modal-keyboard.ts', import.meta.url), 'utf8')
const js = (await transform(source, { loader: 'ts', format: 'cjs' })).code

// 同一微信窗口内的所有弹窗必须共享一份真实模块和原生监听。
export function weixinKeyboard(platform = 'android') {
  const keyboardListeners = new Set()
  const uni = {
    getDeviceInfo: () => ({ platform }),
    onKeyboardHeightChange: callback => keyboardListeners.add(callback),
    offKeyboardHeightChange: callback => keyboardListeners.delete(callback),
  }
  const module = {}
  new Function('module', 'require', 'uni', js)(module, () => ({ ref }), uni)
  return {
    ...module.exports, keyboardListeners,
    keyboard: (height, duration) => keyboardListeners.forEach(callback => callback({ height, duration })),
  }
}
