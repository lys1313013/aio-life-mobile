import work from '../static/panels-top-left.svg'
import outdoor from '../static/tent-tree.svg'
import book from '../static/book-open.svg'
import health from '../static/heart-pulse.svg'
import travel from '../static/plane.svg'
import home from '../static/house.svg'
import camera from '../static/camera.svg'
import palette from '../static/palette.svg'

import { covers } from './cover-catalog.ts'

export const glyphs = [
  { key: 'panels-top-left', name: '工作', src: work }, { key: 'tent-tree', name: '户外', src: outdoor },
  { key: 'book-open', name: '阅读', src: book }, { key: 'heart-pulse', name: '健康', src: health },
  { key: 'plane', name: '旅行', src: travel }, { key: 'house', name: '家庭', src: home },
  { key: 'camera', name: '摄影', src: camera }, { key: 'palette', name: '创作', src: palette },
]
export const swatches = [
  ['#8162d4', '紫罗兰'], ['#2c9274', '松绿'], ['#d87838', '橘黄'], ['#4c82cd', '湖蓝'],
  ['#c85b7b', '玫红'], ['#24899a', '青蓝'], ['#968035', '麦金'], ['#626b82', '石板灰'],
]
export function cover(key?: string | null) { return covers.find(item => item.key === key)?.src }
export function glyph(key: string) { return (glyphs.find(item => item.key === key) || glyphs[0]).src }
