# ds-live

<img src="packaging/brand/feiyu-master.png" alt="ds-live — Big Fat Fish" width="200">

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A desktop AI companion for Douyin live replies, work comments, agent chat and local video creation.

**English** · [简体中文](README.zh-CN.md)

Big Fat Fish reads new chat, answers in Mandarin with local speech synthesis, and displays synchronized captions on a portrait stage. The application is named **ds-live**; its repository retains the name **ds-tiktok-live**.

- **Live:** chat and gift replies, session context, autonomous topics and a separate capture window.
- **Douyin Management:** CLI-first work operations, automatic comment replies and an independent knowledge-base prompt.
- **Agent:** a DeepSeek Harness workspace with files, terminal tools, Skills and MCP.
- **AI Video:** local projects, assets, versioned MP4 outputs and the bundled pixel music-video Skill.

## Table of Contents

- [Install](#install)
- [Usage](#usage)
- [Project Structure](#project-structure)
- [Development](#development)
- [Thanks](#thanks)
- [Contributing](#contributing)
- [License](#license)

## Install

### Desktop application

| Platform | Package | Notes |
| --- | --- | --- |
| macOS, Apple Silicon | `ds-live-<version>-macos-arm64.dmg` | Drag ds-live into Applications; Intel Macs are not supported. |
| Windows x64 | `ds-live-<version>-windows-x64-setup.exe` | Run the installer; it installs WebView2 if needed. |

Packages include Node.js and Python, but download the voice pack and optional Douyin/DSH components through **设置 → 资源中心**. The Mac package uses an ad-hoc signature, not Apple notarization; Windows packages have no publisher signature. To build packages yourself, see [Development](#development).

### Dependencies

- Install Chrome or Edge for Douyin monitoring and browser-based tools.
- Configure a cloud model API; generation uses its quota. Agent and video tasks need tool calling, and image review needs a compatible vision model.
- Download the gentle voice pack in Resource Center for spoken replies. Windows supports CPU or optional NVIDIA components; Apple Silicon supports CPU or Apple GPU.
- For source development: Node.js **22.17+**, Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Local speech setup requires Python **3.11/3.12**.

From a local checkout:

```sh
npm ci
```

## Usage

### Start and rehearse

```sh
npm run dev
```

1. Open **设置 → 回复模型**, enter the API address, key and model, test the connection and save. A connection test makes a real model request.
2. Open **资源中心** and download the gentle voice pack. **已准备** means both the reply model and speech are ready.
3. Select **显示大肥鱼** to open the stage, then send a message from **直播设置 → 本机试播**. Rehearsal never posts to Douyin.
4. Capture the stage, not Settings, in OBS or Douyin Live Companion. Use a **1080 × 1920** portrait source and capture audio only once. Starting the actual broadcast remains your responsibility.

Closing the stage leaves Settings open; closing Settings exits both. For a fixed-address browser source, run `npm run main` and use the console/stage addresses printed in the terminal. `npm run studio` opens the audible stage. The Settings preview is muted.

### Connect a live room

Enter a room ID or public room URL under **直播设置 → 直播间**, choose **网页监控** or **后台监控**, and click **连接直播间**. Saving a room ID does not connect automatically. Web monitoring opens a visible browser; background monitoring stays headless while the session is valid. Complete login or verification when prompted and use the displayed check/continue controls.

Watch the receive counter to confirm incoming chat. Only new chat and recognized gifts enter the queue; likes, joins and system notices do not. Up to 20 comments wait, and comments older than 90 seconds are skipped. Supported gifts are 小心心, 玫瑰 and 墨镜. Disconnect before switching modes or using rehearsal.

**自动文字回复** is optional and off by default. In your own room, it sends the generated answer through the signed-in account, separately from speech, with at least three seconds between submissions. Unknown delivery results are not retried. Disconnecting or changing rooms cancels pending sends.

**自主内容** uses idle time for short topics when a room and audible stage are connected. Its default interval is 60 seconds, adjustable from 10–180 seconds; new chat and gifts take priority. Desk tasks, breaks and the fictional fish-coin meter are local animations, not paid model calls.

### Manage works and comment replies

Install the official component in Resource Center, then open **抖音管理 → 自动化设置** and authorize the CLI. Resource Center installs the latest official version. The retained operation catalog includes older commands; availability depends on the installed CLI and platform permissions.

Upload, own-work information, comments and replies try the CLI first and use the web fallback only after an explicit failure. A successful empty list does not switch channels. The web fallback shares the live browser login; CLI authorization is separate. Login or verification can open a window; finish it and click **检查登录／验证**.

- **上传并公开发布** uploads and publishes publicly without a second confirmation dialog. An accepted submission is not proof of moderation approval.
- **作品评论自动回复:** add work IDs or choose **全部监听**, then enable the watch. It handles new top-level comments since activation, not historical comments.
- Discovery reads up to three works concurrently with at least two seconds between automatic read starts. Replies are generated separately and sent per work, with a 5–10 second cooldown. There is no local cumulative read-count cap; platform limits and verification still pause processing.
- Keep the computer awake and ds-live running. Restart restores saved progress; a paused watch requires you to resolve the cause and resume it. Unknown send results are not retried.

Under **抖音管理 → 知识库**, edit the automatic-reply system prompt. Each comment uses only **system prompt + current comment text**. Live replies, automatic work replies and Agent chat have separate prompts and contexts, even though they share the model settings.

### Use Agent chat and AI Video

Install **DSH 运行环境** in Resource Center. **智能体** provides independent chats, local workspaces, tool traces, Skills and MCP. Choose read-only, workspace-write or full-access permissions per chat. Native shell tools use your OS account privileges; run only trusted tools. Chat reasoning effort is independent of the global setting.

Under **抖音管理 → ai视频**, create a project, add assets and describe the result. Projects retain their own conversation and output versions; interrupted tasks do not restart automatically. Video creation stays local and does not publish by itself.

For a music video, supply the complete recording and matching LRC, SRT or VTT. The bundled [pixel MV Skill](.agents/skills/pixel-music-video/SKILL.md) provides reusable actors, costumes, scenery, props and split-screen storyboards. Describe the story you want and supply your own PNG assets when needed. Specify an excerpt explicitly, for example `--clip 12 27`; an uploaded LRC preserves its original text, timing and repeats.

For narration with the live voice, disconnect room monitoring, close the stage and wait for speech to become idle. Detailed tools and asset requirements are in the Skill's [usage reference](.agents/skills/pixel-music-video/references/tools.md).

Model prompts and relevant project content go to the configured provider. Local speech stays on your computer. Do not share the application data directory: it contains API keys, account tickets and browser profiles. Platform interfaces and permissions may change; successful local tests do not guarantee public delivery.

## Project Structure

| Area | Location | Responsibility |
| --- | --- | --- |
| Service entry | `server.mjs` | HTTP routes, SSE, live queue and service composition |
| Backend domains | `src/` | `live/`, `browser/`, `douyin/`, `model/`, `voice/`, `agent/`, `video/`, `desktop/` |
| Stage and settings | `public/` | Stage rendering/assets; `settings/components/` grouped by feature, `services/` for API and state |
| Desktop shell | `src-tauri/` | Native windows, lifecycle and platform packaging |
| Tools and tests | `scripts/`, `tests/` | Installation/build utilities and focused checks |
| Reusable Skills | `.agents/skills/` | Bundled pixel-video instructions, scripts and assets |
| Branding and previews | `packaging/`, `preview/` | Installer assets and demonstration media |
| Project documentation | `constitution/`, `specs/`, `.ai/` | Architecture, requirements and development conventions |
| Generated data | `.runtime/`, `dist/` | Local models/sessions/caches and installers; not committed |

See [Technology and directory responsibilities](constitution/tech-stack.md) for module ownership. Runtime data paths and public URLs are independent of source-file layout.

## Development

Settings components rebuild during `npm run dev`; refresh the window to see updates. Restart the development app after changing the Node service. Voice assets are reused from `.runtime/`.

```sh
npm run setup:voice           # First-time local speech setup
npm run build:settings        # Build the settings UI
node tests/work-comment-watch.mjs  # Focused comment-watch check
npm run desktop:build:mac     # Apple Silicon DMG
npm run desktop:build:windows # Windows x64 installer
```

Installers and SHA256 files are written to `dist/`. `npm run desktop:build:all` builds both packages on Apple Silicon; Windows cross-builds also need `cargo-xwin`, LLVM, NSIS and the `x86_64-pc-windows-msvc` Rust target. Models, account profiles and development caches are excluded.

GitHub Actions runs CI on macOS and Windows only when a PR is first opened. Pushes, PR updates, reopening and merging do not trigger another run; workflow dispatch is not enabled. It uses locked dependencies and pinned tools, runs `npm run check:ci`, offline fixture tests (`npm run test:ci`), the settings build, and Rust checks/tests/build. Install fixture Chromium with `node node_modules/playwright-core/cli.js install chromium` before running the CI tests locally. SDK/media-engine and real-service tests remain manual; no real accounts, paid models, signing or deployment are used.

## Thanks

- [yanzwzz's desk whale girl](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228): character assets; see the bundled [credits](public/assets/work-whale/CREDITS.txt) and [asset license](public/assets/work-whale/LICENSE.txt). [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) was used to prepare HD poses.
- [FeiyuVoice-CosyVoice3](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3) by Esmerubphire: gentle C3 voice and N10 reference; original audio material by 星落落_oi.
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness): Agent runtime and reused client UI; bundled [license](public/settings/vendor/harness/LICENSE).
- Optional classic Live2D character: [狐宫静](https://www.bilibili.com/video/BV1yvaT65EGk/), subject to its [original asset terms](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt). Cubism Core belongs to Live2D Inc.

## Contributing

Use [Issues](https://github.com/shi-YangYang/ds-tiktok-live/issues) for questions and reproducible bug reports. Discuss significant changes before opening a pull request. Follow [AGENTS.md](AGENTS.md) and the [interface conventions](web-design.md), keep English and Chinese documentation aligned, and run checks appropriate to the changed subsystem. Never commit `.runtime/`, credentials or login profiles.

## License

[MIT](LICENSE) © 2026 小洋. Character, voice, model and third-party assets retain their own terms; the code license does not grant commercial rights to those assets.
