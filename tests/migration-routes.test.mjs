import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,access} from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js')
const source=await readFile(new URL('../src/services/life-catalog.ts',import.meta.url),'utf8')
const {nativeDestination}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const pagesSource = await readFile(new URL('../src/pages.json', import.meta.url), 'utf8')
function pagesFor(platform, utsPlatform) {
  const context = initScopedPreContext(platform, {}, utsPlatform, true).preUVueContext
  return JSON.parse(preprocess(pagesSource, context, { type: 'js' }))
}
const pages = pagesFor('mp-weixin')
const routes=[...pages.pages.map(p=>p.path),...(pages.subPackages||[]).flatMap(pack=>pack.pages.map(p=>pack.root+'/'+p.path))]
const businessPaths=[
 '/','/workspace','/profile','/profile/achievement','/profile/category-management','/vben-admin/about',
 '/task/todo','/task/goal','/task-center/todo','/task-center/goal',
 '/time/time-tracker','/time/dashboard','/time/my-categories','/time/category-admin',
 '/record/daily-status','/record/exercise','/my-hub/exercise/category-config','/record/videoWatch','/record/movie','/record/read','/record/weread',
 '/record/think','/record/memo','/record/event-records','/record/milestone','/record/anniversary','/my-hub/honor','/my-hub/feedback',
 '/relationship/graph','/record/password','/password-manager','/coding/github','/coding/leetcode','/coding/csdn',
 '/finance/dashboard','/finance/income','/finance/expense','/finance/import','/finance/bank-cards',
 '/finance-management/dashboard','/finance-management/income','/finance-management/expense','/finance-management/import','/finance-management/bank-cards',
 '/my-hub/device','/wardrobe','/membership','/message','/mcp/tools','/mcp/api-keys',
 '/config-management/sysDictType','/config-management/sysDictData','/system/user','/system/menu','/system/feedback','/system/config','/system/operation-log','/system/access-log',
 '/system/bank-card-covers','/system/storage',
]
test('当前业务菜单均指向已注册原生页面',()=>{
 assert.equal(nativeDestination('/analytics'), '')
 assert.equal(nativeDestination('/system/user-dict'), '')
 assert.equal(nativeDestination('/system'), '')
 for(const path of businessPaths){const destination=nativeDestination(path);assert.ok(destination,`${path} 缺少原生映射`);assert.ok(routes.includes(destination.split('?')[0].slice(1)),`${path} 指向未注册页面 ${destination}`)}
})
test('页面注册无重复或失效文件；底栏留在主包',async()=>{
 assert.equal(new Set(routes).size,routes.length)
 for(const path of routes)await access(new URL('../src/'+path+'.uvue',import.meta.url))
 for(const tab of pages.tabBar.list)assert.ok(pages.pages.some(p=>p.path===tab.pagePath))
})

test('登录页保留原跳转路径，微信登录背景随登录分包加载', async () => {
  const login = pages.subPackages.find(pkg => pkg.root === 'pages/login')
  assert.ok(login?.pages.some(page => page.path === 'index'))
  await access(new URL('../src/pages/login/static/blue-hour.jpg', import.meta.url))
  for (const config of [pagesFor('h5'), pagesFor('app', 'app-android'), pagesFor('app', 'app-ios')]) {
    const paths = [...config.pages.map(page => page.path),
      ...config.subPackages.flatMap(pkg => pkg.pages.map(page => pkg.root + '/' + page.path))]
    assert.equal(paths.filter(path => path === 'pages/login/index').length, 1)
  }
})

test('微信首页仅在 Wi-Fi 下预下载记录，全部页保留全网络财务预下载', () => {
  for (const [entry, target, network] of [['pages/home/index', 'pages/records', 'wifi'], ['pages/life/index', 'pages/finance', 'all']]) {
    assert.ok(pages.pages.some(page => page.path === entry), entry)
    assert.ok(pages.subPackages.some(pkg => pkg.root === target), target)
    assert.deepEqual(pages.preloadRule[entry], { network, packages: [target] })
  }
  assert.equal(pagesFor('h5').preloadRule, undefined)
  assert.equal(pagesFor('app', 'app-android').preloadRule, undefined)
  assert.equal(pagesFor('app', 'app-ios').preloadRule, undefined)
})

test('iOS 开启系统玻璃底栏和旋转，四个菜单与其他平台一致', () => {
  const ios = pagesFor('app', 'app-ios')
  assert.equal(ios.globalStyle.pageOrientation, 'auto')
  assert.equal(ios.tabBar.glassEffect, true)
  assert.notEqual(ios.tabBar.disableGlassSafeAreaAutoFit, true)
  assert.equal(ios.tabBar.custom, undefined)
  assert.deepEqual(ios.tabBar.list.map(item => item.text), ['首页', '时迹', '全部', '我'])
  for (const other of [pages, pagesFor('app', 'app-android'), pagesFor('h5')]) {
    assert.deepEqual(ios.tabBar.list, other.tabBar.list)
    assert.equal(other.tabBar.glassEffect, undefined)
    assert.equal(other.globalStyle.pageOrientation, undefined)
  }
})
