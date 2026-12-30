// 从相邻 Web 仓库的本地图标集合提取实际使用的图形；生成物随 mobile 提交，构建无需 Web 仓库。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// 独立生成手绘底栏时不读取相邻 Web 仓库。
if (process.argv.includes('--tabs-only')) {
  await import('./generate-tab-icons.mjs')
  process.exit(0)
}

const webIcons = resolve(root, '../aio-life-front/packages/@core/base/icons/src/local-icons/generated')
// 分类选择器和动态菜单也可引用这些图标，不能只依赖页面上的静态引用。
const names = new Set([
  'ant-design:clear-outlined', 'ant-design:edit-outlined', 'ant-design:sync-outlined',
  'ant-design:import-outlined', 'ant-design:tags-outlined', 'ant-design:unlock-outlined',
  'ant-design:zoom-in-outlined', 'ant-design:zoom-out-outlined',
  'ant-design:border-outlined', 'ant-design:check-square-filled', 'ant-design:check-square-outlined',
  'ant-design:check-circle-outlined', 'ant-design:clock-circle-outlined', 'ant-design:loading-outlined',
])
// 保留公共操作图标集合中的导航图形；底栏使用独立手绘源文件。
const tabs = { 'home-house': 'lucide:house', time: 'lucide:clock', life: 'lucide:layout-grid', profile: 'lucide:user' }
for (const name of Object.values(tabs)) names.add(name)
function scan(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) scan(path)
    else if (entry.name.endsWith('.uvue')) {
      for (const match of readFileSync(path, 'utf8').matchAll(/\b(?:ant-design|lucide):[a-z0-9-]+/g)) names.add(match[0])
    }
  }
}
scan(resolve(root, 'src'))
const icons = {}, sources = []
for (const prefix of ['ant-design', 'lucide']) {
  const collection = JSON.parse(readFileSync(resolve(webIcons, prefix + '.json'), 'utf8'))
  sources.push({ prefix, author: collection.info.author, license: collection.info.license })
  for (const name of [...names].sort().filter(name => name.startsWith(prefix + ':'))) {
    const key = name.slice(prefix.length + 1)
    // 当前用到的图标均是原始图形；遇到未知名称或别名必须显式处理，避免生成空白图标。
    const icon = collection.icons[key]
    if (!icon) throw new Error('Web 图标不存在或需要解析别名: ' + name)
    icons[name] = { body: icon.body, width: icon.width || collection.width || 24, height: icon.height || collection.height || 24 }
  }
}
// 喜爱度展示和编辑共用圆润心形，未选中时只描边。
const ratingHeart = 'M12 21.5C10.9 21.5 1.3 14.4 1.3 8.3C1.3 2 8.9 0.1 12 5C15.1 0.1 22.7 2 22.7 8.3C22.7 14.4 13.1 21.5 12 21.5Z'
icons['aio:heart-filled'] = {
  width: 24,
  height: 24,
  body: `<path fill="currentColor" d="${ratingHeart}"/>`,
}
icons['aio:heart-outlined'] = {
  width: 24,
  height: 24,
  body: `<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="${ratingHeart}"/>`,
}
// 移动端自绘的方框编辑图标，20px 显示时框线中心位于 2.5px 和 17.5px。
icons['aio:edit-square'] = {
  width: 24,
  height: 24,
  body: '<path fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" d="' +
    'M12.5 3H5.5A2.5 2.5 0 0 0 3 5.5v13A2.5 2.5 0 0 0 5.5 21h13a2.5 2.5 0 0 0 2.5-2.5v-7' +
    'M8.5 15.5l3.4-.9 9.25-9.25a1.77 1.77 0 0 0-2.5-2.5L9.4 12.1Z"/>',
}
// 搜索图形占 20px，镜圈外径 17.3px，手柄从圆周的 45° 位置起笔。
icons['aio:search'] = {
  width: 22,
  height: 22,
  body: '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
    '<circle cx="9.65" cy="9.65" r="7.85"/><path d="M15.2 15.2L20.2 20.2"/></g>',
}
// 排序设置和调整顺序共用右下角单勾，区别于多选入口的左侧双勾。
icons['aio:list-check'] = {
  width: 24,
  height: 24,
  body: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M2 3.5h20M2 11.5h20M2 19.5h9M14.5 19.5l2.5 2.5 5-6"/>',
}
if (!process.argv.includes('--tabs-only')) {
  writeFileSync(resolve(root, 'src/services/icons/action-icons.json'), JSON.stringify({ sources, icons }, null, 2) + '\n')
  console.log(`已同步 ${Object.keys(icons).length} 个操作图标`)
}

// 兼容原有命令；底栏图形与 Web 公共操作图标分别维护。
if (process.argv.includes('--tabs')) await import('./generate-tab-icons.mjs')
