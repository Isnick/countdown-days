# 倒数日 · Countdown Days

> 一个常驻桌面的倒计时小工具：**还有几天放假、还有多久下班、已经活了多少天、坐了多久该起来动一动** —— 四件事，一屏看完。

Windows 桌面应用，Electron + Vue 3 + TypeScript。深色界面、无边框自绘标题栏，收起后变成贴在屏幕角落的迷你胶囊。

![主界面](docs/screenshots/main.png)

<sub>上图：主界面。标题栏依次是「趋势 / 迷你窗 / 日历 / 设置」，中间是 2027 年放假安排的假期卡片。</sub>

---

## 这个应用解决什么问题

打工人的时间感知是碎的：想知道还有几天到春节，得打开日历数；想知道今天还要熬多久，得心算；一坐三小时腰疼了才想起来该动。

「倒数日」把这几件事拼进一个常驻窗口，打开就能看见，不用点、不用查、不用记。

| 你关心的事 | 应用里的位置 |
| --- | --- |
| 还有几天放假 | 假期倒计时（一行横向滑动，点开看详情） |
| 今天还要熬多久 | 下班倒计时（大号数字 + 工作进度条） |
| 我在这世上待了多少天 | 我已经活了（已活天数 + 距下次生日 + 这一岁的进度） |
| 我坐了多久 | 久坐提醒（水位球 + 风险分级 + 系统通知） |
| 这一年又过去多少了 | 时间进度（今天 / 本周 / 今年） |
| 大盘和黄金怎么样 | 行情看板（上证指数 + 涨跌停家数、伦敦金） |
| 这些卡片谁放上面 | 设置 → 看板模块（可视化拖动排序、眼睛开关显隐） |

---

## 功能

### 下班倒计时

- 大号数字显示距下班还有多久，下面一条进度条表示今天的工作进度
- 上下班时间可在卡片上直接改，工作日（周一到周日）可勾选
- 非工作时间自动切换到「已下班」「休息中」等状态，不会一直跳 `00:00:00`
- 「今天算不算上班」的判断考虑了周末、法定假日和调休补班日

### 假期倒计时

- 9 张卡片覆盖元旦、春节、清明、劳动节、端午、中秋、国庆（2027 全年 + 2028 元旦 / 春节）
- **只占一行**：放不下的卡片可以左右箭头 / 鼠标滚轮 / 触控板横向滑动去看，两端的渐隐提示还有内容
- **点卡片看详情**：起止日期（带星期）、放假天数、调休说明，还能用 `上一个 / 下一个` 顺着列表翻
- 每张卡片标注：倒计时天数、起止日期、放假天数、**调休补班日**
- 数据来源：国务院办公厅《关于 2027 年部分节假日安排的通知》（国办发明电〔2026〕10 号），写死在 `shared/constants.ts` 的 `HOLIDAY_TABLE`
- 过期假期自动收进历史，最近的一个标「下一个」
- 点标题栏「日历」打开全年月历，可看假期、补班日（右上角金色「班」）、农历日期、二十四节气和传统节日

### 行情看板

- 上证指数：点位 / 涨跌额 / 涨跌幅 + **涨停、跌停家数** + 成交额，涨红跌绿
- 伦敦金（XAU/USD）：点位 / 涨跌 / 最高最低 / 昨收
- 抓取在主进程：盘中每分钟一次，收盘后十分钟一次；窗口收起、收进托盘都照常刷新
- 数据来源：东方财富（指数、涨跌停池）、腾讯财经（伦敦金）；断网时保留上一笔并在标题处提示
- 不想看时在「看板模块」里关掉即可，抓取会一起停；彻底禁止联网请关「行情 → 联网获取行情」

### 看板模块配置

- 设置 → 看板 → 「配置」，弹层里是看板的**缩略预览**：两列网格、整行模块跨两列，和页面上长得一样
- **可视化拖拽**：按住方块拖到想去的格子，其它方块实时让位；松手才落盘一次
- 每个方块右上角有**眼睛开关**：点一下隐藏 / 恢复；隐藏的方块留在原位（虚线框），重新打开就回去
- 键盘也能用：聚焦方块后按 ← → ↑ ↓ 挪位，回车 / 空格 切显隐；「恢复默认」一键回出厂顺序
- 至少保留一个可见，避免看板空成一片
- 把「行情看板」关掉后，主进程也不再请求行情接口（不想联网就去「行情 → 联网获取行情」彻底关）

### 我已经活了

- 填一次出生日期，算出已经在这个世界上待了多少天
- 同时显示距下次生日还有几天、这一岁过了多少

### 久坐提醒

- **一天分上午 / 下午两段（中间是午休）**：默认 12:00 — 13:30 不累计、不提醒，午休回来（或早上上班）从 0 重新计时；午休时间与开关都能在设置里改
- **计时只累加，不自动清零**：到点提醒、跨天、离开计时段都不会把这一段的时长归零，只有点 `我起来活动了` 才重算
- 离开计时段（午休 / 下班 / 周末）是**暂停**：不往上加、也不清零，回到时段里接着这一段算
- 到点仍然按间隔提醒（45 → 90 → 135 分钟各响一次），提醒本身不会重置计时
- **风险分级**（已坐时长 ÷ 提醒间隔）：正常 → 偏久 → 该动了 → 久坐伤身 → 严重久坐，卡片边框、大号时长、水位球与胶囊圆环同步换色（金 → 琥珀 → 橙 → 红 → 深红）
- 卡片上写明当前时段（上午 / 午休 / 下午）、危害（腰背僵硬 / 下肢血流变慢 / 血栓风险…）和「从几点开始坐」
- 提醒方式：应用内浮层 + 系统通知 + 任务栏图标闪烁（窗口在后台也不会漏）
- 两个按钮：`我起来活动了`（唯一清零入口）、`稍后 10 分钟`（只静音，计时照走）
- 计时跑在**主进程**，窗口最小化、收进托盘、收起成胶囊都照常计时；合盖休眠的时间不计入（单步上限 `TIMING.sitMaxStepMs`）

### 时间进度

今天 / 本周 / 今年三条进度条，右侧写清「还剩多久」。

### 迷你胶囊窗

![迷你胶囊](docs/screenshots/mini.png)

- 快捷键 `Ctrl + Alt + D` 随时收起 / 展开（被其他程序占用时可用标题栏「迷你窗」按钮）
- 透明置顶小窗，只显示下班倒计时和久坐圆环
- 可拖到任意位置，位置会记住，下次打开还在原地
- 独立入口打包，**故意不引 Element Plus**，自身产物只有几 KB

### 趋势（技术雷达）

- 定时抓取 GitHub 上「最近 30 天创建、star ≥ 100」的新项目，按 star 排序
- 可配置任意 OpenAI 兼容接口（`baseUrl` + `model` + API Key），让模型用中文总结这些项目在做什么
- 调度在主进程，`powerMonitor` 处理睡眠唤醒后的补抓；提示词版本变更会让旧解读自动重跑

---

## 技术栈

| 层次 | 选型 |
| --- | --- |
| 桌面容器 | Electron 45（窗口、托盘、通知、全局快捷键、safeStorage、powerMonitor） |
| 界面框架 | Vue 3.5，全部 `<script setup>` + Composition API + TypeScript 严格模式 |
| 组件库 | Element Plus 2.14，**按需引入**（`src/plugins/element.ts`），深色主题 |
| 构建 | Vite 8（渲染进程）+ esbuild（主进程 / preload，打成 CJS） |
| 打包 | electron-builder 26（NSIS 安装包 + portable） |
| 农历 | 构建期用 lunar-javascript 生成紧凑数据表，运行时零依赖自研换算 |
| 包管理 | npm（`package.json` 里也保留了 pnpm 的 `onlyBuiltDependencies`） |

---

## 快速开始

环境要求：**Node.js 20+**，Windows 10 / 11。

```bash
git clone https://github.com/Isnick/countdown-days.git
cd countdown-days
npm install

npm run dev      # Vite dev server(5273) + esbuild + 拉起 Electron
```

`npm run dev` 下改 `.vue` 是热更新；改主进程 / preload 会自动重启 Electron。

### 命令一览

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 开发模式：Vite dev server（端口 5273，strictPort）+ 编译主进程 + 启动 Electron |
| `npm run typecheck` | `vue-tsc --noEmit` 全量类型检查，改完代码必跑 |
| `npm run build:renderer` | 只构建渲染进程 → `dist/`（两个 HTML 入口） |
| `npm run build:electron` | 只用 esbuild 编译主进程 / preload → `dist-electron/` |
| `npm run build` | 完整打包：NSIS 安装包 + portable → `release/` |
| `npm run build:dir` | 构建 + 只出解包目录（调试用，快很多） |
| `node scripts/gen-calendar-data.mjs` | 重新生成农历 / 节气数据表（1900–2100） |
| `node scripts/verify-calendar.mjs [起] [止]` | 用 lunar-javascript 逐日对拍运行时农历实现 |

国内网络下 Electron 本体和 electron-builder 工具包容易下载中断，`.npmrc` 和 `scripts/package.mjs` 已经默认走 npmmirror；设环境变量 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR` 可覆盖。

**大更新默认出包**：新增 / 改动用户可感知的功能、动 `shared/` 的数据结构或主进程 IPC、动打包配置时，按约定先 `npm run typecheck`，再 `npm run build` 直接出包到 `release/`，并在结果里报产物名、大小和出包时间，不用等用户开口。纯文案、注释、样式微调只需 `npm run typecheck`。若 `release/win-unpacked.tmp` 被占用导致打包中断，改用 `npm run package -- -c.directories.output=release-build`，出包后把 `.exe` / `.blockmap` 挪回 `release/`。

### 重新安装时的行为

安装包（`Countdown Days Setup x.y.z.exe`）每次运行都会先看一眼本机：

1. 读注册表里已安装版本的 `DisplayVersion`（查不到再看安装目录里有没有 `CountdownDays.exe`），
   有旧版本就弹一句「检测到 vX.Y.Z，将覆盖安装」；
2. 结束正在运行的旧版本（托盘里也关掉），否则 exe / dll 被占用会写不进去；
3. **清空整个安装目录**再写入新文件 —— 旧版本多出来的 dll、resources、asar 不会残留；
4. 用户数据在 `%APPDATA%\countdown-days`（设置、API Key、技术雷达快照），**覆盖安装不受影响**；
   想连它一起清，请先卸载再手动删这个目录。

上面第 1、3 步由 `build/installer.nsh` 实现（`package.json` 的 `nsis.include` 引入）。portable 版没有安装过程，不存在这个问题。

---

## 项目结构

```
├─ electron/                 主进程（Node 环境，只做必须碰系统的事）
│  ├─ main.ts                入口：单实例锁、窗口/托盘/快捷键装配、服务启动
│  ├─ preload.ts             contextBridge 暴露白名单 API（window.api）
│  ├─ ipc/register-ipc.ts    所有 ipcMain.handle 注册于此
│  └─ services/              window-manager / mini-window / tray / tray-icon /
│                            sit-service / settings-store / secrets-store /
│                            trending-service / trending-store / market-service / ai-service
│
├─ src/                      渲染进程（Vue 3）
│  ├─ main.ts / App.vue      入口与骨架（App.vue 只做数据装配和布局）
│  ├─ index.html / mini.html 两个页面入口，CSP 占位符 <!--CSP--> 在这里
│  ├─ api/bridge.ts          window.api 的类型化封装，组件不直接碰 window.api
│  ├─ mini/                  迷你胶囊独立入口（不引 Element Plus）
│  ├─ components/            work / holiday / life / sit / progress /
│  │                         calendar / market / trending / settings / layout / common
│  ├─ composables/           useClock / useSettings / useSit / useWorkCountdown /
│  │                         useHolidays / useLifeStats / useTimeProgress /
│  │                         useStageFit / useTodayLine / useTrending / useMarket /
│  │                         useDashboard …
│  ├─ plugins/element.ts     Element Plus 按需注册（组件和样式都要手动加）
│  ├─ styles/                tokens（设计变量）/ base / widgets / element 覆写 / mini
│  └─ utils/                 format / holidays / lunar / calendar-data(生成物) /
│                            festivals / chime
│
├─ shared/                   主进程与渲染进程共享（唯一真相来源）
│  ├─ constants.ts           APP / DEFAULTS / LIMITS / OPTIONS / TIMING / SIT_LEVELS /
│  │                         TRENDING / PATTERNS / HOLIDAY_TABLE / MAKEUP_WORKDAYS /
│  │                         IPC / COPY
│  ├─ types.ts               跨进程类型（Settings / SitState / DesktopApi …）
│  ├─ sit.ts                 久坐分段（上午/午休/下午）+ 分级换算（已坐 ÷ 间隔 → 五档）+ 时长格式化
│  └─ date.ts                共用日期工具
│
├─ scripts/                  构建 / 开发 / 打包 / 数据脚本（Node ESM）
├─ build/installer.nsh       NSIS 安装器自定义逻辑（检测旧版本 / 覆盖安装 / 清空旧目录）
├─ docs/screenshots/         README 截图
└─ dist/ dist-electron/ release*/   构建产物（已 gitignore）
```

---

## 架构要点

改代码前值得先知道这几条，更细的见 [AGENTS.md](AGENTS.md)。

1. **`shared/` 是唯一真相来源。** IPC 通道名、设置结构与默认值、假期表、共用文案都只定义一次，两端引用同一份。改行为先改 `shared/constants.ts` / `shared/types.ts`，别在某一端另造一份。

2. **主进程只管「必须碰系统」的事**：开窗口、写磁盘、发通知、托盘、全局快捷键、久坐计时、技术雷达抓取。倒计时等纯展示计算全在渲染进程。

3. **设置流**：主进程是事实来源，渲染进程 `useSettings` 持有响应式镜像；改动先本地生效、再防抖落盘；主进程落盘前用 `normalizeSettings()` 统一消毒（时间格式、数值边界、URL / 模型名校验），以返回值回填界面。

4. **IPC 白名单**：preload 只暴露 `DesktopApi` 里声明的方法，渲染进程一律经 `src/api/bridge.ts`。新增一个 IPC 能力要同时改四处 —— `shared/constants.ts`(IPC)、`shared/types.ts`(DesktopApi)、`electron/preload.ts`、`electron/ipc/register-ipc.ts`。

5. **两个页面两个入口**：`index.html` 引 Element Plus，构建后 JS + CSS 约 600 KB；`mini.html` 故意不引组件库，只能依赖 Vue + composables + `styles/mini.css`。胶囊要长期挂在桌面上，多背一份组件库不值得。

6. **CSP 按环境注入**：`vite.config.mts` 的插件在构建时替换 `<!--CSP-->` 占位符 —— 开发态放行 Vite 的 ws / eval，打包后收紧到 `file:`。新增 HTML 入口要保留该占位符。

7. **久坐计时在主进程**：`SitService` 每 10 秒 tick，状态广播给所有窗口（主界面画水位球，胶囊画圆环），通知和任务栏闪烁也在主进程触发。累计时长按「两次 tick 的增量」累加，单步上限 `TIMING.sitMaxStepMs`，所以合盖休眠、系统时钟跳变都不会被算成久坐。时段划分（上午 / 午休 / 下午）由 `shared/sit.ts` 的 `sitSegmentOf()` 统一算：进入新的一段（早上上班、午休结束）自动从 0 开始，出段只暂停不清零；`reset()` 是段内唯一的清零入口。

8. **窗口不可见时暂停无限动画**：根节点挂 `app-idle` class，CSS 据此停掉水位球和光晕。新增无限动画请遵守同一约定。

9. **省内存模式**：`lowMemoryMode` 关闭硬件加速，GPU 进程常驻内存能降一百多 MB，代价是动画交给 CPU 画。必须在 `app.ready` 之前决定，所以有一次破例的同步读盘（`peekLowMemoryMode`）；改完需重启生效。

---

## 开发约定

- **语言**：注释、文档、提交信息、界面文案全用中文；文件头用块注释写清职责。
- **Vue**：一律 `<script setup lang="ts">`，组件只负责渲染，逻辑下沉到 composables；跨组件共享状态的 composable 用模块级单例。
- **TypeScript**：严格模式 + `noUnusedLocals` / `noUnusedParameters` / `noFallthroughCasesInSwitch`；别名 `@/` → `src/`、`@shared/` → `shared/`。
- **样式**：颜色、圆角、字体只引用 `src/styles/tokens.css` 的 CSS 变量，不写死色值；Element Plus 主题覆写集中在 `src/styles/element.css`。
- **Element Plus 按需引入**：新增组件必须同时在 `src/plugins/element.ts` 加组件和对应 `style/css`，否则样式缺失。
- **消毒优先**：从 IPC / 磁盘读到的用户数据，落盘前一律过白名单校验（`PATTERNS` / `LIMITS`）。
- **注释克制**：只在「为什么这么做」不直观时写，不复述代码行为。

## 测试与验证

项目**没有单元测试框架**（无 vitest / jest，也没有 `*.test.*`）。验证靠这几步，改代码后按需执行：

1. `npm run typecheck` —— 最基本的回归门槛
2. `node scripts/verify-calendar.mjs` —— 改了 `lunar.ts` 或重新生成日历数据后必跑
3. `npm run dev` 手动验证；渲染进程错误会转发到终端（`logRendererErrors`）
4. `npm run build` —— 大更新默认出包，确认能完整出包并把产物写进交付说明

---

## 数据与隐私

- **设置只存本机**：`%APPDATA%\countdown-days\settings.json`
- API Key 单独存 `secrets.json`，走 Electron `safeStorage`（Windows 底层是 DPAPI，绑定当前用户）；没有可用 keyring 的环境退回 base64 并给出警告 —— 那只是编码，不是加密
- **密钥明文永远不出主进程**，渲染进程只能拿到掩码（`SecretStatus`）
- 渲染进程安全配置集中在 `window-manager.ts`：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`
- 页面内外链一律拒绝并交给系统浏览器；`trendingOpen` 只接受 `https://github.com/` 开头的地址
- 除 GitHub 搜索、行情接口（东方财富 / 腾讯财经）和你自配的 AI 接口外，应用不发起任何网络请求，无埋点上报

## 常见改动点

| 想改什么 | 改哪里 |
| --- | --- |
| 默认上下班时间、工作日、久坐默认值 | `shared/constants.ts` → `DEFAULTS` |
| 窗口尺寸、标题栏配色、胶囊尺寸 | `shared/constants.ts` → `APP.window` |
| 假期与调休安排（每年国办发文后追加） | `shared/constants.ts` → `HOLIDAY_TABLE` / `MAKEUP_WORKDAYS` |
| 久坐间隔上限、稍后提醒时长 | `shared/constants.ts` → `LIMITS` / `OPTIONS` |
| 久坐分级阈值、颜色文案（金→深红五档） | `shared/constants.ts` → `SIT_LEVELS`（阈值在 `shared/sit.ts` 换算） |
| 技术雷达抓取口径、AI 批次与成本控制 | `shared/constants.ts` → `TRENDING` |
| 行情刷新频率、数据源地址 | `shared/constants.ts` → `MARKET` |
| 看板默认顺序、模块名称与占几列 | `shared/constants.ts` → `BOARD_MODULES` |
| 新增一个看板模块 | `BOARD_MODULES` + `BoardModuleId` + `App.vue` 的 `BOARD_COMPONENTS` |
| 主题色、间距、字体 | `src/styles/tokens.css` |
| 某张卡片的布局 | `src/components/<功能>/` 下对应组件 |
| 新增 IPC 能力 | `IPC` + `DesktopApi` + `preload.ts` + `register-ipc.ts` 四处同改 |
| 安装包名称、图标、目标平台 | `package.json` → `build` 段 |

## 已知限制

- 假期表是**静态数据**，每年国办发文后手动追加；2028 元旦 / 春节目前标注「调休待公布」
- 打包只配置了 Windows（NSIS + portable），macOS / Linux 需自行补 `build.mac` / `build.linux`
- 趋势功能受 GitHub 搜索 API 速率限制，未配 Token 时额度较低，可能抓不全
- 农历换算依赖生成的数据表（1900–2100），超出范围返回 `null`，日历自动降级为只显示公历

---

## 给 AI 编码代理

仓库根目录的 [AGENTS.md](AGENTS.md) 是写给 AI 代理的项目说明：模块划分、常用命令、架构约束、代码风格、验证方式都在里面。读完即可上手改代码，不必先通读全仓库。

## License

MIT
