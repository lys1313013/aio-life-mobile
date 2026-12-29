import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildSync } from 'esbuild'

const data = JSON.parse(readFileSync('src/pages/home/services/home-scenes.generated.json', 'utf8'))
const code = buildSync({
  entryPoints: ['src/pages/home/services/home-scene.ts'], bundle: true, write: false, format: 'esm',
}).outputFiles[0].contents
const { homeScene } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const scene = (day, time = '20:00') => homeScene(Date.parse(day + 'T' + time + ':00+08:00'))
const prefix = '/assets/home-scenes/' + data.version + '/'

test('北京时间跨日、跨季节和时段边界统一换图，不取设备所在时区', () => {
  assert.deepEqual(homeScene(Date.parse('2026-12-31T16:00:00Z')), scene('2027-01-01', '00:00'))
  assert.equal(scene('2027-01-01').date, '1月1日　星期五')
  assert.equal(scene('2026-12-31', '23:59').greeting, '新年将至')
  assert.equal(scene('2027-01-01', '00:00').greeting, '新年好')
  const seasons = ['winter','winter','spring','spring','spring','summer','summer','summer','autumn','autumn','autumn','winter']
  for (const [index, season] of seasons.entries()) {
    const day = '2026-' + String(index + 1).padStart(2, '0') + '-12'
    assert.equal(scene(day).path, prefix + season + '/evening.webp')
  }
  for (const [hour, period] of [[0,'midnight'],[5,'dawn'],[8,'morning'],[11,'noon'],[14,'afternoon'],[17,'sunset'],[19,'evening'],[22,'night']]) {
    const utc = Date.UTC(2026, 6, 16, hour - 8)
    assert.equal(homeScene(utc).path, prefix + 'summer/' + period + '.webp')
    assert.notEqual(homeScene(utc - 1).path, homeScene(utc).path)
  }
})

test('节日覆盖季节，农历正日优先于公历，春节延续不覆盖其他正日', () => {
  for (const [date, theme] of [
    ['2027-02-05','spring-eve'], ['2027-02-06','spring-festival'], ['2027-02-12','spring-festival'],
    ['2027-02-13','winter'], ['2027-02-20','lantern'], ['2029-02-14','valentine'],
    ['2031-10-01','mid-autumn'], ['2026-12-25','christmas'], ['2041-01-01','new-year'],
  ]) assert.equal(scene(date).path, prefix + theme + '/evening.webp')
  for (let year = 2024; year <= 2040; year++) {
    assert.equal(Object.keys(data.dates).filter(day => day.startsWith(year + '-')).length, 9)
  }
})

test('四季与节日的各时段都有配套底色、标题和日期颜色', () => {
  const themes = [...data.seasons, ...Object.keys(data.greetings)]
  assert.equal(themes.length, 24)
  assert.equal(data.periods.length, 8)
  for (const theme of themes) {
    const palette = data.palettes[data.slots[theme] || theme]
    assert.equal(palette.length, 8)
    for (const colors of palette) {
      assert.equal(colors.length, 3)
      for (const colour of colors) assert.match(colour, /^#[0-9a-f]{6}$/i)
    }
  }
})
