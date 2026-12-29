import { defineConfig, loadEnv } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';
import manifest from './src/manifest.json';
import { weixinSubpackageVendors } from './scripts/weixin-subpackage-vendors.mjs';
import { weixinSharedServices } from './scripts/weixin-shared-services.mjs';
import { weixinNextTick } from './scripts/weixin-next-tick.mjs';
import { h5AnniversaryCatalog } from './scripts/anniversary-catalog.mjs';
import { weixinIconCatalog } from './scripts/weixin-icon-catalog.mjs';
import { appVendors } from './scripts/app-vendors.mjs';
import { chartRuntime } from './scripts/chart-runtime.mjs';
import { weixinOutput } from './scripts/weixin-output.mjs';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.AIO_API_PROXY_TARGET || 'http://127.0.0.1:45678';
  // Freeze the package timestamp at build time, independent of the build host's timezone.
  const buildTime = command === 'build' && process.env.NODE_ENV === 'production'
    ? new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
    : '';
  return {
    define: {
      'import.meta.env.VITE_APP_BUILD_TIME': JSON.stringify(buildTime),
      'import.meta.env.VITE_APP_SLOGAN': JSON.stringify(manifest.description),
    },
    plugins: [weixinNextTick(), h5AnniversaryCatalog(), weixinIconCatalog(), weixinSharedServices(), weixinSubpackageVendors(), appVendors(), chartRuntime(), uni(), weixinOutput()],
    // Compile object rest/spread before DevTools Babel; its helper modules are
    // otherwise missing from lazy-loaded subpackages. Keep other targets intact.
    ...(process.env.UNI_PLATFORM === 'mp-weixin' ? {
      build: { target: 'es2017' },
    } : {}),
    server: {
      // SDK、测试报告和临时工程会批量写入 HTML 与 tsconfig，避免触发 H5 重载和缓存清空。
      watch: { ignored: ['**/artifacts/**'] },
      proxy: {
        '/leetcode-api': {
          target: 'https://leetcode.cn', changeOrigin: true,
          rewrite: path => path.replace(/^\/leetcode-api/, ''),
          configure: proxy => proxy.on('proxyReq', (proxyReq, request) => {
            proxyReq.setHeader('Referer', 'https://leetcode.cn/');
            proxyReq.setHeader('Origin', 'https://leetcode.cn');
            if (request.headers['x-leetcode-cookie']) proxyReq.setHeader('Cookie', request.headers['x-leetcode-cookie']);
            proxyReq.removeHeader('x-leetcode-cookie');
          }),
        },
        // 和生产网关使用同一条 Java 插画路径，不携带业务凭据。
        '/assets/home-scenes/': {
          target: apiTarget, changeOrigin: true,
          rewrite: path => '/api' + path,
          configure: proxy => proxy.on('proxyReq', request => {
            request.removeHeader('authorization');
            request.removeHeader('cookie');
          }),
        },
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
