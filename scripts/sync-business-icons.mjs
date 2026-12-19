// 按实际引用同步 Web 菜单、分类预设和 mobile 图标。生成物提交到 mobile，构建和运行均无需 Web 或网络。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const web = resolve(root, '../aio-life-front')
const requireWeb = createRequire(resolve(web, 'package.json'))
const svgDirectory = resolve(web, 'packages/icons/src/svg/icons')
const icons = {}
for (const file of readdirSync(svgDirectory).filter(file => file.endsWith('.svg')).sort()) {
  const source = readFileSync(resolve(svgDirectory, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const match = source.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>/)
  if (!match) throw new Error(`无效的 SVG: ${file}`)
  const attributes = [...match[1].matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)]
  const viewBox = attributes.find(attr => attr[1] === 'viewBox')?.[3].trim().split(/[\s,]+/).map(Number)
  if (!viewBox || viewBox.length !== 4 || viewBox.some(value => !Number.isFinite(value)) || viewBox[2] <= 0 || viewBox[3] <= 0)
    throw new Error(`SVG 缺少有效 viewBox: ${file}`)
  const [left, top, width, height] = viewBox
  // 保留根样式、命名空间和内部 defs，避免填充图标或品牌图形变形。
  const inherited = attributes.filter(attr => !['width', 'height', 'viewBox', 'version'].includes(attr[1])).map(attr => attr[0]).join(' ')
  icons[`svg:${file.slice(0, -4)}`] = { body: `<g ${inherited}>${match[2].trim()}</g>`, left, top, width, height }
}
// 仅同步时解析 Web 的常量模块，保留分类顺序、中文标签以及动态生成的运动预设。
const constants = resolve(web, 'apps/web-antd/src/constants')
const presetSource = readFileSync(resolve(constants, 'dict-icon-presets.ts'), 'utf8')
const { outputFiles } = buildSync({
  stdin: {
    contents: presetSource + '\nexport const presets = { ...DICT_ICON_PRESETS, default: DEFAULT_ICONS };',
    loader: 'ts', resolveDir: constants, sourcefile: 'dict-icon-presets.ts',
  },
  bundle: true, write: false, format: 'esm',
})
const { presets: dictIconPresets } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const exercisePresets = dictIconPresets.exercise_type.map(item => item.icon)
const availableCollections = requireWeb('@iconify/json/collections.json')
// 动态菜单和分类仍可选用 WeUI 返回图标，独立于导航栏的图标选择。
const names = new Set([...Object.values(dictIconPresets).flat().map(item => item.icon), 'weui:back-outlined'])
const categories = JSON.parse(readFileSync(resolve(root, 'src/services/icons/category-icons.json'), 'utf8'))
const actions = JSON.parse(readFileSync(resolve(root, 'src/services/icons/action-icons.json'), 'utf8'))
const legacy = categories.icons
function scan(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) scan(path)
    else if (/\.(ts|vue|uvue)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      for (const match of readFileSync(path, 'utf8').matchAll(/(['"`])([a-z][a-z0-9-]*:[a-z0-9][a-z0-9-]*)\1/g)) {
        const prefix = match[2].split(':')[0]
        // 排除 action:* 路由和 update:* 事件；保留所有 Iconify 集合与自定义图标引用。
        if (availableCollections[prefix] || prefix === 'svg' || prefix === 'platform') names.add(match[2])
      }
    }
  }
}
scan(resolve(root, 'src'))
scan(resolve(web, 'apps/web-antd/src/router/routes'))
scan(resolve(web, 'apps/web-antd/src/constants'))
const webConfig = JSON.parse(readFileSync(resolve(web, 'scripts/icons/local-icons.config.json'), 'utf8'))
for (const name of webConfig.icons) names.add(name)
const anniversaryIcons = JSON.parse(readFileSync(resolve(constants, 'anniversary-icons.json'), 'utf8'))
if (!anniversaryIcons.base.some(item => item.quick)) throw new Error('未找到 Web 纪念日预设')
const { base: primary, groups, library } = anniversaryIcons
const webIcons = resolve(web, 'packages/@core/base/icons/src/local-icons/generated')
const base = JSON.parse(readFileSync(resolve(webIcons, 'base.json'), 'utf8')).find(item => item.prefix === 'ph')
const extended = JSON.parse(readFileSync(resolve(webIcons, 'ph.json'), 'utf8'))
const anniversaryGlyphs = {}
for (const { name } of [...primary, ...[...groups, ...library].flatMap(group => group.items)]) {
  const key = name.slice(3)
  if (base?.icons[key]) names.add(name)
  else {
    const svg = extended.icons[key]
    if (!svg) throw new Error(`Web 未预置纪念日图标: ${name}`)
    anniversaryGlyphs[name] = { ...svg, width: extended.width, height: extended.height }
  }
}
const collections = new Map()
for (const name of [...names].sort()) {
  if (icons[name]) continue
  const [prefix, key] = name.split(':')
  if (prefix === 'platform' && legacy[name]) continue
  if (!collections.has(prefix)) collections.set(prefix, requireWeb(`@iconify/json/json/${prefix}.json`))
  const collection = collections.get(prefix)
  let icon = collection.icons[key]
  const alias = collection.aliases?.[key]
  if (!icon && alias && Object.keys(alias).length === 1) icon = collection.icons[alias.parent]
  if (!icon) throw new Error(`缺失图标或需要处理别名变换: ${name}`)
  icons[name] = { ...icon, width: icon.width || collection.width || 24, height: icon.height || collection.height || 24 }
}
if (!exercisePresets.length) throw new Error('未找到 Web 运动预设')
const sources = [...collections.values()].map(({ prefix, info }) => ({ prefix, author: info.author, license: info.license }))
// 在生成阶段按原覆盖顺序合并，避免小程序同时打包三份重复 SVG。
const outputs = {
  'business-icons.json': { sources, exercisePresets, dictIconPresets, anniversaryIcons, icons },
  'catalog.generated.json': {
    sources: [...categories.sources, ...actions.sources, ...sources],
    exercisePresets,
    dictIconPresets,
    anniversaryIcons,
    anniversaryGlyphs,
    icons: { ...categories.icons, ...actions.icons, ...icons },
  },
}
function sync(filename, output) {
  const target = resolve(root, 'src/services/icons', filename)
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== output) throw new Error('业务图标已变化，请执行 npm run icons:sync')
  } else writeFileSync(target, output)
}
for (const [filename, data] of Object.entries(outputs)) sync(filename, JSON.stringify(data, null, 2) + '\n')
sync('anniversary-picker.generated.ts', '// 由 npm run icons:sync 同步 Web 的图标筛选规则，请勿手改。\n' +
  readFileSync(resolve(constants, 'anniversary-picker.ts'), 'utf8'))
console.log(`业务图标 ${Object.keys(icons).length} 个，覆盖 ${collections.size} 个 Iconify 集合，运动预设 ${exercisePresets.length} 个`)
