// 只处理构建快照里登记过的简单类，保留未转换的媒体查询和第三方样式。
export function nativeLayoutCss(files, platform = 'app-android') {
  return {
    postcssPlugin: 'aio-native-layout',
    Once(root, { result }) {
      const file = result.opts.from?.split('?')[0].replaceAll('\\', '/');
      const key = file?.match(/(?:^|\/)((?:pages|components)\/.+\.uvue)$/)?.[1];
      if (!key || !Object.hasOwn(files, key)) return;
      const converted = new Set(files[key]);
      if (platform === 'app-ios') {
        root.walkAtRules('media', rule => {
          if (converted.has('@media ' + rule.params)) rule.remove();
        });
      }
      for (const rule of root.nodes) {
        if (rule.type !== 'rule' || !rule.selectors.every(selector => /^\.[\w-]+$/.test(selector))) continue;
        if (platform === 'app-ios') {
          rule.walkDecls('overflow-wrap', decl => {
            if (!['anywhere', 'break-word'].includes(decl.value)) return;
            if (rule.nodes.some(node => node.prop === 'word-break')) decl.remove();
            else { decl.prop = 'word-break'; decl.value = 'break-all'; }
          });
          rule.walkDecls('text-decoration', decl => {
            if (['line-through', 'underline', 'none'].includes(decl.value)) decl.prop = 'text-decoration-line';
          });
        }
        if (platform === 'app-ios' && rule.selector === '.ui-page-inset') {
          // 横屏时仅扣除屏幕两侧安全区，间距仍由 spacing.scss 提供。
          rule.walkDecls('padding', decl => {
            for (const side of ['left', 'right']) {
              decl.cloneAfter({ prop: 'padding-' + side, value: `calc(${decl.value} + env(safe-area-inset-${side}))` });
            }
          });
        }
        if (platform === 'app-android' || platform === 'app-ios') {
          // Vapor 丢弃百分比 min/max-width，但能解析包含长度单位的 calc。
          // 在 Sass 之后转换，避免单一百分比表达式被提前折叠。
          rule.walkDecls(/^(?:max|min)-width$/, decl => {
            if (/^\d+(?:\.\d+)?%$/.test(decl.value)) decl.value = `calc(${decl.value} - 0px)`;
          });
          // Vapor 忽略 baseline 时，小单位会跑到大数字的顶端。按行底对齐更接近原排版。
          rule.walkDecls('align-items', decl => {
            if (decl.value === 'baseline') decl.value = 'flex-end';
            else if (decl.value === 'start' || decl.value === 'end') decl.value = 'flex-' + decl.value;
          });
        }
        if (!rule.selectors.every(selector => converted.has(selector))) continue;
        rule.walkDecls(/^(?:row-|column-)?gap$/, decl => {
          if (decl.value.split(/\s+/).every(value => /^(?:0|\d+(?:\.\d+)?px)$/.test(value))) decl.remove();
        });
      }
    },
  };
}
