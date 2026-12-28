# Tao-Tao-Tools

一套以本机处理为主的开发者工具箱，支持浏览器、Windows 桌面端和 Linux 桌面端。经典目录提供 66 个工具入口，窗景首页可通过 Ctrl+K 打开工具搜索。

## 本地运行

建议使用 Node.js 22 和 npm。在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

打开终端打印的本地地址。网页开发模式可使用本地编辑、格式转换和图像处理等工具。首次离线使用请先构建并在联网状态打开本地预览，待资源缓存完成。

## 需要本机服务的功能

```sh
npm run build
npm run studio
```

打开 http://127.0.0.1:5195/ 即可使用本机服务。数据库工具需自行配置地址和凭据。模型辅助功能需另行配置服务，在提交内容前核对目标服务与数据范围。不要向公共网络暴露本机服务，也不要将凭据写入 Git。

- Kafka、MongoDB、TDengine 的操作步骤见[数据工具手册](design/DataGuide.md)。如需 Kafka 服务端预设，可复制 [.env.kafka.example](.env.kafka.example) 为本地的 `.env.kafka.local`。
- 在「文档处理 → 云化开发手册」中阅读 [kemp_kafka 示例](scripts/kafka-consume.html)。手册支持全文搜索、代码复制、收藏和离线阅读。阅读和复制命令不会发起消费。
- 公开版仅收录通用操作示例，默认使用霓虹夜城插画。用户可在本机选择 Wallpaper Engine 资源。知识库来源与许可见[知识库说明](design/home-v1/README.md)。

## 测试与打包

```sh
npm test
npm run build
```

桌面构建脚本在 Windows 上运行，首次打包需要下载运行时。Windows 运行 `npm run desktop`，Linux 交叉打包需要 Python 3，运行 `npm run linux`。产物位于项目内的 `output/`。使用说明见 [Windows](desktop/README.md) 和 [Linux](desktop/LINUX.md)。
