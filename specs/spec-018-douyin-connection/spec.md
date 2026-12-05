# 抖音连接与 AI 视频

## 目标和保留项

「抖音连接」包含「抖音cli」「ai视频」。设置页沿用组件库和横向标签行，保留草稿、校验和 CLI 投稿确认；直播登录与 CLI 授权分开。网页监控、无窗口后台监控、舞台、人设、声线和直播消息队列不变。

视频制作按用户最新决定改为 **DSH Coding Agent + 内置工具 + 按需 Skill**，不做预制的音乐/科普工作流，不嵌入 DSH 的整套界面。

## 当前实现

| 部分 | 实现 |
| --- | --- |
| Agent | 锁定 DSH SDK/CLI `0.2.3-alpha.3`，独立 stdio 子进程，每个工程私有工作目录与 DSH home |
| 模型 | 复用已保存云端模型，要求工具调用；本机桥接固定上游与模型，真实密钥不交给 Agent |
| Skills | 搜索/浏览公共 GitHub 仓库，安装选定 Skill 目录，解析为不可变提交并保存文件摘要；无固定白名单模板 |
| 内置工具 | 工程文件、Skill 搜索/安装/读取/素材复制、原温柔声线配音、HTML 渲染、本地投稿草稿，共 11 个 ds-live 工具 |
| 成片 | 隔离的无头 Chrome 渲染 HTML/CSS/JS，12 fps 取帧、FFmpeg 输出 24 fps H.264 MP4；FFprobe 检验时长及音视频轨道 |
| 设置页 | 真实工程、素材上传、生成/继续修改/停止、执行记录、进度、预览和导出；资源中心管理运行环境与 Skills |
| 保存 | 工程跨重启保留，中断标为「已中断」，不自动恢复模型请求、渲染或投稿 |

资源中心独立下载 Node `24.22.3`，校验官方 SHA-256；SDK 与 FFmpeg/FFprobe 使用锁定的 npm 包版本、禁用安装脚本。先安装到临时目录、探测可执行文件，再替换运行环境。应用原有 Node 22 服务不升级。平台路径覆盖 macOS arm64 和 Windows x64；不依赖用户另装 Node。

## 能力和权限边界

- 输入图片、音频、文字资料；输出 1–60 秒、最大 1080 × 1920 的动画视频。没有自动节拍分析、素材视频剪辑或外部生图/视频生成服务。
- Skill 的指令与素材可复用，其脚本作为资料读取，不直接执行 Python、npm hooks 或系统命令。模型能编写 HTML/CSS/JavaScript，而非任意操作用户电脑。
- 使用 `sdk-minimal`，移除原生 shell/文件系统/MCP 等工具和会话日志上传；只注册第一方桥接工具。独立 home 不是操作系统权限隔离的替代品，实际约束来自不暴露 OS 工具、路径检查、浏览器渲染沙箱及网络拦截。
- 渲染页只能读取本工程允许的文件，不访问外网、其他页面或浏览器登录资料。音轨使用指定解复用器，拒绝播放列表及外部引用。Skill 下载只读取 GitHub 公共数据，拒绝符号链接和子模块。
- 一次只运行一个视频任务，不设任务模型调用次数和总运行时长上限，可手动停止。仍记录调用次数，单次模型请求保留 120 秒故障超时，服务商自身限制不变；只会在用户点击生成后调用其付费 API。
- 原温柔声线工具仅在直播断开、舞台关闭、队列和声库空闲时可用；不更改模型或既有礼物录音。
- `ds_publish_draft` 只写本机草稿，不上传、不投稿。当前没有自动跳转填充 CLI 的交接按钮；用户导出 MP4 后在 CLI 中自行选择文件并确认发布。

## 文件分工

`src/video-agent.mjs` 管理工程与任务；`video-resource.mjs` 管理运行环境；`video-skills.mjs` 管理 Skill 数据；`video-files.mjs` 限定文件访问；`video-bridge.mjs` 代理工具与模型；`video-sdk-runner.mjs` 和 `video-plugin.mjs` 对接真实 SDK；`video-render.mjs` 渲染；`video-http.mjs` 提供本机设置接口。

`public/settings/services/video.js` 管理前端服务状态；`components/AiVideo.jsx` 提供视频界面及资源行。沿用当前目录，不新增前后端框架。

## 验证与未覆盖项

这轮属于 S3（执行环境、私有文件、模型代理和公共本机接口）。只验证视频子系统、相关设置编译、实际页面，以及同一四角色文件的补丁与回滚；不运行全项目测试，不重新打安装包。

已在 Apple 芯片 Mac 运行真实 DSH SDK，以本机模型协议夹具完成「安装并加载 Skill → 复制素材 → 写动画 → 调用配音工具 → 输出带音轨 MP4 → 保存投稿草稿」，并验证取消、重启不续跑、越界路径及外部网络拒绝。模型回复是确定性测试数据，音轨是 PCM 测试音，**不是付费模型生成质量或温柔声线真实合成验收**。

已完成 9 项视频子系统检查及设置编译，实际宽屏与 393px 窄屏页面无横向溢出，空输入使用 Message，不发起模型请求。真实联网安装 `heygen-com/hyperframes` 的 `slideshow` Skill 成功，锁定提交 `21019968049fb6ec49a424d16161f43ebeb37e85`；原始文件域名遇到连接重置时，改从 GitHub API 读取同一 blob 并校验摘要，相关 4 项 Skill 检查通过。未执行该 Skill 的系统脚本。

Windows 安装路径和进程关闭实现已审查，尚未进行 Windows 原生运行验收。没有操作真实抖音账号、直播房间或投稿；本轮不 commit、不 push、不重新发布安装包。

## 上游依据

- [DSH SDK](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/sdk/client/README.md)、[工具扩展](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/tools/README.md)、[文件系统 Skills](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/skill/skill-filesystem/README.zh.md)
- [锁定版本的 Node 要求](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/apps/cli/package.json)、[Node 24.22.3 官方摘要](https://nodejs.org/dist/v24.22.3/SHASUMS256.txt)
- [HyperFrames 的 HTML 视频思路与 Skills](https://github.com/heygen-com/hyperframes)。当前渲染器是本项目的受控实现，未集成完整 HyperFrames 或 Remotion。

## 取消任务次数与时长上限

移除模型代理的 60 次拒绝分支、任务的 20 分钟自动取消计时器，以及 SDK 的 20 分钟请求等待设置（此锁定版本未设置时不加期限）。保留计数、手动停止、关闭应用时回收进程、单次请求超时和文件安全校验；不改变视频时长、分辨率或服务商限制。

按 S2 只检查模型代理与任务生命周期：同一组 61 次本机请求，新版须全部成功；实际 SDK 夹具执行超过 60 次模型调用，仍可生成成片并手动取消。不调用收费模型，不做全量测试或前端构建。

结果：同输入 61 次本机请求，基线接受 60 次并拒绝第 61 次，修改版全部接受；任务计时器和 SDK 请求期限均不再注册。真实 SDK 完成 70 次本机协议夹具调用并输出带音轨 MP4，随后手动取消另一个任务成功。2 项定向测试通过，独立只读审查通过。未等待真实 20 分钟、未调用收费模型。
