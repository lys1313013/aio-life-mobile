# AIO Life Mobile

AIO Life 的跨端客户端，采用 **uni-app x + Vapor**，连接 [aio-life-server](https://github.com/lys1313013/aio-life-server)。以首页、时迹、全部、我四栏组织生活记录、任务目标、财务物品和账号设置；完整功能与接口见[功能说明](docs/功能与接口.md)。本项目使用独立 Git 仓库，工作区入口为 [aio-life](https://github.com/lys1313013/aio-life)。

## 环境与平台

| 用途 | 要求 |
| --- | --- |
| 通用开发 | Node.js **20.19+**、npm；CI 使用 Node 22，以 `package-lock.json` 锁定依赖 |
| H5 | 浏览器、可访问的 AIO Life 后端；本地 E2E 使用已安装的 Google Chrome |
| 微信小程序 | 微信开发者工具；本地 AppID 配置见下文 |
| Android / iOS App | 与 npm 编译器匹配的 **HBuilderX 5.39 正式版**；签名、SDK 与原生模块要求见 [App 开发与验证](docs/App开发与验证.md) |

DCloud 编译相关 npm 包统一固定为 `3.0.0-5030920261208003`，不要单独升级其中一个包。保留 `src/manifest.json` 的 `uni-app-x.vapor: true`。H5、微信编译与 App Vapor 真机验证各有边界，构建成功不代表所有平台功能已验收。

## 快速启动 H5

以下命令在本仓库根目录执行，首次获取代码后进入 `aio-life-mobile`：

```bash
npm ci
# 仅首次创建；已有 .env.local 时保留原配置
test -f .env.local || cp .env.example .env.local
npm run dev
```

H5 开发和预览服务默认监听 `0.0.0.0:5180`。本机打开 `http://127.0.0.1:5180`，同一局域网内的手机打开 `http://<电脑局域网 IP>:5180`。

先启动后端并完成其数据库与账号配置，再使用 AIO Life 账号登录；默认通过开发代理连接 `http://127.0.0.1:45678/api`，仓库不提供测试账号、密码或 Token。

### 接口配置

复制后的 `.env.local` 被 Git 忽略，变量示例见 [.env.example](.env.example)。修改环境配置后重新启动开发服务或重新构建。

| 变量 | 作用与默认值 |
| --- | --- |
| `AIO_API_PROXY_TARGET` | H5 开发代理目标，默认 `http://127.0.0.1:45678`，不含 `/api` |
| `VITE_WEB_API_BASE_URL` | H5 API 地址，默认同源 `/api` |
| `VITE_API_BASE_URL` | 微信 / App API 完整地址，以 `/api` 结尾；开发默认 `http://127.0.0.1:45678/api`，生产构建默认 `https://aiolife.top/api` |

手机联调时将 `VITE_API_BASE_URL` 设为手机可访问的后端地址；电脑局域网地址可用于本地调试，手机上的 `localhost` 指向手机自身。部署到其他环境时显式配置目标 API，避免沿用生产默认地址或本地调试地址。`VITE_*` 会进入客户端包，只能存放公开配置。

H5 生产部署默认使用同源 `/api`，LeetCode 页面也通过业务后端的 `/api/leetcode/data/` 访问。微信生产环境使用 HTTPS 并配置服务器合法域名。

## H5 镜像发布

[CI](.github/workflows/ci.yml) 在单元测试、H5 构建和微信包体检查通过后，用 `dist/build/h5/` 构建 [Nginx 镜像](Dockerfile)。容器健康、首页、图标和缺失资源检查通过后，向 `main` 推送或在 GitHub Actions 的 `Validate` 中手动运行 `main` 默认会发布 `aio-life-mobile:latest`。发布前只做完整验证时勾选 `verify_only`，仍会检查本地镜像。旧提交、PR、其他分支和 fork 均不发布。服务器更新单独执行。

每次分支推送和 PR 都会跑核心浏览器用例，普通回归按变更范围选测。北京时间每天 03:17 单独执行全页巡检，只构建 H5，不发布镜像。手动运行 `Validate` 可执行全部用例。各分片共享本次构建，在 `Browser regression summary` 查看合并后的报错。浏览器测试不阻塞镜像发布，发布结果以 `H5 runtime image` 为准。详见[选测和失败定位](docs/E2E测试维护与故障定位.md#ci-分片)。

在 **Mobile 仓库** 的 GitHub Actions Secrets 配置 `ALIYUN_ACR_REGISTRY`、`ALIYUN_ACR_NAMESPACE`、`ALIYUN_ACR_USERNAME` 和 `ALIYUN_ACR_PASSWORD`。确认地址和命名空间与主仓库 Compose 一致，账号可推送和读取 `aio-life-mobile`。缺少任一项时发布失败。ACR 只推送 `latest`，推送回执与远端摘要一致后记录提交号和镜像摘要。

本地可在仓库根目录验证运行镜像。使用默认同源配置，避免 `.env.local` 覆盖 `VITE_WEB_API_BASE_URL`。

```bash
npm run build
docker build -t aio-life-mobile:local .
docker run --rm -p 127.0.0.1:5181:8080 aio-life-mobile:local
```

容器只提供静态文件，单独运行时没有业务 API。生产接入时，在[主仓库的统一网关](https://github.com/lys1313013/aio-life#镜像编排)按 Host 路由到 `mobile:8080`，同时代理同源 API。

### 首页插画与缓存

[首页问候栏](src/pages/home/HomeSceneHeader.uvue)按北京时间只加载当前图片。正式 H5、App 和微信共用 `https://aiolife.top/assets/home-scenes/{版本}/{主题}/{时段}.webp`。图片由 Java 后端提供，移动端仓库只保留[选图与配色数据](src/pages/home/services/home-scenes.generated.json)。浅色模式使用 `v3`，深色模式使用独立绘制的 `v4`。两套图片均按应用当前外观、主题和时段选择，切换外观时同步更新图片和配色。问候栏固定高 124px，插画等比缩放、贴底显示，窄屏露出更多天空。日期右上距顶 14px，问候语右下距底 16px。加载和失败时保留当前外观的底色、问候和日期。回退 v2 需一并恢复问候栏组件、[首页布局](src/pages/home/services/home-layout.ts)及选图数据。

本地开发的 Vite 代理将 `/assets/home-scenes/` 转到 `AIO_API_PROXY_TARGET` 的 `/api/assets/home-scenes/`。自托管 H5 可用同源网关。跨域或自托管 App、微信可配置 `VITE_HOME_SCENE_ORIGIN`，填写 HTTPS 源站域名，不带路径。微信需将对应域名加入下载白名单。部署顺序与验证见[首页插画与 ESA 缓存](../README.md#首页插画与-esa-缓存)。

## 微信小程序

首次配置本地 AppID：

```bash
# 仅首次创建；已有 src/project.config.json 时保留原配置
test -f src/project.config.json || cp project.config.example.json src/project.config.json
# 在 src/project.config.json 中填写自己的 appid
npm run weixin:open
```

`src/project.config.json` 已被 Git 忽略，编译时复制到产物目录；源码 `manifest.json` 与示例配置中的 AppID 保持空值。自动打开需要可用的微信开发者工具 CLI 和服务端口，自定义安装位置用 `WECHAT_DEVTOOLS_CLI` 指定；也可手动打开编译后的稳定目录。

| 场景 | 命令 | 产物 / 行为 |
| --- | --- | --- |
| 日常开发 | `npm run weixin:open` | 启动或复用后台监听，确认源码同步后打开 `dist/dev/mp-weixin` |
| 仅启动监听 | `npm run weixin:start` | 等待当前源码同步，不打开工具 |
| 检查 / 停止监听 | `npm run weixin:status` / `npm run weixin:stop` | 检查进程与源码指纹，未同步时退出非零；停止本仓库后台监听 |
| 前台诊断 | `npm run dev:weixin` | 持续编译到 `dist/dev/mp-weixin`，需保持终端运行 |
| 发布构建 | `npm run build:weixin` | 生成 `dist/build/mp-weixin`，自动执行官方编译口径的包体检查 |
| 上传开发版本 | `npm run upload:weixin -- --desc "更新说明"` | 重新构建、检查包体并上传；需登录开发者工具并开启服务端口 |

后台监听在关闭终端后继续运行，重启电脑后需重新执行 `weixin:open`；前台与后台监听不能同时占用开发目录。微信编译入口先在隔离目录完成编译和资源复制，再同步稳定目录，失败保留上次产物。不要直接调用 `uni -p mp-weixin` 或将 `artifacts/weixin-output/` 内部目录导入开发者工具。

主包工程预算为 **1950 KB**，每包硬上限 **2048 KB**，依赖归属与预算以 [weixin-package-policy.json](scripts/weixin-package-policy.json) 为准。排查先看 `artifacts/weixin-size/`，最终包体以微信上传校验为准。上传只生成开发版本，体验版、审核、正式发布及真机验证分别确认。

监听日志、配置变更、不更新时的排查见[微信构建与包体](docs/微信小程序构建与包体.md)；首次发布、域名、隐私和后端微信登录准备见[微信部署说明](docs/微信小程序部署说明.md)。

微信运行时通过 `uni.getUpdateManager()` 监听新版下载完成，提示“立即更新”，确认后仅调用 `applyUpdate()` 重启并应用新代码包，保留登录状态、主题及全部本地设置。新包启动后直接使用，不再显示更新完成通知，也不读写本地构建记录。检测、确认、取消及更新失败均不清理用户数据。

“我 → 系统设置 → 清除缓存”是独立的手动操作，确认后清除本地存储（包括登录、主题及本地设置）、使账号内存缓存和旧请求失效，并删除微信保存文件缓存及应用生成的临时文件，之后需要重新登录；版本更新不调用此流程。云端业务数据不变。微信管理的代码包、网络临时缓存由微信自身控制，业务代码不能删除全部微信缓存；新代码包以 `applyUpdate()` 应用结果为准。微信图片分支模拟命令为 `node tests/wechat-ui/time-donut.mjs`，模拟成功不能替代开发者工具及真机验收。

## Android / iOS App

安装匹配的 HBuilderX 后执行：

```bash
npm run prepare:app
```

用 HBuilderX 打开生成的 `artifacts/android/AIO-Life-App`。这是当前源码的准备工程，修改业务源码后需重新生成；不要把生成目录当作源代码目录维护。DCloud AppID、地图 SDK Key、签名和证书按 [App 开发与验证](docs/App开发与验证.md)配置，保留在本地环境或忽略工程中。该命令不会生成签名 APK / IPA，也不会上传或发布。

Android 真机测试包使用 `npm run build:android`。它从当前源码生成 arm64 调试 APK，并检查 SDK 原生模块、项目 UTS 插件、C++ 符号和签名，全部通过后才导出到 `artifacts/android/AIO-Life-local-debug-arm64.apk`。本地 SDK 配置和云端 APK 检查命令见 [App 开发与验证](docs/App开发与验证.md#android-本地测试包)。

iPhone 和 iPad 本地开发包使用 `npm run prepare:ios` 生成 Xcode 工程，`npm run build:ios -- --unsigned` 可在没有 Apple 签名时验证真机架构。配置个人团队后使用 `npm run install:ios -- --device <UDID>` 签名安装。详见 [iOS 本地测试包](docs/App开发与验证.md#ios-本地测试包)。

## 构建与验证

| 命令 | 用途 |
| --- | --- |
| `npm run build` | H5 生产构建，产物为 `dist/build/h5` |
| `npm run preview` | 在 5180 端口预览已有 H5 产物，不重新构建 |
| `npm test` | 单元、接口契约与静态规范检查，包含间距、排版和底栏生成物检查 |
| `npm run test:e2e` | 构建当前 H5，使用模拟 API 验证业务与布局 |
| `npm run test:e2e -- --grep '@core\b'` | 只运行每次推送都会执行的核心浏览器流程 |
| `npm run e2e:check` | E2E 统一入口、诊断与历史脆弱写法预算检查 |
| `npm run test:commit` | 手动执行本地完整验证，依次运行单元与规范检查、完整 H5 E2E、微信构建与包体检查 |
| `node tests/wechat-ui/run.mjs` | 在独立测试副本模拟微信登录分支，不调用真实微信 |
| `node tests/wechat-ui/modal-keyboard.mjs` | 在隔离的 H5 副本模拟微信键盘高度，检查纪念日连续聚焦、里程碑滚动避让、活动独立编辑页、时迹输入与选区、切换与保存、遮挡边界、背景与滚动位置、连续回车、运动子弹窗、闪念输入、收入备注与金额切换 |

按 [AGENTS.md](AGENTS.md#测试执行时机与成本) 选择验证范围。改动较大、风险较高或结果不确定时，交付或提交前主动进行针对性测试，必要时实际验收。常规验证交给推送后的 GitHub Actions。

需要本地完整验证时手动运行 `npm run test:commit`，该命令不会提交代码。E2E 已包含 H5 构建，无需重复执行 `npm run build`。使用空闲端口，默认 5180，不复用开发服务器或历史预览。微信授权可单独模拟，完整视觉验收覆盖手机、平板、桌面及深浅主题。

本地完整验证遇到失败立即停止，完整日志保存在 `artifacts/commit-validation/` 的独立运行目录中。修复后只重跑受影响阶段，相同代码与环境不重复已通过检查。提交前检查生成物差异，不能漏交需要同步的资源。

E2E 的 `failure-context`、HTML、trace 和截图用于定位失败，分组摘要在 `artifacts/e2e-diagnostics/`。本地默认 1 个 worker，可用 `PLAYWRIGHT_WORKERS=4 npm run test:commit` 调整。CI 选测、完整回归和失败分类见 [E2E 测试维护与故障定位](docs/E2E测试维护与故障定位.md#ci-分片)。这些检查不替代真实后端联调、微信 / App 真机或发布验证。

## 目录与维护入口

```text
src/
├── main.ts            # 应用入口
├── App.uvue           # 主题与初始化
├── pages.json         # 页面路由、底栏与分包声明
├── manifest.json      # Vapor 与平台配置
├── pages/             # 业务页面及各分包专属组件、服务
├── components/        # 跨业务公共组件
├── services/          # 请求、会话、契约与公共能力
├── styles/            # 间距、排版配置及生成物
└── uni_modules/       # App 安全随机数、原生图标、微信读书桥接
scripts/               # 资源生成、平台构建与验证入口
tests/                 # 单元、契约、H5 E2E 与微信专项模拟
docs/                  # 专题说明与标日期的历史验证
```

| 维护主题 | 入口 |
| --- | --- |
| 页面开发与评审 | [UI 设计与交互规范](../docs/UI设计与交互规范.md)、[移动端交互](AGENTS.md#移动端交互)、[复用组件与主题](AGENTS.md#复用组件与主题) |
| 页面进退与弹窗开关 | [页面动效](docs/页面动效.md) |
| 今日时迹桌面小组件 | [添加与录入](docs/桌面小组件接入方案.md)，Android 4×3 支持桌面弹窗录入、时分滚轮和小米曝光刷新，小米中心尚未提交审核，iPhone 和 iPad 支持中号、大号，iPad 另有横向超大号。点「＋」在 App 内弹出录入表单 |
| 业务与当前接口 | [功能与接口](docs/功能与接口.md)、[时迹专项](docs/时迹开发与验证.md) |
| 图标、间距、排版、底栏生成 | [图标与样式维护](docs/图标与样式维护.md)；图标同步需相邻 Web 仓库，正常构建使用已提交的生成资源 |
| 日期与弹窗公共组件 | [CalendarPicker](src/components/CalendarPicker.uvue)、[WeixinModalBackGuard](src/components/WeixinModalBackGuard.uvue)；复用公共日期算法及微信返回保护 |
| 开发与跨端约定 | [AGENTS.md](AGENTS.md)、[跨端文档目录](../docs/README.md)；独立克隆时查看[主仓库文档](https://github.com/lys1313013/aio-life/blob/main/docs/README.md) |
| 运动页面排版对照 | [双行日历](docs/exercise-calendar-two-rows.html)、[记录卡片方案 E](docs/exercise-records.html)是 2026-12-25 的离线示例，当前交互见[运动页](src/pages/records/exercise.uvue) |
| 平台历史结果与限制 | [历史验证记录](docs/历史验证记录.md)、[2026-10-29 平台分支审计](docs/小程序与Android平台分支审计.md)、[App 开发与验证](docs/App开发与验证.md)，历史结果不代表当前工作区已验证 |

接口 ID 保留字符串，业务成功判断使用整数 `code === 0`，请求统一通过 `src/services/api.ts`。业务专属依赖归对应分包，公共资源与生成文件遵循开发规范。凭据、Token、证书、真实 AppID 和真实用户截图不进入 Git。

附件接口中的 `id`、`fileId`、`avatarFileId`、`coverFileId`、`fileIds` 统一使用 `attachment.file_key` 的带连字符小写 UUIDv4。内部 bigint 主键不进入客户端。私有附件预览与下载须登录并校验业务权限。已发布的图片使用服务端返回的[公开地址](../aio-life-server/docs/附件与来源表设计.md#预览下载与公开访问)。
