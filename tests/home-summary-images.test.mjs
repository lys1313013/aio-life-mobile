import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transform } from 'esbuild'

const retryPolicy = await readFile(new URL('../src/services/get-retry.ts', import.meta.url), 'utf8')
const attachments = await readFile(new URL('../src/services/attachments.ts', import.meta.url), 'utf8')
const paths = await readFile(new URL('../src/services/image-path.ts', import.meta.url), 'utf8')
const contract = await readFile(new URL('../src/services/contract.ts', import.meta.url), 'utf8')
const stripImports = source => source.replace(/^import .*\n/gm, '')
async function compile(native) {
  const code = [
    contract.match(/export function isAttachmentKey[^]*?\n}/)[0],
    stripImports(paths),
    (retryPolicy + '\n' + stripImports(attachments)).replace(native
      ? /\/\/ #ifdef WEB[^]*?\/\/ #endif/g
      : /\/\/ #ifndef WEB[^]*?\/\/ #endif/g, ''),
  ].join('\n').replace(/\bexport /g, '')
  return (await transform(code, { loader: 'ts' })).code
}
const [web, native] = await Promise.all([compile(false), compile(true)])
const previewSource = await readFile(new URL('../src/pages/home/services/goods-preview.ts', import.meta.url), 'utf8')
const previewCode = (await transform(previewSource, { loader: 'ts', format: 'esm' })).code
const { clearGoodsBackdrop, createGoodsPreview } = await import('data:text/javascript;base64,' + Buffer.from(previewCode).toString('base64'))

function goodsImage(rows) {
  const colors = {
    '.': [245, 245, 247, 255], '#': [25, 25, 27, 255], w: [255, 255, 255, 255],
    '-': [135, 135, 137, 255], t: [0, 0, 0, 0], b: [200, 192, 170, 255],
    s: [30, 30, 30, 64], g: [241, 241, 244, 255],
  }
  const pixels = Uint8ClampedArray.from([...rows.join('')].flatMap(key => colors[key]))
  return { pixels, clear: () => clearGoodsBackdrop(pixels, rows[0].length, rows.length) }
}

test('商品图只去除连到边缘的浅底，保留外壳白色和机身内部同色标志', () => {
  const f = goodsImage(['.......', '..w##..', '..#.#..', '..###..', '.......'])
  assert.deepEqual(f.clear(), { left: 2, top: 1, width: 3, height: 3 })
  assert.equal(f.pixels[3], 0)
  assert.deepEqual([...f.pixels.slice(9 * 4, 10 * 4)], [255, 255, 255, 255])
  assert.deepEqual([...f.pixels.slice(17 * 4, 18 * 4)], [245, 245, 247, 255])
})

test('商品图片边缘混入的灰底转换成半透明轮廓，深色卡面不留白线', () => {
  const f = goodsImage(['......', '.-###.', '......'])
  f.clear()
  assert.deepEqual([...f.pixels.slice(7 * 4, 8 * 4)], [25, 25, 27, 128])
})

test('透明设备图只清理孤立白点，保留分开的耳机、半透明阴影和原图留白', () => {
  const f = goodsImage(['wtttttttt', 'ttwwttwwt', 'ttwwttwwt', 'ttwsttwst', 'ttttttttt'])
  const original = f.pixels.slice()
  assert.deepEqual(f.clear(), { left: 0, top: 0, width: 9, height: 5 })
  assert.equal(f.pixels[3], 0)
  assert.deepEqual(f.pixels.slice(4), original.slice(4))
})

test('浅灰底允许轻微色差，孤立杂点不影响缩略图裁切', () => {
  const f = goodsImage(['..g.....', '.w..##..', '....##..', '....##..', '......g.'])
  assert.deepEqual(f.clear(), { left: 4, top: 1, width: 2, height: 3 })
  assert.equal(f.pixels[9 * 4 + 3], 0)
})

test('白色机身轮廓和背景接近或只剩微小细节时，放弃去底并用原图展示圆角', () => {
  const white = goodsImage(['.......', '.wwwww.', '.ww#ww.', '.wwwww.', '.......'])
  assert.equal(white.clear(), 'rounded')
  const tiny = goodsImage(['.......', '.......', '...#...', '.......', '.......'])
  assert.equal(tiny.clear(), 'rounded')
})

test('干净透明 PNG、非浅色背景、主体触边或没有主体的图片沿用原图', async () => {
  for (const rows of [
    ['tttt', 'twwt', 'twst', 'tttt'],
    ['ttt', 't#t', 'ttt'], ['...', '.t.', '...'], ['bbb', 'b#b', 'bbb'],
    ['.#.', '.#.', '...'], ['...', '...', '...'],
  ]) assert.equal(goodsImage(rows).clear(), null)
  assert.equal(await createGoodsPreview('unavailable', null)('mock:original'), 'mock:original')
})

function fixture(platform = web) {
  const session = { token: 'old-user' }, requests = []
  const fetch = (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }))
  const uni = { downloadFile: options => requests.push({ url: options.url, options }), reLaunch: () => {} }
  const timers = [], delays = []
  let revision = 0
  const init = new Function('window', 'unlockNavigationRevision', 'setTimeout', 'session', 'clearSession', 'apiUrl', 'fetch', 'uni',
    platform + '\nreturn { authFileUrl, authStorageImageUrl, publicImageUrl, downloadPublicImage, authDocumentUrl };')
  return {
    ...init({ location: { origin: 'https://mobile.example' } }, () => revision, (run, delay) => { timers.push(run); delays.push(delay) }, session, () => { session.token = '' }, path => '/api' + path, fetch, uni),
    requests, session, delays, navigate() { revision++ },
    async advance() { await tick(); assert.equal(timers.length, 1); timers.shift()(); await tick() },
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

for (const platform of [web, native]) {
  const label = platform === web ? 'H5' : '原生端'
  const network = request => platform === web
    ? request.reject(new TypeError('Failed to fetch'))
    : request.options.fail({ errMsg: 'downloadFile:fail network error' })
  const respond = (request, status) => platform === web
    ? request.resolve(status === 200 ? png() : new Response(null, { status }))
    : request.options.success({ statusCode: status, tempFilePath: 'wxfile://image' })

  test(label + ' 图片网络异常及 5xx 共用五次退避，耗尽后手动重试重置预算', async () => {
    const f = fixture(platform)
    const task = f.authFileUrl(id)
    for (let i = 0; i < 5; i++) {
      if (i % 2) respond(f.requests[i], 503)
      else network(f.requests[i])
      await f.advance()
    }
    respond(f.requests[5], 500)
    await assert.rejects(task, /附件加载失败/)
    assert.deepEqual(f.delays, [1000, 2000, 4000, 8000, 16000])
    assert.equal(f.requests.length, 6)
    assert.ok(f.requests.every(r => (r.options.headers || r.options.header).Authorization === 'Bearer old-user'))
    const manual = f.authFileUrl(id)
    respond(f.requests[6], 502)
    await f.advance()
    assert.equal(f.delays.at(-1), 1000)
    respond(f.requests[7], 200)
    URL.revokeObjectURL(await manual)
  })

  test(label + ' 公共图片失败后自动恢复，不带凭据，退避期间释放队列名额', async () => {
    const f = fixture(platform)
    let running = 0
    const task = f.downloadPublicImage('/api/f/example.png', { schedule: async send => {
      running++
      try { return await send() } finally { running-- }
    } })
    respond(f.requests[0], 503)
    await tick()
    assert.equal(running, 0)
    await f.advance()
    assert.equal(running, 1)
    respond(f.requests[1], 200)
    URL.revokeObjectURL(await task)
    assert.equal(running, 0)
    for (const { options } of f.requests) {
      assert.deepEqual(options.headers || options.header, {})
      if (platform === web) assert.equal(options.referrerPolicy, 'no-referrer')
      else assert.equal(options.timeout, 60000)
    }
  })

  test(label + ' 4xx、取消、重试中超时及普通文档失败不继续下载', async () => {
    for (const fault of [403, 404, 429, 'abort', 'timeout', 'document']) {
      const f = fixture(platform)
      const task = fault === 'document' ? f.authDocumentUrl(id) : f.authStorageImageUrl('a.png')
      if (fault === 'timeout') { network(f.requests[0]); await f.advance() }
      const last = f.requests.at(-1)
      if (typeof fault === 'number') respond(last, fault)
      else if (fault === 'document') network(last)
      else if (platform === web) last.reject(new DOMException('stop', fault === 'abort' ? 'AbortError' : 'TimeoutError'))
      else last.options.fail(fault === 'abort' ? { errMsg: 'downloadFile:fail abort' } : { errCode: 5 })
      await assert.rejects(task)
      assert.deepEqual(f.delays, fault === 'timeout' ? [1000] : [])
    }
  })

  test(label + ' 导航、换账号或组件卸载后取消重试', async () => {
    for (const change of ['navigate', 'account', 'unmount']) {
      let active = true
      const f = fixture(platform)
      const task = f.authFileUrl(id, null, { active: () => active })
      const cancelled = assert.rejects(task, /取消/)
      network(f.requests[0])
      await tick()
      if (change === 'navigate') f.navigate()
      if (change === 'account') f.session.token = 'different'
      if (change === 'unmount') active = false
      await f.advance()
      await cancelled
      assert.equal(f.requests.length, 1)
    }
  })
}

test('H5 仅公开外链跨域读取失败后允许浏览器直接显示，不泄露凭据', async () => {
  const f = fixture()
  const url = 'https://images.example/book.jpg'
  const task = f.downloadPublicImage(url)
  assert.equal(f.requests[0].options.mode, 'cors')
  f.requests[0].reject(new TypeError('Failed to fetch'))
  await f.advance()
  const retry = f.requests[1]
  assert.equal(retry.options.mode, 'no-cors')
  assert.equal(retry.options.credentials, 'omit')
  assert.deepEqual(retry.options.headers, {})
  retry.resolve({ type: 'opaque' })
  assert.equal(await task, url)
  assert.deepEqual(f.delays, [1000])
})

test('H5 公共图片的 401 不清理业务会话，静态资源无需发起下载', async () => {
  const f = fixture()
  const task = f.downloadPublicImage('/api/f/missing.png')
  f.requests[0].resolve(new Response(null, { status: 401 }))
  await assert.rejects(task)
  assert.equal(f.session.token, 'old-user')
  assert.equal(await f.downloadPublicImage('/static/book.png'), '/static/book.png')
  assert.equal(f.requests.length, 1)
  assert.deepEqual(f.delays, [])
})
