# 大肥鱼的摸鱼工位

[English](README.md) · **简体中文**

大肥鱼会在敲代码和偷偷玩《珍珠潜航》之间切换。观众发来弹幕，她会停下手里的事，抬头用温柔声线回答。字幕随声音逐字出现，答完接着工作或摸鱼。专注快结束时，她会停手逐行检查代码；摸鱼快结束时，她有时歪头思考，有时闭眼打盹。

![同一场工位直播：左边写代码，右边偷偷玩游戏](preview/desk-shift.jpg)

**轮到谁了？** 大肥鱼正在回答的弹幕留在顶部工位牌下方的左侧列表首行。等候的弹幕按先来后到排在下面，放不下的只显示剩余条数。中间只有大肥鱼的回复气泡，文字随声音逐字出现。[看三条弹幕同时到达时的舞台](preview/queue-left.png)

**工位怎么算工资？** 舞台或导播监看打开时，每专注 1 秒记 1 枚虚拟鱼币，每天目标 3,600 枚。摸鱼只计次数，读弹幕、播音和关闭所有舞台时都不计薪。多开窗口共用同一份统计；当天重开续算，按本机日期换日清零。鱼币只是节目道具。

## 在本机试播

准备一台 Apple Silicon Mac，安装 Node.js 22.17 或更高版本、Python 3.11 或 3.12，以及 Google Chrome。在项目目录执行：

```sh
npm ci
npm run setup
npm start
```

首次安装要联网下载角色动画、对话模型（约 1.12 GB）和温柔声库（约 5.4 GB），并在本机生成高清动画。安装完成后，本机试播不需要联网或 API Key。

1. 打开[导播台](http://127.0.0.1:17871/studio)，等播音就绪。这里的舞台预览是静音的。
2. 打开[有声舞台](http://127.0.0.1:17871/stage)。浏览器提示时点「开启播音」；也可以另开终端运行 `npm run studio`，它打开的是**有声舞台窗口**。
3. 在导播台输入昵称和一条试播弹幕，点击发送。大肥鱼会根据内容回答；声音整句合成后开始播放，气泡逐字显示。试播弹幕只在本机出现。

## 接入抖音

- 在直播伴侣或 OBS 里采集**舞台**，不要采集导播台。OBS 浏览器源使用舞台网址，尺寸设为 **1080 × 1920**；用该源输出声音时，关闭重复的桌面音频采集。
- 自己在抖音开播后，把 `https://live.douyin.com/数字` 或数字房间号填入导播台。保留弹出的专用 Chrome 窗口；如需登录，在那个窗口完成。
- 接入后只读该房间网页上新出现的文字弹幕，按顺序回答，一次播一条。队列最多保留 20 条，等候超过 90 秒的消息会跳过。接入期间关闭本机试播；断开即可切回。

导播台只接弹幕，不代替直播伴侣开播或推流。

## 角色、声音与许可

- **角色：**[yanzwzz 的工位鲸鱼娘](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228)。安装脚本用 [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/anime_video_model.md) 将原始 360 × 360 动画生成 1080 × 1080 透明素材；直播时不用运行超分模型。
- **声音：**[Esmerubphire 的 FeiyuVoice-CosyVoice3](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3)，使用温柔版 C3 和 N10 参考音，原音素材来自星落落_oi。本地对话使用 Qwen2.5。只需重装声音时运行 `npm run setup:voice`；需要 CPU 合成时用 `FISH_VOICE_DEVICE=cpu npm start`。
- **旧版角色：**运行 `npm run setup:classic` 后打开[旧版舞台](http://127.0.0.1:17871/stage?skin=classic)。建模来自[狐宫静](https://www.bilibili.com/video/BV1yvaT65EGk/)，使用前阅读[素材原始说明](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt)；Cubism Core 属于 Live2D Inc.
- 项目代码使用 [MIT 许可](LICENSE)。模型与声库在安装时单独下载；代码许可不授予角色或声音的商用权。

[项目协作约定](AGENTS.md) · [页面设计规范](web-design.md)
