# AIO Life Mobile

本仓库使用 uni-app x **Vapor**。遵守[主仓库规范](../AGENTS.md)，独立克隆时查阅[在线规范](https://github.com/lys1313013/aio-life/blob/main/AGENTS.md)和[文档目录](https://github.com/lys1313013/aio-life/tree/main/docs)。默认中文沟通，保留未提交工作，多仓库推送走[统一入口](../docs/API参数规范.md#本地统一推送与联合检查)。

## 平台与接口

- 页面使用 `.uvue` 和组合式 API。仅使用简单类选择器、跨端内置组件和 `uni.*` API。平台差异用条件编译隔离，纯逻辑不依赖 `window`、`document`。
- 保留 `src/manifest.json` 的 `uni-app-x.vapor: true` 和样式隔离策略 2，不改普通 uni-app 或关闭 Vapor。DCloud 包保持同版，以 npm lockfile 为准。
- 只维护当前结构和契约，不兼容旧数据、客户端、参数或缓存。结构变更新增 Flyway `V` 迁移并同步实体及两端调用方，不改已执行脚本。完整 `B` 基线由用户择时生成，保留已有库所需增量。
- 业务请求用 Bearer Token。业务 JSON 成功响应为 `{ code: 0, message: null, data: ... }`，成功码是整数 `0`，错误信息取 `message`。文件预览和下载（含导出文件）成功时按接口处理二进制流，不对文件内容做 JSON 解包。
- ID 始终为字符串，`PageResp.total` 为 JSON 整数或 `null`，业务使用数、会员／衣柜统计及未读数为数字。分页总数和卡面计数严格按数字契约读取，fixture 与实际 JSON 一致。
- DTO、GET 参数或响应 VO 变更按[契约生成与验证](../docs/API参数规范.md#契约生成与验证)同步检查两端类型和白名单，禁止手改 `src/services/api-payload.ts`。
- [页码分页](../docs/API参数规范.md#分页与筛选)用 `page/pageSize`，从第 1 页开始，遵守 200 或更小的业务上限。[通用分页](src/services/pagination.ts)有明确总数时到达总数即停止，`total` 为 `null` 时非空页继续、空页停止，不能因非空页不足 `pageSize` 提前结束。
- 游标接口使用各自的游标和 `pageSize`，例如[运动汇总](src/services/dashboard.ts)在 `hasMore` 为真时传上一页返回的 `lastDate`。独立 Query 明细使用 `limit/offset`。
- [api.ts](src/services/api.ts) 仅对 GET 的非超时网络故障和 HTTP 5xx 最多重试 5 次（共 6 次，间隔 1、2、4、8、16 秒）。单次请求默认 60 秒超时，任何一次超时都立即停止自动重试。非 GET、4xx、业务错误及取消不做故障重试。会话或导航变化后终止重试，二级解锁后只重发一次。直接 `uni.request` 和上传不自动套用。
- 业务页不得叠加通用自动重试。请求失败须反馈原因并允许用户手动重试。初载和详情加载失败保留当前区域的重试入口，复用 [PageState](src/components/PageState.uvue) 或 [AdaptiveModal](src/components/AdaptiveModal.uvue) 的 `retry` 事件。
- 测试只用明确的模拟数据，生产页面禁止自动登录或模拟登录入口。凭据、Token、证书、签名文件、真实用户截图不得入库。账号菜单锁与密码库主密码不同，均不得绕过。授权凭据仅供当次界面验证，不写入代码、文档、日志或测试。
- 真实 AppID 仅保存在 Git 忽略的 `src/project.config.json`，编译时复制到构建目录。`src/manifest.json` 和示例配置中的 AppID 必须留空。提交前检查当前文件和新增提交均无真实 AppID。

## 测试执行时机与成本

- 遵循主仓库[测试时机](../AGENTS.md#测试时机)。用户明确指定时按其要求执行。纯文档只检查差异和引用。范围小、风险低且结果明确的改动，默认只审阅相关代码与差异。
- 改动范围较大、涉及复杂交互、核心业务逻辑或跨模块联动，或对实现结果没有把握时，必须在交付或提交前主动进行针对性测试，必要时实际验收。按风险选择相关单元测试或 E2E。交互、布局或平台差异无法通过单元测试确认时，在受影响的平台验证相关场景。
- 常规单元测试、H5 构建与 E2E、微信构建和包体检查交给推送后的 [GitHub Actions](.github/workflows/ci.yml)。仅报告实际验证范围，区分模拟接口、真实联调、真机和发布结果。
- 页面变更同步核对受影响的路由、可访问名称、fixture 和生成文件。按 [E2E 测试维护与故障定位](docs/E2E测试维护与故障定位.md)编写用例、分类失败。所有 spec 使用 `tests/e2e/support/test.js`，新增独立流程用严格 `apiMock`，未声明接口不能兜底成功空数组。
- 等待业务状态，不用固定延时、增加 retries、force 点击或缩减覆盖掩盖失败。`npm run e2e:check` 和单元测试约束脆弱写法数量，历史基线只允许降低。
- 仅在用户要求本地完整验证时使用 [`npm run test:commit`](scripts/validate-commit.cjs)。E2E 自带 H5 构建，不另跑 `npm run build`，不复用旧产物或开发服务器。微信授权专项模拟用 `node tests/wechat-ui/run.mjs`。命令见 [README](README.md#构建与验证)。
- 修复后只复验受影响的阶段和用例。检查生成物差异，不漏交相关文件。不安装自动 Git hook，不自动提交。
- 全量日志写入忽略目录 `artifacts/commit-validation/`，先看阶段结果和失败摘要，定位时再查日志、trace 与截图。

## 微信小程序包体与发布

- 主包工程预算 **1800 KB**，每包超过 **1900 KB** 预警、超过 **2048 KB** 失败。主包超工程预算即失败。预算、重量依赖和分包归属以 [weixin-package-policy.json](scripts/weixin-package-policy.json) 为准，禁止提高预算、放宽白名单或删除检查。
- 新增页面、组件、图标或依赖时，评估对主包、所属分包和全包总量的影响。单一业务的页面、服务、解析器、组件及资源放在 `src/pages/<业务>/`，公共目录只留主包需要或多包确实共享的能力。仅注册分包、开启优化或改成动态 import 不能保证移出主包。
- 普通分包只同步引用自身和主包。小工具独立拆分（如 `src/services/query-path.ts`），不能为复用一个函数引入整个业务服务或用统一出口聚合分包。移动源码后同步调用方、测试路径和加载替身。
- 财务和阅读导入按需使用各自分包的 Excel 副本，完整编码表与 ZIP 归财务，加密和密钥派生归密码库。具体依赖映射只在策略 JSON 维护。[构建插件](scripts/weixin-subpackage-vendors.mjs)按锁定版本生成各包私有 ESM 副本，保留必要导出和许可。不得手工复制依赖、修改 `node_modules`、在普通分包间同步引用或让专用库泄漏到主包。
- 保留菜单缓存所需 SHA-256、动态菜单与分类所需完整图标目录、Excel／GBK／ZIP 支持、加密及业务功能。不能删功能、关闭 Vapor 或绕过最终 JS 同步引用和依赖归属检查来压包。
- 专项排查包体时用 `npm run check:weixin-size`，该命令已包含微信构建，无需另跑 `npm run build:weixin`。
- 固定版本微信官方编译器统计编译后的文件字节数，不能用磁盘占用或 ZIP 大小代替。CI 须执行并保存当次报告。构建开始时清除旧报告，历史结果不证明本次通过，单次测量不作为固定基线。
- 按[微信构建与包体](docs/微信小程序构建与包体.md#本地包体检查与-ci)先看 `artifacts/weixin-size/report.txt` 的各包大小和主包最大文件，再查 `report.json` 文件清单及 `chunks.json` 依赖链。`common/vendor.js` 增长时追踪 npm 引入来源。

### 部署与发布状态

- 发布启用 `minified`、`minifyWXSS`、`minifyWXML`，关闭 `uploadWithSourceMap`。核对 `src/manifest.json`、`project.config.example.json` 和被忽略的本地配置。`bigPackageSizeSupport` 不能绕过上传限制，最终以微信上传校验为准。
- 用户要求部署时按[部署说明](docs/微信小程序部署说明.md)在开发者工具检查包体并实际上传，超限修复后重试。编译和测量不证明真实导入或真机可用。仅有明确成功结果才报告已上传，分别说明编译、上传版本、体验版、审核和正式发布状态。

## Web 对照与视觉验收

- 页面开发和调整默认对照 Web 源码与契约，核对业务逻辑、接口、信息层级、视觉与操作入口。以用户本次要求、共同契约、运行页面和源码为准，不按旧原型或历史截图恢复布局。H5 截图仅代表指定入口、数据、尺寸和主题。
- 专项验收时，查看受影响的页面和状态。完整迁移验收时从运行中的 Web 菜单逐项进入，查看加载完成后的内容、详情、编辑和确认弹窗，记录与 Mobile 的差异。
- 保留 Web 信息优先级、卡片类型、图像、状态标签、进度、统计图和主要操作位置。可重排布局、放大触控区、把悬停改为点击。禁止照搬桌面工具栏和表格、自行另设设计、擅加大块统计、退化为只读或把海报／图谱改成纯文本列表。
- 完整 UI 验收时实际查看受影响页面、目标／设备等有多行真实形态模拟数据的页面和长弹窗截图，覆盖手机、平板、桌面的深浅主题。检查页面外缘、卡片内缘、行间距、对齐和信息密度。源码、接口成功、无溢出或统一边距不足以证明对齐。
- 验收时分别记录实际 Web 已查、Mobile 已改、Mobile 已看图、交互已验证及阻塞项。

## 移动端交互

- 遵守[共同 UI 规范](../AGENTS.md#web-与移动端共同-ui-规范)。图标能说清楚时只显示图标，按钮提供 `aria-label` 等可访问名称及至少 44px 点击区。含义不明时保留短文案，说明按需用问号。减少多余边框和层级。占位、空态和操作提示省略重复对象，保留条件和风险。
- 所有按钮显式用 `hover-class="none"`，包括公共按钮、导航、悬浮按钮、开关、密码键盘和业务页。不加按压透明度、缩放、阴影或默认灰底，保留等待反馈、选中状态及键盘焦点。
- 列表操作浮层的“取消”用 `MobileButton variant="ghost"`，深浅主题无底色，点击高度至少 44px，与上方文字左对齐，分组用细线。对象已明确时入口写“删除”，二次确认说明对象及后果。退出确认靠近按钮。
- 表单底栏用 `FormActions.uvue`，取消在保存左侧，整组靠右，删除、置顶、移动等放左侧 `secondary` 插槽。不用普通工具栏、spacer 或页面对齐补丁。常规输入框、多行输入及选择控件用 `FormField` 默认描边和主题表面色，不用 `soft` 灰底，弹窗迁移为页面也适用。

### 写入、分页与刷新

- 写入按 ID 隔离，只有同一记录的冲突操作受限，其他行、分类、筛选和新增可用。同一记录重复写入去重或串行处理，旧查询不得覆盖新状态。延迟响应测试覆盖跨行并发、重复点击、旧响应和单条失败。
- 可回退开关立即切换并同步筛选。保存中保持开关外观，不额外转圈或遮罩，名称、业务图标和其他按钮保持原色及透明度。成功静默，失败只回退该条、说明原因并可重试。
- 提交、删除等等待操作使用局部 loading，成功局部更新，不为同步展示无条件重查整表或刷新整页。失败保留表单并允许重试。加载失败不得伪造空数据允许提交。刷新、筛选、日期切换或离页后，旧响应不得覆盖新状态。
- 列表触底自动分页，`MobilePage` 监听 `reachbottom`，自有 `scroll-view` 监听 `scrolltolower`。`LoadMore` 只显示加载和失败重试，无常驻翻页按钮。请求中去重，末页或空页停止。失败保留列表和页码或游标，仅在底部重试失败页，不重置到第一页。分页验收时验证实际滚动、去重、末页停止和失败恢复。
- 整页刷新用滚动容器下拉，导航栏和卡片不放常驻刷新按钮。刷新成功或失败都须收起刷新状态。刷新期间和失败后保留已有内容（包括空态），失败时须保留局部手动重试入口。
- 各端所有页面、弹窗和局部滚动区域均隐藏滚动条，仅笔记列表（`kind === 'memo'`）和笔记编辑页保留。闪念与笔记共用列表，闪念仍须隐藏。`MobilePage` 和 `RecordEditPage` 默认隐藏，自有 `scroll-view` 设置 `:show-scrollbar="false"`，微信端同时启用 `enhanced`。保留正常滚动、下拉刷新和触底分页。

### 导航与日期选择

- 长表单按[共同 UI 规范](../AGENTS.md#web-与移动端共同-ui-规范)注册独立路由，复用 `RecordEditPage` 和原业务菜单锁。正文滚动，底部操作固定，返回或取消保留列表状态。
- 分类表单和分类筛选禁止使用原生滚轮（包括 `picker mode="selector"`、`FormField kind="selector"`）。按[共同 UI 规范](../AGENTS.md#web-与移动端共同-ui-规范)提供可点选的分组或网格，大量选项支持直接搜索。表单单选点选即生效，组合筛选点「确定」后统一应用。取消时保留原选择和表单草稿。
- 自定义导航栏适配状态栏、微信胶囊和安全区。主要点击区域至少 44px，不能把鼠标拖拽或悬停作为唯一操作方式。
- 日期统一复用七列月历 `CalendarPicker.uvue`，表单用 `FormField kind="date"`，独立入口用同一组件。年月切换、禁用范围、主题和日期计算不在页面重写。时间用原生 picker 或公共时间选择器，时迹有单独要求。
- `pages.json` 保留首页、时迹、全部、我四个 tab。H5 / App 用原生底栏。微信启用 custom tabBar，原生适配器留空，页面内 `TabPage` / `PageTabBar` 绘制可见底栏。菜单从 `pages.json` 生成，复用公共主题、间距、排版。同一张全屏弹窗遮罩覆盖底栏并拦截点击，禁用独立底栏遮罩、跨层状态同步及补缝样式。

### 首页与时迹

- [首页功能说明](../docs/首页功能说明.md)规定点击、导航和刷新。[核查清单](../docs/mobile-migration/home-card-audit.md)记录差异。概览普通点击、内容卡片顶部空白及微信读书空白点击仅刷新本卡，标题跳转、条目编辑、加号、复选框和排序互不误触。
- 概览按 `refreshInterval`，时迹、运动、待办、闪念和提交按共同周期调度。离开首页、应用进入后台或 H5 页面隐藏时暂停。周期请求、返回时效和本地分钟时钟分别验证。
- [返回首页或恢复前台](src/pages/home/HomeTab.uvue)时先复核权限和二级锁，立即撤下无权查看的内容。补刷已到期、加载失败、写入后失效或日期变化的区域，保留仍有效的列表分页进度并恢复调度。
- 按[今日时迹卡片设计](../docs/今日时迹卡片设计.md)保留“今日待记录时长 ＋”。累计本地零点至当前分钟之前的全部空档，历史日期或当天无记录时只保留新增图标。首页新增沿用卡片显示日期，默认今天，时迹页沿用选中日期。只查询录入日期的推荐时段，保存沿用该日期。
- 首页、时迹页及独立深链复用同一精简居中编辑器，不按入口切换旧布局。高度自适应，超出视口内部滚动，避免底栏和键盘遮挡。起止时间要求使用原生 picker，当前 [TimeRecordEditor](src/components/TimeRecordEditor.uvue) 使用公共 `TimeEndPicker`，须区分实现现状与原生验收。
- 起止分钟按闭区间直接显示，结束时间不加一。时长自动计算为 `endMinute - startMinute + 1`，保存由服务端计算。验证边界、重叠、全天已满及重复提交。
- 时迹完整验收覆盖查询、日周月切换、分类筛选、统计、推荐录入、新增、详情编辑及删除。按 Web 契约保留分类层级、阅读／观影关联和运动明细。测试真实手势、失败恢复、跨日跨月、增删改契约、关联数据保留，以及三类视口和深浅主题。

## 复用组件与主题

- 分类翻页使用 `CategoryTabs` + `CategoryPager`，支持 underline / solid / soft，保留真实相邻页、各页滚动位置及空态。H5 鼠标拖动、键盘切换和非当前页焦点隔离在公共组件维护。
- 初载、刷新及重试复用 `PageState`，`has-content` 表示已完成加载，空列表也算。详情弹窗用 `AdaptiveModal` 的 `loading`、`load-error` 及 `loading` 插槽，按结构配置 `FormSkeleton`，不另开 loading 弹窗。
- 鉴权封面复用 `useImageSource` 和 `ImagePlaceholder` 管理下载、重试、账号切换和 Blob 释放。比例及服务端生成状态由业务组件处理。骨架形状、主题和减少动态效果复用 `styles/_skeleton.scss`。
- 页面、表面和骨架颜色统一来自 `src/theme.json`，原生背景与 H5 共用。修改配置后执行 `npm run theme:generate`，按需用 `npm run theme:check` 核对，不手改 `_theme-tokens.scss`。
- 遵守[图标与颜色规则](../docs/图标与颜色统一规则.md)和[图标与样式维护](docs/图标与样式维护.md)。运行时仅引入 `src/services/icons/catalog.generated.json`，不分别引入三份原目录。用 `npm run icons:sync` 同步，按需用 `npm run icons:check` 核对，保持通用、操作、业务合并优先级及完整图形、运动预设和许可信息，不手改生成文件。

### Loading 高度与布局稳定（必须遵守）

- 按[共同动态验收](../AGENTS.md#loading-高度与布局稳定)执行。首次加载按卡片实际结构预留空间，自适应卡片使用业务 loading 插槽或占位。禁止统一套行数、任意大高度、永久留白或裁切。刷新、重试保留已有内容及空态，反馈不占布局。
- 动态验收时用延迟模拟响应观察 `DashboardSection`、`ContentSkeleton` 和实际业务卡片。比较加载到内容或空态、失败重试、已有内容刷新时的高度及下一张卡片顶部位置。完整验收覆盖空、单条、多条、长文本换行和三类视口深浅主题。静态截图或接口成功不能代替动态验收。

### 统一间距与视觉验收

- [spacing.json](src/styles/spacing.json) 是唯一间距数值来源。`<style scoped lang="scss">` 通过 `@use` 引入 `spacing.scss` 公共类和 `spacing-tokens` 编译期语义变量。测量、定位直接读同一 JSON，禁止复制数值、另建变量或常量。改后运行 `npm run spacing:generate`，按需用 `npm run spacing:check` 核对，不手改生成物。
- `MobilePage` 内容容器独占页面边距，业务根节点用 `ui-page-body`，不重复 padding、max-width 或居中 margin。自有滚动内容用 `ui-page-inset` 或同变量规则，导航缩进区分是否在内容容器内。
- 纵向字段间距由 `FormField` 提供。工具栏／并排筛选用 `compact stretch`，间距由 `ui-toolbar` / `ui-field-row` 管理。禁止字段 margin 与行 gap、卡片 margin 与列表 gap 重复叠加。搜索框和按钮底边对齐，双列筛选均分可用宽度。
- 保留安全区、胶囊、图表坐标及画布尺寸、海报比例、浮动按钮避让和至少 44px 点击区。布局例外注明用途，普通间距仍用统一变量。视觉验收时按上文检查截图和信息密度。

### 统一排版

- [typography.json](src/styles/typography.json) 是页面、组件和 Canvas 海报唯一排版来源。禁止硬编码字号、字重、行高、字间距或另建页面字体配置。`@use` 引入 `styles/typography`，用 `@include type-style('body')` 等语义角色直接作用于 `text` 和输入控件，不能依赖父 `view` 继承。
- 默认与 `soft` 表单共用字体尺度。图表、时间轴、统计大数字、字符图标及海报使用专用角色，保留信息层级。按钮触控尺寸取自间距配置，不随字号缩小。
- 新增角色表达可复用语义，不以业务页命名。调整单项用 `type-line` / `type-weight` 等受校验函数。修改配置后运行 `npm run typography:generate`，`npm test` 会自动运行 `npm run typography:check`，不手改 `_typography-tokens.scss`。
