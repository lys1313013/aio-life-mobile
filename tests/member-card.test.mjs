import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const themes = require('../src/theme.json');
const folder = resolve('src/pages/member/services');
const source = readFileSync(folder + '/member-card.ts', 'utf8');
const channels = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16)).join(', ');

for (const target of ['h5', 'mp-weixin', 'app-android', 'app-ios']) {
  const app = target.startsWith('app-');
  const context = initScopedPreContext(app ? 'app' : target, {}, app ? target : undefined, true).preUVueContext;
  const bundle = buildSync({
    stdin: { contents: preprocess(source, context, { type: 'js' }), loader: 'ts', resolveDir: folder },
    bundle: true, format: 'esm', write: false,
  });
  const { memberCardStyle } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

  test(target + ' 优先使用接口图标色，深浅主题下黑白品牌色与用户黑色配色分开处理', () => {
    for (const dark of [false, true]) {
      const gradient = (icon, record) => memberCardStyle(icon, record, dark).backgroundImage;
      const brand = gradient('#4086FF', '#abcdef');
      assert.ok(brand.startsWith(app ? 'linear-gradient' : 'radial-gradient'));
      assert.ok(brand.includes('rgba(64, 134, 255, ' + (dark ? 0.25 : 0.2) + ')'));
      const neutral = channels((dark ? themes.dark : themes.light).secondaryTextColor);
      assert.ok(gradient('#000000', '#abcdef').includes('rgba(' + neutral + ', 0.18)'));
      assert.ok(gradient(null, '#000000').includes('rgba(0, 0, 0, '));
    }
  });

  test(target + ' 缺失或非法的图标色回退到记录色，两者均无效时使用主题表面色', () => {
    for (const invalid of [null, '', '#abc', 'red', 'url(test)', '#zzzzzz', 123]) {
      assert.ok(memberCardStyle(invalid, '#123456', false).backgroundImage.includes('rgba(18, 52, 86, '));
      assert.deepEqual(memberCardStyle(invalid, invalid, false), {});
    }
  });
}
