# 技术与目录

ds-live 由 Node.js 本机服务、React 设置页和 Tauri 桌面壳组成。文字生成调用云端 API，语音由本机常驻 Python 进程运行 FeiyuVoice-CosyVoice3；舞台使用 Canvas 2D 与 Web Audio，不加载设置页组件库。

## 工程分层

| 分类 | 位置 | 职责 |
| --- | --- | --- |
| 服务组装 | `server.mjs` | HTTP、SSE、直播消息调度、临时音频与业务模块组装 |
| 后端领域 | `src/` | 按下表分类的 Node.js 模块 |
| 舞台展示 | `public/` | 舞台页面、渲染器和播放；`assets/` 为运行素材 |
| 设置界面 | `public/settings/` | `Studio.jsx` 组装导航，React、Ant Design、beUI 实现控制界面 |
| 原生桌面 | `src-tauri/` | Rust 窗口、服务生命周期、WebView 和安装包配置 |
| 工具脚本 | `scripts/` | 启动、构建、安装、Python 语音服务与打包 |
| 测试 | `tests/` | 文件名对应业务模块的定向检查，保留命令入口 |
| 可执行 Skill | `.agents/skills/` | 像素 MV 指令、参考、脚本与素材，区别于项目治理 |
| 品牌与演示 | `packaging/`、`preview/` | 安装器素材、截图、录屏与演示媒体 |
| 项目治理 | `AGENTS.md`、`constitution/`、`specs/`、`.ai/` | 开发约定、目标、架构、需求、规则与决策，不放业务实现 |

保留现有顶层目录，不增加重复的 `frontend/`、`backend/` 或 `apps/`。源码分类不改变页面 URL、API、配置格式或用户数据位置。

## 后端模块归属

| 目录 | 主要模块 | 职责 |
| --- | --- | --- |
| `src/live/` | `room*`、`comment-*`、`gift-*`、`live-context`、`autonomy`、`shift`、`desk-story`、`content-repeat` | 直播采集、队列、文字发送、本场上下文、工位演出与自主内容 |
| `src/browser/` | `shared-browser`、`monitor-profile`、`background-browser`、`direct-*` | 浏览器生命周期、后台模式、共享登录与账号检查 |
| `src/douyin/` | `official-cli*`、`creator-*`、`watch-douyin`、`work-comment-watch`、`automation-context` | CLI、网页备用、作品与评论、值守及独立提示词 |
| `src/model/` | `model-*`、`reply-*` | 模型配置、服务商、推理档位、回复提示与质量判断 |
| `src/voice/` | `voice*`、`source-voice-install` | 语音进程、计算设备、声音资源安装与合成 |
| `src/agent/` | `studio-*`、`general-*` | 工作区、权限、文件工具、扩展、轨迹及会话管理 |
| `src/video/` | `video-*` | 视频工程、素材、渲染、Skill/MCP、模型桥接与 SDK 子进程 |
| `src/desktop/` | `desktop-setup`、`resources`、`prune-legacy-chat` | 启动就绪、资源清单与旧版清理 |
| `src/gift-lines/` | `manifest.json`、录音 | 随包固定礼物语音，不是业务模块 |

`video/video-agent.mjs` 仍是视频与智能体共用的任务引擎，分别导出 `makeVideoAgent` 和 `makeStudioAgent`；不因目录整理拆分实现。跨领域使用显式相对导入，不增加旧路径转发文件。

直播与作品操作各租用共享浏览器中的独立页面，CLI 授权独立。直播上下文只保留本场互动，作品自动回复只使用 system prompt 与当前评论，智能体保留自己的会话历史。

## 设置组件归属

`public/settings/components/` 按页面分类：

| 子目录 | 内容 |
| --- | --- |
| `live/` | `Room`、`Trial`、`Autonomy`、`Stage` |
| `douyin/` | `OfficialCli`、`OfficialSchema`、`CommentWatch`、`Knowledge` |
| `agent/` | `AgentWorkspace`、`Harness*` 及专用样式 |
| `video/` | `AiVideo`、`Video*` 工程与素材组件 |
| `settings/` | `ReplyModel`、`Resources`、`ComputeResources` |
| `shared/` | 通用表单、提示、面板及 `ResourceSection` |

`services/` 保留接口、状态和桌面桥接；`vendor/` 保留第三方组件及授权；`theme.css` 是设置页主题。`scripts/build-settings.mjs` 输出到 `public/settings/bundle/`，舞台仍使用原渲染器。

## 生成文件与用户数据

以下位置均由 `.gitignore` 排除，不随源码重排：

| 位置 | 内容 |
| --- | --- |
| `.runtime/` | 源码运行时模型、声音缓存、账号、会话、工程与日志 |
| `node_modules/` | npm 依赖，由锁文件安装 |
| `public/settings/bundle/` | 设置页构建产物 |
| `src-tauri/target/`、`src-tauri/gen/` | Rust 构建和生成文件 |
| `src-tauri/resources/service*/` | 打包暂存的本机服务 |
| `dist/` | 安装包与 SHA256 文件 |

安装版使用系统用户的应用数据目录，资源中心可查看位置。

## 环境与命令

应用服务需要 Node.js 22.17+；桌面使用 Rust、Tauri 2 和系统 WebView，支持 Windows x64 与 macOS arm64。语音使用 Python 3.11/3.12，安装版附带私有环境。DSH 使用独立 Node 24，不替换应用服务的 Node。

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 安装锁定依赖 |
| `npm run dev` | 原生开发窗口、空闲端口服务；组件自动编译，后端改动需重启 |
| `npm run main` | 固定端口服务，默认 17871，适合 OBS |
| `npm run build:settings` | 构建设置页 |
| `npm run setup:voice` | 安装温柔声库 |
| `node tests/<模块>.mjs` | 定向检查，先确认测试是否需要真实服务 |
| `npm run test:live` | 本机 DOM 与真实回复/播音链路，需要空闲服务与对应资源 |
| `npm run desktop:build:windows` | Windows x64 包；`desktop:build` 是别名 |
| `npm run desktop:build:mac` | Apple 芯片 DMG |
| `npm run desktop:build:all` | 在 Apple 芯片 Mac 上依次构建两种包 |

`npm run check:ci` 检查 JS/Python 语法和服务导入，`npm run test:ci` 运行显式列出的离线回归。项目没有独立 ESLint 或 TypeScript 类型检查配置；设置页由 esbuild 检查并构建，Rust 由 Cargo 检查类型、测试和构建。CI 在 macOS、Windows 上运行，不调用真实账号、云端模型或生产发布；本地仍按改动选择定向检查。
