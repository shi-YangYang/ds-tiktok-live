# Big Fat Fish's Underwater Desk

**English** · [简体中文](README.zh-CN.md)

Big Fat Fish alternates between writing code and sneaking in a round of *Pearl Dive* on her second monitor. When a viewer sends a message, she pauses, looks up and answers in Mandarin. Captions follow her voice, then she picks up where she left off. Near the end of a focus period she stops typing to review the code line by line. At the end of a break she may tilt her head in thought or nod off.

![Two frames from the same broadcast: coding on the left, playing Pearl Dive on the right](preview/desk-shift.jpg)

**Whose turn is it?** Below the work card, the upper-left list shows the first three waiting messages, with an overflow count for the rest. The current viewer’s question and the spoken reply appear separately in the center. The remaining messages move up as each one is claimed. [See three messages arriving together](preview/queue-stage.png).

**How does the pay meter work?** While a stage or its console preview is open, each second of focus earns one fictional fish coin toward a daily goal of 3,600. Breaks count as visits, not paid time; reading, speaking and closing all stages also pause earnings. All windows share the same tally. Reopening resumes the same day's shift, and the totals reset at local midnight. The coins have no monetary value.

## Try it locally

Use an Apple Silicon Mac with Node.js 22.17 or later, Python 3.11 or 3.12, and Google Chrome. From the project directory:

```sh
npm ci
npm run setup
npm start
```

The first setup downloads the character animations, the chat model (about 1.12 GB) and the voice pack (about 5.4 GB), then prepares the HD animation frames locally. After setup, rehearsals work offline without an API key.

1. Open the [operator console](http://127.0.0.1:17871/studio) and wait for the voice to be ready. The preview here is muted.
2. Open the [stage with sound](http://127.0.0.1:17871/stage). Click **开启播音** if the browser asks you to enable audio. Alternatively, run `npm run studio` in a second terminal: this opens the **stage window**, not the console.
3. Enter a nickname and a test message in the console, then send it. Big Fat Fish generates a reply, synthesizes the whole utterance and reveals the captions as she speaks. Rehearsal messages stay on your Mac.

## Use it with Douyin

- Capture the **stage**, not the console, in Douyin Live Companion or OBS. For an OBS browser source, use the stage URL and set it to **1080 × 1920**. If OBS captures audio from the source, don't capture that same sound through desktop audio.
- Start your broadcast on Douyin, then enter your `https://live.douyin.com/<number>` URL or numeric room ID in the console. Keep the dedicated Chrome window open and sign in there if prompted.
- Once connected, the app reads newly visible text messages from that room and answers in order, one voice at a time. It holds up to 20 pending messages and skips ones waiting longer than 90 seconds. Local test messages are disabled until you disconnect.

The console connects to chat; it does not start a broadcast or send a video stream to Douyin.

## Credits and licensing

- **Character:** [Desk whale girl by yanzwzz](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228). Setup uses [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/anime_video_model.md) to turn the original 360 × 360 animations into transparent 1080 × 1080 assets. The upscaler does not run during a broadcast.
- **Voice:** [FeiyuVoice-CosyVoice3 by Esmerubphire](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3), using the gentle C3 voice and N10 reference. Original audio material: 星落落_oi. Qwen2.5 generates replies locally. To reinstall just the voice, run `npm run setup:voice`; for CPU synthesis, use `FISH_VOICE_DEVICE=cpu npm start`.
- **Classic character:** Run `npm run setup:classic`, then open the [classic stage](http://127.0.0.1:17871/stage?skin=classic). The model is by [狐宫静](https://www.bilibili.com/video/BV1yvaT65EGk/); consult the [original asset terms](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt). Cubism Core belongs to Live2D Inc.
- The code is [MIT licensed](LICENSE). Models and voice assets are downloaded separately; the code license does not grant commercial rights to the character or voice.

[Contributor guide (Chinese)](AGENTS.md) · [Interface guidelines (Chinese)](web-design.md)
