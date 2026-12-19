// 只消费模板转换器登记的简单类和像素间距。媒体查询、动态单位和第三方样式留给原编译器。
export function nativeLayoutCss(files) {
  return {
    postcssPlugin: 'aio-native-layout',
    Once(root, { result }) {
      const file = result.opts.from?.split('?')[0].replaceAll('\\', '/');
      const key = file?.match(/(?:^|\/)((?:pages|components)\/.+\.uvue)$/)?.[1];
      if (!key || !Object.hasOwn(files, key)) return;
      const converted = new Set(files[key]);
      for (const rule of root.nodes) {
        if (rule.type !== 'rule' || !rule.selectors.every(selector => converted.has(selector))) continue;
        rule.walkDecls(/^(?:row-|column-)?gap$/, decl => {
          if (decl.value.split(/\s+/).every(value => /^(?:0|\d+(?:\.\d+)?px)$/.test(value))) decl.remove();
        });
      }
    },
  };
}
