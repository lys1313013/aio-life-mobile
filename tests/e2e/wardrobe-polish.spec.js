const { wardrobePage } = require('./support/wardrobe-page');
const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');
const { waitForMotion } = require('./support/motion');
const fs = require('node:fs');
const { setup, openWardrobeCategories } = require('./qa-records-fixtures');
const { pullDown } = require('./gestures');
const out = 'artifacts/wardrobe-layout';
const firstId = '9223372036854775807';
const clothes = Array.from({ length: 6 }, (_, index) => ({
  id: index ? String(9100 + index) : firstId,
  name: index === 0 ? '米白色棉麻通勤衬衫' : index === 1 ? '深蓝色轻量防风外套，适合春秋出行与日常通勤' : ['日常圆领短袖', '宽松针织开衫', '秋冬羊毛围巾', '基础直筒牛仔裤'][index - 2],
  status: String(1 + index % 4), isPinned: index === 1 ? 1 : 0, rating: index % 6,
  categoryId: index === 4 ? '82' : '81', categoryName: index === 4 ? '配饰' : '上衣',
  color: index % 2 ? '深蓝' : '米白', brand: '模拟品牌', size: 'M',
  season: index === 2 ? ['夏'] : index === 4 ? ['冬'] : ['春', '秋'], purchasePrice: 100 + index * 20,
  fileId: index % 2 ? null : 'b3863ef5-d24e-4120-964e-9cc49f01c879', purchaseDate: '2026-10-01',
  remark: '适合日常通勤，可与深色长裤搭配。轻柔清洗，避免高温烘干。',
}));
const shirtPhoto = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="#eae7df"/><path d="M106 62 63 90 31 147 76 170 94 134 92 247 208 247 206 134 224 170 269 147 237 90 194 62 172 77 128 77Z" fill="#faf8f2" stroke="#c2bcae" stroke-width="3"/><path d="M128 77 150 104 172 77M150 104V247" fill="none" stroke="#c2bcae" stroke-width="2"/><circle cx="156" cy="136" r="2" fill="#a89b88"/><circle cx="156" cy="168" r="2" fill="#a89b88"/></svg>' };
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
async function fixture(page) {
  await setup(page);
  const state = { rows: structuredClone(clothes), hold: null, readFail: false, saveFail: false, writes: [] };
  await page.route('**/api/wardrobe/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (req.method() !== 'GET') {
      const body = req.postData() ? req.postDataJSON() : null; state.writes.push({ method: req.method(), path, body });
      if (state.saveFail) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
      if (req.method() === 'DELETE') state.rows = state.rows.filter(row => !path.endsWith('/' + row.id));
      if (req.method() === 'PUT') Object.assign(state.rows.find(row => path.endsWith('/' + row.id)) || {}, body);
      return route.fulfill({ json: { code: 0, data: true } });
    }
    if (path === '/api/wardrobe/items' && state.hold) await state.hold.promise;
    if (state.readFail) return route.fulfill({ json: { code: 1, message: '模拟衣柜加载失败' } });
    let data;
    if (path === '/api/wardrobe/items') data = wardrobePage(state.rows, req);
    else if (path === '/api/wardrobe/categories') data = [
      { id: '81', name: '上衣', parentId: '0', preset: true },
      { id: '82', name: '配饰', parentId: '0', preset: false },
    ];
    else if (path === '/api/wardrobe/stats') {
      const totalValue = state.rows.reduce((sum, row) => sum + row.purchasePrice, 0);
      data = { totalCount: state.rows.length, totalValue, avgPurchasePrice: state.rows.length ? totalValue / state.rows.length : 0,
        seasonCount: Object.fromEntries(['春', '夏', '秋', '冬'].map(season => [season, state.rows.filter(row => row.season.includes(season)).length])) };
    } else data = state.rows.find(row => path.endsWith('/' + row.id));
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.route('**/api/file/preview/*', route => route.fulfill(shirtPhoto));
  return state;
}
async function shot(page, name) {
  fs.mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/wardrobe-${name}.png`, fullPage: true });
}
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`衣柜优化 布局与编辑 ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const state = await fixture(page);
    await page.goto('/#/pages/goods/wardrobe');
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    await expect(page.locator('.wardrobe-page-active .item-title').first()).toHaveText(clothes[1].name);
    await expect(page.locator('.wardrobe-page-active .metric-label')).toHaveText(['总价值', '件数']);
    await waitForMotion(page);
    const cards = page.locator('.wardrobe-page-active .item-card');
    const pin = cards.getByRole('img', { name: '已固定到首页' });
    await expect(pin).toHaveCount(1);
    const [cardBox, pinBox] = await Promise.all([stableBox(cards.first()), stableBox(pin)]);
    expect(pinBox.y - cardBox.y).toBeCloseTo(spacing.card, 0);
    expect(cardBox.x + cardBox.width - pinBox.x - pinBox.width).toBeCloseTo(spacing.card, 0);
    const hearts = cards.first().getByRole('button', { name: '编辑衣物' })
      .getByRole('img', { name: '喜爱度 1 颗红心' });
    await expect(hearts).toBeVisible();
    const [priceBox, heartsBox] = await Promise.all([stableBox(cards.first().locator('.item-price')), stableBox(hearts)]);
    expect(heartsBox.y + heartsBox.height / 2).toBeCloseTo(priceBox.y + priceBox.height / 2, 0);
    expect(heartsBox.x).toBeGreaterThanOrEqual(priceBox.x + priceBox.width);
    expect(heartsBox.x + heartsBox.width).toBeCloseTo(cardBox.x + cardBox.width - spacing.card, 0);
    await expect(cards.nth(1).locator('.rating-hearts')).toHaveCount(0);
    const types = page.getByRole('group', { name: '衣物类型筛选' });
    await expect(types.getByRole('button')).toHaveText(['全部', '上衣', '配饰']);
    await expect(page.getByRole('group', { name: '衣物季节筛选' })).toHaveCount(0);
    if (width === 390) {
      const titles = page.locator('.wardrobe-page-active .item-title');
      expect((await titles.first().boundingBox()).height).toBeGreaterThan((await titles.nth(2).boundingBox()).height);
    }
    const metrics = await page.locator('.wardrobe-page-active .metric-card').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    expect(metrics).toHaveLength(2);
    expect(metrics[0].width).toBeCloseTo(metrics[1].width, 0);
    expect(metrics[1].x - metrics[0].right).toBeCloseTo(spacing.section, 0);
    expect(cardBox.y - metrics[0].bottom).toBeCloseTo(spacing.section, 0);
    expect(Math.max(...metrics.map(box => box.y)) - Math.min(...metrics.map(box => box.y))).toBeLessThan(1);
    expect((await page.locator('.item-card').first().boundingBox()).y).toBeLessThan(360);
    await shot(page, `${width}-${theme}-page`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const filter = page.getByRole('button', { name: '筛选', exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    await filter.click();
    const seasonFilters = page.getByRole('group', { name: '衣物季节筛选' });
    for (const season of ['春', '夏', '秋', '冬']) {
      const button = seasonFilters.getByRole('button', { name: `筛选${season}季衣物`, exact: true });
      await expect(button).toBeVisible();
      await expect(button).toHaveText(season);
    }
    await expect(sheet.getByText('全部分类', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('textbox', { name: '搜索分类' })).toHaveCount(0);
    await seasonFilters.getByRole('button', { name: '筛选冬季衣物' }).click();
    await sheet.getByRole('button', { name: '配饰', exact: true }).click();
    await expect(sheet.getByRole('button', { name: '配饰', pressed: true })).toBeVisible();
    await waitForMotion(page);
    await shot(page, `${width}-${theme}-filter`);
    await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    await types.getByRole('button', { name: '配饰' }).click();
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveText([clothes[4].name]);
    await expect(page.locator('.wardrobe-page-active .metric-number')).toHaveText(['¥ 180', '1']);
    await types.getByRole('button', { name: '全部' }).click();
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    await filter.click();
    await expect(seasonFilters.getByRole('button', { pressed: true })).toHaveCount(0);
    const confirm = sheet.getByRole('button', { name: '确定', exact: true });
    const summer = seasonFilters.getByRole('button', { name: '筛选夏季衣物', exact: true });
    await summer.click();
    await expect(summer).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    await confirm.click();
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(1);
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveText('日常圆领短袖');
    await filter.click();
    await summer.click();
    await expect(summer).toHaveAttribute('aria-pressed', 'false');
    await confirm.click();
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    await page.getByRole('button', { name: '展开搜索', exact: true }).click();
    await page.getByRole('searchbox', { name: '搜索衣物', exact: true }).fill('不匹配');
    await expect(page.getByText('没有符合筛选条件的衣物')).toBeVisible();
    await expect(page.getByRole('button', { name: '清除筛选', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '清空搜索', exact: true }).click();
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    await page.getByRole('button', { name: '编辑衣物' + clothes[0].name, exact: true }).click();
    const dialog = page.locator('.record-edit-page');
    await expect(dialog.locator('.navigation-title')).toHaveText('编辑');
    await expect(dialog.getByRole('button', { name: '预览衣物照片' })).toBeEnabled();
    await expect(dialog.locator('.photo-image')).toBeVisible();
    await waitForMotion(page);
    await expect(dialog.getByRole('button', { name: '使用中' })).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: '吃灰中' }).click();
    await dialog.getByRole('button', { name: '喜爱度 4 颗红心' }).click();
    await dialog.getByRole('switch', { name: '固定到首页' }).click();
    await shot(page, `${width}-${theme}-edit`);
    await dialog.locator('[aria-label="名称"] input').fill('优化后衬衫');
    state.saveFail = true;
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog.getByRole('alert')).toHaveText('模拟保存失败');
    await expect(dialog.locator('[aria-label="名称"] input')).toHaveValue('优化后衬衫');
    state.saveFail = false;
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.writes.at(-1)).toEqual({ method: 'PUT', path: '/api/wardrobe/items/' + firstId,
      body: { status: '4', isPinned: 1, rating: 4, name: '优化后衬衫' } });
    const editSaved = page.getByRole('button', { name: '编辑衣物优化后衬衫', exact: true });
    const deleteLabel = '删除衣物';
    await expect(page.getByRole('button', { name: deleteLabel })).toHaveCount(0);
    await editSaved.click();
    await dialog.getByRole('button', { name: deleteLabel, exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: deleteLabel, exact: true });
    await expect(confirmation).toContainText('优化后衬衫');
    await waitForMotion(page);
    await shot(page, `${width}-${theme}-delete`);
    await confirmation.getByRole('button', { name: '确定', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(editSaved).toHaveCount(0);
    expect(state.writes.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/wardrobe/items/' + firstId });
    await page.getByRole('button', { name: '新增', exact: true }).click();
    await expect(dialog).toHaveAccessibleName('新增');
    await expect(dialog.locator('.navigation-title')).toHaveText('新增');
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toHaveText('保存');
    await expect(dialog.getByRole('button', { name: '上传衣物照片', exact: true })).toBeVisible();
    await waitForMotion(page);
    await shot(page, `${width}-${theme}-add`);
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page.getByRole('button', { name: '新增', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '分类', exact: true })).toHaveCount(0);
    await openWardrobeCategories(page);
    await page.getByRole('button', { name: '编辑分类配饰', exact: true }).click();
    const category = page.getByRole('dialog', { name: '衣橱分类编辑', exact: true });
    await expect(category).toBeVisible();
    await expect(category.getByRole('button', { name: '保存', exact: true })).toHaveText('保存');
    await waitForMotion(page);
    await shot(page, `${width}-${theme}-category`);
    await category.getByRole('button', { name: '取消', exact: true }).click();
    expect(errors).toEqual([]);
  });
  test(`编辑衣物 加载重试、图片与季节多选 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
    const record = { ...clothes[0], name: clothes[1].name, remark: clothes[0].remark.repeat(6) };
    const detail = gate(), photo = gate();
    const ok = data => ({ json: { code: 0, message: null, data } });
    let reads = 0, previews = 0, saved;
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/wardrobe/categories': ok([{ id: '81', name: '上衣', parentId: '0', preset: true }]),
      ['GET /api/wardrobe/items/' + firstId]: async () => {
        await detail.promise;
        return ++reads === 1 ? { json: { code: 1, message: '模拟详情失败' } } : ok(record);
      },
      ['GET /api/file/preview/' + record.fileId]: async () => {
        await photo.promise;
        return ++previews === 1 ? { status: 404 } : shirtPhoto;
      },
      ['PUT /api/wardrobe/items/' + firstId]: request => {
        saved = request.postDataJSON();
        return { json: { code: 1, message: '模拟保存失败' } };
      },
    });
    try {
      await page.goto('/#/pages/goods/wardrobe-edit?id=' + firstId);
      const editor = page.getByRole('region', { name: '编辑', exact: true });
      const button = name => editor.getByRole('button', { name, exact: true });
      const field = editor.locator('.photo-field');
      const frame = field.locator('.photo-frame');
      await expect(editor.getByRole('status', { name: '正在加载衣物详情' })).toBeVisible();
      const before = await stableBox(field);
      const preview = await stableBox(frame);
      expect(preview).toMatchObject({ width: 120, height: 160 });
      const formHeight = (await stableBox(editor.locator('.page-state'))).height;
      await shot(page, `${width}-${theme}-editor-loading`);
      detail.release();
      await expect(editor.getByRole('alert')).toContainText('模拟详情失败');
      await expect(button('保存')).toHaveCount(0);
      await button('重试').click();
      await expect(field.getByRole('status', { name: '正在加载衣物照片' })).toBeVisible();
      expect(await stableBox(field)).toEqual(before);
      expect(await stableBox(frame)).toEqual(preview);
      expect((await stableBox(editor.locator('.page-state'))).height).toBe(formHeight);
      photo.release();
      await button('重试编辑照片').click();
      await expect(button('预览衣物照片')).toBeEnabled();
      expect(await stableBox(field)).toEqual(before);
      expect(await stableBox(field.locator('.photo-image'))).toEqual(preview);
      expect((await stableBox(button('更换照片'))).height).toBeGreaterThanOrEqual(spacing.controlMin);
      const removePhoto = button('移除衣物照片');
      const [target, badge] = await Promise.all([stableBox(removePhoto), stableBox(removePhoto.locator('.photo-remove-badge'))]);
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(badge.y - preview.y).toBeCloseTo(spacing.detail, 0);
      expect(preview.x + preview.width - badge.x - badge.width).toBeCloseTo(spacing.detail, 0);
      await shot(page, `${width}-${theme}-long`);
      await removePhoto.click();
      await expect(button('上传衣物照片')).toBeEnabled();
      expect(await stableBox(field)).toEqual(before);
      expect(await stableBox(frame)).toEqual(preview);
      const seasonGroup = editor.getByRole('group', { name: '适用季节' });
      const seasons = seasonGroup.getByRole('button');
      await expect(seasons).toHaveCount(4);
      await expect.poll(() => seasonGroup.evaluate(group => {
        const images = Array.from(group.querySelectorAll('.season-icon img'));
        return new Set(images.filter(image => image.naturalWidth > 0).map(image => image.src)).size;
      })).toBe(4);
      await expect(editor.getByText('可多选', { exact: true })).toHaveCount(0);
      const [price, date, season] = await Promise.all(['价格', '购买日期', '季节'].map(label =>
        stableBox(editor.getByText(label, { exact: true }))));
      expect(price.y).toBe(date.y);
      expect(price.x).toBeLessThan(date.x);
      expect(date.y).toBeLessThan(season.y);
      const dark = theme === 'dark';
      const selectedBorder = dark ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)';
      const idleBorder = dark ? 'rgb(85, 88, 97)' : 'rgb(224, 226, 230)';
      for (const [name, selected] of [['适用季节春', true], ['适用季节冬', false], ['使用中', true], ['吃灰中', false]]) {
        const option = button(name);
        await expect(option).toHaveCSS('border-radius', spacing.controlMin / 2 + 'px');
        await expect(option).toHaveCSS('border-top-width', spacing.hairline + 'px');
        await expect(option).toHaveCSS('border-top-color', selected ? selectedBorder : idleBorder);
        await expect(option).toHaveCSS('background-color', dark ? 'rgb(73, 75, 82)' : 'rgb(255, 255, 255)');
        await expect(option).toHaveCSS('box-shadow', 'none');
        await expect(option.locator('.category-icon')).toHaveCount(selected ? 1 : 0);
        await expect(option.locator('.season-label')).toHaveCSS('color', dark ? 'rgb(255, 255, 255)' : 'rgb(34, 35, 38)');
      }
      // 扁平按钮仍须完整显示，逐层检查底边是否被裁切。
      for (const name of ['适用季节冬', '已赠出']) {
        const clippedBy = await button(name).evaluate(node => {
          const bottom = node.getBoundingClientRect().bottom;
          for (let parent = node.parentElement; parent && !parent.classList.contains('page-state'); parent = parent.parentElement) {
            if (getComputedStyle(parent).overflowY !== 'visible' && parent.getBoundingClientRect().bottom < bottom) {
              return parent.className || parent.tagName;
            }
          }
          return null;
        });
        expect(clippedBy, name + ' 底部被裁切').toBeNull();
      }
      const sizes = await Promise.all((await seasons.all()).map(option => option.boundingBox()));
      for (const box of sizes) {
        expect(box.y).toBe(sizes[0].y);
        expect(box.width).toBeCloseTo(sizes[0].width, 0);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(spacing.controlMin);
      }
      await button('适用季节春').click();
      await button('适用季节冬').click();
      await expect(button('适用季节春')).toHaveAttribute('aria-pressed', 'false');
      await expect(button('适用季节冬')).toHaveAttribute('aria-pressed', 'true');
      await expect(button('适用季节春')).toHaveCSS('border-top-color', idleBorder);
      await expect(button('适用季节冬')).toHaveCSS('border-top-color', selectedBorder);
      await expect(button('适用季节冬').locator('.category-icon')).toHaveCount(1);
      await expect(button('适用季节春').locator('.category-icon')).toHaveCount(0);
      await expect(seasons.locator('.season-icon')).toHaveCount(4);
      await button('吃灰中').click();
      await expect(button('使用中')).toHaveCSS('border-top-color', idleBorder);
      await expect(button('吃灰中')).toHaveCSS('border-top-color', selectedBorder);
      await button('使用中').click();
      await button('购买日期').click();
      const calendar = page.getByRole('dialog', { name: '购买日期日历' });
      await expect(calendar.getByRole('button', { name: record.purchaseDate })).toHaveAttribute('aria-pressed', 'true');
      await waitForMotion(page);
      await shot(page, `${width}-${theme}-calendar`);
      const clear = calendar.getByRole('button', { name: '清除', exact: true });
      const [todayBox, clearBox] = await Promise.all([
        stableBox(calendar.getByRole('button', { name: '今天', exact: true })), stableBox(clear),
      ]);
      expect(todayBox.y).toBeCloseTo(clearBox.y, 0);
      expect(todayBox.x + todayBox.width).toBeLessThanOrEqual(clearBox.x);
      await clear.click();
      await expect(button('购买日期')).toHaveText('请选择日期');
      await button('保存').click();
      await expect(editor.getByRole('alert')).toContainText('模拟保存失败');
      expect(saved).toEqual({ fileId: null, purchaseDate: null, season: ['秋', '冬'] });
    } finally {
      detail.release();
      photo.release();
    }
  });

  test(`衣柜优化 首载空单多与刷新 ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
    const state = await fixture(page);
    for (const count of [0, 1, 6]) {
      state.rows = structuredClone(clothes.slice(0, count)); state.hold = gate();
      await page.goto('/#/pages/goods/wardrobe'); await page.reload();
      await expect(page.locator('.item-photo .goods-image-skeleton').first()).toBeVisible();
      await expect(page.locator('.wardrobe-page-active .metric-skeleton')).toHaveCount(2);
      await expect(page.getByRole('status', { name: '正在加载总价值', exact: true })).toHaveClass(/\bmetric-skeleton\b/);
      const summaryHeight = (await page.locator('.wardrobe-page-active .summary').boundingBox()).height;
      const initial = await page.locator('.item-grid').first().boundingBox();
      await shot(page, `${width}-${theme}-${count}-loading`);
      state.hold.release(); state.hold = null;
      await expect(page.locator('.wardrobe-page-active .metric-skeleton')).toHaveCount(0);
      await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(count);
      expect(Math.abs((await page.locator('.wardrobe-page-active .summary').boundingBox()).height - summaryHeight)).toBeLessThanOrEqual(1);
      if (!count) await expect(page.locator('.wardrobe-empty')).toBeVisible();
      else expect(Math.abs((await page.locator('.item-grid').first().boundingBox()).y - initial.y)).toBeLessThan(1);
      await shot(page, `${width}-${theme}-${count}-loaded`);
      const selector = count ? '.item-grid' : '.wardrobe-empty';
      // 下拉仅移动分页内容，按当前页测量列表位置。
      const geometry = () => page.evaluate(selector => {
        const pane = document.querySelector('.wardrobe-page-active');
        const content = pane.querySelector(selector).getBoundingClientRect();
        return { height: content.height, relativeTop: content.y - pane.getBoundingClientRect().y };
      }, selector);
      const before = await geometry();
      state.hold = gate();
      await pullDown(page, '.category-pager-scroll:has(.wardrobe-page-active)');
      const listState = page.locator('.wardrobe-page-active .page-state');
      await expect(listState).toHaveAttribute('aria-busy', 'true');
      await expect(listState.locator('.loading-spinner, .loading-track')).toHaveCount(0);
      await expect(page.locator('.wardrobe-page-active .metric-skeleton')).toHaveCount(0);
      await expect(page.locator('.content-skeleton')).toHaveCount(0);
      const during = await geometry();
      expect(Math.abs(during.height - before.height)).toBeLessThan(1);
      expect(Math.abs(during.relativeTop - before.relativeTop)).toBeLessThan(1);
      state.hold.release(); state.hold = null;
      await expect(listState).toHaveAttribute('aria-busy', 'false');
    }
    state.readFail = true;
    await pullDown(page, '.category-pager-scroll:has(.wardrobe-page-active)');
    await expect(page.getByRole('alert')).toHaveAccessibleName('更新失败：模拟衣柜加载失败');
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
    state.readFail = false;
    await page.getByRole('alert').getByRole('button', { name: '重试', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('.wardrobe-page-active .item-title')).toHaveCount(6);
  });
}

test('衣橱列表到编辑复用照片，等待详情时保留图片，换图只请求新附件', async ({ page, apiMock }) => {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
  const record = clothes[0];
  const changed = 'd077a824-a942-40ae-9b60-a4e20bbde800';
  const detail = gate(), downloads = [];
  const ok = data => ({ json: { code: 0, message: null, data } });
  let fileId = record.fileId;
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/wardrobe/categories': ok([{ id: '81', name: '上衣', parentId: '0', preset: true }]),
    'GET /api/wardrobe/items': request => ok(wardrobePage([record], request)),
    'GET /api/wardrobe/stats': ok({ totalCount: 1, totalValue: 100, avgPurchasePrice: 100, seasonCount: { 春: 1, 秋: 1 }, categoryCount: { 上衣: 1 } }),
    ['GET /api/wardrobe/items/' + record.id]: async () => {
      await detail.promise;
      return ok({ ...record, fileId });
    },
    ['GET /api/file/preview/' + record.fileId]: () => { downloads.push(record.fileId); return shirtPhoto; },
    ['GET /api/file/preview/' + changed]: () => { downloads.push(changed); return shirtPhoto; },
  });
  const edit = page.getByRole('button', { name: '编辑衣物' + record.name, exact: true });
  const editor = page.getByRole('region', { name: '编辑', exact: true });
  const preview = editor.getByRole('button', { name: '预览衣物照片' });
  try {
    await page.goto('/#/pages/goods/wardrobe');
    await expect(page.locator('.wardrobe-page-active .item-photo.goods-media-loaded')).toBeVisible();
    await edit.click();
    await expect(editor.getByRole('status', { name: '正在加载衣物详情' })).toBeVisible();
    await expect(editor.locator('.photo-image')).toBeVisible();
    await expect(editor.getByRole('status', { name: '正在加载衣物照片' })).toHaveCount(0);
    detail.release();
    await expect(preview).toBeEnabled();
    await editor.getByRole('button', { name: '取消' }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.locator('.wardrobe-page-active .item-photo.goods-media-loaded')).toBeVisible();
    expect(downloads).toEqual([record.fileId]);
    fileId = changed;
    await edit.click();
    await expect(preview).toBeEnabled();
    expect(downloads).toEqual([record.fileId, changed]);
  } finally { detail.release(); }
});
