import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepareWidget } from './ios-widget.mjs';
import { root, output, host, readJson, logged } from './ios-resources.mjs';

const project = path.join(host, 'AIOLife.xcodeproj');
const ipa = path.join(output, 'AIO-Life-local.ipa');
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();

// 只解出工程实际引用的 SDK 文件。固定首次接入时核对的 5.39 正式版压缩包。
export function prepareSdk() {
  const sha = 'a5b46752740c58dbee82e71b6fe9db66cc3df5843e9396589dffdeb688e77a43';
  const sdk = path.join(output, 'sdk');
  const marker = path.join(sdk, '.version');
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === sha) return;
  const archive = path.join(output, 'sdk.zip');
  if (!fs.existsSync(archive)) {
    console.log('下载 DCloud iOS Vapor SDK 5.39');
    execFileSync('curl', ['-fLSs', '--retry', '2', '--output', archive + '.part',
      'https://web-ext-storage.dcloud.net.cn/uni-app-x/sdk/iOS-Vapor/UniAppXSDK-iOS-Vapor@5.39.zip'], { stdio: 'inherit' });
    fs.renameSync(archive + '.part', archive);
  }
  if (run('shasum', ['-a', '256', archive]).split(' ')[0] !== sha) {
    throw new Error('SDK 校验失败，请检查 artifacts/ios/sdk.zip 的版本或删除后重试');
  }
  const spec = fs.readFileSync(path.join(root, 'native/ios/project.yml'), 'utf8');
  const entries = [...new Set([...spec.matchAll(/\.\.\/sdk\/(uni-app-x-sdk-vapor-ios\/[\w./-]+)/g)]
    .map(([, file]) => file.endsWith('.swift') ? file : file + '/*'))];
  logged('unzip', ['-qo', archive, ...entries, '-d', sdk], 'sdk.log');
  fs.writeFileSync(marker, sha);
}

export function generate(manifest, { team, bundle }) {
  const mapKey = manifest['app-ios'].distribute.modules['uni-map'].tencent.key;
  if (!mapKey) console.warn('未配置 AIO_TENCENT_MAP_IOS_KEY，生活足迹使用时间线，可在腾讯地图核对位置');
  if (!/^[\w-]*$/.test(mapKey) || !/^\d+(\.\d+){0,2}$/.test(manifest.versionName) ||
      !/^\d+$/.test(manifest.versionCode)) throw new Error('请检查地图 Key 和应用版本格式');
  for (const name of ['App.swift', 'VerticalTabs.swift', 'project.yml', 'WidgetHost.swift', 'Widgets', 'WidgetCore']) {
    const dest = path.join(host, name);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(path.join(root, 'native/ios', name), dest, { recursive: true });
  }
  prepareWidget();
  const config = {
    AIO_APP_ID: manifest.appid, AIO_BUNDLE_ID: bundle, AIO_MAP_KEY: mapKey,
    MARKETING_VERSION: manifest.versionName, CURRENT_PROJECT_VERSION: manifest.versionCode,
    DEVELOPMENT_TEAM: team,
  };
  fs.writeFileSync(path.join(host, 'Local.xcconfig'),
    Object.entries(config).map(([key, value]) => `${key} = ${value}\n`).join(''), { mode: 0o600 });
  const assets = path.join(host, 'Assets.xcassets');
  const icons = path.join(assets, 'AppIcon.appiconset');
  fs.mkdirSync(icons, { recursive: true });
  const info = { author: 'xcode', version: 1 };
  fs.writeFileSync(path.join(assets, 'Contents.json'), JSON.stringify({ info }));
  fs.writeFileSync(path.join(icons, 'Contents.json'), JSON.stringify({ info, images: [
    { filename: 'AppIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
  ] }));
  fs.copyFileSync(path.join(root, 'src/app-resources/icons/ios/AppIcon.png'), path.join(icons, 'AppIcon.png'));
  logged('xcodegen', ['generate'], 'generate.log', host);
  console.log('已生成', project);
}

function readPlist(file, input) {
  return JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', file], { input, encoding: 'utf8' }));
}

export function build(manifest, { device, bundle, unsigned, install, release }) {
  const configuration = release ? 'Release' : 'Debug';
  const derived = path.join(output, 'DerivedData');
  const app = path.join(derived, 'Build/Products', configuration + '-iphoneos/AIOLife.app');
  const destination = !unsigned && device ? 'platform=iOS,id=' + device : 'generic/platform=iOS';
  const signing = unsigned ? ['CODE_SIGNING_ALLOWED=NO'] :
    ['-allowProvisioningUpdates', ...(device ? ['-allowProvisioningDeviceRegistration'] : [])];
  console.log('Xcode 正在编译 iOS arm64', configuration);
  fs.rmSync(app, { recursive: true, force: true });
  logged('xcodebuild', ['-project', project, '-scheme', 'AIOLife', '-configuration', configuration,
    '-destination', destination, '-derivedDataPath', derived, '-jobs', '4', ...signing, 'build'], 'xcode.log', host);
  const plist = path.join(app, 'Info.plist');
  const compiled = path.join(app, 'uni-app-x/apps', manifest.appid, 'www');
  if (run('plutil', ['-extract', 'CFBundleIdentifier', 'raw', plist]) !== bundle ||
      run('plutil', ['-extract', 'uniapp-x.appid', 'raw', plist]) !== manifest.appid ||
      readJson(path.join(compiled, 'manifest.json')).id !== manifest.appid ||
      !fs.statSync(path.join(compiled, 'app-service.js')).size) throw new Error('iOS 应用标识或业务资源校验失败');
  run('lipo', [path.join(app, 'AIOLife'), '-verify_arch', 'arm64']);
  for (const name of ['DCloudUniappRuntime', 'DCloudUTSExtAPI', 'DCloudUTSExtCanvas', 'unimoduleAioSecureRandom', 'unimoduleAioExternalLink', 'unimoduleAioTabBar', 'unimoduleAioThemeReveal', 'unimoduleAioDesktopWidget']) {
    run('lipo', [path.join(app, 'Frameworks', name + '.framework', name), '-verify_arch', 'arm64']);
  }
  const extension = path.join(app, 'PlugIns/TodayTime.appex');
  const metadata = readPlist(path.join(extension, 'Info.plist'));
  const appInfo = readPlist(plist);
  const scheme = bundle + '.time';
  if (metadata.CFBundleIdentifier !== scheme || metadata.AIOTimeScheme !== scheme ||
      metadata.NSExtension?.NSExtensionPointIdentifier !== 'com.apple.widgetkit-extension' ||
      !appInfo.CFBundleURLTypes?.some(item => item.CFBundleURLSchemes.includes(scheme)) ||
      appInfo.AIOTimeScheme !== scheme || metadata.CFBundleVersion !== appInfo.CFBundleVersion ||
      !fs.existsSync(path.join(extension, 'Assets.car'))) throw new Error('今日时迹扩展或跳转配置校验失败');
  run('lipo', [path.join(extension, 'TodayTime'), '-verify_arch', 'arm64']);
  if (unsigned) {
    console.log('无签名编译通过，不能直接安装', app);
    return;
  }
  run('codesign', ['--verify', '--deep', '--strict', app]);
  for (const target of [app, extension]) {
    if (!fs.existsSync(path.join(target, 'embedded.mobileprovision'))) throw new Error('缺少真机描述文件');
    const entitlements = execFileSync('codesign', ['-d', '--entitlements', '-', '--xml', target], { stdio: ['ignore', 'pipe', 'ignore'] });
    const signed = readPlist('-', entitlements);
    if (!signed['com.apple.security.application-groups']?.includes('group.' + scheme)) {
      throw new Error('主应用和今日时迹扩展需要签入同一个 App Group');
    }
  }
  const tmp = fs.mkdtempSync(path.join(output, 'package-'));
  try {
    run('ditto', [app, path.join(tmp, 'Payload/AIOLife.app')]);
    run('ditto', ['-c', '-k', '--norsrc', '--keepParent', path.join(tmp, 'Payload'), path.join(tmp, 'local.ipa')]);
    fs.renameSync(path.join(tmp, 'local.ipa'), ipa);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('已生成开发签名包', ipa);
  if (install) {
    logged('xcrun', ['devicectl', 'device', 'install', 'app', '--device', device, app], 'install.log');
    console.log('已安装到指定的 iPhone 或 iPad');
  }
}
