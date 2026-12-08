# ds-live

<img src="packaging/brand/feiyu-master.png" alt="ds-live — 大肥鱼" width="200">

[![许可证：MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

用于抖音直播回复、作品评论值守、智能体聊天与本机视频制作的桌面 AI 工具。

[English](README.md) · **简体中文**

大肥鱼会读取新弹幕，用本机温柔声线回答，并在竖屏舞台上同步显示字幕。应用名为 **ds-live**，仓库沿用 **ds-tiktok-live** 名称。

- **直播：**弹幕与礼物回复、本场上下文、自主话题、独立采集舞台。
- **抖音管理：**CLI 优先的作品操作、评论自动回复、独立知识库提示词。
- **智能体：**基于 DeepSeek Harness 的工作区，支持文件、终端、Skill 和 MCP。
- **AI 视频：**本机工程、素材管理、MP4 历史版本及内置像素 MV Skill。

## 目录

- [安装](#安装)
- [使用](#使用)
- [项目结构](#项目结构)
- [开发](#开发)
- [致谢](#致谢)
- [参与贡献](#参与贡献)
- [许可证](#许可证)

## 安装

### 桌面应用

| 平台 | 安装包 | 说明 |
| --- | --- | --- |
| macOS，Apple 芯片 | `ds-live-<版本>-macos-arm64.dmg` | 将 ds-live 拖入应用程序；不支持 Intel Mac。 |
| Windows x64 | `ds-live-<版本>-windows-x64-setup.exe` | 运行安装程序；缺少 WebView2 时会安装。 |

安装包自带 Node.js 和 Python，声库及可选的抖音、DSH 组件在「设置 → 资源中心」下载。Mac 包使用本机临时签名，未经 Apple 公证；Windows 包没有发行者签名。自行打包见[开发](#开发)。

### 依赖

- 安装 Chrome 或 Edge，供抖音监控和浏览器工具使用。
- 配置云端模型 API，生成会消耗服务商额度；智能体和视频制作需要工具调用能力，图片审阅还需要支持视觉的模型。
- 语音回复需要在资源中心下载温柔声库。Windows 可选 CPU 或额外安装 NVIDIA 组件；Apple 芯片可选 CPU 或 Apple GPU。
- 源码开发需要 Node.js **22.17+**、Rust 及当前系统的 [Tauri 构建依赖](https://v2.tauri.app/start/prerequisites/)；本机声库安装需要 Python **3.11/3.12**。

在本地项目目录安装依赖：

```sh
npm ci
```

## 使用

### 启动与试播

```sh
npm run dev
```

1. 在「设置 → 回复模型」填写 API 地址、密钥和模型，测试连接后保存。测试会发起一次真实模型请求。
2. 在「资源中心」下载温柔声库。「已准备」表示回复模型和语音都已就绪。
3. 点击「显示大肥鱼」打开舞台，在「直播设置 → 本机试播」发送测试消息。试播不会向抖音发送内容。
4. 在 OBS 或直播伴侣中采集舞台，不要采集设置页。使用 **1080 × 1920** 竖屏画布，声音只采集一次。正式开播仍由你操作。

关闭舞台会保留设置页；关闭设置页则一并退出。需要固定地址的浏览器源时运行 `npm run main`，使用终端输出的导播台与舞台地址。`npm run studio` 打开有声舞台，设置页里的监看始终静音。

### 连接直播间

在「直播设置 → 直播间」输入房间号或公开直播链接，选择「网页监控」或「后台监控」，点击「连接直播间」。**保存房间号不会自动连接。**网页监控打开可见浏览器；登录有效时，后台监控不显示窗口。需要登录或验证时按提示完成，再点击检查或继续按钮。

以接收计数确认是否读到了新弹幕。只有新弹幕和可识别的礼物进入队列；点赞、进场和系统提示不排队。最多等候 20 条，等待超过 90 秒会跳过。支持小心心、玫瑰和墨镜礼物。切换监控方式或使用试播前先断开。

「自动文字回复」默认关闭。在自己的直播间开启后，使用当前登录账号发送已生成的回答，与语音独立进行，两次提交至少间隔 3 秒；发送结果不明不会重试。断开或换房会取消待发送内容。

「自主内容」在已连接房间且有声舞台就绪时，利用空闲时间展开短话题。默认间隔 60 秒，可调为 10–180 秒；新弹幕和礼物优先。工位任务、摸鱼和虚拟鱼币只是本机演出，不额外调用付费模型。

### 管理作品与评论回复

在资源中心安装官方组件，再进入「抖音管理 → 自动化设置」扫码授权 CLI。资源中心默认安装官方最新版；页面保留部分旧版操作目录，实际能否使用取决于安装版本和平台权限。

上传、本人作品信息、评论读取和回复先请求 CLI，明确失败后才使用网页备用通道；成功返回空列表不会切换通道。网页通道与直播监控共用登录态，CLI 授权独立。登录或验证可能打开窗口，完成后点击「检查登录／验证」。

- **上传并公开发布：**直接上传并公开投稿，不再二次弹窗确认。提交成功不等于通过平台审核。
- **作品评论自动回复：**添加作品 ID 或选择「全部监听」，再开启值守。只处理开启后的新一级评论，不补发历史评论。
- 发现阶段最多并行读取 3 个作品，自动读取启动间隔至少 2 秒。生成与发现分开，按作品逐一回复，每条冷却 5–10 秒。不设本地累计读取次数上限，但平台限流或验证仍会暂停。
- 电脑需保持唤醒，ds-live 需持续运行。重启后恢复保存的进度；已暂停的值守需处理原因后继续，发送结果不明不会重发。

在「抖音管理 → 知识库」编辑自动回复系统提示词。每条评论只使用 **system prompt + 当前评论正文**。直播回复、作品自动回复、智能体聊天的提示词与上下文相互独立，共享模型配置不代表共享聊天记录。

### 使用智能体与 AI 视频

先在资源中心安装「DSH 运行环境」。「智能体」提供独立会话、本地工作区、工具轨迹、Skill 和 MCP。每个会话可选择仅查看、工作区内修改或完全权限；原生终端以当前系统用户身份运行，只运行可信工具。聊天推理强度与全局设置独立。

在「抖音管理 → ai视频」新建工程、添加素材并描述要求。工程保留自己的对话和成片版本；中断任务不会自动续跑。视频制作只生成本机文件，不会自行发布。

制作音乐视频时，提供完整录音及同版本的 LRC、SRT 或 VTT。内置[像素 MV Skill](.agents/skills/pixel-music-video/SKILL.md)提供可复用角色、服饰、布景、道具和分屏分镜；直接描述想要的故事，也可加入自己的 PNG 素材。只做片段时明确范围，如 `--clip 12 27`；上传的 LRC 保留原文、时间与重复次数。

使用直播温柔声线配音前，先断开直播监控、关闭舞台并等待声库空闲。工具和素材要求见 Skill 的[使用参考](.agents/skills/pixel-music-video/references/tools.md)。

模型请求与相关工程内容会发送到所选服务商，本机语音不上传。请勿分享应用数据目录，其中包含 API 密钥、账号票据和浏览器资料。平台接口及权限可能变化，本机测试通过不等于公开内容已送达。

## 项目结构

| 分类 | 位置 | 职责 |
| --- | --- | --- |
| 服务入口 | `server.mjs` | HTTP 路由、SSE、直播队列与模块组装 |
| 后端业务 | `src/` | 按 `live/`、`browser/`、`douyin/`、`model/`、`voice/`、`agent/`、`video/`、`desktop/` 分类 |
| 舞台与设置 | `public/` | 舞台渲染与资源；`settings/components/` 按功能分组，`services/` 封装接口和状态 |
| 桌面壳 | `src-tauri/` | 原生窗口、生命周期及平台打包 |
| 工具与测试 | `scripts/`、`tests/` | 安装、构建工具及定向检查 |
| 可复用 Skill | `.agents/skills/` | 随包像素视频指令、脚本与素材 |
| 品牌与预览 | `packaging/`、`preview/` | 安装包素材及展示媒体 |
| 项目文档 | `constitution/`、`specs/`、`.ai/` | 架构、需求与开发约定 |
| 生成数据 | `.runtime/`、`dist/` | 本机模型、会话、缓存及安装包，不入库 |

具体模块归属见[技术与目录职责](constitution/tech-stack.md)。运行数据路径、页面 URL 不随源码分类而改变。

## 开发

`npm run dev` 会自动编译设置组件，刷新窗口即可查看；修改 Node 服务后需重启开发应用。已有声库继续使用 `.runtime/`，无需重复下载。

```sh
npm run setup:voice           # 首次安装本机声库
npm run build:settings        # 编译设置页
node tests/work-comment-watch.mjs  # 评论值守定向检查
npm run desktop:build:mac     # Apple 芯片 DMG
npm run desktop:build:windows # Windows x64 安装包
```

安装包与 SHA256 文件写入 `dist/`。Apple 芯片 Mac 可用 `npm run desktop:build:all` 构建两种安装包；Windows 交叉构建另需 `cargo-xwin`、LLVM、NSIS 和 Rust 的 `x86_64-pc-windows-msvc` target。安装包不包含模型、账号资料和开发缓存。

GitHub Actions 仅在创建 PR 时运行一轮 macOS、Windows CI；后续 push、PR 更新、重新打开或合并不再触发，也未配置手动触发。流水线包括：锁文件安装依赖、固定工具版本、`npm run check:ci`、离线回归 `npm run test:ci`、设置页构建及 Rust 检查／测试／构建。本地运行 CI 测试前，先执行 `node node_modules/playwright-core/cli.js install chromium` 安装夹具浏览器。依赖 DSH／媒体引擎或真实服务的测试仍手动执行，不使用真实账号、付费模型，不签名、不部署。

## 致谢

- [yanzwzz 的工位鲸鱼娘](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228)：角色素材，见随附的[署名](public/assets/work-whale/CREDITS.txt)与[素材许可](public/assets/work-whale/LICENSE.txt)。高清姿势图使用 [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) 处理。
- Esmerubphire 的 [FeiyuVoice-CosyVoice3](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3)：温柔 C3 声线、N10 参考音；原音素材来自星落落_oi。
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：智能体运行环境与复用的客户端界面，见随附[许可证](public/settings/vendor/harness/LICENSE)。
- 可选的旧版 Live2D 角色来自[狐宫静](https://www.bilibili.com/video/BV1yvaT65EGk/)，遵循[原始素材条款](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt)；Cubism Core 属于 Live2D Inc.

## 参与贡献

问题与可复现的故障可提交到 [Issues](https://github.com/shi-YangYang/ds-tiktok-live/issues)。较大改动先讨论范围，再提交 PR。遵循 [AGENTS.md](AGENTS.md) 与[界面约定](web-design.md)，同步维护中英文文档，按受影响模块做适量验证。不要提交 `.runtime/`、密钥或登录资料。

## 许可证

[MIT](LICENSE) © 2026 小洋。角色、声音、模型及第三方素材遵循各自许可，代码许可不授予这些素材的商用权。
