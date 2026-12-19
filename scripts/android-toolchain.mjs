import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 项目专用的本机路径只加载到 App 构建进程，已有环境变量优先。
const localEnv = new URL('../.env.android.local', import.meta.url);
if (existsSync(localEnv)) process.loadEnvFile(localEnv);

export const hxRoot = process.env.AIO_HBUILDERX_ROOT || '/Applications/HBuilderX.app/Contents/HBuilderX';
export const vaporSdk = process.env.AIO_ANDROID_VAPOR_SDK || path.join(os.homedir(), 'Android/uni-app-x-vapor-5.39');
export const coreSha256 = '1cf4c3f5d897da8bbc13137a0799413b256c694ece1f0980a02df57a5ec94f5c';

export function assertVaporVersion(manifest) {
  const x = manifest['uni-app-x'];
  if (x?.vapor !== true || x.compilerVersion !== '5.39' || x.compilerRuleVersion !== 2) {
    throw new Error('Android 资源必须使用 5.39 Vapor 编译器及字节码规则 2');
  }
}

// 5.39 SDK 的 wrapper 指向 9.2.1-all，随附校验值与该发行包不符。
// https://downloads.gradle.org/distributions/gradle-9.2.1-all.zip.sha256
export function gradleWrapperProperties(source) {
  const url = source.match(/^distributionUrl=(.+)$/m)?.[1];
  if (url !== 'https\\://mirrors.cloud.tencent.com/gradle/gradle-9.2.1-all.zip'
      || !/^distributionSha256Sum=[a-f0-9]{64}$/m.test(source)) {
    throw new Error('Gradle 发行地址或校验配置发生变化，请核对 5.39 SDK');
  }
  return source.replace(/^distributionSha256Sum=.+$/m,
    'distributionSha256Sum=f86344275d1b194688dd330abf9f6f2344cd02872ffee035f2d1ea2fd60cf7f3');
}
