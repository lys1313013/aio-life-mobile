import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'

const spacing = JSON.parse(await readFile(new URL('../src/styles/spacing.json', import.meta.url), 'utf8'))
const bundle = await build({ entryPoints: [new URL('../src/pages/home/services/weread-shelf.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node' })
const { wereadMonthSnapProgress, wereadMonthSnapTarget, wereadShelfLayout, wereadShelfColumns, wereadShelfWidth } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'))

test('本月仅在展开与收起之间就近吸附，越过月卡右边后本周和封面均不回拉', () => {
  for (const end of [141, 156, 168, 192]) {
    assert.equal(wereadMonthSnapTarget(1, end), 0)
    assert.equal(wereadMonthSnapTarget(end / 2 - 1, end), 0)
    assert.equal(wereadMonthSnapTarget(end / 2, end), end)
    assert.equal(wereadMonthSnapTarget(end - 1, end), end)
    for (const left of [-1, 0, 0.5, end - 0.5, end, end + 1, end + 24, end * 2]) {
      assert.equal(wereadMonthSnapTarget(left, end), null)
    }
  }
  assert.equal(wereadMonthSnapTarget(10, 0), null)
})

test('月卡归位在 380 毫秒内平滑起步和减速，延迟帧不会越过目标', () => {
  assert.deepEqual([-1, 0, 95, 190, 285, 380, 500].map(wereadMonthSnapProgress),
    [0, 0, 0.15625, 0.5, 0.84375, 1, 1])
  for (let time = 1; time <= 380; time++) {
    assert.ok(wereadMonthSnapProgress(time) > wereadMonthSnapProgress(time - 1))
  }
})

test('窄卡片完整容纳三列，宽卡片增加列数，列宽加留白不超出视口', () => {
  for (const viewport of [272, 304, 364, 392, 600, 900]) {
    const { columnWidth, visibleColumns } = wereadShelfWidth(viewport)
    assert.ok(visibleColumns >= 3)
    assert.ok(columnWidth >= 44)
    assert.ok(Math.abs(columnWidth * visibleColumns + 12 * (visibleColumns - 1) + 24 - viewport) < 1e-9)
    if (viewport >= 600) assert.ok(visibleColumns > 3)
  }
})

test('合并书架在桌面窄列展开本月时完整显示两期，右侧不露出书封细边', () => {
  for (const width of [294, 304.66, 317, 366, 392]) {
    const { previewWidth, coverWidth } = wereadShelfLayout(280, 280, true, width)
    const nextBookLeft = 2 * previewWidth + 3 * spacing.card
    assert.ok(nextBookLeft >= width && nextBookLeft < width + 2)
    assert.ok(previewWidth + coverWidth + 3 * spacing.card <= width)
  }
})

test('普通卡片一排，高卡片增加排数，封面保持比例且不会无限放大', () => {
  for (const height of [240, 250, 280, 400, 520, 800]) {
    const layout = wereadShelfLayout(height, height)
    assert.equal(layout.rows > 1, height >= 400)
    assert.ok(layout.coverHeight >= 124 && layout.coverHeight <= 180)
    assert.ok(Math.abs(layout.coverWidth / layout.coverHeight - 2 / 3) < 1e-9)
    assert.ok(layout.rows * layout.itemHeight <= layout.bodyHeight)
    assert.ok(layout.coverHeight === Math.min(layout.itemHeight, 180))
    const merged = wereadShelfLayout(height, height, true)
    assert.ok(merged.coverHeight <= merged.itemHeight)
    assert.equal(merged.bodyHeight, layout.bodyHeight)
    assert.equal(merged.coverHeight / merged.coverWidth, 1.5)
  }
  assert.deepEqual(wereadShelfLayout(520, 280), wereadShelfLayout(280, 280))
  assert.ok(wereadShelfLayout(undefined, 240).bodyHeight < wereadShelfLayout(240, 240).bodyHeight)
})

test('高卡片按列容纳多排，分页前后顺序稳定，尾列与长 ID 不丢失', () => {
  const books = Array.from({ length: 14 }, (_, index) => ({ bookId: '92233720368547758' + index }))
  for (const height of [240, 400, 520]) {
    const { rows } = wereadShelfLayout(height, height)
    const columns = wereadShelfColumns(books, rows)
    assert.deepEqual(columns.flat(), books)
    assert.ok(columns.every(column => column.length <= rows))
    assert.deepEqual(wereadShelfColumns(books.slice(0, 6), rows).flat(), books.slice(0, 6))
    assert.deepEqual(wereadShelfColumns([], rows), [])
    assert.deepEqual(wereadShelfColumns([books[0]], rows), [[books[0]]])
  }
})
