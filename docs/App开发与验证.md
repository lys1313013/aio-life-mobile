# iOS / Android 开发与验证

当前使用 DCloud 5.39 正式版。下文 5.31、5.32 的结果为历史记录。命令从移动端仓库根目录执行。

`src/manifest.json` 已设置：

```json
{
  "uni-app-x": {
    "vapor": true,
    "styleIsolationVersion": "2",
    "vapor-render-target": "bytecode"
  }
}
```

项目 npm 编译器统一固定为 **`3.0.0-5030920261208003`**，对应 HBuilderX 正式版 `5.39.2026120809`，Vapor 基座插件为 `5.39.2026120812.4648`。从 5.32 升级跨越[字节码编译规则变更](https://doc.dcloud.net.cn/uni-app-x/app-vapor.html#compiler-rule-version)，5.39 资源使用规则 2，不能把新 WGT 安装到规则 1 的旧基座。需先更新基座或重新安装完整 App。

页面使用组合式 API，`.ts` 中使用 JS/TS 业务逻辑；浏览器专属能力（如打开网页、DOM 下载、鼠标事件和腾讯 GL 地图）通过 `WEB` 条件编译隔离；App / 小程序使用相应平台适配，公共纯逻辑不依赖 `window` 或 `document`。统计折线图和柱状图统一使用 `AioChart.uvue`，内部由 ECharts 6.1.0 绘制；页面只提供数据、单位和交互选项。Canvas 获取、尺寸变化与触摸处理集中在 `ChartCanvas.uvue`，深浅主题、坐标轴和数值格式统一管理。微信图表引擎由构建插件按需裁剪后放入 `chart-runtime` 共享分包，通过 `require.async` 加载；加载失败可重试，不静态进入主包。该分包登记的空 `bootstrap` 页面仅满足微信分包规则，没有业务导航入口。Web 和 App 使用同一套 ECharts 配置与 Canvas 适配。升级编译器时须重新执行跨端验证。

2026-10-04 本机已安装 HBuilderX 5.31 Alpha（保留原 5.26 正式版），Android 原生编译和云打包通过，iOS App 资源编译通过。未安装完整 Xcode，未生成签名 IPA；资源编译不能代替 iOS 原生联编和真机验证。

执行 `npm run prepare:app` 生成 `artifacts/android/AIO-Life-App`，再用匹配版本的 HBuilderX 打开这个工程。该步骤复制当前源码、保留本地 DCloud AppID，并提供 App 专用依赖转换和生产 API 配置；生成物全部被 Git 忽略。首次在生成工程的 manifest 可视化界面获取自己的 DCloud AppID，或通过本地环境变量 `AIO_DCLOUD_APP_ID` 配置，再选择「发行 → 原生 App 云打包」。Android 可使用云端证书；iOS 需自己的 Bundle ID、Apple 签名证书和描述文件。不要提交证书、私钥或真实 AppID；源码 manifest 保持空 AppID。

生活足迹的内嵌地图使用各平台独立的 SDK Key。Android 使用 `AIO_TENCENT_MAP_ANDROID_KEY`，iOS 使用 `AIO_TENCENT_MAP_IOS_KEY`。iOS 可在本机 `.env.ios.local` 配置后运行 `npm run prepare:ios`，也可由构建环境注入。源码清单留空，构建脚本会沿用本地工程快照中已有的 Key。未配置 iOS Key 时默认进入时间线，仍可查看统计和编辑已有记录。位置核对和平台限制见[功能与接口](功能与接口.md)。

2026-10-04 小米 14 真机定位到 5.31 云包的 C++ 运行库不匹配：`libuniappx.so` 引用了云包中 `libc++_shared.so` 缺失的 `__from_chars_floating_point` 符号，导致页面初始化前黑屏。当时通过从官方 Vapor 基座提取匹配的 arm64 C++ 库、注入忽略工程的 UTS `libs` 目录修复。5.32 本地编译已取消这一注入，准备工程时会清理旧覆盖库，并校验官方基座；云包如再出现问题，应先检查实际 APK 的符号依赖，不能直接复用 5.31 补丁。升级 HBuilderX 后必须重新验证，不能继续套用旧运行库。二进制不进入源码仓库。

2026-10-21 本地编译验证使用 `cli launch app-android --compile true`，57 个页面编译通过，三个 UTS 插件（安全随机数、微信读书跳转、原生图标）均生成 DEX/JAR。本地标准基座不自动解析图标插件的 Maven 依赖，验证工程临时使用 Maven Central 的 `com.caverock:androidsvg:1.4` JAR（校验官方 SHA-1），并仅在该忽略工程中移除相同 Maven 声明以避免重复类；源码依赖配置保留。再次执行 `prepare:app` 会还原源码配置，本地标准基座编译需重新准备该依赖。`cli launch app-ios --iosTarget simulator --compile true` 的页面资源编译通过，但明确跳过了 UTS 原生编译：本机没有完整 Xcode / iOS SDK。未生成签名 APK/IPA，未连接模拟器或真机，也未执行云打包、上传或发布。

2026-10-21 使用 HBuilderX 5.32 GUI 导入工程时出现界面无响应。当时通过 `QT_QPA_PLATFORM=offscreen` 启动已安装的 HBuilderX，再使用其 CLI 完成编译。日志及本地验证报告保存在忽略目录 `artifacts/uni-5.32-upgrade/app/`。

## iOS 本地测试包

面向个人 iPhone 和 iPad 开发调试，目标为 iOS / iPadOS 15.6 及以上、arm64。使用完整 Xcode 27.1 或更高版本、XcodeGen（`brew install xcodegen`）、HBuilderX 5.39 正式版及其 Vapor 和 iOS UTS 插件。首次使用先安装仓库锁定的 npm 依赖，打开 HBuilderX 完成插件安装。可用 `AIO_HBUILDERX_ROOT` 指向应用内的 `Contents/HBuilderX`。

首次执行会从 [DCloud 官方下载页](https://doc.dcloud.net.cn/uni-app-x/native/download/ios.html)对应的地址下载约 777 MB 的 5.39 蒸汽模式 SDK，核对固定的 SHA-256 后解压所需文件。离线机器可预先放置同一份压缩包到 `artifacts/ios/sdk.zip`。项目模板在 [native/ios](../native/ios)，实际生成的工程、账号配置、资源和日志都在 Git 忽略目录内。

### iPhone 与 iPad 布局

- 原生宿主和 `pages.json` 同时开启方向自适应。iPhone 支持竖屏和左右横屏，iPad 支持四个方向。窗口缩放后按实际可用宽度重新排版。[iOS 构建脚本](../scripts/prepare-ios-window.mjs)在快照中将窗口读取统一接入 [iosPageWindow](../src/services/ios-window.ts)，使用当前 UniPage 的宽高，避免 iPad 浮窗继续按屏幕宽度分列。
- iPhone Duo 展开后，SDK 5.39 的全局窗口尺寸可能仍为外屏尺寸。只有 iPad 浮窗额外预留系统窗口按钮的高度。旋转时若页面先收到新尺寸，[iOS 宿主](../native/ios/App.swift) 会在系统安全区变化后通知 [useWindowResize](../src/services/window-resize.ts) 重新测量，换行的操作栏和弹窗也需避开侧边状态区。
- [Vapor 5.39 内置标签栏](https://doc.dcloud.net.cn/uni-app-x/tutorial/iphone-duo-adaptation-guide.html)独立于系统标签控制器。[VerticalTabs](../native/ios/VerticalTabs.swift) 在 iOS 27.1 及以上跟随系统的 [`verticalBarEdge`](https://developer.apple.com/documentation/uikit/uitraitcollection/verticalbaredge)，外屏和内屏横向使用系统侧栏，分屏时靠窗口外侧，内屏竖向、普通 iPhone 和 iPad 保留原底栏。侧栏宽度取自控制器的 `contentLayoutGuide`，和同侧系统安全区取较大值，左分屏仅靠窗口安全区会遮住内容。修改 Swift 后需重建并安装完整 App。
- [侧栏交互](../src/services/ios-vertical-tabs.ts)沿用四个原始标签的图标、名称和顺序，点击调用 `uni.switchTab`，页面显示后才更新选中项。进入子页面或打开模态表单时隐藏侧栏。验收时检查四个按钮的实际排列、点击与选中状态，确认弹窗开关和页面返回后只有一套导航。
- Duo 验收时从外屏打开时迹，展开后将内屏横竖屏来回切换，核对筛选按钮、时间轴和新增按钮的位置。输入标题后连续展开、合上，检查草稿、键盘、保存按钮和关闭后的底栏。保持时间选择器打开再折叠，核对面板与编辑器的水平中心、底部操作和文字是否重叠。内屏左右分屏分别检查，合回外屏后再次点击筛选。
- iOS 使用 [系统玻璃底栏](https://doc.dcloud.net.cn/uni-app-x/collocation/pagesjson.html#tabbar)，系统 26 起使用液态玻璃，旧版降级为毛玻璃。时间轴、悬浮按钮和拖动边界取当前页面的 `safeAreaInsets.bottom`，其中已包含原生栏。大屏 iPad 另按[平板底栏尺寸规则](图标与样式维护.md)补足原生内容放大后的上沿。打开模态表单时隐藏原生栏，关闭最后一层后恢复。
- iOS 构建时将简单类的 `min-width` 和 `max-width` 像素媒体查询转为按窗口宽度启用的样式，按同一断点计算列宽和间距。复杂选择器和其他媒体功能仍需检查编译器提示。
- 验收时从四个菜单间切换，在不同页面旋转后返回，确认长列表末行、横屏两侧、时迹图表、输入法和弹窗。确认浅色和深色冷启动、系统外观切换以及手动主题。新增真机仍需注册设备并验证描述文件覆盖该设备。

### 首次运行

1. 在本仓库根目录的 `.env.ios.local` 配置本机参数。已在共用 App 工程配置过 DCloud AppID 时可以省略该项。Bundle ID 默认建议值为 `com.lys1313013.aiolife`，若已被占用请换成自己可注册的标识。地图 Key 需要和最终 Bundle ID 匹配。
2. 执行 `npm run prepare:ios`，然后 `open artifacts/ios/host/AIOLife.xcodeproj`。纯编译可直接执行 `npm run build:ios -- --unsigned`，无需先执行准备命令。
3. 在 Xcode 设置的 Apple Accounts 中登录自己的 Apple 账号。连接 iPhone 或 iPad、信任电脑，按提示打开开发者模式。选择 AIOLife 应用 Target，在 Signing & Capabilities 保持自动签名，选 Personal Team，选择已连接的设备，按 ⌘R。Xcode 负责申请开发签名和描述文件。
4. 脚本每次会重新生成工程。要保留团队设置，在本地配置写入 Xcode 选定的 10 位 Team ID。设备使用 Xcode 设备详情中的硬件 Identifier。不要把 Apple 密码、签名私钥或描述文件写入项目。

```dotenv
# .env.ios.local，按需要填写，Shell 环境变量优先
AIO_DCLOUD_APP_ID=
AIO_IOS_BUNDLE_ID=com.lys1313013.aiolife
AIO_IOS_TEAM_ID=
AIO_IOS_DEVICE_UDID=
AIO_TENCENT_MAP_IOS_KEY=
```

| 命令 | 作用 |
| --- | --- |
| `npm run prepare:ios` | 编译当前业务资源和 UTS，生成可由 Xcode 打开的工程 |
| `npm run build:ios -- --unsigned` | 编译 iphoneos 并检查 AppID、架构和嵌入资源，产物为 `artifacts/ios/DerivedData/Build/Products/Debug-iphoneos/AIOLife.app`，不能直接安装 |
| `npm run build:ios -- --device <UDID>` | 使用 Xcode 自动开发签名，可向 Apple 注册指定设备，检查签名后封装 `artifacts/ios/AIO-Life-local.ipa` |
| `npm run install:ios -- --device <UDID>` | 自动完成构建和签名，再用 `devicectl` 安装同一份 .app。脚本不卸载旧应用，安装完成后在设备上打开 |

已设置 `AIO_IOS_DEVICE_UDID` 时可省略 `--device`。免费 [Personal Team](https://developer.apple.com/help/account/basics/about-your-developer-account) 描述文件 7 天到期，届时使用原账号和相同 Bundle ID 重新签名安装。开发包仅供已授权设备使用。脚本不上传 App Store Connect、不创建 TestFlight 版本。

### 资源与原生模块

- iOS 与 Android 共用 `artifacts/android/AIO-Life-App` 及打包锁，避免 HBuilderX 对相同 AppID 选错工程。iOS 准备阶段跳过 Android 运行库校验，按 iOS 条件编译布局。构建时不要手动运行 `prepare:app` 或通过 HBuilderX 同时编译此工程。API 沿用根目录 `.env.local` 的 `VITE_API_BASE_URL`，未设置时使用生产地址。真机调试请使用手机可访问的 HTTPS 地址。
- 默认先用 `compile app-ios` 生成并保存 UTS Swift 源码，再用 `launch app-ios --iosTarget simulator --compile true` 生成调试 JS 和 Vapor 字节码。两条命令会重建同一个输出目录。Xcode 按 iphoneos 编译原生模块。追加 `--release` 使用 HBuilderX 的 `publish app-ios --type appResource` 和 Xcode Release 配置，需要先登录 HBuilderX。此参数不改变开发签名用途。
- 按 [iOS 原生 SDK 接入说明](https://doc.dcloud.net.cn/uni-app-x/native/use/ios.html) 加载业务资源，使用 SDK 随附的 `TemporarySampleFramework/DCloudUTSExtAPI` 预编译示例库，另编译 Canvas、安全随机数、系统外链、iPad 底栏、主题切换和桌面时迹桥接。示例库含额外原生模块，仅用于本地测试。若要上架，应按实际功能裁剪并重新制作扩展库、核对隐私清单、权限和签名。当前图标复用项目已有位图。未配置腾讯地图 Key 时无法保证地图显示。
- 排查时先看 `artifacts/ios/` 中对应的 `compile.log`、`SecureRandom.log`、`ExternalLink.log`、`TabBar.log`、`ThemeReveal.log`、`DesktopWidget.log`、`publish.log`、`generate.log`、`xcode.log` 或 `install.log`。真机重点验证冷启动、网络登录、图表、扫码、文件选择、相册、地图、密码库及切换前后台。

### 今日时迹扩展签名

本地 XcodeGen 工程默认将 [TodayTime](../native/ios/Widgets/TodayTime.swift) 编译为 `AIOLife.app/PlugIns/TodayTime.appex`。主应用标识为 `<bundle>` 时，扩展标识为 `<bundle>.time`，双方的 App Group 都是 `group.<bundle>.time`。使用同一开发团队，确保两个 App ID 和各自的描述文件都授权了该组。自动签名失败时在 Xcode 的 Signing & Capabilities 核对两边，签名信息不写入源码。

`npm run build:ios -- --unsigned` 验证扩展嵌入、标识、URL Scheme、资源、架构和版本。签名构建还校验扩展与主应用的实际 App Group 权限。按[添加与使用说明](桌面小组件接入方案.md#iphone-和-ipad-使用方法)在设备上验收。

## Android 本地测试包

1. 启动 HBuilderX 5.39 正式版。默认路径为 `/Applications/HBuilderX.app/Contents/HBuilderX`。其他安装位置可设置 `AIO_HBUILDERX_ROOT`。
2. 安装匹配的 [Android Vapor 5.39 离线 SDK](https://doc.dcloud.net.cn/uni-app-x/native/download/android.html)，默认目录为 `~/Android/uni-app-x-vapor-5.39`，也可将 `AIO_ANDROID_VAPOR_SDK` 指向包含 `SDK/libs`、`plugins` 和 `xvnativeproject` 的解压根目录。
3. 安装 Android SDK Platform 36 和 Build Tools 36.0.0。将 `ANDROID_HOME` 指向 Android SDK，`JAVA_HOME` 指向 JDK 25。上述路径可在移动端根目录的 `.env.android.local` 按行写入 `变量名=绝对路径`，该文件被 Git 忽略。已有环境变量优先。
4. 执行以下命令。首次编译需要等待 HBuilderX 安装 Vapor 基座、UTS 和 Sass 插件，若因安装插件停止，完成后重新构建。

```bash
npm run build:android
```

脚本重新准备 App 工程并编译 Vapor 资源。调试包默认连接线上 API，可通过仓库根目录的 `.env.local` 配置 `VITE_API_BASE_URL`。Gradle 默认使用 SDK 自带的 wrapper。5.39 SDK 附带的校验值对应 Gradle 9.5.0-bin，与 SDK 指定的 9.2.1-all 不符。脚本只在生成的工程中写入 [9.2.1-all 官方 SHA-256](https://gradle.org/release-checksums/)，保留下载校验。已安装 Gradle 9.2.1 时，可以用 `AIO_ANDROID_GRADLE` 指定其可执行文件。`npm run build:android -- --offline` 让 Gradle 仅使用已有缓存。默认使用 Android 调试签名，覆盖已有测试包时可用 `AIO_ANDROID_DEBUG_KEYSTORE` 指定该测试包使用的本地调试密钥库。

打包根据编译后的 Android 组件和 `uni.*` API、manifest 声明及宿主基础能力选择 SDK 模块。动态选择的能力应在 Android manifest 显式声明。打包会检查 SDK 的注册入口，随后检查最终 APK 的 DEX 中是否定义了相关类，覆盖表单、WebSocket、Vapor Canvas 等 SDK 模块和项目 UTS 插件。C++ 符号与 APK 签名也通过后，才导出 `artifacts/android/AIO-Life-local-debug-arm64.apk`。各阶段日志位于 `artifacts/android/`。

离线 SDK 的扫码、系统分享和打开文档还依赖宿主 `BuildConfig.UTSHooksClassArray`。构建时按实际入包模块生成回调列表，APK 校验检查对应的类。使用独立包名做真机测试时，宿主的 `namespace` 与最终 `applicationId` 应一致，避免启动时找不到 `BuildConfig`。模块入包和冷启动都不能代替具体功能的操作验证。

Vapor 的动态样式绑定在收到 `undefined` 或 `null` 时会中断渲染。条件样式在无样式分支使用空对象 `{}`。Android APK 检查会拦截打包资源中可静态识别的这类参数。

HBuilderX 云打包走独立入口。下载 Android APK 后，使用匹配的 `AIO_ANDROID_VAPOR_SDK` 执行 `npm run check:android-apk -- <APK 路径>` 检查 SDK 模块及 C++ 符号，再做签名校验、覆盖安装、冷启动及登录页输入和按钮的真机检查。

2026-10-04 小米 14 已验证登录、首页统计及快捷导航图标、首页时迹图表与记录、记录编辑弹窗打开；全部功能页图标也已恢复。该次 APK 的设备状态记录在忽略目录 `artifacts/android/build-report.json`。Android 启动图标使用 `src/app-resources/icons/android` 中的现有品牌图标，并在 manifest 中显式配置各密度。

同日通过独立标准调试基座定位时迹独立页空白：接口已返回记录，但当前 Vapor 原生运行中，条件 `template` 内的正文没有挂载；改为显式 `view` 容器后，已在小米 14 深色主题下看到日时间轴与真实记录，临时诊断代码已移除。手机、平板、桌面深浅色共 6 项 H5 时迹布局回归通过。云端打包当日免费额度已用完，现存 `modal-fixed` APK **不包含这次时迹容器修复**；标准调试基座验证不能代替新版 APK 验收。卡片视图、周/月切换和其余业务仍需原生逐项验证，详细边界见 `artifacts/android/time-render-fix-report.json`。

原生 `button` [不支持嵌套组件](https://doc.dcloud.net.cn/uni-app-x/component/button.html)。`prepare:app` 会解析 App 工程的模板，将含图标、插槽或其他子组件的按钮转换为 `AioNativeButton` 点击容器，保留 class/style、可访问名称和事件，显式阻止禁用/加载中的点击。不要直接对 App 使用的复杂按钮嵌套 `view` 作为修复；Web/微信源码与原生按钮的授权行为不受这一步转换影响。

`AioNativeButton` 不统一设置排列方向、对齐和最小高度，布局由原按钮传入的样式负责，避免覆盖纵向快捷导航或按分钟缩放的时迹记录。首页 App 卡片列数与概览高度由 `pages/home/services/home-layout.ts` 按窗口宽度计算，沿用 Web/微信断点，不依赖原生不支持的媒体查询；时迹统计卡片以间距变量生成 margin，并在页面 `onReady` 后重新测量时间轴可用高度。此类原生适配必须重新 `prepare:app`、打包并安装后验收，H5 截图不能证明 Android 的布局结果。

微信小程序的弹窗输入框统一关闭 `adjust-position`，避免微信把整页和底栏一起上推。[AdaptiveModal](../src/components/AdaptiveModal.uvue) 根据微信报告的键盘高度给当前弹窗留出底部空间。嵌套弹窗仅最上层响应输入，页面隐藏和弹窗销毁时清理监听。独立编辑页的输入框仍由微信自动上推。App 弹窗仍按监听编号释放键盘监听，H5 仍跟随 `visualViewport`。

键盘挤压弹窗时，缩小外层 `.modal-viewport`，保留内部 `scroll-view` 原有高度。正文后补足高度差，末行仍能滚到操作栏上方。判断遮挡时使用外层可见区，正文测高不计入补偿部分。

正文输入框通过 [useModalInput](../src/services/modal-keyboard.ts) 指定所属组件内的 `selector`，`FormField` 已统一接入。弹窗在视图更新后测量当前字段。输入框完整可见时保留原位，只有被遮挡时才将 `scroll-into-view` 指向弹窗内部的定位标记。切换字段、失焦、手动滑动或关闭弹窗后丢弃旧测量结果。时迹固定操作栏内的标题和描述使用 `edge: 'footer'`，沿用下文的底部定位规则。

项目保持 uni-app x 和 `vapor: true`。按 [DCloud 的平台说明](https://doc.dcloud.net.cn/uni-app-x/app-vapor.html)，小程序没有独立的蒸汽渲染模式。5.39 编译器构建 `mp-weixin` 时显示 `Compiler version: 5.39（uni-app x）`，样式隔离版本为 2.0。排查微信端输入问题时核对实际生成的 WXML 和微信端事件。

微信弹窗内的 `FormField` 和直接使用的原生输入框通过 `useModalInput` 统一处理 `touchstart`、`focus` 和 `blur`。单行输入框绑定 [`always-embed`](https://doc.dcloud.net.cn/uni-app-x/component/input.html)，多行输入框设置 `fixed`。首次触摸时先缓存早到的键盘高度，确认聚焦后才移动面板。微信处理点击、光标、选区、回车和焦点切换。应用不替换输入控件，不主动收起键盘。

微信页面和弹窗中的 `FormField` 共用换栏逻辑。触摸同一层的另一个可编辑字段时，旧字段临时启用 `hold-keyboard`。新栏聚焦或手势取消时解除，滑动结束后没有焦点变化也会恢复。普通单行框在交接期间用同样的样式显示当前值，密码、透明输入框和多行框不额外绘制文字。失焦时只补交与当前值不同的最终输入，包括清空。

微信真机验证时，在设备编辑页给名称和配置填入模拟内容，来回点按，检查键盘保持展开、文字连续可见。再从输入框开始滚动、点空白处收键盘，并检查切换购入价和备注后输入法类型、最终文字和清空操作。

时迹精简弹窗的标题用独立原生 `input`，上限 50 字。描述用独立原生 `textarea`，上限 200 字，支持换行和框内滚动。两栏始终位于保存按钮上方。

失焦时保留上一次键盘高度。一般收到零高度后留出 150 毫秒处理短暂波动。点向另一栏时，旧字段失焦和中途的零高度都不能单独判定键盘收起。新的有效高度随到随用。换栏中断或失焦后始终没有高度通知时，最多保留布局 1.5 秒，期间输入和保存无需等待。

微信居中弹窗默认只在内容被遮挡时移动。操作按钮在正文末尾的表单按实测正文高度判断，使用独立操作栏的表单还需计入操作栏高度。只盖住底部留白时保持原位，遮挡内容时让面板下沿贴到键盘上沿，空间不足时只缩小正文可见区域。键盘变矮时保持当前位置，完全收起后恢复居中。旋转屏幕、改变分屏大小或表单高度变化时重新判断。底部弹窗、带锚点的弹窗和填充布局保留各自的定位规则。

微信 iPhone 从纪念日页新增，首次轻点标题，等键盘完全展开再输入中文。主动收起键盘后再点标题，重复三次，每次都应能直接输入，光标和键盘保持到主动收起。再点备注、切回标题，手动滚到「添加到首页」，检查保存按钮可见、正文可滚动、草稿保留、背景列表不动。用里程碑验证手动滚动后切换标签和描述，已可见的字段不应触发跳转。

微信 iPhone 从收入页新增，先点备注，检查键盘展开后光标、备注和保存按钮是否可见。输入中文后反复切换金额和备注，观察数字键盘与中文键盘切换时弹窗是否回跳、输入是否中断。收起键盘后确认弹窗恢复居中、草稿保留。

窗口高度不超过 500px 时，描述框采用较矮的固定高度，仍可换行并在框内滚动。微信时迹弹窗避让键盘时，标题、描述和保存栏上方的剩余空间都留给正文。宽屏下弹窗与微信胶囊横向错开时，正文可用到状态栏下沿。原本能完整显示的表单从末尾向上展示，顶部允许只露出部分内容，仍可滚动查看时间、日期和分类。原本就需要滚动的长表单保留手动位置。

微信 iPad 竖屏从首页加号打开普通时迹，分别从标题和描述开始输入，对比第一次弹键盘前后的位置。先留空，再填入标题，来回轻点两个字段。观察切换全程，标题文字、占位文字和光标不得跑到分类行。再用分屏或长表单检查遮挡时能否继续输入、点击保存，手动滚动运动明细后换栏应保留滚动位置。

微信 iPad 横屏使用底部停靠的键盘。分别从描述和标题开始，往返切换，检查键盘仍展开时面板不能落回屏幕中央。切换键盘高度，检查起止时间和时长能显示多少就显示多少，标题、描述和保存按钮完整可见。收起键盘后检查日期、分类、时间和已输入的文字。

关闭弹窗后连续横竖屏切换，再调整分屏宽度，分别检查展开和收起的底栏。即使窗口尺寸先于安全区更新，底栏也应留在窗口底部。切换四个页面，确认菜单均能点击，滚到列表末尾后最后一项可完整查看。

安卓微信真机验收时分别从标题和描述开始，连续往返轻点，观察键盘是否全程可见、光标是否落在所选栏。用中文输入法选词后立刻换栏，再粘贴多行描述，检查两栏文字、保存结果和重新打开后的内容。点空白和按系统返回键均应能收键盘，再点原字段应可继续输入。隔离 H5 测试只模拟微信键盘高度，点击和选区使用浏览器原生事件。真实输入法动画和未上屏的候选词需要真机验证。

微信 iPhone 和安卓真机分别核对时迹、闪念、长表单及子弹窗。记下背景时间轴和底栏位置，切换标题和描述，连续回车直到文字在框内滚动，确认背景保持原位、光标可见、键盘上没有「完成」栏。再检查运动次数子弹窗、不同输入法高度、收键盘和切换页面后返回，正文和保存按钮应恢复原位且互不遮挡。

当前 Android Vapor 的 SVG 图像解码器出现过 `unimplemented`，分类图标通过本地 UTS 插件栅格化为透明 PNG 并缓存，其他平台保留 SVG。[单日时迹查询](../../aio-life-server/docs/HTTP接口请求约定.md#时迹单日查询2026-10-04)返回完整数组。移动端[响应解析](../src/services/time-response.ts)拒绝非数组响应，格式异常时提示重试。

App 的 CommonJS 依赖（ZIP）在构建时转换为 ESM，动态 GBK 解码依赖内联到 Vapor 的 IIFE，保留原导入和密码库能力。App 网格、视口高度和按钮文字使用原生适配；Web/微信保留原样式。编译仍报告 `gap`、部分媒体查询、`aspect-ratio` 等原生 CSS 兼容警告，安装包目前用于设备验证，不能据此声称所有页面和功能已完成 App 验收。

### 原生布局与间距

Android Vapor 5.39 在真机上忽略了 Flex 的 `gap`。页面继续用 [统一间距](../src/styles/spacing.json) 的公共类和 SCSS 变量声明布局。[App 工程准备脚本](../scripts/prepare-native-layout.mjs) 在构建快照中解析 Vue 模板与编译后的简单类，为原生节点生成相应的边距。Web 和小程序沿用源样式。相同容器避免再给后续项补一层 App 专用边距。

- `MobilePage` 或自有滚动内容层负责页面边距。仅避让状态栏的空导航不额外预留标题行。保留微信胶囊和原生底栏的实际占位。
- 普通行列跟随可见项留白，跳过绝对定位元素。循环、条件分支和 `FormActions` 这类只包含插槽的分组要同时验证首项、空列表和多项。换行容器在末列和末行抵消多余边距。
- 影响方向、换行、间距的修饰类直接写在模板 `:class` 的对象、数组或三元表达式里，保留原有条件。脚本不会执行页面逻辑来猜测计算属性中的类名。[App 样式插件](../scripts/native-layout-css.mjs)只移除登记过的简单类像素间距，未知单位、复杂插槽和媒体查询仍需实机核对。
- 等宽网格优先使用 `useAppLayout().appGridCell`，已包含列距并排除末行行距。跨列用 `appGridItem`，卡片明确列宽时恢复 `flex-basis: auto`，避免 `flex: 1` 的零基准压缩卡片。展示态与骨架使用同一算法。标题和数值的前景色直接设在 `text` 上。
- 横向内容用 `HorizontalScroll`。Android 沿横轴测量，未指定宽度的单个内容容器至少撑满视口，超出时不收缩。按视口等分的横向列表复用 [appScrollColumns](../src/services/app-layout.ts)，把 `track` 传给整行、`cell` 传给各列。仅设置 `overflow: visible` 无法扩大原生滚动范围。真机检查首屏列数、滑至末项再返回，以及七列日历是否铺满。
- Android 的 `AdaptiveModal` 按输入法与页面的实际重叠高度避让。只有前台页面最上层的弹窗响应键盘，关闭后交回上一层。开启 `move-only-if-covered` 的居中表单被遮挡时才贴到键盘上沿。检查首页和独立页的输入框切换、收键盘、嵌套选择器及保存栏。

专项回归可运行 `node --test tests/native-layout.test.mjs tests/app-layout.test.mjs tests/navigation-layout.test.mjs tests/adaptive-modal-footer.test.mjs tests/modal-native-keyboard.test.mjs tests/spacing-contract.test.mjs`。重新打包安装后，检查首页月卡和周卡横滑、书封之间的留白、时迹表单、筛选网格、统计卡片及长表单操作栏。图表还需确认真机绘制成功，App 的 Vite 配置将 ECharts 使用的 `global` 映射为 `globalThis`。

Web 与小程序的构建结果不能代替 App Vapor 真机验证。

2026-10-29 使用 BlueStacks Air 的 Android 标准调试基座及授权测试账号复现并修复：首页局部渲染、概览图标异常放大以及时迹白屏。原生 `scroll-view` 的 `scroll-top` 不能传 `undefined`，否则运行时抛出 `Cannot round NaN value`，后续绑定和页面渲染可能中断；公共页面及业务列表始终提供有限数字，首页滚动 ref 通过顶层绑定传入。微信读书卡片的窗口监听复用 `useWindowResize`，App 不调用 `uni.onWindowResize`。已查看浅色手机视口的首页、时迹日/周/月切换、历史记录列表、录入与详情弹窗及分类选择；未提交或删除测试账号记录。该验证不等于 Android 实体手机、平板、深色主题或完整业务验收，凭据与真实数据截图不得进入 Git。

同日新版正式 APK 已在 BlueStacks 覆盖安装、冷启动，并查看首页概览、时迹圆环和带记录的日时间轴；BlueStacks 的 ADB 开关已保存为关闭，但重启后端口仍可连接，最终退出模拟器并确认 5555 端口关闭；再次启动后的端口状态尚未解决。产物校验及测试边界记录在忽略目录 `artifacts/bluestacks-20261029/validation-report.json`。相关单元测试 20 项、H5 回归 142 项通过；微信读书网页回退入口等待 popup 的用例单独复跑仍失败，其余 24 项未完成，不能将本轮报告为全量验证通过。
