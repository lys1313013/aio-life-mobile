import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const output = path.join(root, 'artifacts/ios');
export const host = path.join(output, 'host');
const stage = path.join(root, 'artifacts/android/AIO-Life-App');
const unpack = path.join(stage, 'unpackage');
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

export function logged(command, args, log, cwd = root) {
  const file = path.join(output, log);
  const fd = fs.openSync(file, 'w', 0o600);
  try {
    execFileSync(command, args, { cwd, stdio: ['ignore', fd, fd], timeout: 1200000 });
  } catch (error) {
    throw new Error(`${command} 执行失败，详见 ${file}`, { cause: error });
  } finally {
    fs.closeSync(fd);
  }
  return fs.readFileSync(file, 'utf8');
}

function copyResources(www, manifest) {
  const compiled = readJson(path.join(www, 'manifest.json'));
  const x = compiled['uni-app-x'];
  if (compiled.id !== manifest.appid || !x?.vapor || x.compilerVersion !== '5.39' ||
      x.compilerRuleVersion !== 2 || x['vapor-render-target'] !== 'bytecode') {
    throw new Error('iOS 资源必须匹配当前 AppID 和 5.39 Vapor 字节码规则 2');
  }
  const service = fs.readFileSync(path.join(www, 'app-service.js'), 'utf8');
  if (!service.includes('secureRandomHexByJs') || !service.includes('openExternalWebByJs') ||
      !service.includes('desktopWidgetByJs') || !service.includes('onDesktopWidgetLinkByJs') ||
      !service.includes('setTabBarScaleByJs') || !fs.readdirSync(path.join(www, 'bytes')).length ||
      !fs.statSync(path.join(www, 'app-config.js')).size) throw new Error('iOS 业务资源或 UTS 绑定缺失');
  const apps = path.join(host, 'uni-app-x');
  fs.rmSync(apps, { recursive: true, force: true });
  fs.cpSync(www, path.join(apps, 'apps', manifest.appid, 'www'), {
    recursive: true,
    filter: file => file !== path.join(www, 'uni_modules'),
  });
}

const plugins = [
  { id: 'aio-secure-random', name: 'SecureRandom' },
  { id: 'aio-external-link', name: 'ExternalLink' },
  { id: 'aio-tab-bar', name: 'TabBar' },
  { id: 'aio-theme-reveal', name: 'ThemeReveal' },
  { id: 'aio-desktop-widget', name: 'DesktopWidget' },
];

function copyPlugin(base, { id, name }, release) {
  const plugin = path.join(base, 'uni_modules', id, 'utssdk/app-ios', release ? 'src' : '');
  if (!fs.readFileSync(path.join(plugin, 'index.swift'), 'utf8').includes('UTSSDKModulesAio' + name + 'IndexSwift') ||
      !fs.existsSync(path.join(plugin, 'Aio' + name + '.swift'))) throw new Error(id + ' iOS 插件未生成');
  const target = path.join(host, name);
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(plugin, target, { recursive: true, filter: file => file === plugin || file.endsWith('.swift') });
}

export function prepareResources(release) {
  const hx = process.env.AIO_HBUILDERX_ROOT || '/Applications/HBuilderX.app/Contents/HBuilderX';
  const cli = path.resolve(hx, '../MacOS/cli');
  const version = execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.resolve(hx, '../Info.plist')], { encoding: 'utf8' }).trim();
  if (version !== '5.39.2026120809' ||
      readJson(path.join(root, 'node_modules/@dcloudio/uni-app/package.json')).version !== '3.0.0-5030920261208003') {
    throw new Error('请使用 HBuilderX 5.39 正式版和项目锁定的 npm 依赖');
  }
  execFileSync(process.execPath, ['scripts/prepare-app.mjs', '--ios'], { cwd: root, stdio: 'inherit' });
  const manifest = readJson(path.join(stage, 'manifest.json'));
  if (!/^__UNI__\w+$/.test(manifest.appid)) throw new Error('请在 .env.ios.local 设置 AIO_DCLOUD_APP_ID');
  const env = path.join(stage, '.env.local');
  if (!/^VITE_API_BASE_URL=\S/m.test(fs.readFileSync(env, 'utf8'))) {
    fs.appendFileSync(env, '\nVITE_API_BASE_URL=https://aiolife.top/api\n');
  }
  logged(cli, ['project', 'open', '--path', stage], 'open.log');
  if (release) {
    const resources = path.join(unpack, 'resources/app-ios');
    fs.rmSync(resources, { recursive: true, force: true });
    const log = logged(cli, ['publish', 'app-ios', '--project', stage, '--type', 'appResource'], 'publish.log');
    if (log.includes('先登录')) throw new Error('导出发行资源需要在 HBuilderX 登录，调试包请去掉 --release');
    for (const plugin of plugins) copyPlugin(resources, plugin, true);
    copyResources(path.join(resources, manifest.appid, 'www'), manifest);
  } else {
    // 只取跨架构的 JS 和 Vapor 字节码。Swift 源码由 Xcode 针对 iphoneos 重新编译。
    const dev = path.join(unpack, 'dist/dev/app-ios');
    fs.rmSync(dev, { recursive: true, force: true });
    // HBuilderX 5.39 的 compile 和 launch 都会重建 dev 目录，切换命令前先保存 Swift。
    console.log('生成 iOS UTS 插件源码');
    for (const plugin of plugins) {
      const file = plugin.name + '.log';
      const result = logged(cli, ['compile', 'app-ios', '--project', stage, '--uni_module', plugin.id], file);
      if (!result.includes('编译成功') && !/compiled successfully/i.test(result)) throw new Error('UTS 编译未完成，详见 artifacts/ios/' + file);
      copyPlugin(dev, plugin, false);
    }
    console.log('编译 iOS Vapor 调试资源');
    const log = logged(cli, ['launch', 'app-ios', '--project', stage, '--iosTarget', 'simulator',
      '--compile', 'true', '--cleanCache', 'true'], 'compile.log');
    if (!log.includes('编译成功') && !log.includes('ready in ')) throw new Error('iOS 编译未完成，详见 artifacts/ios/compile.log');
    copyResources(dev, manifest);
  }
  return manifest;
}
