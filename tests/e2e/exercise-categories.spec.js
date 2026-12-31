const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');
const { icons: catalog } = require('../../src/services/icons/catalog.generated.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const failure = message => ({ json: { code: 1, message, data: null } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const toggle = (scope, name) => scope.getByRole('switch', { name: '启用分类：' + name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const header = (page, name) => button(page, '查看分类' + name);
const shortcuts = page => page.getByRole('group', { name: '常用', exact: true }).locator('.exercise-quick-name');
const categoryURL = '/#/pages/records/categories?dictType=exercise_type';

// 预设名称用于验证手机实际密度。排名、启用状态和使用偏好都是测试数据。
const sports = [
  ['走跑与户外', '#1890ff', 'mdi:hiking', '散步 健走 跑步 徒步 爬楼梯 爬坡 登山 攀岩',
    'mdi:walk svg:exercise-brisk-walk mdi:run mdi:hiking svg:uphill-walk svg:exercise-uphill-walk mdi:hiking svg:exercise-climbing'],
  ['骑行与有氧', '#13c2c2', 'mdi:bike', '骑行 动感单车 游泳 跳绳 椭圆机 划船机',
    'mdi:bike svg:exercise-spin-bike mdi:swim mdi:jump-rope svg:exercise-elliptical svg:exercise-rowing-machine'],
  ['球类与飞盘', '#fa8c16', 'mdi:basketball', '羽毛球 乒乓球 网球 篮球 足球 排球 匹克球 台球 飞盘',
    'mdi:badminton mdi:table-tennis mdi:tennis mdi:basketball mdi:soccer mdi:volleyball svg:exercise-pickleball mdi:billiards svg:exercise-flying-disc'],
  ['操课与舞蹈', '#eb2f96', 'mdi:human-handsup', '健身操 高强度间歇训练 舞蹈 广场舞',
    'mdi:human-handsup mdi:lightning-bolt mdi:human-handsup svg:exercise-fan-dance'],
  ['传统健身与舒展', '#722ed1', 'mdi:yoga', '瑜伽 普拉提 八段锦 太极拳 热身 拉伸 整理放松',
    'mdi:yoga svg:exercise-pilates svg:exercise-baduanjin svg:exercise-tai-chi mdi:yoga svg:exercise-side-stretch mdi:human-handsup'],
  ['全身训练', '#f5222d', 'mdi:weight-lifter', '力量训练 开合跳 波比跳 高抬腿 登山跑',
    'mdi:weight-lifter svg:exercise-jumping-jack svg:exercise-burpee svg:exercise-high-knees svg:exercise-mountain-climber'],
  ['胸部训练', '#2f54eb', 'svg:exercise-chest', '俯卧撑 杠铃卧推 哑铃卧推 蝴蝶机夹胸 双杠臂屈伸',
    'svg:push-up svg:bench-press svg:exercise-dumbbell-bench-press svg:pec-deck svg:exercise-parallel-bar-dip'],
  ['背部训练', '#1890ff', 'svg:exercise-back', '正握引体向上 反握引体向上 直臂下压 高位下拉 坐姿划船 杠铃划船 哑铃划船',
    'svg:pull-up svg:chin-up svg:exercise-straight-arm-pulldown svg:exercise-lat-pulldown svg:exercise-seated-row svg:exercise-barbell-row svg:exercise-dumbbell-row'],
  ['肩臂训练', '#fa8c16', 'svg:exercise-flexed-arm', '哑铃推举 哑铃侧平举 绳索面拉 杠铃弯举 哑铃弯举 绳索下压',
    'svg:dumbbell-shoulder-press svg:dumbbell-lateral-raise svg:exercise-cable-face-pull svg:barbell-curl mdi:dumbbell svg:exercise-triceps-pushdown'],
  ['腿臀训练', '#52c41a', 'svg:exercise-legs', '深蹲 弓步蹲 马步 靠墙静蹲 腿举 腿屈伸 腿弯举 传统硬拉 罗马尼亚硬拉 臀推 臀桥 提踵',
    'svg:exercise-squat svg:exercise-lunge svg:leg-press svg:exercise-wall-sit svg:exercise-leg-press svg:exercise-leg-extension svg:exercise-leg-curl svg:exercise-deadlift svg:romanian-deadlift svg:hip-thrust svg:exercise-glute-bridge svg:exercise-calf-raise'],
  ['腹部与核心', '#13c2c2', 'svg:exercise-abs', '核心训练 平板支撑 健腹轮 仰卧起坐 卷腹 反向屈腿卷腹 俄罗斯转体 仰卧举腿',
    'svg:plank svg:plank svg:ab-wheel svg:sit-up svg:sit-up svg:reverse-crunch svg:sit-up svg:reverse-crunch'],
  ['其他运动', '#722ed1', 'mdi:star', '拳击 轮滑 滑板 其他',
    'svg:exercise-boxing-glove mdi:roller-skate mdi:skateboarding mdi:star'],
];
function fixture() {
  const roots = [], children = [];
  for (const [i, [dictLabel, color, icon, labels, icons]] of sports.entries()) {
    const id = '901234567890123' + String(i).padStart(2, '0');
    const root = { id, dictType: 'exercise_type', dictLabel, color, icon, isEnabled: dictLabel === '背部训练' ? 0 : 1, preset: true, sortOrder: i * 10 };
    roots.push(root);
    const symbols = icons.split(' ');
    for (const [j, name] of labels.split(' ').entries()) {
      children.push({
        id: id + j.toString().padStart(2, '0'), dictType: root.dictType, dictLabel: name, parentId: id,
        color, icon: symbols[j], isEnabled: ['攀岩', '椭圆机', '排球'].includes(name) ? 0 : 1, sortOrder: j * 10,
        preset: name !== '徒步', isReadonly: name === '散步' ? 1 : 0,
        extraData: name === '跑步' ? JSON.stringify({ aliases: ['慢跑', 'Jogging'], measureInMinutes: true }) : null,
      });
    }
  }
  const state = {
    roots, children, writes: [], queries: [],
    ranking: ['攀岩', '跑步', '正握引体向上', '骑行', '游泳', '瑜伽', '羽毛球', '跳绳'],
    directory() {
      return [...roots, ...children].map(({ id, parentId, dictLabel, color, icon, extraData, isEnabled }) => ({
        id, parentId, dictLabel, color, icon, extraData,
        isEnabled: roots.find(root => root.id === parentId)?.isEnabled === 0 ? 0 : isEnabled,
        recentRank: dictLabel === '跑步' ? 1 : null, frequentRank: state.ranking.indexOf(dictLabel) + 1 || null,
      }));
    },
    read(request) {
      const params = new URL(request.url()).searchParams;
      const parentId = params.get('parentId');
      expect(params.get('dictType')).toBe('exercise_type');
      expect(params.has('isEnabled')).toBe(false);
      const page = Number(params.get('page')), pageSize = Number(params.get('pageSize'));
      expect(pageSize).toBe(30);
      state.queries.push([parentId, page]);
      const items = parentId ? children.filter(row => row.parentId === parentId) : roots;
      return ok({ items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length });
    },
    update(request) {
      const patch = request.postDataJSON();
      state.writes.push(patch);
      Object.assign([...roots, ...children].find(item => item.id === patch.id), patch);
      return ok(true);
    },
  };
  return state;
}

async function open(page, apiMock, data, handlers = {}) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'exercise-categories-fixture'));
  apiMock({
    'GET /api/menu/all': ok([{ id: '2201', path: '/profile/category-management', meta: { menuId: '2201', title: '分类管理', hideInMenu: true } }]),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/userDictType/dictTypeEnum': ok([{ value: 'exercise_type', label: '运动类型', maxLevel: 2 }]),
    'GET /api/userDictData/query': data.read,
    'GET /api/exerciseRecord/types': () => ok(data.directory()),
    ...handlers,
  });
  await page.goto(categoryURL);
}

for (const [width, height, colorScheme] of [[390, 844, 'dark'], [390, 844, 'light'], [320, 568, 'light'], [440, 956, 'light'], [768, 1024, 'dark']]) {
  test(`运动分类三列与常用折叠 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    const data = fixture();
    await open(page, apiMock, data);
    await expect(shortcuts(page)).toHaveText(['跑步', '骑行', '游泳', '瑜伽']);
    await expect(page.getByRole('tab')).toHaveCount(data.roots.length);
    await expect(page.getByRole('button', { name: /置顶|星标|收藏/ })).toHaveCount(0);
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    const add = button(page, '新增分类');
    const src = await add.locator('.category-icon-image img').getAttribute('src');
    expect(Buffer.from(src.split(',')[1], 'base64').toString()).toContain('#000000');
    if (colorScheme === 'dark') {
      await expect(add.locator('.exercise-create-icon')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(add.locator('.category-icon')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
    await expect(tab(page, '走跑与户外')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, '背部训练，已禁用')).toContainText('已禁用');
    await expect(header(page, '攀岩')).toHaveAccessibleDescription('已禁用');
    await expect(header(page, '正握引体向上')).not.toHaveAccessibleDescription('已禁用');
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('categories-' + width + '-' + colorScheme + '.png') });
    const quick = page.getByRole('group', { name: '常用', exact: true });
    const sidebar = page.locator('.exercise-sidebar');
    const firstGroup = page.getByRole('group', { name: '走跑与户外', exact: true });
    const [card, side, group, highlight] = await Promise.all([
      stableBox(quick), stableBox(sidebar), stableBox(firstGroup), stableBox(sidebar.locator('.category-side-active')),
    ]);
    expect(side.x).toBe(card.x);
    expect(side.y).toBe(group.y);
    const pane = await stableBox(page.locator('.exercise-scroll'));
    expect(side.y + side.height).toBeCloseTo(pane.y + pane.height, 0);
    expect(group.x - side.x - side.width).toBeCloseTo(spacing.inline, 0);
    await expect(sidebar).toHaveCSS('background-color', await firstGroup.evaluate(node => getComputedStyle(node).backgroundColor));
    expect(highlight.x).toBeGreaterThan(side.x);
    expect(highlight.width).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(highlight.x + highlight.width).toBeLessThan(side.x + side.width);
    const [walk, brisk, run, hike] = await Promise.all(['散步', '健走', '跑步', '徒步'].map(name => stableBox(header(page, name))));
    expect(walk.y).toBe(brisk.y);
    expect(walk.y).toBe(run.y);
    expect(walk.x + walk.width).toBeLessThan(brisk.x);
    expect(brisk.x + brisk.width).toBeLessThan(run.x);
    expect(run.x + run.width).toBeLessThanOrEqual(width - spacing.page);
    expect(hike.x).toBe(walk.x);
    expect(hike.y).toBeGreaterThanOrEqual(walk.y + spacing.controlMin);
    const problems = await page.locator('.exercise-tile').evaluateAll((tiles, min) => tiles.filter(tile => {
      const rect = tile.getBoundingClientRect();
      return rect.width < min || rect.height < min || rect.right > innerWidth || tile.scrollWidth > tile.clientWidth + 1
        || tile.scrollHeight > tile.clientHeight + 1 || getComputedStyle(tile).backgroundColor === 'rgba(0, 0, 0, 0)';
    }).map(tile => tile.textContent), spacing.controlMin);
    expect(problems).toEqual([]);
    // 爬坡与爬楼梯、深蹲与马步曾经共用图形。新旧图标都要按各自的分类配置显示。
    for (const name of ['爬坡', '爬楼梯', '台球', '飞盘', '深蹲', '马步', '直臂下压']) {
      const item = data.children.find(child => child.dictLabel === name);
      const image = header(page, name).locator('.exercise-tile-art img');
      await expect(image).toHaveJSProperty('complete', true);
      expect(await image.evaluate(img => img.naturalWidth), name).toBeGreaterThan(0);
      const svg = Buffer.from((await image.getAttribute('src')).split(',')[1], 'base64').toString();
      expect(svg, name).toContain(catalog[item.icon].body.replaceAll('currentColor', item.color));
    }
    // 已禁用的椭圆机也要留出完整名称，不能被状态图标挤成逐字换行。
    for (const name of ['爬楼梯', '动感单车', '椭圆机']) {
      const label = header(page, name).locator('.exercise-tile-name');
      await expect(label).toHaveText(name);
      const lines = await label.evaluate(node => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight));
      expect(lines, name).toBeCloseTo(1, 1);
    }
    expect(data.queries).toEqual([[null, 1], [data.roots[7].id, 1]]);
    if (width === 440) {
      const last = await stableBox(tab(page, '其他运动'));
      expect(last.y + last.height).toBeCloseTo(side.y + side.height, 0);
      const target = tab(page, '骑行与有氧');
      // 在点击前记录文字，逐帧采样到高亮块抵达目标，覆盖切换中途的字重和位置变化。
      const motion = await target.evaluateHandle(button => {
        const list = button.closest('[role=tablist]');
        const marker = list.querySelector('.category-side-active');
        const labels = [...list.querySelectorAll('.category-side-label')];
        const snapshot = () => labels.map(label => {
          const { color, fontWeight } = getComputedStyle(label);
          const range = document.createRange();
          range.selectNodeContents(label);
          const { x, y, width, height } = range.getBoundingClientRect();
          return [x, y, width, height, color, fontWeight];
        });
        const result = { before: snapshot(), frames: [], done: false };
        const row = button.getBoundingClientRect();
        function sample() {
          result.frames.push(snapshot());
          const fill = marker.getBoundingClientRect();
          result.done = Math.abs(fill.y + fill.height / 2 - row.y - row.height / 2) < 0.5;
          if (!result.done) requestAnimationFrame(sample);
        }
        button.addEventListener('click', () => requestAnimationFrame(sample), { once: true });
        return result;
      });
      await target.click();
      await page.waitForFunction(result => result.done, motion);
      const { before, frames } = await motion.jsonValue();
      await motion.dispose();
      for (const frame of frames) expect(frame).toEqual(before);
      const cycling = page.getByRole('group', { name: '骑行与有氧', exact: true });
      await expect.poll(async () => (await cycling.boundingBox()).y).toBeCloseTo(pane.y, 0);
      await waitForMotion(page);
      await page.screenshot({ path: info.outputPath('sidebar-cycling.png') });
      await tab(page, '走跑与户外').click();
      await expect(header(page, '散步')).toBeInViewport({ ratio: 1 });
    }
    await button(page, '收起常用').click();
    await expect(button(page, '展开常用')).toHaveAttribute('aria-expanded', 'false');
    await expect(shortcuts(page)).toHaveCount(0);
    expect((await stableBox(header(page, '散步'))).y).toBeLessThan(walk.y);
    const expandedSide = await stableBox(sidebar);
    expect(expandedSide.y + expandedSide.height).toBeCloseTo(pane.y + pane.height, 0);
    await header(page, '走跑与户外').click();
    await expect(header(page, '散步')).toHaveCount(0);
    await expect(header(page, '游泳')).toBeVisible();
    await tab(page, '走跑与户外').click();
    await expect(header(page, '散步')).toBeInViewport({ ratio: 1 });
    await button(page, '展开常用').click();
    await expect(shortcuts(page)).toHaveCount(4);
  });
}

test('点左栏展开定位，滚动右侧反向联动，搜索别名后恢复浏览位置', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = fixture();
  await open(page, apiMock, data);
  const pane = page.locator('.exercise-scroll');
  const group = name => page.getByRole('group', { name, exact: true });
  const expectTop = async name => {
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    await expect.poll(async () => {
      const [first, container] = await Promise.all([group(name).boundingBox(), pane.boundingBox()]);
      return Math.abs(first.y - container.y);
    }, { message: '选中分组应滚到列表顶部' }).toBeLessThanOrEqual(1);
  };
  await tab(page, '球类与飞盘').click();
  await expectTop('球类与飞盘');
  await header(page, '操课与舞蹈').click();
  await expect(header(page, '舞蹈')).toHaveCount(0);
  await tab(page, '操课与舞蹈').click();
  await expectTop('操课与舞蹈');
  await expect(header(page, '舞蹈')).toBeInViewport({ ratio: 1 });
  await expect(button(page, '编辑常用项「跑步」')).toBeInViewport({ ratio: 1 });
  await button(page, '展开搜索').click();
  const search = page.getByRole('searchbox', { name: '搜索分类或运动', exact: true });
  await search.fill('走跑 jogg');
  await expect(group('走跑与户外')).toBeInViewport();
  await expect(toggle(page, '跑步')).toBeChecked();
  await expect(page.getByRole('switch')).toHaveCount(1);
  await expect(page.getByRole('tab')).toHaveCount(0);
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('search.png') });
  await search.fill('不存在的运动');
  await expect(page.getByText('没有找到相关运动')).toBeVisible();
  await button(page, '清空搜索').click();
  await button(page, '收起搜索').click();
  await expectTop('操课与舞蹈');
  await pane.hover();
  await page.mouse.wheel(0, 10000);
  await expect(tab(page, '其他运动')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, '其他运动')).toBeInViewport({ ratio: 1 });
  await expect(header(page, '其他')).toBeInViewport({ ratio: 1 });
  await page.mouse.wheel(0, -10000);
  await expectTop('走跑与户外');
  expect(data.queries).toHaveLength(2);
});

test('常用在无排名时隐藏，下拉后更新，分组和子项启停只写当前状态', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const data = fixture();
  const ranking = data.ranking;
  data.ranking = [];
  let reject = true;
  const held = Promise.withResolvers();
  await open(page, apiMock, data, {
    'PUT /api/userDictData': async request => {
      if (reject) {
        reject = false;
        await held.promise;
        return failure('模拟状态保存失败');
      }
      return data.update(request);
    },
  });
  await expect(header(page, '跑步')).toBeVisible();
  await expect(button(page, '收起常用')).toHaveCount(0);
  data.ranking = ranking;
  await waitForMotion(page);
  await pullDown(page, '.exercise-scroll');
  await expect(shortcuts(page)).toHaveText(['跑步', '骑行', '游泳', '瑜伽']);
  await button(page, '管理走跑与户外').click();
  const panel = dialog(page, '管理走跑与户外');
  const run = toggle(panel, '跑步');
  await expect(run).toBeChecked();
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('manage.png') });
  try {
    await run.click();
    await expect(run).toHaveAttribute('aria-readonly', 'true');
    await expect(run).not.toBeChecked();
    await expect(shortcuts(page)).toHaveText(['骑行', '游泳', '瑜伽', '羽毛球']);
    await run.click();
    expect(data.writes).toEqual([]);
  } finally { held.resolve(); }
  await expect(run).toBeChecked();
  await expect(shortcuts(page)).toHaveText(['跑步', '骑行', '游泳', '瑜伽']);
  await run.click();
  await expect(run).not.toBeChecked();
  await expect(run).toHaveAttribute('aria-readonly', 'false');
  await expect(shortcuts(page)).toHaveText(['骑行', '游泳', '瑜伽', '羽毛球']);
  await toggle(panel, '走跑与户外').click();
  await expect(toggle(panel, '走跑与户外')).toHaveAttribute('aria-readonly', 'false');
  await expect(toggle(panel, '散步')).toBeChecked();
  await button(panel, '关闭').click();
  await expect(panel).toHaveCount(0);
  await expect(tab(page, '走跑与户外，已禁用')).toHaveAttribute('aria-selected', 'true');
  await expect(header(page, '跑步')).toHaveAccessibleDescription('已禁用');
  expect(data.writes).toEqual([
    { id: data.children[2].id, isEnabled: 0 }, { id: data.roots[0].id, isEnabled: 0 },
  ]);
  await button(page, '筛选运动分类').click();
  const filter = dialog(page, '筛选');
  await button(filter.getByRole('group', { name: '一级分类状态', exact: true }), '已禁用').click();
  await button(filter.getByRole('group', { name: '子分类状态', exact: true }), '已禁用').click();
  await button(filter, '确定').click();
  await expect(filter).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(1);
  const onlyTab = await stableBox(page.getByRole('tab'));
  expect(onlyTab.height).toBeLessThanOrEqual(spacing.controlMin + spacing.card + spacing.modal);
  await expect(page.locator('.exercise-tile-name')).toHaveText(['跑步', '攀岩']);
  await expect(button(page, '收起常用')).toHaveCount(0);
});

test('常用和运动格子共用编辑器，详情失败只重试本组，提交失败保留草稿', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = fixture();
  const held = Promise.withResolvers();
  let reads = 0, saveFailed = false;
  await open(page, apiMock, data, {
    'GET /api/userDictData/query': async request => {
      if (new URL(request.url()).searchParams.get('parentId') === data.roots[0].id && ++reads === 1) {
        await held.promise;
        return failure('模拟详情读取失败');
      }
      return data.read(request);
    },
    'PUT /api/userDictData': request => {
      if (!saveFailed) {
        saveFailed = true;
        return failure('模拟名称保存失败');
      }
      return data.update(request);
    },
  });
  const editor = dialog(page, '编辑分类');
  try {
    await button(page, '编辑常用项「跑步」').click();
    await expect(editor.getByRole('status', { name: '正在加载分类详情' })).toBeVisible();
    await expect(button(editor, '保存')).toHaveCount(0);
  } finally { held.resolve(); }
  await expect(editor.getByRole('alert')).toContainText('模拟详情读取失败');
  await button(editor, '重试').click();
  const name = editor.getByRole('textbox', { name: '名称', exact: true });
  await expect(name).toHaveValue('跑步');
  await expect(editor.getByRole('switch', { name: '按分钟计量' })).toBeChecked();
  await expect(button(editor, '删除')).toHaveCount(0);
  await name.fill('户外慢跑');
  await button(editor, '保存').click();
  await expect(editor.getByRole('alert')).toHaveText('模拟名称保存失败');
  await expect(name).toHaveValue('户外慢跑');
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  await expect(shortcuts(page)).toHaveText(['户外慢跑', '骑行', '游泳', '瑜伽']);
  await header(page, '户外慢跑').click();
  await expect(name).toHaveValue('户外慢跑');
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('edit.png') });
  await button(editor, '取消').click();
  await expect(editor).toHaveCount(0);
  expect(reads).toBe(2);
  expect(data.writes).toEqual([{ id: data.children[2].id, dictLabel: '户外慢跑' }]);
});

test('新增按同级序号追加，回读失败不重复创建，私有运动可确认删除', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = fixture();
  let directoryReads = 0, firstReadAfterCreate = true;
  const id = '9223372036854775000';
  const newRoot = '9223372036854775001';
  const created = [], deleted = [];
  await open(page, apiMock, data, {
    'GET /api/exerciseRecord/types': () => { directoryReads++; return ok(data.directory()); },
    'GET /api/userDictData/query': request => {
      if (created.length && firstReadAfterCreate) {
        firstReadAfterCreate = false;
        return failure('模拟新增后回读失败');
      }
      return data.read(request);
    },
    'POST /api/userDictData': request => {
      const row = request.postDataJSON();
      created.push(row);
      if (row.parentId) data.children.push({ ...row, id, preset: false });
      else data.roots.push({ ...row, id: newRoot, preset: false });
      return ok(true);
    },
    ['DELETE /api/userDictData/' + id]: () => { deleted.push(id); data.children.pop(); return ok(true); },
  });
  await header(page, '走跑与户外').click();
  await expect(header(page, '散步')).toHaveCount(0);
  await button(page, '新增子分类：走跑与户外').click();
  const add = dialog(page, '新增分类');
  const name = add.getByRole('textbox', { name: '名称', exact: true });
  await name.fill('越野跑');
  await button(add, '保存').click();
  await expect(add.getByRole('alert')).toHaveText('模拟新增后回读失败');
  await button(add, '重新读取').click();
  await expect(add).toHaveCount(0);
  await expect(header(page, '越野跑')).toBeInViewport({ ratio: 1 });
  expect(created).toEqual([expect.objectContaining({ parentId: data.roots[0].id, dictLabel: '越野跑', sortOrder: 80 })]);
  await header(page, '越野跑').click();
  const edit = dialog(page, '编辑分类');
  await button(edit, '删除').click();
  const confirm = dialog(page, '删除');
  await expect(confirm).toContainText('删除「越野跑」？无法撤销。');
  await button(confirm, '确定').click();
  await expect(edit).toHaveCount(0);
  await expect(header(page, '越野跑')).toHaveCount(0);
  await expect(header(page, '散步')).toBeVisible();
  expect(deleted).toEqual([id]);
  await button(page, '新增分类').click();
  await name.fill('水上项目');
  await button(add, '保存').click();
  await expect(add).toHaveCount(0);
  await expect(header(page, '水上项目')).toBeInViewport({ ratio: 1 });
  await expect(tab(page, '水上项目')).toHaveAttribute('aria-selected', 'true');
  expect(created[1]).toMatchObject({ dictType: 'exercise_type', dictLabel: '水上项目', sortOrder: 120 });
  expect(directoryReads).toBe(1);
});

test('首屏读取失败可重试，刷新保留已有内容，迟到的目录不能覆盖已确认的启停', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const data = fixture(), initial = Promise.withResolvers(), refresh = Promise.withResolvers();
  let reads = 0;
  try {
    await open(page, apiMock, data, {
      'GET /api/exerciseRecord/types': async () => {
        reads++;
        if (reads === 1) { await initial.promise; return failure('模拟目录未就绪'); }
        const result = ok(data.directory());
        if (reads === 3) await refresh.promise;
        if (reads === 4 || reads === 6) return failure('模拟刷新失败');
        return result;
      },
      'PUT /api/userDictData': data.update,
    });
    await expect(page.getByRole('status', { name: '正在加载分类', exact: true })).toBeVisible();
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('loading.png') });
    initial.resolve();
    await expect(page.getByRole('alert')).toContainText('模拟目录未就绪');
    await expect(button(page, '重试')).toBeInViewport({ ratio: 1 });
    await button(page, '重试').click();
    await expect(shortcuts(page)).toHaveCount(4);
    await pullDown(page, '.exercise-scroll');
    await expect.poll(() => reads).toBe(3);
    await expect(page.locator('.exercise-state')).toHaveAttribute('aria-busy', 'true');
    await expect(header(page, '散步')).toBeInViewport();
    await expect(page.getByRole('status', { name: '正在加载分类', exact: true })).toHaveCount(0);
    await button(page, '管理走跑与户外').click();
    const panel = dialog(page, '管理走跑与户外');
    await toggle(panel, '跑步').click();
    await expect(toggle(panel, '跑步')).toHaveAttribute('aria-readonly', 'false');
    await expect(toggle(panel, '跑步')).not.toBeChecked();
    await button(panel, '关闭').click();
    await expect(panel).toHaveCount(0);
    // 本次刷新开始时跑步仍启用，等待刷新结束再验证迟到的响应没有覆盖新状态。
    refresh.resolve();
    await expect(page.locator('.exercise-state')).toHaveAttribute('aria-busy', 'false');
    await expect(header(page, '跑步')).toHaveAccessibleDescription('已禁用');
    await expect(shortcuts(page)).toHaveText(['骑行', '游泳', '瑜伽', '羽毛球']);
    await pullDown(page, '.exercise-scroll');
    const alert = page.getByRole('alert', { name: /模拟刷新失败/ });
    await expect(button(alert, '重试')).toBeVisible();
    await expect(header(page, '散步')).toBeInViewport();
    data.ranking = [];
    await button(alert, '重试').click();
    await expect(alert).toHaveCount(0);
    await expect(page.locator('.exercise-state')).toHaveAttribute('aria-busy', 'false');
    await expect(button(page, '收起常用')).toHaveCount(0);
    await expect(header(page, '跑步')).toHaveAccessibleDescription('已禁用');
    await pullDown(page, '.exercise-scroll');
    await button(alert, '重试').click();
    await expect(alert).toHaveCount(0);
    await expect(page.locator('.exercise-state')).toHaveAttribute('aria-busy', 'false');
    expect(reads).toBe(7);
  } finally {
    initial.resolve();
    refresh.resolve();
  }
});

test('只读预设计量偏好只提交开关，保存后仍可用继承的别名搜索', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = fixture();
  data.children[0].extraData = JSON.stringify({ aliases: ['遛弯'] });
  await open(page, apiMock, data, { 'PUT /api/userDictData': data.update });
  await header(page, '散步').click();
  const editor = dialog(page, '编辑分类');
  await editor.getByRole('switch', { name: '按分钟计量' }).click();
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(data.writes).toEqual([{ id: data.children[0].id, extraData: '{"measureInMinutes":true}' }]);
  await button(page, '展开搜索').click();
  await page.getByRole('searchbox', { name: '搜索分类或运动', exact: true }).fill('遛弯');
  await expect(toggle(page, '散步')).toBeChecked();
  await header(page, '散步').click();
  await expect(editor.getByRole('switch', { name: '按分钟计量' })).toBeChecked();
});
