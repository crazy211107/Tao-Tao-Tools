# 霓虹夜城 · 桌面首页 4.14.0

点击首页右上角图片按钮进入壁纸库，或从经典视图打开「壁纸主题」。两页共用同一个选择、收藏和动效开关。点 Wallpaper Engine 可只看本机项目，下载新壁纸后点刷新。选视频或场景立即应用，网页默认仅预览，需要信任才可隔离播放。场景效果取决于兼容性，无法渲染时优先显示预览图。壁纸只在本应用内显示，不改系统桌面。

运行 npm run design:home，打开 http://127.0.0.1:5208/#window。Windows 和 Linux 桌面默认进入此页，--all 仍可启动经典工具列表。布局参考 [Bonjourr](https://github.com/victrme/Bonjourr) 的轻量新标签页设计。

内置霓虹夜城、夏日海岸等壁纸，支持选择本机 Wallpaper Engine 资源。
- 知识电台默认每 30 秒随机轮换。首页只保留上一条和下一条。在「知识库 → 展示设置」调整自动随机切换开关，间隔可切换为 10、15、30、60、120、300 秒，支持暂停和回看。正文悬停、页面隐藏、弹窗打开时暂停计时。点标题可查来源，点书签收藏。右上知识库可查正文、筛选、收藏和批量导入。分类同步到首页。按 Ctrl+K、⌘K 或 / 唤起工具，用 Esc 收起。
- 导入支持 UTF-8 JSON 数组和 CSV，字段为 title、text、topic、url 或标题、正文、分类、来源。标题、正文必填，链接须为 HTTPS。每批最多 500 条、1 MB。按正文忽略空格与大小写去重，预览通过再确认。收藏与偏好存入当前浏览器，网页导入的内容存在 .taotao-data/knowledge.json，桌面导入的内容在应用用户目录 knowledge.json。请只运行一个写入服务。静态网页与本机服务断开后仍可查看内置数据，导入记录需要本机服务。
- 此版本供个人非商业学习。包含非商业许可的摘录。若商业发布，应先替换或另行取得许可。内容经过程序筛选、去重和抽查，未逐条审校。命令中的双花括号为待替换参数，页面不执行示例。请结合原文、平台、版本核对。

## 资料与署名

正文已转换为卡片，包含节选、排版清理、重拟标题、分类。下列各来源的改编条目按相应许可共享，保留单条原文链接。Apache 许可随附于 src/window/Apache-LICENSE.txt。

- [JavaGuide](https://github.com/Snailclimb/JavaGuide) Snailclimb 及贡献者、[CS-Xmind-Note](https://github.com/SSHeRun/CS-Xmind-Note) SSHeRun 及贡献者、[动手学深度学习](https://github.com/d2l-ai/d2l-zh) 作者与贡献者，按各仓库 Apache 2.0 许可整理。
- [cppreference 中文版](https://zh.cppreference.com/) 贡献者，[中文离线镜像](https://github.com/HengXin666/cppreference-zh-cn)，[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。
- [计算机体系结构基础](https://github.com/foxsen/archbase) 胡伟武等及在线版贡献者，[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。
- [Docker 从入门到实践](https://github.com/yeasy/docker_practice) 杨保华等及贡献者、[Happy-LLM](https://github.com/datawhalechina/happy-llm) Datawhale 及贡献者，[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)。
- [tldr-pages](https://github.com/tldr-pages/tldr/tree/main/pages.zh) 贡献者，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
- 首批精选由 TaoTao 整理，见 scripts/knowledge-core.txt。全部运行数据见 src/window/knowledge.json。

## 重建索引

使用 Python 3.10+、beautifulsoup4 和 lxml。日常使用不需要这些依赖。快照在项目上一级 output，按脚本选择资料，不执行上游代码。

1. 从 GitHub 的 git/trees/HEAD?recursive=1 接口取得 JavaGuide、CS-Xmind-Note、happy-llm 和 cppreference-zh-cn 的树，分别存为 java-tree.json、cs-tree.json、llm-tree.json、cpp-tree.json。运行 python scripts/fetch-topics.py 下载选定文本到 output/topics。GitHub 限流时可重复运行补齐。
2. Docker、archbase、d2l-zh 和 tldr 的源码 tar.gz 分别放为 docker-source.tgz、arch.tgz、d2l-master.tgz、tldr-source.tar.gz。本次只读相应文档目录，未用到后续图片目录。若自行更新请下载完整归档。不同快照的数量和内容会随上游变动。
3. 项目根目录运行 python scripts/topics.py。输出前检查正文唯一且数量为 10,000。再运行 npm test 和 npm run build。
