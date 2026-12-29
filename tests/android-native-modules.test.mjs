import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from '@vue/compiler-dom';
import { androidHookClasses, androidModulePlan } from '../scripts/android-native-modules.mjs';
import { assertAndroidStyles } from '../scripts/check-android-styles.mjs';

test('Android Vapor selects form, debug WebSocket and both Canvas archives', () => {
  const modules = androidModulePlan(`
    vue.resolveComponent("input");
    uni.connectSocket({ url: socketUrl });
    vue.resolveComponent("canvas");
  `, {});
  for (const name of ['uni-form', 'uni-websocket', 'uni-canvas-dom2', 'uni-canvas-component']) {
    assert.ok(modules.includes(name), name);
  }
  assert.ok(!modules.includes('uni-oauth'));
});

test('Android Vapor resolves host components and preserves declared SDK dependencies', () => {
  const modules = androidModulePlan(`
    vue.resolveComponent('swiper');
    uni["scanCode"]();
  `, {
    'app-android': { distribute: { modules: { 'uni-map': {}, 'uni-websocket': {} } } },
  });
  for (const name of ['ext-component', 'uni-scanCode', 'uni-barcode-scanning', 'uni-camera',
    'uni-map-tencent', 'uni-websocket']) {
    assert.ok(modules.includes(name), name);
  }
  assert.equal(modules.length, new Set(modules).size);
  assert.deepEqual(androidHookClasses(modules), ['uts.sdk.modules.DCloudUniBarcodeScanning.AppHookProxy']);
});

test('Android 宿主仅装载实际打包模块的 UTS 生命周期回调', () => {
  assert.deepEqual(androidHookClasses(androidModulePlan('', {})), []);
  assert.deepEqual(androidHookClasses(androidModulePlan('uni.openDocument({}); uni.shareWithSystem({});', {})), [
    'uts.sdk.modules.DCloudUniShareWithSystem.ShareWithSystemHook',
    'uts.sdk.modules.DCloudUniOpenDocument.UniOpenDocumentHookProxy',
  ]);
});

test('年度报告的配乐和保存操作启用本地音频与相册模块', () => {
  const modules = androidModulePlan('uni.createInnerAudioContext(); uni.saveImageToPhotosAlbum({});', {});
  assert.ok(modules.includes('uni-createInnerAudioContext'));
  assert.ok(modules.includes('uni-media'));
  assert.ok(!modules.includes('uni-getBackgroundAudioManager'));
});

test('Android Vapor rejects nullish results in compiled dynamic style bindings', () => {
  assert.throws(() => assertAndroidStyles(`
    vue.setSharedDataStyle(row, 8, bucket ? heat(bucket) : void 0);
    vue.setSharedDataStyle(layer, 48, preview ? revealStyle : null);
  `), /app-service\.js:2\napp-service\.js:3/);
  assert.throws(() => assertAndroidStyles('vue.setSharedDataStyle(layer, 48, undefined)'), /app-service\.js:1/);
  assert.doesNotThrow(() => assertAndroidStyles(`
    vue.setSharedDataStyle(layer, 48, preview ? revealStyle : {});
    vue.setSharedDataStyle(row, 8, cellColor(answer !== void 0));
    vue.setSharedData(layer, 9, undefined);
  `));
});

test('MobileButton 在 Android Vapor 的动态样式只传递对象，主操作使用主题前景和底色', () => {
  const source = readFileSync(new URL('../src/components/MobileButton.uvue', import.meta.url), 'utf8');
  const bindings = new Map();
  function visit(node) {
    const name = node.props?.find(prop => prop.name === 'class')?.value.content.split(' ')[0];
    if (name) {
      const style = node.props.find(prop => prop.name === 'bind' && prop.arg?.content === 'style');
      // 只有 class 的节点不会向 Vapor 传动态样式。若恢复绑定，仍须校验实际结果。
      bindings.set(name, style && new Function('quietPill', 'primaryPill', 'ghostDanger',
        'backgroundColor', 'foregroundColor', 'filled', 'isCompact', 'return (' + style.exp.content + ')'));
    }
    for (const child of node.children || []) visit(child);
  }
  visit(parse(source.split('<template>')[1].split('</template>')[0]));
  const render = (quiet, primary, danger, filled = false) => {
    const styles = new Map();
    for (const [name, evaluate] of bindings) {
      if (!evaluate) continue;
      const value = evaluate(quiet, primary, danger, 'bg', 'text', primary || filled, true);
      assert.ok(value && typeof value === 'object', name + ' 的动态样式须为对象');
      styles.set(name, value);
    }
    return [styles.get('mobile-button-compact-surface'), styles.get('mobile-button-label')];
  };
  assert.ok(bindings.has('mobile-button-spinner'));
  assert.deepEqual(render(false, false, false), [{ backgroundColor: 'bg' }, {}]);
  assert.deepEqual(render(false, false, false, true), [{ backgroundColor: 'bg' }, { color: 'text' }]);
  assert.deepEqual(render(true, false, false), [{}, { color: 'text' }]);
  assert.deepEqual(render(false, true, false), [
    { backgroundColor: 'bg', borderColor: 'bg' },
    { color: 'text' },
  ]);
  assert.deepEqual(render(false, false, true), [{ backgroundColor: 'bg' }, { color: 'text' }]);
});
