import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { buildSync } from 'esbuild';
import { deferredIconMatcher, splitAnniversaryCatalog } from './anniversary-catalog.mjs';

function packGroup(items, keys) {
  const data = JSON.stringify(keys.map(key => items[key]));
  return [keys, deflateRawSync(data, { level: 9 }).toString('base64')];
}

// 同一组 SVG 共用字典。保留名称和顺序，分类选择器只枚举名称时无需解压。
function packIcons(icons) {
  const blocks = [];
  // 小图标多共享字典，大图标单独成组，限制一次同步解压的 JSON 大小。
  const groupBytes = 32 * 1024;
  let names = [], bytes = 2; // JSON 数组的两个方括号
  for (const name of Object.keys(icons)) {
    const size = Buffer.byteLength(JSON.stringify(icons[name]));
    if (names.length && bytes + 1 + size > groupBytes) {
      blocks.push(packGroup(icons, names));
      names = [];
      bytes = 2;
    }
    bytes += size + (names.length ? 1 : 0);
    names.push(name);
  }
  if (names.length) blocks.push(packGroup(icons, names));
  return blocks;
}

export function weixinIconCatalog() {
  let file;
  return {
    name: 'aio-weixin-icon-catalog',
    enforce: 'pre',
    apply: () => process.env.UNI_PLATFORM === 'mp-weixin',
    configResolved(config) {
      file = path.resolve(config.root, 'src/services/icons/catalog.generated.json').replaceAll('\\', '/');
    },
    resolveId(source, importer) {
      if (source === './catalog.generated.json' && importer?.split('?')[0] === file.replace('.generated.json', '.ts')) {
        return file + '.js';
      }
    },
    load(id) {
      if (id !== file + '.js') return;
      this.addWatchFile(file);
      const { main, extra, symbols } = splitAnniversaryCatalog(JSON.parse(readFileSync(file, 'utf8')));
      const { icons, exercisePresets, ...metadata } = main;
      // 首页也能展示分包里的纪念日。用微信异步分包加载图形，和主包共用解压器。
      if (extra) {
        const directory = packGroup(extra, ['groups', 'library']);
        const blocks = packIcons(extra.glyphs);
        this.emitFile({
          type: 'asset',
          fileName: 'pages/records/anniversary-glyphs.js',
          source: `module.exports=${JSON.stringify({ directory, blocks })};`,
        });
      }
      // 输出独立模块，只打包同步解码所需的代码，避免依赖浏览器或微信的全局 API。
      const contents = `
        import { inflateSync, strFromU8 } from 'fflate';
        import { toByteArray } from 'base64-js';

        function addGroup(target, [names, data]) {
          let values;
          names.forEach((name, index) => {
            Object.defineProperty(target, name, {
              enumerable: true,
              get() {
                if (!values) values = JSON.parse(strFromU8(inflateSync(toByteArray(data))));
                return values[index];
              },
            });
          });
        }
        const catalog = { icons: {}, exercisePresets: ${JSON.stringify(exercisePresets)} };
        catalog.anniversaryGlyphs = {};
        ${deferredIconMatcher(symbols)}
        catalog.installAnniversaryGlyphs = ({ directory, blocks }) => {
          const extra = {};
          addGroup(extra, directory);
          catalog.anniversaryIcons.groups.push(...extra.groups);
          catalog.anniversaryIcons.library = extra.library;
          for (const block of blocks) addGroup(catalog.anniversaryGlyphs, block);
        };
        for (const block of ${JSON.stringify(packIcons(icons))}) addGroup(catalog.icons, block);
        // 来源及许可单独保留，避免未被页面直接引用的字段被构建器裁掉。
        addGroup(catalog, ${JSON.stringify(packGroup(metadata, Object.keys(metadata)))});
        export default catalog;
      `;
      return buildSync({
        stdin: { contents, resolveDir: path.dirname(file) },
        bundle: true, write: false, platform: 'browser', format: 'esm',
        target: 'es2017', minify: true, legalComments: 'eof',
      }).outputFiles[0].text;
    },
  };
}
