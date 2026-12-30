# E2E 测试维护与故障定位

目的：让失败准确指向业务回归、测试契约过时或运行环境问题，减少依赖执行速度与 DOM 包装结构的误报。不能以增加重试、放宽业务断言、跳过用例或缩减尺寸/主题覆盖来消除红灯。

## 页面改动需要同步什么

| 改动 | 同批检查与维护 |
| --- | --- |
| 弹窗改页面、入口移动、导航返回调整 | 路由、返回栈、未保存表单保留、可访问名称；查找旧测试对 dialog/旧按钮的假设 |
| 导航移到固定插槽 | 从当前页定位唯一的「返回」，正文断言仍限定在详情区域。同步查找所有打开同一页面的流程，包括首页卡片 |
| 菜单改为分类直达 | 从实际分类目录点击并校验路由。完整字典的独立页巡检复用 [userDictionaryURL](../tests/e2e/profile-navigation.js)，分类入口由 [分类导航用例](../tests/e2e/category-menu-navigation.spec.js) 覆盖 |
| 接口地址、参数、响应字段变更 | API fixture、请求断言与当前响应契约；成功码 `0`、字符串 ID、分页对象不能用 `[]` 代替 |
| 图标按钮、弹窗层级变化 | 优先 `getByRole` + 明确名称，嵌套弹窗限定具体 dialog；不得用 `.last()` 或 `force: true` 消除歧义 |
| loading、刷新或缓存策略变化 | 首次加载、已有内容刷新、失败重试；只等实际受影响区域，按完成时间建立缓存时钟基准 |
| 主题、容器或动画变化 | 测量真正绘制背景/内容的节点；透明包装层不能作为背景颜色断言对象；保留对比度与遮挡检查 |
| 间距、排版、tabBar、图标目录变化 | 运行对应 generate，核对生成文件，不能手改或漏交。专项排查时可运行对应 check |

改页面前可先检索受影响测试。

```bash
rg -n 'pages/auth/policy|隐私政策|服务条款|auth/legal' tests/e2e src
```

遵循 [AGENTS.md](../AGENTS.md#测试执行时机与成本)。推送后由 GitHub Actions 执行常规回归。排查具体功能时只运行相关用例，排查 E2E 维护规则时可运行 `npm run e2e:check`。

## CI 分片

[Validate](../.github/workflows/ci.yml) 每次只构建一次 H5，随后调用[浏览器工作流](../.github/workflows/browser.yml)。在同一运行里查看选测、分片和汇总结果。主分支推送、PR 和手动验证还会做单测、微信构建、包体和镜像检查。镜像发布条件见 [H5 镜像发布](../README.md#h5-镜像发布)。

| 触发条件 | 核心 `core` | 普通回归 `regular` | 全页巡检 `audit` |
| --- | --- | --- | --- |
| 分支推送或 PR，无文件差异或仅改文档、顶层单测、E2E 维护基线、巡检用例 | 全部 | 无 | 无 |
| 分支推送或 PR，修改普通 spec 或本地测试辅助文件 | 全部 | 改动的 spec 和直接、间接引用辅助文件的普通用例 | 无 |
| 分支推送或 PR，修改已映射业务目录 | 全部 | 相关业务、路由、跨页入口与同批测试改动的并集 | 无 |
| 公共组件、主题、接口层、路由表、依赖、工作流、未映射改动或无法可靠比较 | 全部 | 全部 | 无 |
| 每天北京时间 03:17，使用默认分支 | 无 | 无 | 全部 |
| 手动运行 Validate | 全部 | 全部 | 全部 |

- **核心流程**用 `{ tag: '@core' }` 标记，包括登录、鉴权、菜单锁、失败恢复、去重与分页竞争。标签优先于文件归类。普通回归和巡检都排除核心用例，避免重复执行。同一 PR 的新验证可取消旧验证，分支推送和定时任务互不取消。
- **全页巡检**包括 `qa-*-all-pages.spec.js`、`ui-fix-audit-matrix.spec.js`、`spacing-数字.spec.js` 和 `web-parity-*.spec.js`。时迹、底栏、足迹等交互仍属于普通回归。定时运行名为 `Daily page audit`，只构建 H5 和运行巡检，不构建或推送镜像。需要提前验证巡检时，在 Actions 手动运行 Validate 并勾选 `verify_only`，可完成全量验证且不发布。
- **选测基线**由 [ci-e2e.cjs](../scripts/ci-e2e.cjs) 计算。`main` 推送查找最近一次已完成且有有效计划的提交，跨过未完成或已取消的运行。其他分支推送使用推送前的 SHA，新分支使用与 `origin/main` 的分叉点，PR 使用目标分支基准 SHA。重命名检查两端路径。强推、基线缺失、非祖先、未知业务或依赖无法可靠解析时，扩大到全部普通回归。
- **覆盖核对**使用 Playwright 实际清单，普通回归和巡检各按用例数分成最多 10 片，每片 2 个 worker。没有普通回归时只开核心分片。核心或每日巡检清单异常为空会报错。维护业务入口时同步更新 `related` 和[选测测试](../tests/ci-e2e.test.mjs)。调整分组时用 `playwright test --list` 对比分片与完整清单，核实 ID 无遗漏、无重复。
- **布局断言**优先验证真实触控面积、长文本和图片不重叠、视口边界、滚动可达及刷新不跳动。可复用的间距值在[样式契约测试](../tests/spacing-contract.test.mjs)统一验证。巡检保留几何证据，避免在不同页面重复锁定装饰尺寸、圆角、字体字号和容器内部间距。

本地 `npm run test:e2e` 默认仍运行全部用例，只跑核心时使用 `npm run test:e2e -- --grep '@core\b'`。

## 从失败证据定位

1. 先看 `Browser test selection`，再看 `Browser regression summary`。每次运行只发布一份汇总。失败位置、状态、操作、定位器和期望均相同时合并计数，列出来源分片。没有定位器时保留测试声明边界。分片缺失、编号错误、重复用例、跳过、重试后通过或数量不符均会失败。
2. 失败时下载 `browser-failures` 查看合并的 `summary.json`，按分片下载 `playwright-<组名>-<分片>` 查看 HTML 和附件。每片保留 `summary-<组名>-<分片>`。普通推送和 PR 的成功分片不上传完整报告，巡检和手动验证保留完整报告。`main` 推送、每日巡检各自按用例 ID 与上次同类运行比较，新增和持续失败合并显示，恢复通过与本次未覆盖分开统计。计划、摘要和结果索引保留 7 天，历史数据失效时仍严格检查本次结果。
3. [摘要](../scripts/e2e-summary-reporter.cjs) 使用 Playwright 报告的首个错误位置，按堆栈或错误消息匹配步骤。已成功的 `expect.poll` 可能留下失败的中间读数。显示「无匹配步骤」时直接查看报错行和 trace。
4. 打开 HTML 报告，查看该用例的 `failure-context`：最近 80 条 API/导航/页面异常事件、未结束请求、当前页面和视口。API 记录区分 response 与 requestfinished，响应头到达不等于正文处理完成。页面错误只记录类型，具体堆栈从 trace 查看。
5. 对照截图和 trace 的失败动作、DOM、请求响应及实际业务状态，再判断修哪里。故意模拟的 401/403、业务失败和取消请求不是自动判错依据；HTTP 200 也不能证明业务成功。

| 证据 | 优先检查 |
| --- | --- |
| `fixture 未声明此 API` | 新接口/请求方法是否已经同步 mock；用当前真实契约补数据，禁止统一成功空数组 |
| 路由正确但 locator 指向旧弹窗/旧名称 | 用户流程是否已改变；更新测试并保留新流程的业务断言 |
| 点击被遮罩拦截、操作超出视口、按钮 disabled | 看截图和命中区域，确认是否真实可操作；不能强制点击 |
| 取消后按钮尺寸偶尔少了零点几像素 | 离场动画期间 `getByRole` 可能已经找不到弹窗，DOM 中仍有缩放中的按钮。测量列表前先等关联弹窗卸载，保留 44px 下限 |
| 点击重试后分页区空白 | 同时看选中标签、活动页边界和外层容器的 `scrollLeft`。焦点滚动可能与滑块位移叠加 |
| 内容已经展示却报缓存过期边界错误 | 初次加载完成时刻、Vue 更新和计时基准，不能从测试开始时间直接加 TTL |
| 只有慢机器失败、存在固定延时 | 找可观察的完成状态/明确响应；不要单纯增加 sleep 或全局 timeout |
| 多个无关页面共同失败、浏览器 crash、预览无法启动 | 浏览器/镜像版本、构建产物、端口与资源；此时没有 DOM 证据不能判业务失败 |
| 内容、响应或布局确实不符合需求 | 修复产品代码，保留原有有效断言 |

本地查看和最小复现（会执行测试的命令仅在需要定位或最终验证时运行）：

```bash
npx playwright show-report playwright-report
npx playwright show-trace test-results/<失败用例目录>/trace.zip
npm run test:e2e -- tests/e2e/auth-policy.spec.js --grep '390 light' --workers=1
# 单次通过不足以证明偶发问题已消失；怀疑竞态且已经修复时才重复受影响用例。
npm run test:e2e -- tests/e2e/auth-policy.spec.js --grep '390 light' --workers=2 --repeat-each=3
```

本地执行仍构建当前 H5；不要设置 `AIO_E2E_PREBUILT=1` 偷用历史产物。CI 使用固定 Playwright 版本和 `retries: 0`。本地与 CI 都生成 HTML 与分组摘要。诊断文件为忽略的运行产物，不提交。

预览与浏览器 fixture 的地址统一由 `tests/support/base-url.cjs` 读取 `E2E_BASE_URL`，默认使用本机 5180。端口被开发服务占用时可执行 `E2E_BASE_URL=http://127.0.0.1:5196 npm run test:commit`；不要停止其他任务的服务。测试导航优先用相对 URL，API mock、图片 fixture 和独立诊断脚本需要绝对地址时引用公共 `baseURL`，不得写死开发端口。

`tests/wechat-ui/` 的专项模拟也使用同一配置，例如 `E2E_BASE_URL=http://127.0.0.1:5197 node tests/wechat-ui/run.mjs`。并行执行时分别指定空闲端口；登录专项先构建隔离源码副本，再预览固定产物，日志保存在 `artifacts/wechat-ui/`。跨端菜单诊断中的 Web 地址另由 `WEB_BASE_URL` 配置。

## 编写稳定且有用的用例

所有 `*.spec.js` 从 `./support/test` 导入 `test/expect`，自动接入诊断。监听器不会更改断言、网络路由、时钟或超时；`failure-context` 不收集请求头、请求体、响应体、查询值与 console 文本。HTML/trace/错误片段仍含页面内容和 fixture，所有测试必须只使用模拟账号和数据。手动创建的其他 browser context 需自行接入诊断，不能假设默认 context 的监听器覆盖它。

新建独立业务流程使用严格的 `apiMock` fixture；键包含 HTTP 方法和路径，query 在处理函数中按契约单独断言。它只接管本用例的 `/api/**`，未声明接口返回 400 避免通用 5xx 重试，并在清理阶段报出漏项；不会因页面其它断言暂时通过而漏报。外部服务另行显式 mock。

```js
const { test, expect } = require('./support/test');

test('协议内容', async ({ page, apiMock }) => {
  apiMock({
    'GET /api/auth/legal': {
      json: { code: 0, message: null, data: require('./support/legal-fixture') },
    },
  });
  await page.goto('/#/pages/auth/policy?kind=privacy');
  await expect(page.getByText('仅用于模拟隐私政策页面验证。', { exact: true })).toBeVisible();
});
```

- **等待业务状态**：用 `toBeVisible`、`toHaveText`、`toHaveCount`、`toHaveURL` 或带说明的 `expect.poll`；点击触发请求时先注册 `waitForResponse` 再点击，并继续断言 UI 更新。全站 `networkidle` 会受到无关预取/轮询影响，也无法证明 Vue 已完成业务更新。
- **不要把负向断言变成瞬时通过**：验证“不重复请求”“旧响应不覆盖新数据”时，先确认触发事件已处理，或用 gate 明确释放旧响应并等待完成；不能用会立即成功的 `expect.poll(count).toBe(原值)` 假装观察了一段时间。涉及 debounce/TTL 时使用受控时钟，推进业务需要的时间；网络请求仍需单独等待。
- **区分动作时长和就绪等待**：长按后等待 dragging 状态即可；手势速度/惯性、双击阈值和否定行为观察窗口可能确实需要时间，应注明对应机制并验证最终结果。不能全局关闭动画，也不能把所有 sleep 机械换成零。
- **布局测量保持业务含义**：在相关内容加载完成后测量实际容器；比较 loading→内容、已有内容刷新以及下一块的位置。不要删除断言、扩大容差或永久留白掩盖跳动。需要坐标手势时先确认目标可见且位置稳定，不能靠 `.boundingBox()` 返回非空就假设动画完成。要比较“位置没有变化”时用 `tests/e2e/support/geometry.js` 的 `stableBox()` 等两次读数稳定后再测量；布局在字体度量、异步测高或 CI 环境下会产生分数像素，直接连续两次 `boundingBox()` 会把亚像素抖动误判成位移。
- **失败要指向一个流程**：无关业务分成独立 test；单个流程用 `test.step` 标出准备、操作、结果与返回。优先 `getByRole({name, exact:true})`，重复名称通过所属卡片/具体 dialog 限定；CSS 定位用于确有布局含义的节点。测试接口语义与用户行为，不把透明包装层、内部 class 数量作为业务契约。整页巡检类用例（`qa-*-all-pages`）单个用例做了多次导航与截图，必须按工作量用 `test.describe.configure({ timeout })` 显式声明超时，并优先按入口拆成独立 test：贴着 Playwright 默认 30s 的巡检用例会在 CI 上直接超时，失败信息也无法指向具体流程。
- **受控异步必须释放**：用 gate 暂停响应验证 loading；在 `finally`/afterEach 释放并清理路由，防止失败后悬挂。各用例的新 context 保持隔离，不能依赖前一个测试登录、缓存或后台定时器。

## 历史债务与自动约束

`npm run e2e:check` 检查所有 spec 的统一入口，并按文件约束 `waitForTimeout`、`networkidle`、`force: true` 的历史数量；`npm test` 和 CI 的单元阶段也执行同一检查。基线在 `tests/e2e-maintenance-budget.json`，只允许随修复下降，不能为了通过而扩大。删除旧写法后同步降低对应数值。

这是词法数量护栏，不是完整语义分析：不能自动发现所有竞态，也不能保证同一数量下的修改合理。触及有债务的用例时，结合上述规则逐项改进；新增流程从零债务开始。通用 mock 中的 `data ?? []` 也仍需逐流程迁移，不能把既有兜底当成新用例模板。

本轮先完成：全部 spec 接入诊断；协议六种尺寸/主题从长流程中拆出，保留内容/版本/联系方式/返回后邮箱断言并增加失败重试；银行卡排序五处固定长按等待改为等待拖动态；GitHub 分页移除重复的全站空闲等待。剩余手势、负向观察窗口及历史页面审计没有盲目重写，清单以基线文件为准。这些改动不等于已经验证所有未来页面改动，也不能替代最终代码的实际回归。
