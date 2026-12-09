import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/services/api.ts', import.meta.url), 'utf8');
const addressSource = source.slice(source.indexOf('let baseURL ='), source.indexOf('export function request<'));
const imageSource = await readFile(new URL('../src/services/image-path.ts', import.meta.url), 'utf8');

async function compileAddress(env, web = false) {
  const sources = addressSource + imageSource.replace(/^import .*\n/gm, '');
  const platformSource = web
    ? "const window = { location: { hostname: '192.168.1.100' } };\n" + sources
    : sources.replace(/\/\/ #ifdef WEB[\s\S]*?\/\/ #endif/g, '');
  const { code } = await transform(platformSource, {
    loader: 'ts', format: 'esm',
    define: { 'import.meta.env': JSON.stringify(env) },
  });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

test('微信/App 生产构建未传环境变量时连接线上 API，开发构建仍连接本机', async () => {
  const production = await compileAddress({ PROD: true });
  const development = await compileAddress({ PROD: false });
  assert.equal(production.apiUrl('/auth/login'), 'https://aiolife.top/api/auth/login');
  assert.equal(development.apiUrl('/auth/login'), 'http://127.0.0.1:45678/api/auth/login');
});

test('显式 API 环境配置仍可覆盖默认地址，并去除尾部斜杠', async () => {
  for (const PROD of [true, false]) {
    const configured = await compileAddress({ PROD, VITE_API_BASE_URL: 'https://staging.example.test/api/' });
    assert.equal(configured.apiUrl('/user/info'), 'https://staging.example.test/api/user/info');
  }
});

test('Web 构建继续使用同源 /api 或独立 Web 配置', async () => {
  const web = await compileAddress({ PROD: true }, true);
  assert.equal(web.apiUrl('/auth/login'), '/api/auth/login');
  const configured = await compileAddress({ PROD: true, VITE_WEB_API_BASE_URL: 'https://web.example.test/api/' }, true);
  assert.equal(configured.apiUrl('/auth/login'), 'https://web.example.test/api/auth/login');
});

test('微信/App 及 H5 只接收当前 API 的局域网 HTTP 公开图片', async () => {
  const api = 'http://192.168.1.100:45678/api';
  const image = 'a'.repeat(64) + '.png';
  const path = '/f/' + image;
  for (const web of [false, true]) {
    const env = web ? { VITE_WEB_API_BASE_URL: api } : { VITE_API_BASE_URL: api };
    const { publicImageUrl } = await compileAddress({ PROD: false, ...env }, web);
    assert.equal(publicImageUrl(api + path), api + path);
    assert.equal(publicImageUrl(api.replace('192.168.1.100', '192.168.1.101') + path), '');
    assert.equal(publicImageUrl(api.replace(':45678', ':45679') + path), '');
    assert.equal(publicImageUrl(api + '/file/preview/' + image), '');
    assert.equal(publicImageUrl(api + path + '?next=http://example.test'), '');
    assert.equal(publicImageUrl('http://example.test/api' + path), '');
    assert.equal(publicImageUrl('https://example.test/a.png'), 'https://example.test/a.png');
  }
});

test('H5 代理将同一台开发机后端的公开图片转成同源路径', async () => {
  const { publicImageUrl } = await compileAddress({ PROD: false }, true);
  const path = '/api/f/' + 'a'.repeat(64) + '.jpg';
  assert.equal(publicImageUrl('http://192.168.1.100:45678' + path), path);
  assert.equal(publicImageUrl('http://localhost:45678' + path), path);
  assert.equal(publicImageUrl('http://192.168.1.101:45678' + path), '');
  assert.equal(publicImageUrl('http://192.168.1.100:45678/api/file/preview/a.jpg'), '');
});
