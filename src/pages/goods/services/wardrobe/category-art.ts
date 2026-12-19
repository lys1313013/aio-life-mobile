import catalog from '../../../../services/icons/catalog.ts';

// 名称用于选择和搜索，表单只保存图标编号。
export const wardrobeIcons = [
  ['lucide-lab:shirt-t', 'T恤', '上衣短袖'],
  ['lucide-lab:shirt-folded-buttons', '衬衫', '上衣衬衣'],
  ['lucide-lab:shirt-long-sleeve', '长袖', '上衣打底衫'],
  ['icon-park-outline:clothes-hoodie', '卫衣', '上衣连帽衫'],
  ['lucide-lab:sweater', '毛衣', '上衣针织衫'],
  ['icon-park-outline:clothes-cardigan', '开衫', '上衣家居服睡衣'],
  ['lucide-lab:vest', '背心', '上衣马甲'],
  ['lucide-lab:jacket', '夹克', '外套'],
  ['icon-park-outline:women-coat', '大衣', '外套风衣'],
  ['icon-park-outline:clothes-suit', '西装', '外套正装套装'],
  ['lucide-lab:jacket-sports', '运动服', '外套运动套装'],
  ['lucide-lab:trousers', '长裤', '下装裤子牛仔裤休闲裤'],
  ['icon-park-outline:clothes-pants-sweat', '运动裤', '下装裤子休闲裤卫裤'],
  ['lucide-lab:shorts', '短裤', '下装裤子运动裤'],
  ['lucide-lab:skirt', '半身裙', '下装裙子短裙'],
  ['lucide-lab:dress', '连衣裙', '裙子长裙礼服'],
  ['lucide-lab:shorts-boxer', '内裤', '内衣家居服'],
  ['lucide-lab:sneaker', '运动鞋', '鞋子跑鞋球鞋'],
  ['mdi:shoe-formal', '皮鞋', '鞋子正装'],
  ['lucide-lab:high-heel', '高跟鞋', '鞋子'],
  ['icon-park-outline:boots', '靴子', '鞋子长靴短靴'],
  ['icon-park-outline:sandals', '凉鞋', '鞋子'],
  ['icon-park-outline:slippers', '拖鞋', '鞋子居家'],
  ['lucide-lab:socks', '袜子', '鞋袜'],
  ['lucide-lab:coat-hanger', '衣架', '衣服衣物衣橱'],
  ['lucide-lab:hat-baseball', '棒球帽', '帽子鸭舌帽配饰'],
  ['lucide-lab:hat-beanie', '毛线帽', '帽子针织帽配饰'],
  ['lucide-lab:scarf', '围巾', '围脖丝巾配饰'],
  ['icon-park-outline:clothes-gloves', '手套', '配饰'],
  ['lucide-lab:belt', '腰带', '皮带配饰'],
  ['lucide-lab:bag-hand', '手提包', '包袋手袋挎包'],
  ['icon-park-outline:backpack', '双肩包', '包袋背包书包'],
  ['lucide-lab:glasses-sun', '墨镜', '眼镜太阳镜配饰'],
  ['lucide-lab:watch-square', '手表', '腕表配饰'],
  ['lucide-lab:tie', '领带', '正装配饰'],
].map(([icon, name, keywords]) => ({ icon, name, keywords: (name + keywords + ' ' + icon).toLowerCase() }));

// 服务端的预设分类使用简写，用户设置的完整图标编号优先。
const presets: Record<string, string[]> = {
  shirt: ['lucide-lab:shirt-t', '#396CC3', '#96BFFF'],
  pants: ['lucide-lab:trousers', '#7160BD', '#BFB0FF'],
  shoe: ['lucide-lab:sneaker', '#138474', '#74D9C4'],
  accessory: ['lucide-lab:glasses-sun', '#B36B22', '#FFCA83'],
  jacket: ['lucide-lab:jacket', '#46778D', '#91CDE6'],
  dress: ['lucide-lab:dress', '#BB5F80', '#FFA9C6'],
  home: ['icon-park-outline:clothes-cardigan', '#7863A6', '#CCB7F6'],
  sport: ['lucide-lab:jacket-sports', '#447091', '#A7C5E2'],
  hanger: ['lucide-lab:coat-hanger', '#557390', '#A7C5E2'],
};
const byName: Record<string, string> = {
  上衣: 'shirt', 下装: 'pants', 鞋子: 'shoe', 配饰: 'accessory', 外套: 'jacket',
  套装: 'dress', 连身装: 'dress', 家居服: 'home', 运动装: 'sport', 运动服: 'sport',
  T恤: 'shirt', 衬衫: 'shirt', 卫衣: 'shirt', 帽子: 'accessory', 手表: 'accessory', 围巾: 'accessory',
  牛仔裤: 'pants', 休闲裤: 'pants', 裙子: 'pants', 羽绒服: 'jacket', 大衣: 'jacket', 夹克: 'jacket',
  运动鞋: 'shoe', 皮鞋: 'shoe', 拖鞋: 'shoe', 连衣裙: 'dress', 睡衣: 'home',
};

const aliases: Record<string, string> = {
  帽子: '棒球帽', 裙子: '半身裙', 羽绒服: '大衣', 牛仔裤: '长裤', 休闲裤: '运动裤',
  睡衣: '开衫', 跑步服: '运动服', 运动套装: '运动服', 健身服: '背心', 瑜伽服: '长袖',
};
const namedIcons = new Map(wardrobeIcons.map(item => [item.name, item.icon]));

export function categoryArt(row: { name: string; icon?: string | null }, dark: boolean) {
  const key = row.icon && Object.hasOwn(presets, row.icon) ? row.icon : byName[row.name];
  const [fallback, light, night] = Object.hasOwn(presets, key) ? presets[key] : presets.hanger;
  const icon = row.icon && catalog.icons[row.icon] ? row.icon : namedIcons.get(aliases[row.name] || row.name) || fallback;
  const color = dark ? night : light;
  return { icon, color, backgroundColor: color + (dark ? '24' : '18') };
}
