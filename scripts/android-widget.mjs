import fs from 'node:fs';
import path from 'node:path';

const plugin = 'uni_modules/aio-desktop-widget/utssdk/app-android';

export function prepareTimeWidget(stage) {
  const read = name => JSON.parse(fs.readFileSync(path.join(stage, name), 'utf8'));
  const theme = read('theme.json');
  const spacing = read('styles/spacing.json');
  const { roles } = read('styles/typography.json');
  const res = path.join(stage, plugin, 'res');
  function values(directory, entries) {
    const folder = path.join(res, directory);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'aio_time_tokens.xml'), '<resources>\n' + entries.join('\n') + '\n</resources>\n');
  }
  const styles = [
    ['Heading', 'card-title', 'navigationColor'], ['Value', 'body-strong', 'accentColor'],
    ['Body', 'body', 'navigationColor'], ['Caption', 'caption', 'secondaryTextColor'],
    ['Time', 'time-value', 'navigationColor'],
    ['Label', 'label-strong', 'navigationColor'], ['Primary', 'body-strong', 'surfaceColor'],
    ['Option', 'label', 'navigationColor'],
  ].map(([name, role, color]) => {
    const { size, weight, lineHeight } = roles[role];
    return `<style name="AioWidget${name}">
      <item name="android:layout_width">wrap_content</item>
      <item name="android:layout_height">wrap_content</item>
      <item name="android:maxLines">1</item>
      <item name="android:ellipsize">end</item>
      <item name="android:textSize">${size}sp</item>
      <item name="android:lineHeight">${lineHeight}sp</item>
      <item name="android:fontFamily">${weight >= 500 ? 'sans-serif-medium' : 'sans-serif'}</item>
      <item name="android:textColor">@color/aio_${color}</item>
    </style>`;
  });
  const dims = ['card', 'controlMin', 'inline', 'detail', 'compactRowMin',
    'form', 'modal', 'overlayBlock', 'hairline', 'modalActionMin', 'tabBarIcon']
    .map(key => `<dimen name="aio_${key}">${spacing[key]}dp</dimen>`);
  for (const [key, role] of [['axis', 'chart-label'], ['annotation', 'timeline-small'], ['total', 'body-strong'], ['wheelNumber', 'metric']]) {
    dims.push(`<dimen name="aio_${key}">${roles[role].size}sp</dimen>`);
  }
  const colors = mode => ['navigationColor', 'accentColor', 'infoColor', 'secondaryTextColor', 'surfaceColor', 'skeletonColor', 'backgroundColor']
    .map(key => `<color name="aio_${key}">${theme[mode][key]}</color>`);
  values('values', [...styles, ...dims, ...colors('light')]);
  values('values-night', colors('dark'));
  // 组件进程不加载 Vapor，从同一图标目录生成只读 SVG 索引，不在运行时下载图标。
  const raw = path.join(res, 'raw');
  fs.mkdirSync(raw, { recursive: true });
  const { icons, sources } = read('services/icons/catalog.generated.json');
  fs.writeFileSync(path.join(raw, 'aio_time_icons.json'), JSON.stringify({ icons, sources }));
  // 选择器预览使用固定示例，不向实际实例或业务接口注入模拟数据。
  const layout = path.join(res, 'layout/aio_time_widget.xml');
  const preview = fs.readFileSync(layout, 'utf8')
    .replace('android:id="@+id/aio_time_gap"', 'android:id="@+id/aio_time_gap" android:text="7h11m ＋"')
    .replace('android:id="@+id/aio_time_chart"', 'android:id="@+id/aio_time_chart" android:src="@drawable/aio_time_preview_chart"')
    .replace('android:id="@+id/aio_time_icon"', 'android:id="@+id/aio_time_icon" android:visibility="gone"')
    .replace('android:orientation="vertical" android:gravity="center_vertical" />',
      'android:orientation="vertical" android:gravity="center_vertical">' +
      ['08:00    35m', '07:40    20m', '07:25    15m', '07:10    15m'].map((text, index) =>
        `<TextView style="@style/AioWidget${index % 2 ? 'Caption' : 'Value'}" android:layout_height="0dp" android:layout_weight="1" android:gravity="center_vertical" android:text="${text}" />`
      ).join('') + '</LinearLayout>');
  fs.writeFileSync(path.join(res, 'layout/aio_time_preview.xml'), preview);
}

// 离线宿主只复制编译后的 index.kt，另合入混编源码、插件清单与资源。
export function installTimeWidget(stage, main, templates) {
  const dir = path.join(stage, plugin);
  const manifest = path.join(main, 'AndroidManifest.xml');
  const tags = fs.readFileSync(path.join(dir, 'AndroidManifest.xml'), 'utf8').match(/<application>([\s\S]*?)<\/application>/)?.[1];
  if (!tags) throw new Error('时迹桌面组件清单不完整');
  fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8').replace('</application>', () => tags + '</application>'));
  fs.cpSync(path.join(dir, 'res'), path.join(main, 'res'), { recursive: true });
  const java = path.join(main, 'java');
  fs.mkdirSync(java, { recursive: true });
  for (const file of fs.readdirSync(dir).filter(file => file.endsWith('.kt') && file !== 'index.kt')) {
    fs.copyFileSync(path.join(dir, file), path.join(java, file));
  }
  fs.copyFileSync(path.join(templates, 'WidgetApplication.kt'), path.join(java, 'WidgetApplication.kt'));
}
