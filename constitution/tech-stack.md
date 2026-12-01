# 技术与目录

| 位置 | 负责什么 |
| --- | --- |
| `server.mjs` | Node.js HTTP 服务（默认 `127.0.0.1:17871`）；静态资源白名单、队列、SSE 状态与临时 WAV。新增网页资源须确认路由可达。 |
| `public/` | 原生 HTML/CSS/ES modules。舞台使用 Canvas 2D 与 Web Audio；`work-whale.js` 驱动默认角色，`avatar.js` 对应可选旧皮肤。导播台用同一舞台做静音监看。 |
| `src/room.mjs` | Playwright 驱动专用 Chrome 窗口，读取目标直播间网页上新出现的可见文字弹幕。 |
| `src/brain.mjs`、`src/voice.mjs` | node-llama-cpp 调用本地 Qwen；通过常驻 Python 进程合成 FeiyuVoice 温柔 C3、N10 参考音。先得到完整音频，再由舞台播放。 |
| `scripts/`、`.runtime/` | 前者是安装与启动工具；后者是本机生成或下载的资产及浏览器配置，不入版本库。 |
| `tests/live.mjs`、`preview/` | 前者使用房间 DOM 样本及真实本机回复、播音；后者存放展示素材，不是运行依赖。 |

主要运行环境为 Apple Silicon Mac、Node.js 22.17+、Python 3.11/3.12 与 Chrome。服务直接运行，不需要前端打包。安装和运行命令以根 README、`package.json` 为准。没有配置全库 lint、独立 build 或远程部署命令。
