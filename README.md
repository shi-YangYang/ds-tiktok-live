# ds-live

**English** · [简体中文](README.zh-CN.md)

Big Fat Fish alternates between writing code and sneaking in a round of *Pearl Dive* on her second monitor. When a viewer sends a message, she pauses, looks up and answers in Mandarin. Captions follow her voice, then she picks up where she left off. Near the end of a focus period she stops typing to review the code line by line. At the end of a break she may tilt her head in thought or nod off.

[Stage screenshot](preview/stage-cloud.png) · [Settings screenshot](preview/settings-cloud.png)

**Whose turn is it?** The active message stays at the top left. While its row shows 【思考中】 (thinking), Big Fat Fish rests her chin on one hand, with three little dots by her head. The same row changes to 【回答中】 (answering) when she speaks. Waiting messages follow in order, with a count for any that don't fit. Only her reply appears in the center, a few characters at a time as she speaks.

**What happens at the desk?** Opening the stage starts three daily mini-tasks: repair the undersea ordering kiosk, the nap alarm and the coral delivery board. Each moves through diagnosis, editing and verification, with 45 seconds of focused work per step. The monitor changes from errors to a working result, followed by a brief celebration. The current task takes priority in the header; pay remains secondary.

During breaks the boss occasionally checks in: a warning, hurried pretend work, inspection, then either getting away with it or getting caught. No command or gift is required. These fictional desk scenes add no model requests or speech synthesis and do not execute code on a viewer's computer. Chat and gift replies pause the scene without interruption. All windows share one clock; closing every stage pauses it, reopening resumes that day's progress, and a new local day resets it.

**How does the pay meter work?** While a stage or its console preview is open, each second of focus earns one fictional fish coin toward a daily goal of 3,600. Breaks count as visits, not paid time; reading, speaking and closing all stages also pause earnings. All windows share the same tally. Reopening resumes the same day's shift, and the totals reset at local midnight. The coins have no monetary value.

**Can she follow up?** Within a session she sees recent public chat, gifts and her own completed replies, with nicknames kept distinct. Her quick, teasing but kind manner is adapted from [the same character card as BigFatFish’s tsundere preset](https://aigengtu.com/persona); the gentle voice is unchanged. Hiding the stage keeps the conversation. Switching rooms, returning to rehearsal or quitting clears it; the next launch removes leftovers from a crash. There are no cross-session viewer profiles.

**Gift reactions.** 小心心 gets a head tilt and floating hearts, 玫瑰 a flower to smell, and 墨镜 a quick switch back to coding. The desk chalkboard lists all three. Each comes with a prerecorded gentle-voice line, so a gift needs no model download or live synthesis. The current reply always finishes first; queued gifts then play in arrival order before chat resumes. Other gifts are noted but do not trigger a reaction. To listen locally, open the stage with sound, choose a gift under “本机试播 → 试播礼物” and click “模拟送礼”.

## Settings navigation

- **直播设置** expands to Rooms, Autonomous Topics and Local Rehearsal. Stage size and capture details are on the Rooms page.
- **抖音管理** expands to Automation Settings, Knowledge Base and AI Video. CLI authorization remains separate from room login. AI Video uses the DSH SDK to create local animated videos.
- **智能体** is a standalone DSH workspace for chatting and operating ds-live without a video project.
- **设置** contains Reply Model and Resource Center. Download, repair and device controls appear beside each resource name.

Settings use labels beside controls, wrapping within the control column on small screens. See the [AI video implementation notes](specs/spec-018-douyin-connection/spec.md) for engine choices and boundaries.

## Automation Settings

The **自动化设置** settings tab retains the 44-operation **1.0.8** command catalog for compatibility; Resource Center installs the latest official CLI (available commands depend on that version): posts and publishing, post comments, search, account information, history, AI avatars and custom-code avatars. Install it in Resource Center, then scan the authorization QR code. No terminal or separate CLI installation is needed. Apple Silicon Macs and Windows x64 / ARM64 are supported, with download progress, cancellation and checksum verification.

Use the forms and file picker, or full JSON for complex requests. Video uploads publish publicly when you click the upload-and-publish button, without another confirmation dialog. Other writes require a one-time confirmation showing the account, content and files. Uncertain writes are never retried automatically. Read any returned avatar agreement before confirming it. Accepted uploads or voice jobs are not completed deployments or voice generation; use the corresponding status query. Official avatar voices do not replace the stage's gentle voice.

This account is separate from the live-room browser session. **Post comments and live viewing history are not live chat.** Existing visible/background monitoring and live text replies are unchanged. Actual availability depends on account permissions and platform review.


Video uploads, own-work details, comments and replies try the official CLI first. Explicitly retired or unauthorized APIs fall back to the web session shared with live monitoring; CLI authorization remains separate. Each feature owns its pages, so closing creator pages does not close live monitoring. Background monitoring remains headless; end other active browser features before switching between visible and headless modes. Clicking the upload-and-publish button starts video upload and public publication directly; the title defaults to the filename. A publication receipt means submitted, not approved by moderation. Replies require one-time confirmation and ambiguous writes are never retried. The app-owned Douyin browser bypasses system proxy settings; system and CLI networking are unchanged. Web operations now start headless by default, including uploads, and do not raise browser windows. If login or a security check is required, a window opens for you. Use the check button when finished; waiting operations are not replayed. Existing explicitly opened visible monitoring is not forcibly closed.

The component is downloaded on demand from the official CDN, not redistributed in the installer. Credentials are stored unencrypted in the system user's private application data under `official-cli/auth`; do not share this folder. The vendor CLI may update itself and collect device information; see the [official guide](https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md). Only allowlisted operations can run. If a component change fails verification, Resource Center offers installing the latest version with its official checksum.

Under Douyin Management → Automation Settings, use Add Work to add individual work IDs, then turn on automatic comment replies; or choose Monitor All for all works you own. Add or remove works while stopped; starting saves the selected scope. No live stream is needed. New top-level comments are queued in batches of up to three works, with at most three work pages read concurrently. Automatic work/comment reads share a minimum two-second start interval, without a local cumulative request cap. Platform rate limits, account changes, or verification still pause the watch. After a complete scan, the global model generates public replies one work at a time; each reply has a randomized five-to-ten-second cooldown; generation and network time may increase the actual interval. Complete login or verification manually and resume the watch. Keep ds-live running and the Mac or Windows PC awake; restarting resumes the saved watch, while switching it off excludes comments from that period.

Edit the automatic-reply system prompt under Douyin Management → Knowledge Base. Saved changes apply when the next comment reply starts generating and survive restart. Every comment sends only the system prompt and that comment's text: no work title, earlier comments or previous replies. Live replies keep their own persona and room context; Agent chat keeps its own instructions and session history. Sharing a model configuration does not share context.

## Agent Chat

Open **智能体** to enter the full-window Harness workspace. The embedded workspace reuses MIT-licensed client components from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness); ds-live supplies the session and tool bindings. Start or find a session in the left sidebar, write in **对话**, or switch to **轨迹** to inspect tool activity. Return to ds-live from the sidebar. It shares the **DSH 运行环境** installation and cloud model configuration with AI Video, not its projects, conversation history or documents. Conversations and documents are stored locally; prompts still go to the configured cloud provider.

Use the access selector in the composer, or type `/permission`, to choose **Read only**, **Workspace write** (default), or **Full access** for this session. Full access requires confirmation; ds-live still asks before rehearsal or program-setting changes. Use **+** to quote a local UTF-8 text file or an existing session document. The text stays in the editable draft until you send it.

Choose **+ → Add image** or paste a PNG, JPEG, or WebP. Image understanding requires a compatible configured model. Type `@keyword` to find files and folders in this project or messages and documents from other chats. Preview before inserting. A folder quotes one level of names; a binary or large file contributes only its relative path. **Reasoning effort** applies to this chat only. Choose the model default to send no override. All chats use the same model from Settings.

While the Agent is working, **Queue for next turn** adds an editable follow-up; **Steer this turn** supplies text at the next execution step. It does not undo finished work. Resolve any pending approval first. Stopping or quitting discards pending turns. Use **…** on a chat to pin or delete it without touching the external project.

**Trace** shows searchable steps, subagents, and provider-reported usage. **Plugins** searches the installed SDK’s official catalog, toggles supported components, and imports Markdown Skills. **Commands** inserts a command into the draft without submitting it. **Automation** can periodically capture local status or send a standalone prompt to the configured model while ds-live is open. Scheduled prompts do not access chats, files, or tools and may incur API charges.


Ask for the current queue length or say “Set the autonomous content interval to 75 seconds.” Reads return live service state. Changes to the program settings and local rehearsal messages show the exact action and require one-time confirmation. A rehearsal receipt means queued, not played. You can also list, create and rename video projects and save or download text documents in the conversation.

Every session starts with **both the native DeepSeek Harness tools and the ds-live tools**. Use files, code search and the terminal alongside live status, narration and video production. Open **工具** in the sidebar to inspect the installed runtime’s tool list without a paid model call.

By default the working directory belongs to the conversation. Choose **打开本地工作区** to use an existing folder instead; this changes the working directory, not the tools available. Deleting a chat leaves that external folder untouched. Native tools follow the Harness permission policy; answer its approvals and questions directly in the chat. The ds-live rehearsal, settings and production tools retain their own confirmations. Project data and tool results may be sent to your configured model.

- **Skills:** put instructions in the project's `.agents/skills/<name>/SKILL.md` and ask the agent to use them. Opening a folder never runs Skill scripts.
- **MCP:** configure local stdio servers in the project's `.ds-live/mcp.json`, for example `{"mcpServers":{"notes":{"command":"node","args":["tools/notes-server.mjs"]}}}` for an existing MCP server script. Listing configurations starts no process. Discovery and invocation each require confirmation of the launch command and operation. Do not put secrets in launch arguments.

## AI Video

Under **设置 → 回复模型**, choose a provider and enter its API key and model ID. **获取思考档位** reads metadata without generating text. **测试连接** sends one actual generation request to the selected model for every provider and subscription, including Go, Token Plan and Coding Plan. It succeeds only with a complete, nonempty text response, uses provider quota, and does not play or publish the reply. Save a global effort for live replies, programming, video jobs and scheduled text; the Agent workspace keeps its own per-chat choice. All Go requests use the embedded DeepSeek Harness's native User-Agent without a ds-live suffix, along with session headers, including live replies, automated text and model lookup. This does not change the provider's usage terms or limits. The selected model also applies to live replies and scheduled tasks. Keys are not carried to a new endpoint.

The pixel MV Skill ships with ds-live. Add the complete recording and its matching LRC, SRT or VTT under Assets. An opening prop can carry the song title while credits appear separately; the tools do not guess missing names. The video runs from the intro to the end; lyric captions appear when sung. Specify start and end times only for an excerpt. A preview is not a full recording. An uploaded LRC locks the caption text, start times and every repeated occurrence. A missing line blocks export, even for quiet or spoken vocals. Replace the original in Assets if the recording is a different version. For an excerpt, add a separate line such as `--clip 12 27` to the request.

For a character-led MV, describe what changes between two lines: who walks up, what they hand over, and who stays behind. The bundled [storyboard kit](.agents/skills/pixel-music-video/references/performance.md) includes recurring actors, costumes, modern and historical sets, split screens, and support for local PNG scenery and props.

Install **DSH 运行环境** in Resource Center, then open **抖音管理 → ai视频**. Create a project, add images, audio or text references, describe the result and generate. It reuses your saved cloud reply API and requires a model with tool calling. The agent can read/write files, use Bash on Mac or PowerShell on Windows, install npm/Python dependencies, execute Skill scripts, operate a separate browser and connect MCP servers. It selects tools as needed rather than following a fixed workflow.

Use **制作任务** to create or refine the selected video. Follow-up messages retain the same project's context. Public replies, tool activity and rendering progress are visible; you can stop a run or retry a failed message.

- **Projects:** create, switch, rename and delete. Deletion requires confirmation and removes that project's assets, outputs and conversation.
- **Assets:** upload multiple files, preview, download, replace with the same file type or delete. Replacement preserves the path. Deletion can affect future renders, but not existing MP4s.
- **Outputs:** select, play, export or delete an individual version. Further revisions produce new versions without overwriting previous ones.
- **Conversation:** saved per project across restarts, separately from the live-room context that resets on startup. Clearing a conversation resets its Agent session but keeps assets and outputs. Project deletion, asset replacement and conversation clearing are blocked while a task or upload is in progress.

Video runs have no application-imposed request-count, output-token, task-duration, prompt-length, asset-size, video-duration or resolution quota and can be stopped manually. Practical capacity depends on the selected model and local memory, disk and renderer. Cloud API charges and provider limits still apply. Local soundtracks are supported. For narration with the existing gentle voice, disconnect room monitoring, close the stage and wait for the voice worker to be idle.

Ask the agent to install and run a suitable Skill, analyze audio or edit with FFmpeg. Python packages use a project venv, not the live voice environment. Script-produced MP4s are validated before preview/export. MCP supports stdio and Streamable HTTP; connections are saved per project. Additional accounts and paid services still require your authorization. Check asset permissions before use. Outputs and publication drafts stay local; export the MP4 and choose it in Automation Settings, where publishing still requires your confirmation.

DSH has a separate Node 24 runtime; the application service's Node is unchanged. Apple Silicon Macs and Windows x64 are supported, with cancellable installation; Chrome or Edge must be installed. Projects persist in the application's `video-agent/projects` data directory, but interrupted runs never resume automatically. Skill sources, pinned revisions and hashes are stored in `video-agent/skills`; remove Skills in Resource Center. The model API key is not injected into the agent, and its browser does not share live-room or CLI sessions. However, the shell runs with your OS user permissions, not inside an OS sandbox; only run trusted Skills and MCP servers. Requirements and project text sent to the model are subject to your provider's data policy.

## Autonomous topics

**自主内容** is on by default for connected rooms with an audible stage. When the reply queue is empty, Big Fat Fish develops a short topic in several parts rather than waiting for a viewer. The default gap is 60 seconds after the previous utterance ends; change it between 10 and 180 seconds in Settings. These are pacing controls, not a platform safety threshold. Generated segments use your configured cloud API and its quota.

Real gifts and chat take precedence over an unplayed topic segment; speech already playing finishes first. Short-term repeated chat is suppressed, and autonomous lines are checked against recent spoken content. The stage labels her own topics **【聊一聊】**, without inventing a viewer or message. The original gentle voice, actions and word-by-word captions are unchanged.

Automatic topics pause while the room is disconnected, signing in or blocked, or while there is no audio-ready stage. A muted console preview does not start them. Generation or synthesis failures use delayed retries instead of a request loop. To try topics without Douyin, open **直播设置 → 本机试播** and turn on **本机试播自主内容**; this session-only switch resets when connecting a room or restarting. Room context and topic progress are not kept between sessions.

This feature needs no manual message selection or operator takeover to run. It does not start or end the actual Douyin broadcast, fabricate interactions, or guarantee protection from platform penalties.

The autonomous-content interval starts generation, not playback; text and speech generation take additional time.

## macOS desktop edition (Apple Silicon)

Open `ds-live-1.0.0-macos-arm64.dmg`, drag **ds-live** into Applications, then launch it. This build is for Apple Silicon, not Intel Macs. Node and Python are included. Configure cloud replies in Settings, download the gentle voice pack and optional Douyin tools in Resource Center, then select **显示大肥鱼** to open the stage. Downloads stay in the user data directory, not inside the app bundle.

Settings and the stage work as on Windows. Closing Settings exits both windows. Capture the stage in your streaming software and check audio separately. This Mac package uses a local ad-hoc signature, not an Apple Developer signature or notarization. The Windows package also has no publisher signature.

## Windows desktop edition (x64)

1. Run `ds-live-1.0.0-windows-x64-setup.exe`. The app includes Node and uses WebView2 (the installer downloads the runtime if missing). Only the **ds-live** main window opens at launch. Select **显示大肥鱼** in its upper-right corner to open **【大肥鱼】**, the separate stage window for capture.
2. In **回复模型**, enter your cloud API URL, key and model ID, test the connection and save. Download the gentle voice pack from **资源中心** (Resource Center) (about 5.43 GB plus inference dependencies). A private Python runtime is included, and the voice loads without a restart. The single **已准备** badge means both replies and speech are ready. For missing DLLs, install the [Microsoft Visual C++ v14 x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist).
3. In Douyin Live Companion use the portrait canvas and **Add source → [Window Capture](https://streamingtool.douyin.com/docs/guide_window) → 【大肥鱼】**. Do not capture the display or Settings. Keep the stage open, not minimized. For native-resolution capture choose **1080 × 1920**; choose **适应屏幕** to fit it back onto the monitor.
4. Check audio separately: send a test message, check the mixer and listen to a short local recording. Capture the sound **once**. You still start the actual broadcast in Live Companion. Remembering a room in Settings does not connect to it automatically.

Select **关闭大肥鱼** to close just the stage. Settings stays open so you can show it again. **Closing Settings closes the stage and exits the app.** Resource Center lets you view and copy the data directory. If a voice download fails on Windows, it shows the cause; select **查看安装日志** to open the installation log when available.

**Stuck on 准备中?** Click the status badge or open **资源中心**. It shows missing and wrong-sized files separately from missing runtime components. Download or repair the pack to reuse verified files; if the files are present but speech failed to start, try **重新加载** before **校验并修复**. If the cloud API is the missing piece, choose **配置模型**. No restart is needed.

**CPU or GPU?** Windows defaults to CPU. The gentle voice download installs the model, CPU-only PyTorch and base dependencies, not NVIDIA components. Select **NVIDIA GPU** under **资源中心 → 语音推理设备** to download missing GPU components. The panel shows bytes, percentage, installation and verification; CPU remains active until preparation finishes, then the app switches automatically after the current synthesis ends. Retry a failed preparation, or cancel / select CPU to stop it. Selecting GPU again reuses downloaded GPU component data. If an older saved GPU selection is missing components, click **准备显卡组件** to confirm the download. On Mac, choose CPU or Apple GPU without downloading NVIDIA files; MPS keeps the vocoder on CPU. The panel always shows the actual device.

### Choose a reply model

Production chat uses only your configured cloud API. Enter the base URL and key, fetch the model IDs or type one, then test the connection and save. Testing sends a short request but does not put the reply on stage. The current comment and a short window of public nicknames, comments, gifts and completed replies go to that service. Local history is session-only; the provider has its own retention policy. Voice synthesis stays on your machine. The stored key is not shown in Settings. Do not share the app’s `model-settings.json`.

## Develop in the native Tauri window

Install Node.js 22.17+, Rust and the [Tauri prerequisites for your OS](https://v2.tauri.app/start/prerequisites/). From the project directory:

```sh
npm ci
npm run dev
```

The ds-live main window opens centered, up to 1280 × 820 logical pixels, and fits smaller displays without entering full screen. Press F11 to switch between full screen and a normal window. Select **显示大肥鱼** to show the separate stage; **关闭大肥鱼** closes just the stage. Closing Settings exits both. The development service takes a free local port, leaving port 17871 available for OBS. Existing gentle voice assets in `.runtime/` are reused.

Changes to Settings components rebuild automatically. Press F5 or ⌘/Ctrl+R to refresh the window. For Node service changes, close Settings and run `npm run dev` again.

Stage poses and three gift recordings are included. To speak new replies, install Python 3.11/3.12 and run `npm run setup:voice` (or `py -3.12 scripts/setup_gentle.py` on Windows). Skip this if C3/N10 is installed. Without a cloud API, only the native development window can produce rehearsal replies for local test messages. Real rooms, the installer and `npm run main` never use rehearsal replies.

### Build installers

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS and run `npm ci`. Packages and SHA256 checksum files are written to `dist/`:

- Apple Silicon Mac: `npm run desktop:build:mac` produces an arm64 DMG.
- Windows x64: `npm run desktop:build:windows` (`npm run desktop:build` remains an alias).
- Both packages on Apple Silicon: `npm run desktop:build:all`. Cross-building Windows also requires Rust's `x86_64-pc-windows-msvc` target, [cargo-xwin](https://github.com/rust-cross/cargo-xwin), LLVM and NSIS.

Installers exclude voice models, login profiles and development caches. Models and the official CLI are downloaded on demand in Resource Center.

## Browser capture / OBS

Run `npm run main` for a stable local URL. This starts the web service without a desktop window.

1. Open the [operator console](http://127.0.0.1:17871/studio) and wait for the voice to be ready. The preview here is muted.
2. Open the [stage with sound](http://127.0.0.1:17871/stage). Click **开启播音** if the browser asks you to enable audio. Alternatively, run `npm run studio` in a second terminal: this opens the **stage window**, not the console.
3. Enter a nickname and a test message in the console, then select **试发弹幕**. Big Fat Fish generates a reply, synthesizes the whole utterance and reveals the captions as she speaks. Test messages are not posted to Douyin.

## Use it with Douyin

- Capture the **stage**, not the console, in Douyin Live Companion or OBS. For an OBS browser source, use the stage URL and set it to **1080 × 1920**. If OBS captures audio from the source, don't capture that same sound through desktop audio.
- Under **直播间**, enter a numeric room ID or a public room URL. Choose a mode and click **连接直播间**:
  - **网页监控** (default) opens the room in a visible Edge or Chrome window. If Douyin asks you to sign in, do so in that window. You can also see whether the chat list has loaded.
  - **后台监控** checks your Douyin sign-in first. A valid session opens the room in the background. If you need to sign in, ds-live opens an official Douyin window; stay in background mode. After signing in, click **我已登录，重新检查**. Once Settings shows **已确认登录**, click **开始后台监控**. If the room still denies access, monitoring stops and Settings shows the reason.
- Both modes share ds-live’s dedicated browser profile. Web monitoring reads newly displayed interactions; background monitoring uses a browser running in headless mode with no visible window and reads new comments and gifts from the official page’s message connection. Opening a room is not evidence of incoming messages; check the counters in Settings. Disconnect before switching modes. Disconnecting or quitting closes the monitoring browser.
- Chat and gifts are identified by their source, not by words in the message. Typing “送出玫瑰” is ordinary chat; likes, joins and system notices never enter the reply queue. Unidentified or animation-only gifts may be missed. Access refusals or additional verification stop reception.
- Local test messages and simulated gifts are disabled until you disconnect. Chat replies play in order, with at most 20 messages queued; messages waiting longer than 90 seconds are skipped. Supported gifts take priority after the current reply finishes. Mentioning a gift in chat does not trigger a reaction.

### Automatic text replies

Enable **自动文字回复** in **直播间** to mention the viewer and queue the answer as soon as it is generated, without waiting for speech synthesis or playback. Comments are sent serially, at least 3 seconds apart, using the account signed into the dedicated browser in the same room. Speech runs independently; an audio failure does not cancel a submitted comment. The switch is off by default and lasts only for this session; use it in your own room and check the signed-in account. Connect to the room before enabling it. Rehearsal and autonomous topics never post comments. Long answers are shortened to one comment, not split into a burst.

Sending uses the non-public comment endpoint used by Douyin's website, not the comment input box. Settings shows queued, submitted and failed counts. **已提交** means the endpoint confirmed acceptance, not that viewers saw the comment. **结果未确认** means the result is uncertain and does not trigger an automatic retry. An expired session, verification request, platform refusal or unconfirmed native mention stops sending; address the displayed cause before enabling it again. Disconnecting, switching rooms or turning it off cancels queued replies, but cannot retract comments already sent. The platform can change this endpoint; local mock checks do not prove delivery in a live room.

The console does not start a broadcast or send a video stream to Douyin.

## Credits and licensing

- **Character:** [Desk whale girl by yanzwzz](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228). Setup uses [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/anime_video_model.md) to turn the original 360 × 360 animations into transparent 1080 × 1080 assets. The stage animates two bundled transparent HD poses, without decoding alpha video or running the upscaler during a broadcast.
- **Icon:** Settings and the desktop app use the same newly generated portrait, based on the stage character.
- **Voice:** [FeiyuVoice-CosyVoice3 by Esmerubphire](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3), using the gentle C3 voice and N10 reference. Original audio material: 星落落_oi. Only the files needed for the gentle voice are downloaded, including the original initialization weights. The app uses the publisher’s full-precision model and unmodified reference recording. To reinstall just the voice, run `npm run setup:voice`; for CPU synthesis, use `FISH_VOICE_DEVICE=cpu npm run main`.
- **Classic character:** Run `npm run setup:classic`, then open the [classic stage](http://127.0.0.1:17871/stage?skin=classic). The model is by [狐宫静](https://www.bilibili.com/video/BV1yvaT65EGk/); consult the [original asset terms](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt). Cubism Core belongs to Live2D Inc.
- The code is [MIT licensed](LICENSE). Models and voice assets are downloaded separately; the code license does not grant commercial rights to the character or voice.

[Contributor guide (Chinese)](AGENTS.md) · [Interface guidelines (Chinese)](web-design.md)
