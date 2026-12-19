import { readFileSync } from 'node:fs';
import path from 'node:path';

// 构建时从同一个合并目录拆出图库。首屏只需要原有图形、对应的选项和扩展项的识别规则。
export function splitAnniversaryCatalog(catalog) {
  const { anniversaryGlyphs, ...main } = catalog;
  if (!anniversaryGlyphs) return { main, symbols: [] };
  const { base, groups, library } = main.anniversaryIcons;
  const extra = { groups, library, glyphs: anniversaryGlyphs };
  main.anniversaryIcons = { base, groups: [], library: [] };
  const symbols = [...extra.groups, ...library].flatMap(group => group.items)
    .map(item => item.icon).filter(icon => !icon.startsWith('ph.'));
  return { main, extra, symbols };
}

export function deferredIconMatcher(symbols) {
  return `
    const symbols = new Set(${JSON.stringify(symbols)});
    catalog.isDeferredAnniversaryIcon = icon => icon.startsWith('ph.') || symbols.has(icon);
  `;
}

// H5 通过 Vite 动态模块按需加载，原生 App 继续读取完整合并目录。
export function h5AnniversaryCatalog() {
  let file, dev;
  const extraId = '/src/services/icons/anniversary-glyphs.js';
  return {
    name: 'aio-h5-anniversary-catalog',
    enforce: 'pre',
    apply: () => process.env.UNI_PLATFORM === 'h5',
    configResolved(config) {
      dev = config.command === 'serve';
      file = path.resolve(config.root, 'src/services/icons/catalog.generated.json').replaceAll('\\', '/');
    },
    resolveId(source, importer) {
      if (dev && source.split('?')[0] === extraId) return extraId;
      if (source === './catalog.generated.json' && importer?.split('?')[0] === file.replace('.generated.json', '.ts')) {
        return file + '.js';
      }
    },
    load(id) {
      if (id !== file + '.js' && id !== extraId) return;
      this.addWatchFile(file);
      const { main, extra, symbols } = splitAnniversaryCatalog(JSON.parse(readFileSync(file, 'utf8')));
      const source = `export default ${JSON.stringify(extra)};`;
      if (id === extraId) return source;
      // 使用带内容指纹的资源地址。用户点重试时改变 URL，绕开浏览器缓存的失败模块。
      const url = dev ? JSON.stringify(extraId) : 'import.meta.ROLLUP_FILE_URL_' + this.emitFile({
        type: 'asset', name: 'anniversary-glyphs.js', source,
      });
      return `
        const catalog = ${JSON.stringify(main)};
        catalog.anniversaryGlyphs = {};
        ${deferredIconMatcher(symbols)}
        let attempts = 0;
        catalog.loadAnniversaryGlyphs = async () => {
          const url = ${url} + (attempts ? '?retry=' + attempts : '');
          attempts++;
          const { default: extra } = await import(/* @vite-ignore */ url);
          Object.assign(catalog.anniversaryGlyphs, extra.glyphs);
          catalog.anniversaryIcons.groups.push(...extra.groups);
          catalog.anniversaryIcons.library = extra.library;
        };
        export default catalog;
      `;
    },
  };
}
