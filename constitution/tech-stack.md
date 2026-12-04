# 技术与目录

| 位置 | 负责什么 |
| --- | --- |
| `server.mjs` | Node.js HTTP 服务（默认 `127.0.0.1:17871`）；静态资源白名单、队列、SSE 状态与临时 WAV。新增网页资源须确认路由可达。 |
| `public/` | 舞台使用 Canvas 2D 与 Web Audio；`work-whale.js` 驱动默认角色，`avatar.js` 对应可选旧皮肤。导播台用同一舞台做静音监看。 |
| `public/settings/` | `app.js` 组装页面，`components/` 放直播间、试播、模型等业务组件，`services/` 放接口、状态和桌面窗口桥接，`theme.css` 统一主题。React、Ant Design、beUI 控件由 esbuild 打入本地 `bundle/`，舞台不加载它们。 |
| `src-tauri/` | Tauri 负责设置和舞台窗口、私有回环服务及退出清理。开发从工作区运行；Windows x64 与 macOS arm64 安装包自带对应架构的 Node 和 Python。 |
| `src/room.mjs` | 网页监控打开可见浏览器；后台监控无窗口。两者共用专用浏览器资料。网页模式读取新增 DOM；后台通过 `src/background-browser.mjs` 启动无窗口浏览器并兼容官网桌面请求标识，由 `src/room-stream-observer.mjs` 读取该页面自然建立的 WebSocket 入站消息；点赞不入队，验证、拒绝和下播时停止。 |
| `src/comment-replies.mjs`、`src/room-comment-api.mjs` | 本场可选文字回复：回答生成后即进入独立发送队列，不等待语音合成或播放，通过当前房间的官网评论接口原生提及观众；串行发送，至少间隔 3 秒，去重，换房取消，结果不明不重发。凭据不离开专用浏览器，不操作评论输入框。 |
| `src/live-context.mjs` | 本场 JSONL 只记录互动和已播回复；Node 内置 SQLite 索引按昵称和最近事件检索，不保存第二份正文。换房、退出销毁这一场，意外中止下次启动清理。 |
| `src/resources.mjs`、`src/source-voice-install.mjs` | 资源中心按发行清单检查模型文件与推理组件；源码版调用项目安装器，Windows 安装版保留内置 Python 和原生安装流程；Mac 安装版用包内 Python 安装到用户数据目录。 |
| `src/model-settings.mjs`、`src/voice.mjs` | 文字回复只调用所配置的云端 API；通过本机常驻 Python 进程合成 FeiyuVoice 温柔 C3、N10 参考音。先得到完整音频，再由舞台播放。 |
| `scripts/`、`.runtime/` | 前者是安装与启动工具；后者是本机生成或下载的资产及浏览器配置，不入版本库。 |
| `tests/live.mjs`、`preview/` | 前者使用房间 DOM 样本及真实本机回复、播音；后者存放展示素材，不是运行依赖。 |

源码开发使用 Node.js 22.17+、Rust 与系统 WebView；本地语音推理使用 Python 3.11/3.12。执行 `npm run dev` 进入原生直播设置，开发服务使用空闲端口和源码资源目录。执行 `npm run main` 则启动固定地址的服务，适合 OBS 浏览器源。设置资源在启动或打包时编译，不向 CDN 请求脚本与样式。

`npm run desktop:build:windows`（兼容 `desktop:build`）生成 Windows x64 安装包；`desktop:build:mac` 生成 Apple 芯片 Mac DMG；`desktop:build:all` 在 Apple 芯片 Mac 上顺序构建两种包。两种监控模式均使用本机 Edge 或 Chrome。安装和启动命令见根 README。
