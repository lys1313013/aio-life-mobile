const { wardrobePage } = require('./support/wardrobe-page');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const shoe = { id: '9223372036854775807', name: '薄荷绿跑鞋', categoryName: '鞋子', size: '41',
  fileId: '11111111-1111-4111-8111-111111111111', season: ['春', '夏'], status: '1', purchasePrice: 249 };
const shirt = { id: '21', name: '亚麻短袖衬衫', categoryName: '上衣', size: 'M', rating: 4,
  fileId: '22222222-2222-4222-8222-222222222222', season: ['夏'], status: '1', purchasePrice: 139 };
const svg = (width, height, body) => ({ contentType: 'image/svg+xml',
  body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>` });
const sneaker = svg(600, 600, `
  <rect width="600" height="600" fill="#fff"/><ellipse fill="#e9ecee" cx="293" cy="397" rx="210" ry="10"/>
  <path fill="#e5eeee" stroke="#b5cace" stroke-width="3" d="M72 346Q72 325 115 316Q209 300 301 228L355 248Q422 281 457 216Q475 201 489 243L514 346Z"/>
  <path fill="#77c9c0" d="M98 348Q240 339 334 273Q314 313 260 337Q394 317 470 235L500 338Z"/>
  <path fill="none" stroke="#91a6aa" stroke-width="7" stroke-linecap="round" d="M273 250l28 14m-51 2 32 14m-57 0 31 16m-57-2 26 13"/>
  <path fill="#f6f7f9" stroke="#bfc8ce" stroke-width="3" d="M72 339Q177 366 313 338T520 314L508 365Q504 383 459 383L174 387Q91 381 72 356Z"/>
  <path fill="#7f999e" d="M100 369Q155 392 325 375L507 362Q504 389 437 390L184 392Q118 391 100 369"/>
`);
const linen = svg(450, 600, `
  <rect width="450" height="600" fill="#e6e5df"/>
  <path fill="#fdfbf3" stroke="#c9c6b9" stroke-width="3" d="M161 133 91 169 40 277 108 313 128 268 126 470 324 470 322 268 342 313 410 277 359 169 289 133 263 158 187 158Z"/>
  <path fill="none" stroke="#c9c6b9" stroke-width="3" d="M187 158 225 202 263 158M225 202V470"/>
`);

async function prepare(page, apiMock, rows = [shirt, shoe], detail = null) {
  const downloads = [];
  const ok = data => ({ json: { code: 0, message: null, data } });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
  const totalValue = rows.reduce((sum, row) => sum + row.purchasePrice, 0);
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/wardrobe/categories': ok([]),
    'GET /api/wardrobe/items': request => ok(wardrobePage(rows, request)),
    'GET /api/wardrobe/stats': ok({ totalCount: rows.length, totalValue, avgPurchasePrice: totalValue / rows.length,
      seasonCount: { 春: 1, 夏: rows.length }, categoryCount: { 上衣: rows.length - 1, 鞋子: 1 } }),
    ['GET /api/wardrobe/items/' + shoe.id]: async () => { await detail; return ok(shoe); },
    ['GET /api/wardrobe/items/' + shirt.id]: ok(shirt),
    ['GET /api/file/preview/' + shoe.fileId]: () => { downloads.push(shoe.fileId); return sneaker; },
    ['GET /api/file/preview/' + shirt.fileId]: () => { downloads.push(shirt.fileId); return linen; },
  });
  await page.goto('/#/pages/goods/wardrobe');
  await expect(page.getByRole('button', { name: '预览薄荷绿跑鞋照片' })).toBeEnabled();
  await waitForMotion(page);
  return downloads;
}

test('衣物瀑布流按实高补最短列，长标题不撑高邻卡，转屏后保持照片比例和间距', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  const rows = [
    { ...shirt, name: '春秋通勤宽松版型米白色棉麻长袖衬衫', isPinned: 1, brand: '模拟品牌', color: '米白' },
    { ...shoe, isPinned: 1 },
    { ...shirt, id: '22', name: '短袖衬衫', purchasePrice: null, rating: 0 },
    { ...shirt, id: '23', name: '休闲开衫', color: '燕麦白', brand: '模拟品牌', purchasePrice: null },
    { ...shoe, id: '24', name: '日常训练轻量缓震运动鞋', rating: 5, purchasePrice: 199.99 },
    { ...shirt, id: '25', name: '翻领上衣', purchasePrice: 0 },
    { ...shoe, id: '26', name: '慢跑鞋', purchasePrice: null, rating: null },
    { ...shirt, id: '27', name: '落肩长袖衬衣', color: '米白', brand: '模拟品牌', purchasePrice: null, rating: 0 },
  ];
  await prepare(page, apiMock, rows);
  const cards = page.locator('.wardrobe-page-active .item-card');
  await expect(cards.locator('.item-photo.goods-media-loaded')).toHaveCount(rows.length);
  await expect(cards.locator('.item-title')).toHaveText(rows.map(row => row.name));
  await expect(cards.first().locator('.item-attribute')).toHaveText('模拟品牌 · 米白 · M');
  await expect(cards.nth(1).locator('.item-attribute')).toHaveText('41');
  await expect(cards.nth(1).locator('.item-status')).toHaveText('使用中');
  await expect(cards.nth(1).locator('.item-category')).toHaveText('鞋子');
  await expect(cards.nth(1).locator('.item-details')).not.toContainText(/春|夏/);
  await expect(cards.nth(2).locator('.goods-price-row')).toHaveCount(0);
  await expect(cards.nth(3).locator('.item-price')).toHaveCount(0);
  await expect(cards.nth(3).getByRole('img', { name: '喜爱度 4 颗红心' })).toBeVisible();
  await expect(cards.nth(5).locator('.item-price')).toHaveText('¥ 0');
  for (const [width, columns] of [[440, 2], [390, 2], [820, 3], [1440, 4], [350, 2]]) {
    await page.setViewportSize({ width, height: 956 });
    const first = await stableBox(cards.first());
    const body = Math.min(width, spacing.contentMax) - 2 * spacing.page;
    expect(first.width).toBeCloseTo((body - spacing.section * (columns - 1)) / columns, 0);
    const boxes = await cards.evaluateAll(nodes => nodes.map(node => {
      const { left, top, bottom, height } = node.getBoundingClientRect();
      const photo = node.querySelector('.item-photo').getBoundingClientRect();
      const lastLine = node.querySelector('.goods-price-row') || node.querySelector('.item-meta') || node.querySelector('.item-title');
      return { left, top, bottom, height, ratio: photo.width / photo.height, padding: bottom - lastLine.getBoundingClientRect().bottom };
    }));
    expect(boxes[0].height).toBeGreaterThan(boxes[1].height);
    expect(boxes[columns].top).toBeLessThan(boxes[0].bottom + spacing.section);
    const bottoms = Array(columns).fill(first.y - spacing.section);
    for (const [index, box] of boxes.entries()) {
      const column = bottoms.indexOf(Math.min(...bottoms));
      const row = rows[index];
      const extraPadding = row.purchasePrice == null && !row.rating ? spacing.inline : 0;
      expect(box.ratio).toBeCloseTo(4 / 3, 2);
      expect(box.padding).toBeCloseTo(spacing.card + extraPadding, 0);
      expect(box.left).toBeCloseTo(first.x + column * (first.width + spacing.section), 0);
      expect(box.top - bottoms[column]).toBeCloseTo(spacing.section, 0);
      bottoms[column] = box.bottom;
    }
    await page.screenshot({ path: info.outputPath('wardrobe-waterfall-' + width + '.png') });
  }
  await page.locator('.wardrobe-pager').hover();
  await page.mouse.wheel(0, 10000);
  const add = page.getByRole('button', { name: '新增', exact: true });
  await expect.poll(async () => {
    const button = await add.boundingBox();
    const bottom = await cards.evaluateAll((nodes, x) => Math.max(...nodes.map(node => node.getBoundingClientRect())
      .filter(rect => rect.right > x).map(rect => rect.bottom)), button.x);
    return button.y - bottom;
  }).toBeGreaterThanOrEqual(spacing.detail - 1);
});

async function opened(page, name) {
  const dialog = page.getByRole('dialog', { name: name + '照片', exact: true });
  const tint = dialog.locator('.viewer-tint');
  await expect(tint).toHaveCSS('opacity', '1');
  await waitForMotion(page);
  await expect(tint).toHaveCSS('background-color', /^rgba\(.+, 0\.\d+\)$/);
  await expect(dialog.getByText(name, { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button')).toHaveCount(0);
  return dialog;
}

async function pauseEditTransfer(page) {
  await page.waitForFunction(() => {
    const photo = document.getAnimations().find(a => a.effect.pseudoElement === '::view-transition-group(wardrobe-photo)'
      && a.playState === 'running');
    if (!photo) return false;
    window.editFinished = photo.finished.then(() => true, () => false);
    const time = photo.effect.getTiming().duration * .35;
    for (const motion of document.getAnimations().filter(a => a.effect.pseudoElement?.includes('view-transition'))) {
      motion.pause();
      motion.currentTime = time;
    }
    return true;
  });
}

async function finishEditTransfer(page) {
  const completed = await page.evaluate(() => {
    document.getAnimations().filter(a => a.effect.pseudoElement?.includes('view-transition')).forEach(a => a.play());
    return window.editFinished;
  });
  expect(completed, '照片须完整移动到编辑页，不能因详情返回提前取消').toBe(true);
  await waitForMotion(page);
  await expect(page.locator('html')).not.toHaveClass(/aio-page-motion-shared/);
  expect(await page.evaluate(() => document.getAnimations().filter(a =>
    a.effect.pseudoElement === '::view-transition-group(wardrobe-photo)').length)).toBe(0);
}

test('衣橱编辑转场从所选卡片实图移到加载中的照片框，详情到达不跳位', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 440, height: 840 });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const downloads = await prepare(page, apiMock, [shirt, shoe], pending);
  const start = await stableBox(page.getByRole('button', { name: '预览薄荷绿跑鞋照片' }));
  const frame = page.locator('#wardrobe-photo-frame');
  let end;
  try {
    await page.getByRole('button', { name: '编辑衣物' + shoe.name }).click();
    await pauseEditTransfer(page);
    await expect(page.getByRole('status', { name: '正在加载衣物详情' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('wardrobe-edit-transfer.png') });
    const frames = await page.evaluate(() => {
      const pseudo = '::view-transition-group(wardrobe-photo)';
      const animation = document.getAnimations().find(a => a.effect.pseudoElement === pseudo);
      const time = animation.currentTime;
      try {
        return [0, .25, .5, .75, 1].map(progress => {
          animation.currentTime = animation.effect.getTiming().duration * progress;
          const style = getComputedStyle(document.documentElement, pseudo);
          const matrix = new DOMMatrix(style.transform);
          const width = parseFloat(style.width) * matrix.a, height = parseFloat(style.height) * matrix.d;
          return { x: matrix.e + width / 2, y: matrix.f + height / 2, width, height };
        });
      } finally { animation.currentTime = time; }
    });
    await finishEditTransfer(page);
    end = await stableBox(frame);
    for (const [pose, box] of [[frames[0], start], [frames[4], end]]) {
      expect(Math.abs(pose.x - (box.x + box.width / 2))).toBeLessThan(1);
      expect(Math.abs(pose.y - (box.y + box.height / 2))).toBeLessThan(1);
      expect(Math.abs(pose.width - Math.min(box.width, box.height))).toBeLessThan(1);
    }
    for (const pose of frames) expect(pose.width).toBeCloseTo(pose.height, 0);
    const progress = frames.map(pose => (pose.x - frames[0].x) / (frames[4].x - frames[0].x));
    for (let i = 1; i < progress.length; i++) expect(progress[i]).toBeGreaterThan(progress[i - 1]);
    // 旧曲线在四分之一时间就跑完了近八成，造成开头跳跃、后半程停滞。
    expect(progress[1]).toBeLessThan(.45);
    expect(progress[2]).toBeLessThan(.85);
    expect(progress[3]).toBeGreaterThan(.85);
  } finally { release(); }
  await expect(page.getByRole('button', { name: '预览衣物照片' })).toBeEnabled();
  expect(await stableBox(frame)).toEqual(end);
  expect(downloads.filter(id => id === shoe.fileId)).toHaveLength(1);
});

test('衣橱编辑转场中途收到详情，照片继续移动且落位后只显示表单照片', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await prepare(page, apiMock, [shirt, shoe], pending);
  try {
    await page.getByRole('button', { name: '编辑衣物' + shoe.name }).click();
    await pauseEditTransfer(page);
    await expect(page.getByRole('status', { name: '正在加载衣物详情' })).toBeVisible();
  } finally { release(); }
  const photo = page.getByRole('button', { name: '预览衣物照片' }).locator('.photo-image');
  await expect(photo).toHaveCSS('opacity', '0');
  await page.screenshot({ path: info.outputPath('wardrobe-edit-ready.png') });
  await finishEditTransfer(page);
  await expect(photo).toHaveCSS('opacity', '1');
  await expect(page.locator('.photo-transfer')).toHaveCount(0);
});

test('衣橱无页面快照时竖图等比移入编辑页并交还预览入口', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, apiMock);
  const trigger = page.getByRole('button', { name: '预览亚麻短袖衬衫照片' });
  await expect(trigger).toBeEnabled();
  const origin = await stableBox(trigger);
  await page.evaluate(() => {
    document.startViewTransition = undefined;
    document.addEventListener('transitionrun', event => {
      if (!event.target.matches('.photo-transfer') || event.propertyName !== 'transform') return;
      const picture = event.target;
      const animation = picture.getAnimations().find(a => a.transitionProperty === 'transform');
      window.editFrames = animation.effect.getKeyframes().map(frame => {
        const matrix = new DOMMatrix(frame.transform);
        return { x: picture.offsetLeft + picture.offsetWidth / 2 + matrix.e,
          y: picture.offsetTop + picture.offsetHeight / 2 + matrix.f,
          width: picture.offsetWidth * matrix.a, height: picture.offsetHeight * matrix.d };
      });
    });
  });
  await page.getByRole('button', { name: '编辑衣物' + shirt.name }).click();
  const target = page.getByRole('button', { name: '预览衣物照片' });
  await expect(target).toBeEnabled();
  await expect(target.locator('.photo-image')).toHaveCSS('opacity', '1');
  await expect(page.locator('.photo-transfer')).toHaveCount(0);
  const end = await stableBox(target);
  const frames = await page.evaluate(() => window.editFrames);
  expect(frames).toHaveLength(2);
  for (const [pose, box] of [[frames[0], origin], [frames[1], end]]) {
    expect(Math.abs(pose.x - (box.x + box.width / 2))).toBeLessThan(1);
    expect(Math.abs(pose.y - (box.y + box.height / 2))).toBeLessThan(1);
    expect(Math.abs(pose.height - box.height)).toBeLessThan(1);
    expect(pose.width / pose.height).toBeCloseTo(.75, 2);
  }
});

test('衣橱照片从滚动后的卡片放大并回到原位，编辑时复用照片和草稿', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const rows = Array.from({ length: 12 }, (_, index) => ({ ...shirt, id: String(index + 1), name: '衬衣 ' + index }));
  rows[9] = shoe;
  const downloads = await prepare(page, apiMock, rows);
  const trigger = page.getByRole('button', { name: '预览薄荷绿跑鞋照片' });
  await trigger.scrollIntoViewIfNeeded();
  const before = await stableBox(trigger);
  // 记录真正播放的 CSS 过渡两端，避免只验证静态落点。
  await page.evaluate(() => {
    window.photoTransitions = [];
    document.addEventListener('transitionrun', event => {
      if (event.propertyName !== 'transform' || !event.target.matches('.viewer-picture')) return;
      const picture = event.target;
      const animation = picture.getAnimations().find(a => a.transitionProperty === 'transform');
      if (!animation) return;
      const frames = animation.effect.getKeyframes().map(frame => {
        const matrix = new DOMMatrix(frame.transform);
        return { x: picture.offsetLeft + picture.offsetWidth / 2 + matrix.e,
          y: picture.offsetTop + picture.offsetHeight / 2 + matrix.f, width: picture.offsetWidth * matrix.a };
      });
      window.photoTransitions.push(frames);
    });
  });
  await trigger.click();
  const dialog = await opened(page, shoe.name);
  const large = await stableBox(dialog.locator('.viewer-picture'));
  expect(large.width).toBeCloseTo(390 - spacing.page * 2, 0);
  expect(large.height).toBeCloseTo(large.width, 0);
  await page.mouse.click(large.x + large.width / 2, large.y + large.height / 2);
  await expect(dialog).toHaveCount(0);
  expect(await stableBox(trigger)).toEqual(before);
  const transitions = await page.evaluate(() => window.photoTransitions);
  expect(transitions).toHaveLength(2);
  for (const small of [transitions[0][0], transitions[1][1]]) {
    expect(Math.abs(small.x - (before.x + before.width / 2))).toBeLessThan(1);
    expect(Math.abs(small.y - (before.y + before.height / 2))).toBeLessThan(1);
    expect(Math.abs(small.width - before.height)).toBeLessThan(1);
  }
  await page.getByRole('button', { name: '编辑衣物' + shoe.name }).click();
  const editor = page.getByRole('region', { name: '编辑', exact: true });
  const field = editor.getByRole('textbox', { name: '名称', exact: true });
  await field.fill('未保存的名称');
  await editor.getByRole('button', { name: '预览衣物照片' }).click();
  const editing = await opened(page, '未保存的名称');
  await page.keyboard.press('Escape');
  await expect(editing).toHaveCount(0);
  await expect(field).toHaveValue('未保存的名称');
  expect(downloads.filter(id => id === shoe.fileId)).toHaveLength(1);
});

test('衣橱看图双击缩放、捏合平移，短拖回弹、下拉收起', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, apiMock);
  await page.getByRole('button', { name: '预览薄荷绿跑鞋照片' }).click();
  const dialog = await opened(page, shoe.name);
  const picture = dialog.locator('.viewer-picture');
  const original = await stableBox(picture);
  await page.screenshot({ path: info.outputPath('photo.png') });
  const x = original.x + original.width / 2, y = original.y + original.height / 2;
  expect(x).toBeCloseTo(195, 0);
  expect(y).toBeCloseTo(422, 0);
  await page.mouse.dblclick(x, y);
  await waitForMotion(page);
  expect((await stableBox(picture)).width).toBeGreaterThan(original.width * 2);
  await expect(dialog.getByRole('button')).toHaveCount(0);
  await page.mouse.dblclick(x, y);
  await waitForMotion(page);
  expect(await stableBox(picture)).toEqual(original);

  const touch = await page.context().newCDPSession(page);
  const send = (type, ...positions) => touch.send('Input.dispatchTouchEvent', {
    type, touchPoints: positions.map(([dx, dy], id) => ({ x: x + dx, y: y + dy, id })),
  });
  await send('touchStart', [-40, 0], [40, 0]);
  await send('touchMove', [-80, 0], [80, 0]);
  await send('touchEnd');
  expect((await stableBox(picture)).width).toBeCloseTo(original.width * 2, 0);
  await send('touchStart', [0, 0]);
  await send('touchMove', [65, 150]);
  await send('touchEnd');
  expect((await stableBox(picture)).x).toBeGreaterThan(x - original.width);
  await page.mouse.dblclick(x, y);
  await waitForMotion(page);
  expect(await stableBox(picture)).toEqual(original);
  await send('touchStart', [0, 0]);
  await send('touchMove', [0, 62]);
  await expect.poll(async () => (await picture.boundingBox()).y).toBeGreaterThan(original.y);
  await send('touchEnd');
  await waitForMotion(page);
  expect(await stableBox(picture)).toEqual(original);
  await send('touchStart', [0, 0]);
  await send('touchMove', [0, 140]);
  await expect.poll(async () => (await picture.boundingBox()).height).toBeLessThan(original.height);
  await page.screenshot({ path: info.outputPath('pull.png') });
  await send('touchEnd');
  await expect(dialog).toHaveCount(0);
  await touch.detach();
  await expect(page.getByRole('button', { name: '预览薄荷绿跑鞋照片' })).toBeVisible();
});

test('衣橱打开途中可以关闭，再次预览长名称只显示居中照片，空格可缩放', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 680 });
  const name = '宽松版型亚麻短袖衬衫，适合夏季通勤与户外活动';
  await prepare(page, apiMock, [{ ...shirt, name }, shoe]);
  const trigger = page.getByRole('button', { name: '预览' + name + '照片' });
  await page.evaluate(() => {
    function capture(event) {
      if (event.propertyName !== 'transform' || !event.target.matches('.viewer-picture')) return;
      document.removeEventListener('transitionrun', capture);
      const animation = event.target.getAnimations().find(a => a.transitionProperty === 'transform');
      animation.pause();
      animation.currentTime = animation.effect.getTiming().duration * .35;
    }
    document.addEventListener('transitionrun', capture);
  });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: name + '照片', exact: true });
  await expect.poll(() => dialog.locator('.viewer-picture').evaluate(el =>
    el.getAnimations().some(a => a.playState === 'paused'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await trigger.click();
  await opened(page, name);
  const picture = dialog.locator('.viewer-picture');
  const box = await stableBox(picture);
  expect(box.x + box.width / 2).toBeCloseTo(160, 0);
  expect(box.y + box.height / 2).toBeCloseTo(340, 0);
  await page.screenshot({ path: info.outputPath('long-name.png') });
  await page.keyboard.press('Space');
  await waitForMotion(page);
  expect((await stableBox(picture)).width).toBeGreaterThan(box.width * 2);
  await page.keyboard.press('Space');
  await waitForMotion(page);
  expect(await stableBox(picture)).toEqual(box);
  await page.mouse.click(160, 64);
  await expect(dialog).toHaveCount(0);
});

test('衣橱竖图在减少动态效果下保持完整，切换横屏后可轻点收起', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await prepare(page, apiMock);
  await page.getByRole('button', { name: '预览亚麻短袖衬衫照片' }).click();
  const dialog = await opened(page, shirt.name);
  const picture = dialog.locator('.viewer-picture');
  await expect(picture).toHaveCSS('transition-duration', '0s');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await picture.boundingBox()).height).toBeLessThan(390);
  const box = await stableBox(picture);
  expect(box.width / box.height).toBeCloseTo(.75, 2);
  expect(box.height).toBeCloseTo(390 - spacing.page * 2, 0);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(dialog).toHaveCount(0);
});
