import fs from 'node:fs';
import path from 'node:path';
import { host, readJson, root } from './ios-resources.mjs';

// WidgetKit 运行在独立进程里。构建时复用首页的图标目录、主题、间距和排版。
export function prepareWidget() {
  const read = name => readJson(path.join(root, 'src', name));
  const theme = read('theme.json');
  const spacing = read('styles/spacing.json');
  const { roles } = read('styles/typography.json');
  const { icons, sources } = read('services/icons/catalog.generated.json');
  const catalog = path.join(host, 'TimeIcons.xcassets');
  fs.rmSync(catalog, { recursive: true, force: true });
  fs.mkdirSync(catalog, { recursive: true });
  const info = { version: 1, author: 'xcode' };
  fs.writeFileSync(path.join(catalog, 'Contents.json'), JSON.stringify({ info }));
  for (const [key, item] of Object.entries(icons)) {
    if (!/^[a-z0-9-]+:[a-z0-9-]+$/.test(key)) throw new Error('组件图标名无效 ' + key);
    const name = key.replace(':', '_');
    const dir = path.join(catalog, name + '.imageset');
    fs.mkdirSync(dir);
    const box = [item.left || 0, item.top || 0, item.width, item.height].join(' ');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="${box}">${item.body.replaceAll('currentColor', '#000000')}</svg>`;
    fs.writeFileSync(path.join(dir, 'glyph.svg'), svg);
    fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({
      info, images: [{ idiom: 'universal', filename: 'glyph.svg' }], properties: { 'template-rendering-intent': 'template' },
    }));
  }
  fs.writeFileSync(path.join(host, 'IconLicenses.json'), JSON.stringify(sources));
  const tokens = ['import SwiftUI', 'enum TimeStyle {'];
  for (const key of ['card', 'inline', 'detail', 'micro', 'compactRowMin', 'modalActionMin', 'controlMin', 'hairline']) {
    tokens.push(`    static let ${key}: CGFloat = ${spacing[key]}`);
  }
  for (const [key, role] of Object.entries({ heading: 'card-title', body: 'body', label: 'label-strong',
    total: 'body-strong', metric: 'metric-compact', caption: 'caption', annotation: 'timeline-small', axis: 'chart-label' })) {
    const { size, weight, lineHeight } = roles[role];
    tokens.push(`    static let ${key} = Font.system(size: ${size}, weight: .${weight >= 500 ? 'medium' : 'regular'})`);
    tokens.push(`    static let ${key}Height: CGFloat = ${lineHeight}`);
  }
  for (const key of ['navigationColor', 'accentColor', 'infoColor', 'secondaryTextColor', 'surfaceColor', 'skeletonColor', 'backgroundColor']) {
    tokens.push(`    static let ${key} = WidgetInk.pair("${theme.light[key]}", "${theme.dark[key]}")`);
  }
  fs.writeFileSync(path.join(host, 'Widgets', 'TimeStyle.swift'), [...tokens, '}', ''].join('\n'));
}
