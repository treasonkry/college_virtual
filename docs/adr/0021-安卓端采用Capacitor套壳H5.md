# 0021 安卓端采用 Capacitor 套壳 H5（壳工程在项目外）

- 状态：**已实现**（主项目仅 H5 条件编译样式，未新增依赖；壳工程在项目外，待首次出包验证）
- 日期：2026-12-19
- 相关：`AGENTS.md` §2、`docs/adr/0002-技术栈与多专业数据架构.md`、`README.md` 附录

## 背景

项目原本只出 H5 与微信小程序。新需求：**先出一个可安装到安卓手机的 APK**（演示 / 作品集 / 发同学，不上架应用商店），
且**只用 Android Studio**，不装 HBuilderX、不注册 DCloud 账号；**Android 工程不放在本仓库内**。

## 决策

1. 用 **Capacitor 8**（`@capacitor/core` / `@capacitor/android` / `@capacitor/cli`，npm `latest-8` = 8.7.1）
   把 `npm run build:h5` 的产物（`dist/build/h5`）装进原生 WebView。
   不用 Capacitor 9：9 要 compileSdk 37，本机 SDK 只到 36；8.x 对应 compileSdk / targetSdk 36、minSdk 24、JDK 21、
   Android Studio Otter 2025.2.1+。若 AS 更老则退 7.x（compileSdk 35）。
2. **壳工程是项目外的独立目录**（默认 `d:\Desk\college_virtual_android`，与仓库同级，不入本仓库、不随仓库分发）。
   它自己的 `package.json` 只装 Capacitor 3 件套，自带 `capacitor.config.json`、`android/` 与同步脚本
   （把 `../college_virtual/dist/build/h5` 拷成 `www/` 再 `cap sync android`）。
   本仓库**不新增依赖**，`package.json`、锁文件、`.gitignore` 均不变。
3. 主仓库只做 **H5 条件编译**（`/* #ifdef H5 */`）的安全区适配：
   - `src/App.vue`：H5 导航栏（`uni-page-head`）与占位元素的顶部安全区，认 Capacitor 注入的 `--safe-area-inset-top`，回退 `env()`；
   - `src/components/EventModal.vue`、`VacationEnd.vue`、`YearSummary.vue`、`GraduationCeremony.vue` 的全屏遮罩
     与 `src/pages/turn/index.vue` 的底部固定栏：上/下安全区认 `--safe-area-inset-*`，回退 `env()`。
   小程序构建会剔除这些规则；普通 H5 浏览器里变量未定义、回退值与现状一致，两端表现不变。
4. 壳工程 `capacitor.config.json`：`webDir: "www"`，
   `plugins.SystemBars = { "insetsHandling": "css", "style": "LIGHT", "hidden": false }`；
   **不设** `androidScheme` / `hostname`，保持默认 `https://localhost`。

## 被放弃的方案

| 方案 | 放弃原因 |
| --- | --- |
| uni-app 云打包（HBuilderX） | 要装 HBuilderX、登录并实名 DCloud 账号、申请真实 AppID；与「只用 Android Studio」冲突 |
| uni-app 官方离线打包 | 仍要 HBuilderX 导出离线资源，另需与编译器同版本的离线 SDK、绑定包名与签名 SHA1 的 AppKey；配置最重 |
| 手写 Android WebView 壳 | 资源路径、返回键、安全区、生命周期都要自己维护；Capacitor 已覆盖这些且对 uni H5 产物零改造 |
| `android/` 放本仓库并提交 / 本地忽略 | 会把原生工程塞进 H5 + 小程序仓库；当前只需要可安装 APK，放项目外最干净 |

## 后果与约束

- Android 侧配置（`appId`、图标、Gradle 改动）不随本仓库走；换机器按 README 附录重建壳工程即可。
- 出包前必须 `npm run sync`：只改 H5 不同步，APK 里仍是旧页面。
- 日常开发不变：改 `src/` 后照常 `dev:h5` / `validate` / `type-check` / `dev:mp-weixin`；新增页面、组件、路由无需改 Android 侧。
- **不要改 `appId`、`androidScheme`、`hostname`**：前者决定应用身份，后两者决定 WebView origin，改了会读不到旧的 localStorage 存档。
- Capacitor 8 targetSdk 36，Android 15/16 强制 edge-to-edge：状态栏与手势条依赖 SystemBars 注入的 `--safe-area-inset-*`。
  若设备 WebView 已能正确解析 `env()`，回退值与原表现一致；仍需模拟器/真机按清单走查。
- 没有 uni-app 原生 App 能力：后续 `platform/poster.ts` / `platform/share.ts`（存相册、系统分享）
  要走 Capacitor 插件或原生桥，没有 `uni.saveImageToPhotosAlbum` 可直接用。
- 仅面向「可安装 APK」：上架应用商店还需另做 APP 备案、软著、隐私政策与自有 release 签名。
