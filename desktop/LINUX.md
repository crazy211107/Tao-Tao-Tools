# TaoTao Tools · Linux 4.15.4

从「文档处理 → 云化开发手册」查看 Kafka 命令示例，按 Ctrl+K 搜索正文。

点击首页右上角图片按钮进入壁纸库，或从经典视图打开「壁纸主题」。两页共用同一个选择、收藏和动效开关。点 Wallpaper Engine 可只看本机项目，下载新壁纸后点刷新。选视频或场景立即应用，网页默认仅预览，需要信任才可隔离播放。场景效果取决于兼容性，无法渲染时优先显示预览图。壁纸只在本应用内显示，不改系统桌面。

首页默认霓虹夜城，按 Ctrl+K 打开工具箱，点「经典视图」返回原目录。知识电台默认每 30 秒随机切换，可在「知识库 → 展示设置」开关自动随机切换和调节频率。点击标题查看完整内容，可收藏并在知识库按分类筛选、批量导入 CSV / JSON。导入数据写入应用用户目录 knowledge.json。知识库部分内容仅供非商业学习，详见 resources/app/design/home-v1/README.md。

MongoDB 管理可从首页或用 --mongo 打开，默认只读。操作说明见工具内「操作手册」。ARM64 便携包使用下方命令时将 x64 替换为 arm64。

先在终端用 `uname -m` 查看架构。x86_64 选 x64 或 amd64，aarch64 选 arm64。请在带桌面环境的 Linux 中以普通用户身份启动。内置 Electron、Node.js、前端资源和本地服务，不依赖 npm 或 5195 端口。

## 安装

Ubuntu / Debian 桌面优先使用 .deb。进入安装包所在目录，按架构运行其中一条命令。

```sh
sudo apt install ./taotao-tools_4.15.4_amd64.deb
sudo apt install ./taotao-tools_4.15.4_arm64.deb
```

安装后从应用菜单启动 TaoTao Tools，或使用 `taotao-tools`、`taotao-tools --kafka`、`taotao-tools --tdengine`。支持使用 `taotao-tools --check` 以隔离配置完成界面自检，不发起数据库请求。卸载用 `sudo apt remove taotao-tools`。

其他使用 glibc 的 Linux 桌面可以选择便携包，在安装 GTK3、NSS、ALSA、GBM 等 Electron 运行依赖且用户命名空间可用的环境中解压。以下以 x64 为例。

```sh
tar -xzf TaoTao-Tools-linux-x64-v4.15.4.tar.gz
cd taotao-tools
./taotao-tools
```

便携包不依赖管理员权限。如遇 Chromium 沙箱启动受限，请选择合适的 .deb 安装包或联系系统管理员。不要关闭沙箱。中文缺字时请安装中文字体。

## 数据与连接

应用偏好、作品、保存的连接位于 `$XDG_CONFIG_HOME/taotao-tools`，默认路径为 `~/.config/taotao-tools`。Linux 与 Windows 的数据独立。安装包不携带个人连接、密钥或业务数据。模型辅助生成需另装并登录 Codex CLI。

Kafka 和 TDengine 可在界面中填写并保存地址。勾选「记住密码」后保存。支持 GNOME Secret Service 和 KWallet 的系统加密，密钥环不可用时需设置独立解锁口令。不使用 basic_text 保存系统密钥。仅使用系统加密和 HTTPS 或 Kafka TLS 时可选启动连接。确需预填时可在上述目录创建 `kafka.env`，只填写所需的 TAOTAO_KAFKA_QUICK_ADDRESS、TAOTAO_KAFKA_QUICK_AUTH、TAOTAO_KAFKA_QUICK_TLS 和 TAOTAO_TD_ADDRESS，重新打开应用生效。优先使用加密连接与最小权限账号。

Kafka 浏览不提交位点。创建主题、增加分区和发送消息需手动核对和确认，批量提交可能部分成功，超时后先查询再重试。环境预设默认只读，若明确需要写权限，可按对应预设设置 TAOTAO_KAFKA_ALLOW_WRITES=true。TDengine 使用 taosAdapter REST，支持浏览库表、结构和单条 SELECT。通过「新建与管理」创建库表、追加列与标签、导入 JSON 数组。变更需核对 SQL 并输入对象全名。

内置霓虹夜城、夏日海岸等壁纸，支持选择本机 Wallpaper Engine 资源。
