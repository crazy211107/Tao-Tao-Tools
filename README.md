<p align="center">
  <img src="public/box.webp" width="88" alt="TaoTao Tools 工具箱">
</p>

<h1 align="center">TaoTao Tools</h1>

<p align="center"><strong>一个可以离线使用的开发者工具箱</strong></p>
<p align="center">7 个分类 · 66 个入口 · 浏览器 / Windows / Linux</p>
<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#工具目录">工具目录</a> ·
  <a href="#数据连接">数据连接</a> ·
  <a href="#桌面版">桌面版</a> ·
  <a href="#常见问题">常见问题</a>
</p>

![TaoTao Tools 经典目录，包含工具搜索、常用工具、分类筛选和离线筛选](docs/images/tools.jpg)

把接口返回的 JSON 转成 Java 实体，找出两份文本里改动的几个字符，或从 Base64 还原一份 Excel 文件，这些工作都能在本机完成。需要排查数据时，可以在同一窗口切换到 Kafka、TDengine 或 MongoDB，回到原工具后继续上次的会话。

**第一次使用**，建议先打开「JSON 格式化」，点「载入示例」试一下树形视图。需要连接数据服务，请直接看[本机服务模式](#本机服务模式)。

> 公开版 **4.15.4** 包含 63 个可离线打开的工具与手册入口，以及 3 个数据连接工具。公开源码不包含内部培训文档、个人壁纸视频、数据库凭据或预配置的业务集群。

## 快速开始

### 从源码启动

建议使用 **Node.js 22.x** 和随附的 npm。以下命令在终端执行。

```sh
git clone https://github.com/crazy211107/Tao-Tao-Tools.git
cd Tao-Tao-Tools
npm ci
npm run dev
```

打开 Vite 在终端打印的地址。默认进入经典工具目录，点左上角的 **TaoTao Tools** 可返回窗景首页。按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索工具。开发模式无需登录，也无需配置数据库或模型。

### 选择运行方式

下面的命令都在项目根目录执行。带有「需构建」的模式会读取 `dist/`，首次运行和修改源码后都要先执行 `npm run build`。

| 你想做什么 | 命令 | 需构建 | 打开位置 |
| --- | --- | :---: | --- |
| 修改界面、开发本地工具 | `npm run dev` | 否 | 终端打印的 Vite 地址 |
| 调整窗景首页、导入知识、浏览本机壁纸 | `npm run design:home` | 否 | `http://127.0.0.1:5208/#window` |
| 验证离线缓存和安装到桌面 | `npm run preview` | 是 | 终端打印的预览地址 |
| 使用三个数据工具和本机壁纸 | `npm run kafka` | 是 | `http://127.0.0.1:5195/` |
| 同时使用数据工具、知识导入、壁纸和模型辅助 | `npm run studio` | 是 | `http://127.0.0.1:5195/` |
| 不开终端，直接运行应用 | [Windows 或 Linux 桌面版](#桌面版) | 使用成品时不需要 | 双击程序或从应用菜单启动 |

### 本机服务模式

```sh
npm run build
npm run studio
```

打开 `http://127.0.0.1:5195/`。保持这个终端运行，使用结束后按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 停止服务。

- `studio` 和 `kafka` 共用 **5195** 端口，任选一个运行。名称为 `kafka` 的模式也提供 TDengine 和 MongoDB 接口。
- 使用上面的 **127.0.0.1** 地址。本机接口会检查请求来源，改用局域网 IP、其他主机名或端口可能导致请求被拒绝。
- 静态托管 `dist/` 只提供网页资源。访问数据库、扫描本机目录及调用本机 Codex CLI 需要对应的本机服务或桌面程序。

## 工具目录

在「全部工具」里按分类浏览、切换卡片与列表，或勾选「离线可用」。星标用于收藏，常用工具栏可单独调整。表中列出公开版的全部入口。

| 分类 | 数量 | 工具 |
| --- | ---: | --- |
| 开发调试 | 18 | JSON 格式化、正则表达式、SQL 格式化、Kafka 浏览器、TDengine 涛思、MongoDB 管理、JavaScript 格式化、CSS 格式化、XML 格式化、HTML 格式化、Java 格式化、YAML 工具、Cron 时间计算、User-Agent 分析、代码着色、HTTP 状态码、HTML 字符表、文件类型识别 |
| 编码解码 | 6 | Base64 编解码、URL 编解码、JWT 解析、Unicode 转换、HTML 实体转换、进制转换 |
| 文本处理 | 12 | 文本对比、字数统计、文本去重、大小写转换、Markdown 预览、CSV 与 JSON、Hex 与字符串、汉字转拼音、简繁转换、数字转大写、摩斯电码、ASCII 表格 |
| 时间日期 | 3 | 时间戳转换、日期计算、世界时间 |
| 加密生成 | 4 | UUID 生成器、哈希计算、随机密码、HMAC 计算 |
| 图像设计 | 16 | 二维码生成、颜色转换、图片压缩、图片转 Base64、图片缩放、图片信息、图片加水印、Favicon 图标、App 图标包、图片切片、多图拼接、图片格式转换、占位图片、条形码生成、GIF 工具、证件照排版 |
| 文档处理 | 7 | 云化开发手册、文件批量重命名、图片转 PDF、PDF 合并、PDF 调整、PDF 加页码、PDF 分割 |

### 键盘与直达地址

| 操作 | 作用 |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> 或 <kbd>⌘</kbd> + <kbd>K</kbd> | 在窗景和工具目录搜索工具。在手册中搜索正文与命令 |
| <kbd>/</kbd> | 在窗景唤起工具箱，在经典目录聚焦搜索框 |
| <kbd>↑</kbd> / <kbd>↓</kbd>、<kbd>Enter</kbd> | 在经典命令面板中选择并打开结果 |
| <kbd>Esc</kbd> | 收起当前弹层或退出当前工具，具体行为取决于焦点位置 |
| <kbd>?</kbd> | 在经典视图的非输入区域查看快捷键 |

可以把下面的片段追加到本地地址末尾并收藏。例如 `http://127.0.0.1:5195/#json` 会直接打开 JSON 工作台。

| 页面 | 地址片段 |
| --- | --- |
| 窗景、经典目录、收藏、最近使用 | `#window` · `#all` · `#star` · `#recent` |
| JSON、文本对比、Base64 | `#json` · `#diff` · `#base64` |
| Kafka、TDengine、MongoDB | `#kafka` · `#tdengine` · `#mongo` |
| 云化开发手册、按字段过滤消息 | `#training` · `#training?doc=kafka/s21` |
| 无限画布、作品库 | `#canvas` · `#library` |

## 三个常用流程

### 用 JSONPath 提取接口数据

![JSON 格式化工作台，左侧为示例输入，右侧为格式化结果](docs/images/json.jpg)

打开「JSON 格式化」并粘贴以下内容。

```json
{
  "items": [
    { "id": 101, "name": "alpha", "enabled": true },
    { "id": 102, "name": "beta", "enabled": false }
  ]
}
```

1. 点「格式化」，在结果区切换到树形视图，展开 `items`。
2. 切到 **JSONPath**，输入 `$.items[*].name`，核对结果中的 `alpha` 和 `beta`。
3. 需要生成类型时，切到「转 TypeScript」或「转 Java 实体」。需要按接口约定检查字段时，切到 **JSON Schema** 并提供自己的 Schema。

### 从 Base64 还原 Excel 文件

在「Base64 编解码」选择编码，导入一个 `.xlsx` 文件。使用「解码此结果」验证，或复制完整编码再切到解码模式。解码后下载文件，避免将二进制内容当作文本复制。

纯 Base64 通常不包含原文件名。若无法识别扩展名，请根据原始格式指定文件名，再用对应应用打开。更多示例见[文件还原及 PDF 操作说明](design/DataGuide.md)。

### 从 Kafka 消息中筛出错误记录

![云化开发手册中的字段名、字符串值和数值过滤示例](docs/images/filter.jpg)

打开「文档处理 → 云化开发手册」，按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索「字段值」「Offset」或「停止后台过滤」。点击代码块旁的复制按钮即可获得命令。**在手册里阅读、搜索和复制都不会连接集群。**

下面这段示例只使用本地构造的数据，可在 Bash 中直接验证字符串匹配。

```bash
printf '%s\n' '{"status":"OK"}' '{"status":"ERROR"}' '{"status":"ERROR_OLD"}' |
  grep -E '"status"[[:space:]]*:[[:space:]]*"ERROR"'
```

应当只看到 `{"status":"ERROR"}`。如果真实环境中一行包含多条消息，或一条消息跨越多行，按行过滤可能误判。标准 JSON 可用结构化查询。带时间和偏移量前缀的输出需要先处理前缀。

[手册示例源码](scripts/kafka-consume.html)还包括指定时间范围、分区、Offset、重定向、后台采集与停止前的进程核对。`kemp_kafka` 由目标运行环境提供，工具箱不安装该命令。执行前先确认主题、权限和输出目录，`>` 会清空同名文件，`>>` 会追加。

## 数据连接

使用桌面版，或先启动[本机服务模式](#本机服务模式)。**无需修改源码**，可以直接在工具里新建连接。建议先使用仅有读取权限的账号测试，再按需授予写权限。

| 工具 | 首次连接要填什么 | 常用操作 |
| --- | --- | --- |
| Kafka 浏览器 | Bootstrap Servers、TLS、认证机制，以及需要的用户名和密码 | 浏览主题与分区，按时间或 Offset 定位，查看 JSON，创建主题、增加分区、发送或批量导入消息 |
| TDengine 涛思 | taosAdapter 的 HTTP 或 HTTPS 根地址、账号、密码 | 浏览库表与超级表，查看结构与趋势，执行查询，设计库表、追加列与标签、导入数据 |
| MongoDB 管理 | 服务器信息或 `mongodb://` URI，核对认证库、TLS 和副本集 | 可视化筛选、聚合、文档增删改查、批量操作、导入导出、库与集合管理、索引管理 |

**会话与记住密码是两件事。** 同一窗口内，每个数据工具保留一条成功连接的会话。默认闲置 8 小时后清除，可在「偏好设置 → 连接会话保留」改为 1、8、24、72 小时或切换即断开。刷新、关闭窗口或手动断开会结束内存会话。若需下次自动填入账号密码，请在受支持的环境中勾选记住凭据并保存。

创建、发送、修改和删除会影响真实服务。执行前核对目标、查询条件与影响范围。批量操作可能部分成功，超时后先刷新核实，避免重复提交。具体步骤见[内置数据工具操作手册](design/DataGuide.md)。

<details>
<summary><strong>可选配置 · 为本机服务预设 Kafka 集群与 TDengine 地址</strong></summary>

在仓库根目录，从 [.env.kafka.example](.env.kafka.example) 创建 `.env.kafka.local`。已有同名文件时直接编辑，避免覆盖原配置。

**Windows PowerShell**

```powershell
if (-not (Test-Path .env.kafka.local)) {
    Copy-Item .env.kafka.example .env.kafka.local
}
```

**Linux / macOS**

```sh
test -e .env.kafka.local || cp .env.kafka.example .env.kafka.local
```

以下为占位示例。把地址及认证方式替换为自己的环境参数，保留只读预设，保存后重启本机服务。

```dotenv
TAOTAO_KAFKA_BROKERS=broker.example:9093
TAOTAO_KAFKA_TLS=true
TAOTAO_KAFKA_MECHANISM=scram-sha-256
TAOTAO_KAFKA_USER=
TAOTAO_KAFKA_PASSWORD=
TAOTAO_KAFKA_ALLOW_WRITES=false

TAOTAO_TD_ADDRESS=https://taos.example:6041
```

- 认证机制支持 `plain`、`scram-sha-256`、`scram-sha-512`，须与监听端口的配置一致。
- 多集群可参考模板中的 `TAOTAO_KAFKA_EAST_*`。每个预设单独设置是否允许写入。此开关只控制对应服务端预设，实际权限还取决于 Kafka ACL。
- TDengine 地址只填 taosAdapter 根地址，无需追加 `/rest/sql`。MongoDB 可在连接表单内解析 URI。
- 浏览器模式使用项目内的本地环境文件。桌面版的预设文件为用户数据目录中的 `kafka.env`。请勿提交真实配置，也不要把密码放进截图、问题报告或分享链接。

</details>

## 窗景与创作

![窗景首页，包含时钟、知识电台、壁纸入口和工具箱快捷键](docs/images/home.jpg)

**窗景首页**默认显示霓虹夜城、时钟和知识电台。内置 10,000 条知识卡片，默认每 30 秒随机切换。在「知识库 → 展示设置」调整间隔，或通过「批量导入」添加 CSV、JSON。导入需要桌面版、`design:home` 或 `studio` 模式。

**壁纸**在窗景和经典工具目录间共享。内置插画与锦鲤池可离线使用。需要读取本机 Wallpaper Engine 资源时，请使用支持壁纸服务的模式。非标准 Steam 目录可通过 `TAOTAO_STEAM_ROOT` 指向包含 `steamapps` 的目录。切换只影响工具箱背景。

**工作流**可通过 `#canvas` 进入。先试「从海报模板开始」，修改节点输入后点「运行全部」。设置成品后可以导出结果或工作流 JSON。作品库通过 IndexedDB 在本机保存项目。换浏览器、设备或端口之前，请先导出要保留的工作流。

**模型辅助**是可选功能。使用桌面版或 `npm run studio`，另行安装并登录 Codex CLI。可通过启动进程的环境变量 `TAOTAO_CODEX_BIN` 指定可执行文件，使用 `TAOTAO_MODEL` 指定当前账号可用的模型。调整后重启程序。调用前核对提示词及是否附带当前编辑内容，避免提交密码和业务数据。

## 离线使用与数据存放

1. 执行 `npm run build`，再执行 `npm run preview`。
2. 使用浏览器打开终端打印的本机地址，等待「离线资源已就绪」。支持安装的浏览器可使用安装入口。
3. 断网后用**同一浏览器、同一地址**重新打开，试用 JSON 格式化、二维码或 PDF 工具。桌面版已内置前端资源，无需这一步。

| 内容 | 保存位置或行为 |
| --- | --- |
| 前端静态资源 | 生产构建的 Service Worker 缓存明确列出的资源，不缓存本机 API 响应 |
| 收藏、最近使用、主题和工具偏好 | 当前浏览器或桌面应用的本地存储 |
| 画布与作品库 | 当前来源的 IndexedDB，可手动导出、导入工作流 |
| 知识库新增记录 | 网页本机服务写入 `.taotao-data/knowledge.json`，桌面版写入用户数据目录 |
| Windows 桌面用户数据 | `%LOCALAPPDATA%\TaoTaoTools`，凭据保护使用当前 Windows 账户的 DPAPI |
| Linux 桌面用户数据 | `$XDG_CONFIG_HOME/taotao-tools`，默认 `~/.config/taotao-tools`，凭据保护依赖系统密钥环或独立解锁口令 |

开发模式不安装离线缓存。切换端口、从 `localhost` 改成 `127.0.0.1`，或换用桌面端时，浏览器数据不会自动迁移。即使静态页面已经缓存，实时数据库查询、模型请求和本机资源扫描仍需要相应服务。

## 桌面版

下列命令用于从源码打包。已拿到成品的用户可以跳过构建步骤。首次打包会下载相应运行时或 SDK，请预留网络和磁盘空间。产物统一写入项目内的 `output/`。

### Windows x64

在 Windows x64 上安装 Node.js 22.x，执行过 `npm ci` 后运行下面的命令。

```powershell
npm run desktop
```

完整解压 `TaoTao-Tools-Windows-x64-v4.15.4.zip`，保留同目录的 DLL 和 `app` 文件夹，双击 `TaoTao Tools.exe`。运行环境需要 .NET Framework 4.6.2 或更高版本、Microsoft Edge WebView2。详见 [Windows 使用说明](desktop/README.md)。

在解压后的程序目录，可按需要选择一条启动命令。

```powershell
& ".\TaoTao Tools.exe" --all
& ".\TaoTao Tools.exe" --kafka
& ".\TaoTao Tools.exe" --mongo
```

### Linux x64 与 ARM64

交叉打包脚本需要 Python 3，建议 3.10 或更高版本。确保终端能执行 `python` 和 `node`，然后在项目目录运行 `npm run linux`。会生成两种架构的 `.deb` 和 `.tar.gz`。

在目标机器用 `uname -m` 检查架构。使用带桌面环境的 Linux，以普通用户身份运行应用。

| 架构 | Debian / Ubuntu 包 | 便携包 |
| --- | --- | --- |
| `x86_64` | `taotao-tools_4.15.4_amd64.deb` | `TaoTao-Tools-linux-x64-v4.15.4.tar.gz` |
| `aarch64` | `taotao-tools_4.15.4_arm64.deb` | `TaoTao-Tools-linux-arm64-v4.15.4.tar.gz` |

以下以 x64 为例。在安装包所在目录选择一种方式即可。

```sh
# Debian / Ubuntu
sudo apt install ./taotao-tools_4.15.4_amd64.deb
taotao-tools
```

```sh
# 便携包
tar -xzf TaoTao-Tools-linux-x64-v4.15.4.tar.gz
cd taotao-tools
./taotao-tools
```

系统依赖、桌面菜单、密钥环与卸载方式见 [Linux 使用说明](desktop/LINUX.md)。

## 开发与验证

界面使用 React 和 Vite。代码编辑使用 Monaco，较重的本地处理交给 Web Worker。Windows 通过 WebView2 承载前端，Linux 使用 Electron。网页预览与桌面应用复用数据服务模块。

| 路径 | 职责 |
| --- | --- |
| [src/catalog.js](src/catalog.js) · [src/localTools.js](src/localTools.js) | 工具 ID、分类、搜索词和功能注册 |
| [src/main.jsx](src/main.jsx) · [src/Workbench.jsx](src/Workbench.jsx) | 路由、工具目录、输入输出工作台 |
| [src/worker.js](src/worker.js) · [src/localFiles.js](src/localFiles.js) | 后台计算、文件和文档处理 |
| [src/window/](src/window/) · [src/Wallpaper.jsx](src/Wallpaper.jsx) | 窗景、知识库和壁纸 |
| [src/training/](src/training/) · [scripts/kafka-consume.html](scripts/kafka-consume.html) | 手册阅读器与可复制的 Kafka 示例 |
| [src/flow/](src/flow/) | 画布、工作流执行与作品库 |
| [server/](server/) · [vite.config.js](vite.config.js) | 数据连接、本机接口、运行模式 |
| [desktop/](desktop/) · [scripts/offline.mjs](scripts/offline.mjs) | 桌面打包和离线资源清单 |
| [tests/](tests/) | Node.js 测试与浏览器场景验证 |

### 常用检查

```sh
npm test
npm run build
```

- 已构建且未修改前端时，`npm run desktop:pack` 或 `npm run linux:pack` 可以直接复用 `dist/`。Linux 包可用 `python desktop/check_linux.py` 检查。
- 浏览器回归需另备 Chrome 和 Playwright。先在一个终端运行 `npm run studio`，再在第二个终端运行 `npm install --no-save --package-lock=false playwright` 和 `npm run test:browser`。
- `npm run test:model` 是独立的模型连通性测试，可能发起外部请求并消耗额度。普通单元测试和构建不需要它。

### 添加工具

1. 在工具目录中分配唯一 ID，补上分类、名称、关键词与示例。保留旧 ID，避免收藏和链接失效。
2. 使用现有工作台或为专用工具注册独立页面。确认计算和导出适合在 Worker 中执行。
3. 检查离线筛选、移动端布局、深色模式和错误输入。更新工具数量断言、桌面自检与本页目录。

## 常见问题

<details>
<summary>能打开工具箱，但数据库连接或模型按钮不可用？</summary>

先检查启动命令。普通开发服务器和静态预览不包含数据连接接口。请改用桌面应用或运行 `npm run build`、`npm run studio`，从 `http://127.0.0.1:5195/` 打开。模型辅助还需要可用的本机 Codex CLI。
</details>

<details>
<summary>修改源码后，预览页面为什么仍是旧版本？</summary>

预览服务读取上一次构建的 `dist/`。重新执行 `npm run build`，重启预览服务，关闭仍在运行的旧版标签页后重新打开。开发过程中需要热更新时使用 `npm run dev`。
</details>

<details>
<summary>连接成功后，切换工具回来为什么还要登录？</summary>

确认之前点击了连接而非仅测试。检查会话保留时长、窗口是否刷新和是否手动断开。想在下一次启动时填入凭据，需另外保存连接并检查「已记住密码」标记。
</details>

<details>
<summary>Kafka 能连到引导地址，但读取主题超时怎么办？</summary>

检查客户端能否访问集群公布的各个 Broker 主机名与端口，并核对 TLS、SASL 机制和账号权限。TDengine 返回 HTTP 405 时，先确认填入的是 taosAdapter 服务端口。MongoDB 认证失败时，核对 URI 的认证库、TLS 和副本集设置。
</details>

<details>
<summary>为什么看不到 Wallpaper Engine 的订阅壁纸？</summary>

确认壁纸已经下载到本机，使用支持本机扫描的启动方式，再打开壁纸库刷新。自定义 Steam 位置时先设置 `TAOTAO_STEAM_ROOT`，重启应用。网页壁纸请只对可信项目启用播放。
</details>

## 反馈与素材来源

欢迎通过 [GitHub Issues](https://github.com/crazy211107/Tao-Tao-Tools/issues) 报告问题。请附上应用版本、系统和架构、启动方式、复现步骤、预期与实际结果。提供最小化的模拟数据，删除截图和日志中的账号、密钥、真实地址与业务内容。

知识卡片、字体与壁纸组件各有来源和许可，部分知识资料标注了非商业使用条件。分发或复用前请查阅 [知识库来源](design/home-v1/README.md)、[Apache 2.0](src/window/Apache-LICENSE.txt)、[字体许可](src/sky/MaShanZheng-OFL.txt)、[锦鲤池](src/wallpaper/koi/LICENSE)、[WebWallGL](src/wallpaper/WebWallGL-LICENSE.txt) 和 [DSH](src/wallpaper/DSH-LICENSE.txt) 的说明。
