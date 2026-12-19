# 计算机专业四年生存模拟器

把大学四年压缩成 15 个回合的轻量互动模拟，一套代码同时出 **网页版（H5）** 和 **微信小程序**。

这份文档只干一件事：**让完全没碰过前端的人，在自己的电脑上把它跑起来，并且能改东西看到效果。**

> 如果你只是想玩，不想碰代码，直接跳到第 7 节「我不想装东西，只想看看」。
> 如果你已经会前端，直接看第 4 节的命令表就够了。

---

## 1. 先搞清楚我们要装什么

只有 **一个东西必须装**：**Node.js**。

它是让 JavaScript 代码在你电脑上跑起来的运行环境。这个项目用到的所有工具（打包、预览、热更新）全靠它。

| 要不要装 | 名字 | 用途 | 不装会怎样 |
| --- | --- | --- | --- |
| **必须** | Node.js | 跑项目、装依赖 | 敲 `npm` 会提示「不是内部或外部命令」 |
| 可选 | 微信开发者工具 | 看小程序效果 | 网页版照样能看，只是看不到小程序 |
| 不用装 | VS Code / 记事本 / 微信 | 改文字、看效果 | 改了代码但看不到界面变化 |
| 不用装 | Git | 拉代码、存版本 | 拿不到 `.git` 里的历史，但能跑 |

**Node.js 的版本必须有要求，这一点别省：**

- 必须是 **22.12.0 或更高**（推荐直接装 **Node 22 LTS**）
- 这个下限不是随便定的 —— 项目里 `@dcloudio/vite-plugin-uni` 的 `engines` 字段写的就是 `>=22.12.0`
- 装 Node 18 或 20 会**装得上、但一启动就报错**，这是新手最容易卡半天的地方

---

## 2. 第 1 步：装 Node.js

1. 打开 <https://nodejs.org/>（国内打不开就用 <https://nodejs.cn/download/>）
2. 下载 **LTS 版本**的 Windows 安装包（`.msi`，64 位）
3. 双击安装，**一路点「下一步」**，不要改任何选项
   - 特别提醒：安装界面里有个「Add to PATH」的勾，**保持勾着**，取消了后面所有命令都用不了
4. **装完必须重开一个终端窗口**（老窗口读不到新的环境变量，这是 90% 的「我明明装了」的原因）

### 验证装好了

按 `Win + R`，输入 `cmd`，回车。在黑窗口里敲：

```bash
node -v
```

回车后应该看到类似 `v22.22.2` 的一行。**只要 `v` 后面第一个数字 ≥ 22 就算通过。**

再敲一行：

```bash
npm -v
```

应该看到类似 `10.9.7`。有版本号就说明环境污染没问题。

> 如果两条都提示「不是内部或外部命令」，说明 Node 没装成功或者没加进 PATH。
> 最省事的办法：卸载 Node，重新装一次，确认安装过程中「Add to PATH」没被取消，然后**新开一个终端**再试。

---

## 3. 第 2 步：把项目放到自己电脑上

### 3.1 方式 A：拿到的是压缩包（推荐给零基础）

1. 把压缩包解压到**一个不含中文、不含空格的路径**，例如 `D:\college_virtual`
   - 千万别放在 `C:\Users\你的名字\桌面\新建文件夹 (2)\` 这种地方 —— 中文和空格会让打包工具报一堆莫名其妙的错
2. 解压后，文件夹里应该能看到 `package.json`、`src`、`index.html` 这几个东西
   - **如果解压出来还套了一层文件夹**（比如 `college_virtual\college_virtual\package.json`），把里层那个文件夹整个拖出来，别让路径套两层

### 3.2 方式 B：用 Git 拉代码

```bash
git clone <仓库地址> D:/college_virtual
```

### 3.3 一个需要提前知道的事

如果对方是**直接把整个文件夹拷给你**的，里面可能带着 `node_modules` 这个文件夹（几千个文件、上百 MB）。这个文件夹是别人电脑上装好的依赖，**换一台电脑基本用不了，还会导致后面 `npm install` 出奇怪的错**。

**正确做法：拿到之后先把 `node_modules` 整个删掉**，让它自己重新装一次（第 3 步会装回来）。

---

## 4. 第 3 步：装依赖（只做一次）

### 4.1 在当前目录打开终端

在资源管理器中打开项目文件夹（能看到 `package.json` 的那一层），然后：

- **最简单**：点一下文件夹上方的**地址栏**，把里面的路径删掉，输入 `cmd`，回车
- 或者在文件夹空白处 `Shift + 右键` → 「在此处打开 PowerShell 窗口」

终端里先确认自己站对了地方：

```bash
dir
```

看到 `package.json` 就对了。看不到说明路径不对，别往下走。

### 4.2 安装

```bash
npm install
```

- 第一次要下载几百个包，**等几分钟是正常的**，屏幕会滚动一大片文字
- 最后一行出现 `added xxx packages` 之类的字样就算成功
- 有的行写着 `npm warn deprecated`，**那是警告不是错误，可以忽略**

> **如果卡住好几分钟一点不动，或者报一堆 `ETIMEDOUT` / `ECONNRESET`**：换成国内镜像再试。
>
> ```bash
> npm config set registry https://registry.npmmirror.com
> npm install
> ```
>
> 这条命令只改一次，以后都走国内源。

装完之后，文件夹里会多出一个 `node_modules` 目录 —— **它就是刚才下载的东西，别删。**

---

## 5. 第 4 步：跑起来（网页版）

还是在这个终端里，敲：

```bash
npm run dev:h5
```

**你会看到什么：**

1. 终端开始滚动编译信息，十几秒左右停下
2. 最后会打印一个本地地址，形如 `http://localhost:5173/`
3. 浏览器通常会自动打开；没打开就手动把那个地址复制到浏览器
4. 屏幕上出现游戏的**封面页** —— 到这里就成功了

**这个终端窗口不能关。** 它同时是「服务器」和「监视器」：代码一改，它自动重新编译，浏览器里的页面自动刷新。关掉服务就没了。

### 5.1 改了代码怎么看效果

- 改完**保存**文件（`Ctrl + S`），浏览器通常在 1 秒内自动刷新
- 如果没刷新，手动按 `F5` 刷一下浏览器
- 如果改了还是没变，看终端窗口有没有红色报错 —— 有报错说明代码写错了，页面用的是上一次成功的版本

### 5.2 怎么停下来

在终端里按 `Ctrl + C`（按一次可能不够，再按一次，或者按提示输入 `y` 回车）。服务就停了，浏览器上那个地址也就打不开了。

要重新看，再敲一次 `npm run dev:h5`。

### 5.3 试出来是好的，怎么给别人看

```bash
npm run build:h5
```

这会生成一个 `dist/build/h5` 文件夹，里面是**纯静态文件**（HTML + JS + CSS）。把这个文件夹扔到任何静态托管服务上（GitHub Pages、阿里云 OSS、腾讯云 COS 都行）就能公开访问。**别直接把 `dist/build/h5` 双击打开 index.html** —— 那样在本地是用不了的，必须走 HTTP 服务。

---

## 6. 第 5 步：跑微信小程序（可选）

网页版搞定了再看这一段。**小程序端多两个步骤，而且要多装一个软件。**

### 6.1 装微信开发者工具

去 <https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html> 下载**稳定版** Windows 64 位，正常安装。

### 6.2 编译出小程序产物

在项目里新开一个终端（第 5 步那个 H5 的可以留着不用管，也可以先 `Ctrl + C` 停掉），敲：

```bash
npm run dev:mp-weixin
```

这个命令同样会**一直挂着不退出**，这是正常的 —— 它在持续把你的代码翻译成小程序能认的格式。它不会自动打开任何界面，编译完成后终端只是安静地待着。

产物在：**`dist/dev/mp-weixin`**

### 6.3 用微信开发者工具打开它

1. 打开微信开发者工具，扫码登录
2. 选 「**小程序**」→ 点 「**+**」（导入项目）
3. **目录必须选到 `dist/dev/mp-weixin`**，不能选成项目根目录
   - 这是新手第一大坑：选成根目录会提示「app.json 未找到」，或者打开一片空白
4. AppID 那一栏选 「**测试号**」（本项目 `manifest.json` 里小程序 AppID 还是空值，用测试号就能预览，不需要注册）
5. 点「导入」，就能看到和网页版一样的封面页

之后你在代码里改东西，`npm run dev:mp-weixin` 那个终端会自动重新编译，微信开发者工具会自动刷新模拟器。

### 6.4 想在手机上真机看

- 微信开发者工具右上角点「**预览**」，用微信扫二维码
- **这一步需要真实的 AppID**，测试号只能模拟器看。真机预览/上传发布要自己去 <https://mp.weixin.qq.com> 注册小程序账号拿 AppID，再填到 `src/manifest.json` 的 `mp-weixin.appid` 里
- 另外，小程序**正式发布需要 ICP 备案**，这是上线阶段的事，本地预览完全不受影响

---

## 7. 我不想装东西，只想看看

有两条路，都不用在自己电脑上装 Node：

1. **让对方给你一个网页版**：让项目的主人跑 `npm run build:h5`，把 `dist/build/h5` 文件夹传到任意静态托管（比如 GitHub Pages），发你一个网址，手机和电脑都能直接打开玩。
2. **让对方给你一个小程序码**：用正式 AppID 的账号上传后发布体验版，你扫个码就能看。

---

## 8. 内容校验（改过文字就要跑一次）

项目里所有剧情、数值、结局都写在 `src/config/` 下的 JSON 文件里。改完必须跑：

```bash
npm run validate
```

**通过的输出长这样**（这是本项目当前的实际输出，可以直接对照）：

```
[1/6] 共享池结构
[2/6] 专业包结构
[3/6] id 唯一性
[4/6] 剧情线、节点闸门与空池
[5/6] Flag 引用与结局可达

通过：1 个专业，0 条提醒
```

看到「**通过**」两个字就结束了。它拦的不是语法错误，而是**能编译通过、但游戏跑不对**的问题：拼错的 flag 名、永远抽不到的事件、走不完的剧情线、结局没挂科普卡。这类问题在页面上不会报错，只会表现为「玩到某个回合剧情断了」，很难查。

**改了 JSON 一定要跑这条。** 不看界面也不会漏。

---

## 9. 常见报错对照表

| 你看到的 | 真实原因 | 怎么办 |
| --- | --- | --- |
| `'npm' 不是内部或外部命令` | Node 没装好，或没加进 PATH | 重装 Node，勾上 Add to PATH，**新开终端** |
| `npm run dev:h5` 报 `Unsupported engine` / 启动就崩 | Node 版本低于 22.12 | `node -v` 确认；低了就装新版 Node |
| `npm install` 卡住不动 / `ETIMEDOUT` | 网络连不上 npm 官方源 | 换国内镜像（见 4.2） |
| `npm install` 报一堆 `EPERM` / `EBUSY` | 有杀毒软件或编辑器锁着文件 | 关掉杀毒/关掉编辑器，删掉 `node_modules` 重新 `npm install` |
| `Cannot find module 'xxx'` | 依赖没装完，或不在项目根目录 | 确认 `dir` 里能看到 `package.json`，再 `npm install` |
| 端口被占用 `Port 5173 is in use` | 已经有一个在跑了 | 关掉旧终端，或重启电脑一次最省事 |
| 浏览器打开是白屏、控制台一堆红 | 代码里有错误 | 看终端窗口的红色报错，按行号找 |
| 微信开发者工具提示 `app.json 未找到` | 导入目录选错 | 必须选 `dist/dev/mp-weixin`，不是根目录 |
| 微信开发者工具提示 AppID 无效 | 选了正式 AppID 但没权限 | AppID 那栏改选「测试号」 |
| 小程序里改了代码没反应 | 编译终端关了 | 重新跑 `npm run dev:mp-weixin` |

---

## 10. 跑起来之后，想改东西去哪改

| 你想改 | 去这个文件 |
| --- | --- |
| 剧情、选项、事件 | `src/config/common/events.json`、`src/config/majors/cs/events.json` |
| 行动（每回合能做什么） | `src/config/common/actions.json` |
| 结局、结局条件 | `src/config/common/endings.json`、`src/config/majors/cs/endings.json` |
| 15 回合结构 | `src/config/common/milestones.json` |
| 结局页的「专业真相」科普卡 | `src/config/common/cards.json` |
| 六维属性初值与叫法 | `src/config/common/stats.json` |

**每个字段的含义都写在这里：`src/config/README.md`。** 改之前先读它，特别是「三条硬规矩」那一节。

一句话记住：**内容全在 JSON 里，代码只是读它。改剧情不用碰任何 `.ts` 或 `.vue` 文件。**

---

## 11. 这些文件/文件夹，先别碰

| 名字 | 是什么 | 为什么别动 |
| --- | --- | --- |
| `node_modules/` | 装好的依赖 | 删了要重新 `npm install`，等着就行 |
| `dist/` | 编译产物 | 每次编译都会整个覆盖，改了白改 |
| `package-lock.json` | 依赖的精确版本锁 | 手动改会导致别人装出不一样的版本 |
| `AGENTS.md` / `CLAUDE.md` | 给 AI 编程助手看的协作规范 | 人不用读，读了也跟跑起来没关系 |
| `docs/adr/` | 技术决策记录 | 想知道「为什么这么选」再看，不影响跑 |
| `.workbuddy/` | 个人工作记录 | 属于原作者，跟你无关 |
| `思思的雨.md` | 最初的设计稿 | 是历史文档，**和当前代码已经有出入**，以代码为准 |

---

## 12. 一页速查

```bash
# 装依赖（只做一次，装完不用再装）
npm install

# 网页版开发（一直挂着，改代码自动刷新）
npm run dev:h5

# 小程序开发（一直挂着，产物在 dist/dev/mp-weixin）
npm run dev:mp-weixin

# 改过 JSON 之后跑一次校验
npm run validate

# 生成可发布的网页版
npm run build:h5

# 停下来
Ctrl + C
```

**三条最容易踩的：**

1. Node 必须 **22.12 以上**，装完要**新开终端**才生效
2. 项目路径**别有中文和空格**
3. 小程序导入的是 **`dist/dev/mp-weixin`**，不是项目根目录

---

> 本文档中的命令已在本机（Windows / Node v22.22.2 / npm 10.9.7）核对；`npm run validate` 的实际输出为「通过：1 个专业，0 条提醒」。
> 网页版与小程序端的界面效果本文未做实测，按终端提示操作即可。

---

## 附录：做安卓 APK（Android Studio，可选）

安卓壳工程**不放在本仓库内**，而是与 `college_virtual` 同级的独立目录（默认 `D:\Desk\college_virtual_android`）。它用 Capacitor 8 把本仓库 `npm run build:h5` 的产物包进原生 WebView；本仓库不新增依赖，日常开发照旧。决策见 `docs/adr/0021-安卓端采用Capacitor套壳H5.md`。

**需要装的东西**

| 项 | 要求 |
| --- | --- |
| Android Studio | Otter 2025.2.1 或更高（更老的版本需把壳工程 Capacitor 降到 7.x） |
| Gradle JDK | 21（Android Studio：Settings → Build, Execution, Deployment → Build Tools → Gradle → Gradle JDK） |
| Android SDK | Platform 36、Build-Tools 36.0.0 |
| Node.js | 22.12 或更高 |

**步骤**

```bash
# 1. 本仓库：生成 H5 产物（dist/build/h5）
cd D:\Desk\college_virtual
npm run build:h5

# 2. 壳工程首次：安装 Capacitor 依赖并生成 android/ 工程
cd D:\Desk\college_virtual_android
npm install
npm run add:android

# 3. 以后改了源码要重新出包：先在本仓库 npm run build:h5，再到壳工程同步
npm run sync

# 4. Android Studio 打开 D:\Desk\college_virtual_android\android，点 Run 或 Build → Build APK(s)
```

- 以后改了源码，**双击壳工程根目录的 `build.bat`** 即可自动完成「本仓库 `npm run build:h5` + 壳工程 `npm run sync`」两步；也可以手动执行上面的命令。
- `npm run sync` = 把 `../college_virtual/dist/build/h5` 拷进壳工程 `www/`，再 `cap sync android`；**不同步的话 APK 里还是旧页面**。
- 产物：`D:\Desk\college_virtual_android\android\app\build\outputs\apk\debug\app-debug.apk`；安装：`adb install -r <apk>` 或传手机安装（需允许未知来源）。
- 不要改壳工程 `capacitor.config.json` 里的 `appId` / `androidScheme` / `hostname`（改了等于换应用或丢本地存档）。
- 本仓库只为 Android 壳加了 `/* #ifdef H5 */` 包住的安全区样式，小程序与普通 H5 不受影响。
