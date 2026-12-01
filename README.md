# 大肥鱼娘的摸鱼工位

默认主播是 **yanzwzz 的工位鲸鱼娘**。她坐在笔记本后敲键，副屏逐字写代码；读弹幕时停手抬头，回答时会笑，嘴的开合跟随实际播音，气泡逐字显示同一句话。

**在这台 Mac 上：** [看舞台](http://127.0.0.1:17871/stage) · [发试播弹幕 / 接直播间](http://127.0.0.1:17871/studio)。导播台预览默认静音；在有声舞台里听，需要时点一次「开启播音」。

### 启动

Apple Silicon Mac、Node.js 22.17+、Google Chrome、Python 3.11 或 3.12。首次在项目目录运行：

```sh
npm ci && npm run setup
npm start
```

另开终端运行 `npm run studio` 打开允许自动播音的舞台窗口。首次下载约 1.12 GB 的对话模型和 5.4 GB 的温柔声库，核对原作者 SHA-256。之后试播无需联网或 API Key。导播台显示「大肥鱼 · 温柔 C3 · 就绪」后即可试播。单独安装声音可运行 `npm run setup:voice`。

播音固定使用 [FeiyuVoice-CosyVoice3 温柔 C3](https://huggingface.co/Esmerubphire/FeiyuVoice-CosyVoice3) 的原始 LLM、N10 参考音及配套文本。Apple Silicon 默认用 Metal 合成，模型和 N10 特征常驻内存；跳过用不上的文本预测，只把声学模型里部分大矩阵降为半精度。仍用原语速和全部 10 步声学求解，不换系统女声。需要纯 CPU 时，用 `FISH_VOICE_DEVICE=cpu npm start`。声库 Esmerubphire，原始音频素材署名星落落_oi。

### 上抖音

1. 用直播伴侣或 OBS 采集**舞台画面与声音**。若有 OBS 推流权限，推荐用 1080×1920 的浏览器源，地址填上面的舞台网址，启用「通过 OBS 控制音频」，别再采同一份桌面声。用窗口采集时，单独选择舞台窗口，并采集其应用音频。播出时只留一个有声输出；导播页可常开。
2. 在抖音端开播，再在导播台粘贴自己直播间的 `https://live.douyin.com/数字` 链接。专用 Chrome 窗口只读**这个房间网页上已经显示的文字弹幕**；若页面提示登录，请在这个窗口完成。不要关闭这个窗口。找到弹幕区后开始监听，只处理新出现的消息，昵称相同的不同来信仍可分别回答。
3. 大肥鱼按到达顺序回答。不需要点选或逐条确认；最多暂存 20 条，拥挤时让旧消息过期，声音不叠播。断开房间即可回到本地试播；接入期间不混入模拟弹幕。

导播台连接的是弹幕，不会替账号开播或推流。舞台一直标明「AI 虚拟主播」。本机试播不向抖音发送任何消息。

### 角色与场景

工位形象与原动画来自 [yanzwzz/dsh-whale-girl-pet](https://github.com/yanzwzz/dsh-whale-girl-pet/tree/53e9ab8e2c779f4c0feb902cfa940c098c83d228)。本机下载「认真工作」「工作被打扰」「点击回应 - 开心跃动」；舞台保留原画的笔记本与袖口，并在坐姿上驱动按键、笑眼和音量口型。原动画是 360×360。首次安装用 [Real-ESRGAN 动画模型](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/anime_video_model.md) 在本机逐帧生成三段 1080×1080 的透明动画；舞台以此分辨率合成眼睛、嘴和袖口，播出时无需运行超分模型。已有安装可单独运行 `npm run setup:actor:hd`，刷新舞台即可。原文件保留在本机，素材不打进源码包。代码许可不代替形象的商用授权。

旧版舞台：新安装先运行 `npm run setup:classic`，网址加 `?skin=classic`，或用 `?hat=1` 戴钢盆。旧版建模：[狐宫静「蓝色大肥鱼」原作展示](https://www.bilibili.com/video/BV1yvaT65EGk/)；角色本机单独下载，保留[素材包原始说明](https://github.com/Alps-Link/deepseek-whale-Desktop-pet/blob/ab170927c3ec66310c52240b301928fdb111af06/LICENSE-Live2D.txt)，按非商业范围试播，不随项目源码再分发。背景为专门生成的海底工位插画。Cubism Core 属于 Live2D Inc.
