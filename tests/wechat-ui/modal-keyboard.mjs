// 在隔离的 H5 副本执行微信弹窗和输入逻辑，保留浏览器的测高与可访问名称。
// 模拟键盘和微信窗口安全区，页面、弹窗、原生 scroll-into-view 绑定来自应用代码。
import { cp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../../', import.meta.url))
const output = path.join(root, 'artifacts/wechat-modal-keyboard')
const project = path.join(output, 'project')
await rm(project, { recursive: true, force: true })
await mkdir(project, { recursive: true })
for (const file of ['src', 'scripts', 'package.json', 'vite.config.js', 'index.html', 'tsconfig.json']) {
  await cp(path.join(root, file), path.join(project, file), {
    recursive: true,
    filter: file => !/project(\.private)?\.config\.json$/.test(file),
  })
}
await symlink(path.join(root, 'node_modules'), path.join(project, 'node_modules'))
for (const file of ['services/modal-keyboard.ts', 'components/TimeRecordEditor.uvue', 'components/AdaptiveModal.uvue', 'components/FormField.uvue']) {
  const target = path.join(project, 'src', file)
  const content = (await readFile(target, 'utf8'))
    .replaceAll('MP-WEIXIN', 'WEB')
    .replaceAll('uni.getWindowInfo()', 'globalThis.mockKeyboard.windowInfo(uni.getWindowInfo())')
    .replaceAll('uni.getMenuButtonBoundingClientRect?.()', 'globalThis.mockKeyboard.capsule')
    .replace(/\buni\.(onKeyboardHeightChange|offKeyboardHeightChange|hideKeyboard)\b/g, 'globalThis.mockKeyboard.$1')
  await writeFile(target, content)
}

const config = path.join(output, 'playwright.config.cjs')
await writeFile(config, `
const base = require(${JSON.stringify(path.join(root, 'playwright.config.js'))})
module.exports = {
  ...base,
  testDir: ${JSON.stringify(path.join(root, 'tests/wechat-ui'))},
  testMatch: 'modal-keyboard.spec.js',
  reporter: [['list']],
  outputDir: ${JSON.stringify(path.join(output, 'results'))},
  webServer: { ...base.webServer, cwd: ${JSON.stringify(project)} },
}
`)
const runner = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'),
  'test', '--config', config, ...process.argv.slice(2)], {
  cwd: root, stdio: 'inherit', env: { ...process.env, AIO_E2E_PREBUILT: '0' },
})
process.exitCode = await new Promise(resolve => runner.on('exit', code => resolve(code ?? 1)))
