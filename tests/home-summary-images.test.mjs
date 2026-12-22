import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transform } from 'esbuild'

const attachments = await readFile(new URL('../src/services/attachments.ts', import.meta.url), 'utf8')
const paths = await readFile(new URL('../src/services/image-path.ts', import.meta.url), 'utf8')
const contract = await readFile(new URL('../src/services/contract.ts', import.meta.url), 'utf8')
const stripImports = source => source.replace(/^import .*\n/gm, '')
async function compile(native) {
  const code = [
    contract.match(/export function isAttachmentKey[^]*?\n}/)[0],
    stripImports(paths),
    stripImports(attachments).replace(native
      ? /\/\/ #ifdef WEB[^]*?\/\/ #endif/g
      : /\/\/ #ifndef WEB[^]*?\/\/ #endif/g, ''),
  ].join('\n').replace(/\bexport /g, '')
  return (await transform(code, { loader: 'ts' })).code
}
const [web, native] = await Promise.all([compile(false), compile(true)])
const previewSource = await readFile(new URL('../src/pages/home/services/device-preview.ts', import.meta.url), 'utf8')
const previewCode = (await transform(previewSource, { loader: 'ts', format: 'esm' })).code
const { clearDeviceBackdrop, createDevicePreview } = await import('data:text/javascript;base64,' + Buffer.from(previewCode).toString('base64'))

function deviceImage(rows) {
  const colors = {
    '.': [245, 245, 247, 255], '#': [25, 25, 27, 255], w: [255, 255, 255, 255],
    '-': [135, 135, 137, 255], t: [0, 0, 0, 0], b: [200, 192, 170, 255],
  }
  const pixels = Uint8ClampedArray.from([...rows.join('')].flatMap(key => colors[key]))
  return { pixels, clear: () => clearDeviceBackdrop(pixels, rows[0].length, rows.length) }
}

test('设备商品图只去除连到边缘的浅底，保留外壳白色和机身内部同色标志', () => {
  const f = deviceImage(['.......', '..w##..', '..#.#..', '..###..', '.......'])
  assert.deepEqual(f.clear(), { left: 2, top: 1, width: 3, height: 3 })
  assert.equal(f.pixels[3], 0)
  assert.deepEqual([...f.pixels.slice(9 * 4, 10 * 4)], [255, 255, 255, 255])
  assert.deepEqual([...f.pixels.slice(17 * 4, 18 * 4)], [245, 245, 247, 255])
})

test('设备图片边缘混入的灰底转换成半透明轮廓，深色卡面不留白线', () => {
  const f = deviceImage(['......', '.-###.', '......'])
  f.clear()
  assert.deepEqual([...f.pixels.slice(7 * 4, 8 * 4)], [25, 25, 27, 128])
})

test('透明 PNG、非浅色背景、主体触边或没有主体的图片沿用原图', async () => {
  for (const rows of [
    ['ttt', 't#t', 'ttt'], ['...', '.t.', '...'], ['bbb', 'b#b', 'bbb'],
    ['.#.', '.#.', '...'], ['...', '...', '...'],
  ]) assert.equal(deviceImage(rows).clear(), null)
  assert.equal(await createDevicePreview('unavailable', null)('mock:original'), 'mock:original')
})

function fixture(platform = web) {
  const session = { token: 'old-user' }, requests = []
  const fetch = (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }))
  const uni = { downloadFile: options => requests.push({ url: options.url, options }), reLaunch: () => {} }
  const init = new Function('session', 'clearSession', 'apiUrl', 'fetch', 'uni',
    platform + '\nreturn { authFileUrl, authStorageImageUrl, publicImageUrl };')
  return {
    ...init(session, () => { session.token = '' }, path => '/api' + path, fetch, uni),
    requests, session,
  }
}

const id = 'b3863ef5-d24e-4120-964e-9cc49f01c879'
const cover = '/creative-works/9007199254740993/cover'
const png = () => new Response(new Blob(['image'], { type: 'image/png' }))
const tick = () => new Promise(setImmediate)

test('移动 H5 只向内部附件发送 Token，附件缺失时通过同一通道回退', async () => {
  const f = fixture()
  const task = f.authFileUrl(id, cover)
  assert.equal(f.requests[0].url, '/api/file/preview/' + id)
  assert.equal(f.requests[0].options.headers.Authorization, 'Bearer old-user')
  assert.equal(f.requests[0].options.credentials, 'omit')
  assert.equal(f.requests[0].options.redirect, 'error')
  f.requests[0].resolve(new Response(null, { status: 404 }))
  await tick()
  assert.equal(f.requests[1].url, '/api' + cover)
  f.requests[1].resolve(png())
  const url = await task
  assert.match(url, /^blob:/)
  URL.revokeObjectURL(url)
})

test('移动 H5 丢弃旧账号响应，拒绝外链、重定向和非图片预览', async () => {
  const f = fixture()
  await assert.rejects(f.authFileUrl('https://external.example/a.png'), /附件 ID 无效/)
  assert.equal(f.publicImageUrl('https://external.example/a.png'), 'https://external.example/a.png')
  assert.equal(f.publicImageUrl('https://name:secret@external.example/a.png'), '')
  assert.equal(f.publicImageUrl('//external.example/a.png'), '')
  assert.equal(f.requests.length, 0)
  const redirect = f.authFileUrl(id, cover)
  f.requests[0].reject(Error('blocked redirect'))
  await assert.rejects(redirect, /blocked redirect/)
  assert.equal(f.requests.length, 1)
  const preview = f.authStorageImageUrl('a b&c.png')
  assert.equal(f.requests[1].url, '/api/system/storage/preview?key=a%20b%26c.png')
  f.requests[1].resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }))
  await assert.rejects(preview, /图片响应格式无效/)
  const switched = f.authFileUrl(id)
  f.session.token = 'new-user'
  f.requests[2].resolve(png())
  await assert.rejects(switched, /登录状态已变化/)
})

test('移动 H5 使用已确认的 AVIF MIME，通用二进制响应仍不可预览', async () => {
  const bytes = await readFile(new URL('./fixtures/device-preview.avif', import.meta.url))
  const f = fixture()
  const accepted = f.authFileUrl(id)
  f.requests[0].resolve(new Response(bytes, { headers: { 'Content-Type': 'image/avif' } }))
  const url = await accepted
  try {
    const blob = await (await fetch(url)).blob()
    assert.equal(blob.type, 'image/avif')
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), bytes)
  } finally {
    URL.revokeObjectURL(url)
  }
  const rejected = f.authFileUrl(id, cover)
  f.requests[1].resolve(new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }))
  await assert.rejects(rejected, /图片响应格式无效/)
  assert.equal(f.requests.length, 2)
})

test('原生端只通过当前 API 下载图片，账号已切换时拒绝旧结果', async () => {
  const f = fixture(native)
  const task = f.authFileUrl(id)
  const { url, options } = f.requests[0]
  assert.equal(url, '/api/file/preview/' + id)
  assert.equal(options.header.Authorization, 'Bearer old-user')
  f.session.token = 'new-user'
  options.success({ statusCode: 200, tempFilePath: 'old-user-photo' })
  await assert.rejects(task, /登录状态已变化/)
})
