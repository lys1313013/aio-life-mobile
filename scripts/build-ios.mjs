import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { prepareSdk, generate, build } from './ios-native.mjs';
import { root, output, prepareResources } from './ios-resources.mjs';

const localEnv = path.join(root, '.env.ios.local');
if (fs.existsSync(localEnv)) process.loadEnvFile(localEnv);
const { values: flags } = parseArgs({ options: {
  prepare: { type: 'boolean' }, unsigned: { type: 'boolean' }, install: { type: 'boolean' },
  release: { type: 'boolean' }, device: { type: 'string' }, help: { type: 'boolean' },
} });
const team = process.env.AIO_IOS_TEAM_ID || '';
const bundle = process.env.AIO_IOS_BUNDLE_ID || 'com.lys1313013.aiolife';
const device = flags.device || process.env.AIO_IOS_DEVICE_UDID;

function preflight() {
  if (process.platform !== 'darwin') throw new Error('iOS 本地打包需要 macOS、Xcode 和 XcodeGen');
  if (flags.install && (flags.prepare || flags.unsigned)) throw new Error('安装必须使用已签名的真机包');
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundle)) throw new Error('AIO_IOS_BUNDLE_ID 格式错误');
  if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('AIO_IOS_TEAM_ID 应为 10 位大写字母或数字');
  if (!flags.prepare && !flags.unsigned && !team) {
    throw new Error('请在 .env.ios.local 设置 AIO_IOS_TEAM_ID，或用 npm run build:ios -- --unsigned 验证编译');
  }
  if ((flags.install && !device) || (device && !/^(?:[a-f\d]{8}-[a-f\d]{16}|[a-f\d]{40})$/i.test(device))) {
    throw new Error('请用 --device 指定 iPhone 或 iPad 的硬件 UDID，见 Xcode 设备详情的 Identifier');
  }
  execFileSync('xcrun', ['--sdk', 'iphoneos', '--show-sdk-version']);
  try { execFileSync('xcodegen', ['--version']); } catch { throw new Error('缺少 XcodeGen，请执行 brew install xcodegen'); }
}

function main() {
  if (flags.help) {
    console.log('npm run prepare:ios | build:ios | install:ios [-- --unsigned | --device <UDID>] [--release]');
    return;
  }
  preflight();
  fs.mkdirSync(output, { recursive: true });
  // HBuilderX 按 AppID 复用项目，和 build-android.mjs 使用同一把锁。
  const lock = path.join(root, 'artifacts/android/.build-android.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  try { fs.mkdirSync(lock); } catch (error) {
    if (error.code === 'EEXIST') throw new Error('App 工程正在打包中，请等待本次 Android 或 iOS 打包结束');
    throw error;
  }
  try {
    prepareSdk();
    const manifest = prepareResources(flags.release);
    generate(manifest, { team, bundle });
    if (!flags.prepare) build(manifest, { ...flags, device, bundle });
  } finally {
    fs.rmdirSync(lock);
  }
}

try { main(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
