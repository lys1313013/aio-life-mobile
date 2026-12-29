const { expect } = require('./test');

// H5 展示临时 Blob，通过真实 Response 核对最终解码的图片来自哪个请求。
async function trackImageSources(page) {
  await page.addInitScript(() => {
    const paths = new WeakMap();
    const read = Response.prototype.blob;
    const create = URL.createObjectURL.bind(URL);
    window.imageSources = new Map();
    Response.prototype.blob = async function () {
      const data = await read.call(this);
      if (this.url) {
        const url = new URL(this.url);
        paths.set(data, url.pathname + url.search);
      }
      return data;
    };
    URL.createObjectURL = data => {
      const source = create(data);
      if (paths.has(data)) window.imageSources.set(source, paths.get(data));
      return source;
    };
  });
}
async function expectImageSource(image, path) {
  await expect.poll(() => image.evaluate(img => img.naturalWidth > 0 && window.imageSources.get(img.src))).toBe(path);
}
module.exports = { trackImageSources, expectImageSource };
