# Big Fat Fish's Underwater Desk

**English** · [简体中文](README.zh-CN.md)

Big Fat Fish alternates between writing code and sneaking in a round of *Pearl Dive* on her second monitor. When a viewer sends a message, she pauses, looks up and answers in Mandarin. Captions follow her voice, then she picks up where she left off. Near the end of a focus period she stops typing to review the code line by line. At the end of a break she may tilt her head in thought or nod off.

![Two frames from the same broadcast: coding on the left, playing Pearl Dive on the right](preview/desk-shift.jpg)

**Whose turn is it?** The message Big Fat Fish is answering stays at the top of the list on the left, just below the work card. Waiting messages follow in order, with a count for any that don't fit. Only her reply appears in the center, a few characters at a time as she speaks. [See three messages arriving together](preview/queue-left.png).

**How does the pay meter work?** While a stage or its console preview is open, each second of focus earns one fictional fish coin toward a daily goal of 3,600. Breaks count as visits, not paid time; reading, speaking and closing all stages also pause earnings. All windows share the same tally. Reopening resumes the same day's shift, and the totals reset at local midnight. The coins have no monetary value.

**Gift reactions.** In the [studio](http://127.0.0.1:17871/studio), map an exact gift name to an action and a spoken line, then save. The defaults are a head tilt with floating hearts for 小心心, a flower to smell for 玫瑰, and a pretend coding session for 墨镜. A chalkboard centered along the front edge of the desk shows the saved gift–action pairs and pages through longer lists. She speaks the saved line verbatim with the gentle voice. An in-progress reply always finishes. Waiting gifts then play in arrival order before the remaining chat messages. Unmapped gifts are ignored; you can simulate a saved gift for free in local mode.

## Windows desktop edition (x64)

1. Run `WhaleWave-1.0.0-windows-x64-setup.exe`. The app includes Node and uses WebView2 (the installer downloads the runtime if missing). Only **直播设置** (Settings) opens at launch. Select **显示大肥鱼** in its upper-right corner to open **【大肥鱼】**, the separate stage window for capture.
2. The character and a private 64-bit Python runtime are included. **No separate Python installation or PATH changes are needed.** For spoken replies, select **准备直播资源** in Settings. If prompted about a missing DLL, install the [Microsoft Visual C++ v14 x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist). The first run downloads the chat model (about 1.12 GB), gentle voice assets (about 5.4 GB), and Python dependencies. Close Settings and restart the app. Once the reply engine and voice are ready, send a test message in **互动调试**.
3. In Douyin Live Companion use the portrait canvas and **Add source → [Window Capture](https://streamingtool.douyin.com/docs/guide_window) → 【大肥鱼】**. Do not capture the display, Settings or the Edge/Chrome chat reader. Keep the stage open, not minimized. For native-resolution capture choose **1080 × 1920**; choose **适应屏幕** to fit it back onto the monitor.
4. Check audio separately: send a test message, check the mixer and listen to a short local recording. Capture the sound **once**. You still start the actual broadcast in Live Companion. Remembering a room in Settings does not connect to it automatically.

Select **【关闭大肥鱼】** to close just the stage. Settings stays open so you can show it again. **Closing Settings closes the stage and exits the app.** Settings shows the writable data directory. To build on Windows, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), 64-bit Node 22.17+ and Rust MSVC, then run `npm ci` and `npm run desktop:build`. The installer appears in `dist/`.

### Choose a reply model

Settings → **对话模型** uses local Qwen by default. To use a compatible API, enter its base URL and key, fetch the available model IDs and select one, or enter an ID yourself. **测试连接** requests one short reply from that model without sending anything to the stage. Save to use the model for incoming chat. In API mode, viewer messages go to the chosen service; voice synthesis still runs locally. Switch back to the local model for offline replies. The key is stored in the local app data directory and is not shown in Settings; do not share `model-settings.json`.

## Rehearse in a browser on macOS

Use an Apple Silicon Mac with Node.js 22.17 or later, Python 3.11 or 3.12, and Google Chrome. From the project directory:

```sh
npm ci
npm run setup
npm run main
```

For development, use `npm run dev` instead of `npm run main` to restart the service automatically when server code changes.

The first setup downloads the character animations, the chat model (about 1.12 GB) and the voice pack (about 5.4 GB), then prepares the HD animation frames locally. After setup, rehearsals work offline without an API key.

1. Open the [operator console](http://127.0.0.1:17871/studio) and wait for the voice to be ready. The preview here is muted.
2. Open the [stage with sound](http://127.0.0.1:17871/stage). Click **开启播音** if the browser asks you to enable audio. Alternatively, run `npm run studio` in a second terminal: this opens the **stage window**, not the console.
3. Enter a nickname and a test message in the console, then send it. Big Fat Fish generates a reply, synthesizes the whole utterance and reveals the captions as she speaks. Test messages are not posted to Douyin.

## Use it with Douyin

- Capture the **stage**, not the console, in Douyin Live Companion or OBS. For an OBS browser source, use the stage URL and set it to **1080 × 1920**. If OBS captures audio from the source, don't capture that same sound through desktop audio.
- Start your broadcast on Douyin, then enter your `https://live.douyin.com/<number>` URL or numeric room ID in the console. Keep the dedicated Chrome window open and sign in there if prompted.
- Once connected, the app reads newly visible text messages from that room and answers in order, one voice at a time. It holds up to 20 pending messages and skips ones waiting longer than 90 seconds. A newly visible gift-tray notice must identify the sender and gift; hidden or animation-only gifts may be missed. Chat text is never treated as a gift. Local test messages and simulated gifts are disabled until you disconnect.

The console connects to chat; it does not start a broadcast or send a video stream to Douyin.

## Credits and licensing

- **Character:** [Desk whale girl by yanzwzz](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228). Setup uses [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/anime_video_model.md) to turn the original 360 × 360 animations into transparent 1080 × 1080 assets. The stage animates two bundled transparent HD poses, without decoding alpha video or running the upscaler during a broadcast.
- **Voice:** [FeiyuVoice-CosyVoice3 by Esmerubphire](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3), using the gentle C3 voice and N10 reference. Original audio material: 星落落_oi. Qwen2.5 generates replies locally. To reinstall just the voice, run `npm run setup:voice`; for CPU synthesis, use `FISH_VOICE_DEVICE=cpu npm run main`.
- **Classic character:** Run `npm run setup:classic`, then open the [classic stage](http://127.0.0.1:17871/stage?skin=classic). The model is by [狐宫静](https://www.bilibili.com/video/BV1yvaT65EGk/); consult the [original asset terms](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt). Cubism Core belongs to Live2D Inc.
- The code is [MIT licensed](LICENSE). Models and voice assets are downloaded separately; the code license does not grant commercial rights to the character or voice.

[Contributor guide (Chinese)](AGENTS.md) · [Interface guidelines (Chinese)](web-design.md)
