import { babelParse, MagicString, parse, walk } from '@vue/compiler-sfc';

// 仅转换 iOS 构建快照中直接调用的 uni.getWindowInfo()，不改全局 uni 对象。
// 必须在条件编译后解析，跨平台分支可能声明同名变量。
export function bindIOSWindow(source, file, preprocess) {
  if (!source.includes('uni.getWindowInfo(') || file === 'services/ios-window.ts') return source;
  const script = file.endsWith('.uvue') ? parse(source).descriptor.scriptSetup : null;
  if (!script && !file.endsWith('.ts')) return source;
  const code = preprocess(script ? script.content : source);
  if (!code.includes('uni.getWindowInfo(')) return source;
  const ast = babelParse(code, { sourceType: 'module', plugins: ['typescript'] });
  const result = new MagicString(code);
  walk(ast, {
    enter(node) {
      if (node.type !== 'CallExpression' || node.arguments.length) return;
      const ref = node.callee;
      if (ref.type === 'MemberExpression' && !ref.computed && ref.object.name === 'uni' &&
          ref.property.name === 'getWindowInfo') result.overwrite(ref.start, ref.end, 'iosPageWindow');
    },
  });
  if (!result.hasChanged()) return source;
  result.prepend("\nimport { iosPageWindow } from '@/services/ios-window.ts'\n");
  if (!script) return result.toString();
  return source.slice(0, script.loc.start.offset) + result.toString() + source.slice(script.loc.end.offset);
}
