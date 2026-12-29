import { prepareTimeWidget } from './android-widget.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareNativeComponents } from './prepare-native-layout.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const ios = process.argv.includes('--ios');
// Android 工具链会加载 .env.android.local，必须在读取 manifest 配置前引入。
const android = ios ? null : await import('./prepare-android-runtime.mjs');
const stage = path.join(root, 'artifacts/android/AIO-Life-App');
const manifestPath = path.join(stage, 'manifest.json');
const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8'));
manifest.appid = process.env.AIO_DCLOUD_APP_ID || previous.appid || '';
// Native SDK keys stay in the ignored App snapshot or build environment, never source control.
for (const [platform, variable] of [
  ['app-android', 'AIO_TENCENT_MAP_ANDROID_KEY'],
  ['app-ios', 'AIO_TENCENT_MAP_IOS_KEY'],
]) {
  const map = manifest[platform].distribute.modules['uni-map'].tencent;
  map.key = process.env[variable] || previous[platform]?.distribute?.modules?.['uni-map']?.tencent?.key || '';
}

fs.mkdirSync(stage, { recursive: true });
// Rebuild the source snapshot without deleting the local signing/build settings.
for (const entry of fs.readdirSync(path.join(root, 'src'))) {
  if (['manifest.json', 'project.config.json', 'project.private.config.json', '.hbuilderx', 'unpackage'].includes(entry)) continue;
  const destination = path.join(stage, entry);
  fs.rmSync(destination, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'src', entry), destination, { recursive: true });
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
android?.prepareAndroidRuntime(stage);
if (!ios) prepareTimeWidget(stage);
const { buttons, layouts, gaps } = prepareNativeComponents(stage, ios ? 'app-ios' : 'app-android');
fs.writeFileSync(path.join(stage, 'native-layout.json'), JSON.stringify(gaps));
console.log(`App 自定义按钮已适配：${buttons} 个组件/页面，原生布局已适配：${layouts} 个组件/页面`);
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ ...pkg, scripts: {} }, null, 2) + '\n');
// pages/profile/about imports ../../../package.json in the original src layout.
fs.writeFileSync(path.join(stage, '../package.json'), JSON.stringify(pkg, null, 2) + '\n');
const modules = path.join(stage, 'node_modules');
if (!fs.existsSync(modules)) fs.symlinkSync(path.join(root, 'node_modules'), modules, 'dir');
const envFile = path.join(root, '.env.local');
const publicEnv = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').split(/\r?\n/)
  .filter(line => /^VITE_(?:API_BASE_URL|WEB_API_BASE_URL|HOME_SCENE_ORIGIN)=/.test(line)).join('\n') : '';
fs.writeFileSync(path.join(stage, '.env.local'), publicEnv + '\n');
// 与原生工程读取同一份清单，业务代码只需要知道内嵌地图是否可用。
const iosMapConfigured = !!manifest['app-ios'].distribute.modules['uni-map'].tencent.key.trim();
fs.writeFileSync(path.join(stage, 'vite.config.js'), `import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';
import { appVendors } from '../../../scripts/app-vendors.mjs';
import { nativeLayoutCss } from '../../../scripts/native-layout-css.mjs';
import gaps from './native-layout.json';
import manifest from './manifest.json';
export default defineConfig({
  plugins: [appVendors(), uni()],
  css: { postcss: { plugins: [nativeLayoutCss(gaps, '${ios ? 'app-ios' : 'app-android'}')] } },
  // ECharts 在无 window 的开发运行时通过 global 读取默认渲染器。
  define: {
    global: 'globalThis',
    'import.meta.env.VITE_APP_SLOGAN': JSON.stringify(manifest.description),
    'import.meta.env.VITE_IOS_MAP_CONFIGURED': JSON.stringify('${iosMapConfigured ? '1' : '0'}'),
    'import.meta.env.VITE_APP_BUILD_TIME': JSON.stringify(new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')),
  },
});
`);
console.log(`HBuilderX App 工程已准备：${stage}`);
if (!manifest.appid) console.log('首次打包请在该工程 manifest.json 的 HBuilderX 可视化界面获取 DCloud AppID。');
