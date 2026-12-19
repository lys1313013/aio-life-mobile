// uni-mp-vue 5.39 在 setData 回执中清理 pendingMPInstances。
// 微信销毁页面或组件后可能不再回执，后续所有页面的 nextTick 都会等待这些旧实例。
export function weixinNextTick() {
  let applied = false;
  const review = '请复核 @dcloudio/uni-mp-vue 的微信 nextTick 和卸载逻辑，若上游已修复则移除此插件';
  return {
    name: 'aio-weixin-next-tick',
    enforce: 'pre',
    apply: () => process.env.UNI_PLATFORM === 'mp-weixin',
    transform(code, id) {
      if (!/\/@dcloudio\/uni-mp-vue\/dist(?:-x)?\/vue\.runtime\.esm\.js$/.test(id.split('?')[0].replaceAll('\\', '/'))) return;
      const unmount = 'instance.isUnmounted = true;';
      const callback = 'ctx.__next_tick_callbacks.push(() => {\n    if (fn) {';
      if (![unmount, callback, 'pendingMPInstances.delete(instance);', 'function flushCallbacks(instance) {']
        .every(marker => code.split(marker).length === 2)) throw new Error(review);
      applied = true;
      return {
        code: code
          // 卸载钩子执行完再释放已经在等待的 Promise。已销毁视图的模板引用等回调不能再运行。
          .replace(callback, callback.replace('if (fn)', 'if (fn && !instance.isUnmounted)'))
          .replace(unmount, `${unmount}
    instance.ctx.__next_tick_pending = false;
    pendingMPInstances.delete(instance);
    flushCallbacks(instance);`),
        map: null,
      };
    },
    generateBundle() {
      if (!applied) throw new Error(review);
    },
  };
}
