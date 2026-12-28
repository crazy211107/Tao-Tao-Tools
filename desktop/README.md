# TaoTao Tools · Windows 桌面版 4.15.4

从「文档处理 → 云化开发手册」查看 Kafka 命令示例，按 Ctrl+K 搜索正文。

点击首页右上角图片按钮进入壁纸库，或从经典视图打开「壁纸主题」。两页共用同一个选择、收藏和动效开关。点 Wallpaper Engine 可只看本机项目，下载新壁纸后点刷新。选视频或场景立即应用，网页默认仅预览，需要信任才可隔离播放。场景效果取决于兼容性，无法渲染时优先显示预览图。壁纸只在本应用内显示，不改系统桌面。

启动后进入霓虹夜城。按 Ctrl+K 或 / 打开 66 个工具，Esc 收起。点「经典视图」可回到原工具目录，点左上 TaoTao Tools 返回新首页。也能用 --all 直接启动到工具目录。

知识电台默认每 30 秒自动随机展示一条，首页只保留上一条和下一条。进入「知识库 → 展示设置」可开关自动随机切换，并选择 10 秒至 5 分钟的间隔。鼠标悬停在正文、打开面板或应用页面隐藏时暂停计时。点击标题看完整内容和来源，书签可收藏。点击「知识电台」筛选分类，或在「批量导入」中下载模板，再导入 CSV / JSON。新增记录保存到 %LOCALAPPDATA%\TaoTaoTools\knowledge.json，不需要启动网页服务。桌面和浏览器预览的知识导入、收藏分别保存。

内置文本经程序整理和抽查，命令示例仅供阅读。部分教材限非商业用途，本版本供个人非商业学习。详见 app/licenses/knowledge.md。

内置霓虹夜城、夏日海岸等壁纸，支持选择本机 Wallpaper Engine 资源。

完整解压压缩包后，双击 **TaoTao Tools.exe**。保留同目录的 DLL 和 app 文件夹。请勿直接在压缩包内打开。应用使用 Windows x64、.NET Framework 4.6.2 或更高版本和 Microsoft Edge WebView2 运行时。系统缺少 WebView2 时可从[微软官网下载](https://developer.microsoft.com/microsoft-edge/webview2/)。

- 打开工具箱，点击「MongoDB 管理」卡片可进入工具，支持 `--mongo` 启动。升级前先退出旧版。使用 Ctrl+K 搜索。可为程序创建快捷方式，在目标路径引号后加空格及 `--kafka`，直接启动到 Kafka。程序已在运行时再次启动会激活已有窗口。
- 工具箱、画布、作品库和内置 Node 服务随窗口一起运行。无需 npm 或手动开启本机 HTTP 服务。使用模型创作还需要本机已安装并登录的 Codex CLI。
- 桌面偏好、作品和连接列表位于 `%LOCALAPPDATA%\TaoTaoTools\Profile`，与网页版独立。需要保留的网页作品请先导出备份。
- Kafka 支持只读浏览、配置新主题、增加分区与导入消息文件。增加分区不可逆，可能改变 Key 路由。写入前需预览并确认主题名，批量写入可能部分成功。环境预设默认仅可读取。Kafka 和 TDengine 可在表单勾选「记住密码」再保存，也可在连接成功后点「保存凭据」。Windows 版使用当前用户 DPAPI 保护密钥。双击已记住密码的记录可连接，明文地址每次需再确认。详见应用内操作手册。需要预填参数时，可在 `%LOCALAPPDATA%\TaoTaoTools\kafka.env` 设置 TAOTAO_KAFKA_QUICK_ADDRESS、TAOTAO_KAFKA_QUICK_AUTH 和 TAOTAO_KAFKA_QUICK_TLS，重新启动生效。优先使用 TLS 和只读账号。明文连接仅允许用户确认的单个内网地址。
- TDengine 通过 taosAdapter 的 REST 接口浏览库表、查询和导出。支持离线设计 SQL。连接后在「新建与管理」中建库、建表、添加列和标签、批量写入 JSON。核对预览、输入对象全名并确认才会提交。相同时间戳可能覆盖已有数据，超时后请先核对结果。可以用同一个 kafka.env 文件中的 TAOTAO_TD_ADDRESS 预填地址。建议使用只读账号，HTTP 需确认明文传输风险。
- 退出后可以整体移动应用文件夹。升级前先关闭应用，解压到新目录。应用未进行发行者代码签名。请从可信来源获取。
